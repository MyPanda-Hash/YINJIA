package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 一个组装批次或一张混料台账的进度。出库草稿和已审单均计入，扫码暂存不计入。 */
@Service
public class WoPickProgressService {
    private final JdbcTemplate jdbc;
    private final WoPickDocService docs;
    private final WoPickRoundService rounds;

    public WoPickProgressService(JdbcTemplate jdbc, WoPickDocService docs, WoPickRoundService rounds) {
        this.jdbc = jdbc;
        this.docs = docs;
        this.rounds = rounds;
    }

    /** 写数量、提交、结单共用一把台账锁，必须在调用方事务内。 */
    public WoPickDocService.PickDoc lock(long id) {
        if (jdbc.queryForList("SELECT id FROM dbo.wo_pick_doc WITH (UPDLOCK,ROWLOCK) WHERE id=? AND 状态<>N'已作废'",
                Long.class, id).isEmpty()) throw new IllegalStateException("领料台账不存在或已作废");
        return docs.byId(id);
    }

    // 旧组装单没有轮次，只关联原出库单。只要出现过轮次（包括作废），绝不再按头部单号重复计量。
    private static final String BALANCES = """
            WITH docs AS (SELECT id,状态,领料单号 FROM dbo.wo_pick_doc WHERE %s),
            sources AS (
                SELECT d.id,r.领料单号 FROM docs d JOIN dbo.wo_pick_round r ON r.台账id=d.id
                WHERE ISNULL(r.asp_cancel,'N')<>'Y'
                UNION ALL
                SELECT d.id,d.领料单号 FROM docs d
                WHERE NOT EXISTS (SELECT 1 FROM dbo.wo_pick_round r WHERE r.台账id=d.id)
            ), issued AS (
                SELECT a.id,COALESCE(NULLIF(l.原物料编号,N''),l.材料编码) AS 材料编码,SUM(l.数量) qty,
                       SUM(CASE WHEN ISNULL(st.shr,N'')<>N'' THEN l.数量 ELSE 0 END) approved FROM sources a
                JOIN dbo.bd_material_out h ON h.单据编号=a.领料单号
                JOIN dbo.bl_material_out l ON l.单据编号=h.单据编号
                LEFT JOIN dbo.yj_doc_status st ON st.panel_code=N'MATERIAL_OUT' AND st.doc_no=h.单据编号
                WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
                  AND ISNULL(st.canceled,'N')<>'Y'
                GROUP BY a.id,COALESCE(NULLIF(l.原物料编号,N''),l.材料编码)
            )
            SELECT d.id,d.状态,x.物料编码,ISNULL(x.需求数量,0) need,ISNULL(i.qty,0) got,x.计量单位,ISNULL(i.approved,0)
            FROM docs d JOIN dbo.wo_pick_line x ON x.单头id=d.id
            LEFT JOIN issued i ON i.id=d.id AND i.材料编码=x.物料编码
            WHERE ISNULL(x.asp_cancel,'N')<>'Y'
            """;

    /** got 含草稿。弃审只回退 approved，删除才会同时释放 got。 */
    public record Balance(BigDecimal needQty, BigDecimal gotQty, BigDecimal approvedQty) {
        // 手机发料旧调用仍取 double。预留和重开直接使用数据库十进制值。
        public Balance(double need, double got, double approved) {
            this(BigDecimal.valueOf(need), BigDecimal.valueOf(got), BigDecimal.valueOf(approved));
        }
        public Balance(double need, double got) { this(need,got,0); }
        public double need() { return needQty.doubleValue(); }
        public double got() { return gotQty.doubleValue(); }
        public double approved() { return approvedQty.doubleValue(); }
        public double remaining() { return remainingQty().doubleValue(); }
        BigDecimal remainingQty() {
            return needQty.subtract(gotQty).setScale(4, RoundingMode.HALF_UP).max(BigDecimal.ZERO);
        }
    }
    private static double round(double n) { return Math.round(n * 10000d) / 10000d; }

    public Map<String,Balance> balances(long id) {
        Map<String,Balance> rows = new LinkedHashMap<>();
        jdbc.query(BALANCES.formatted("id=?"), rs -> {
            rows.put(rs.getString(3), new Balance(rs.getBigDecimal(4),rs.getBigDecimal(5),rs.getBigDecimal(7)));
        }, id);
        return rows;
    }

    /** 同一物料逐批算待领后相加。超领只消耗总额度，不抵别批待领。 */
    public record Reservation(BigDecimal askedQty, BigDecimal remainingQty) {
        public Reservation(double asked, double remaining) {
            this(BigDecimal.valueOf(asked), BigDecimal.valueOf(remaining));
        }
        public double asked() { return askedQty.doubleValue(); }
        public double remaining() { return remainingQty.doubleValue(); }
        Reservation plus(Reservation b) {
            return new Reservation(askedQty.add(b.askedQty), remainingQty.add(b.remainingQty));
        }
    }

    public Map<String,Reservation> reservations(String wo, int line) {
        Map<String,Reservation> sums = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        jdbc.query(BALANCES.formatted("工单号=? AND 工单行号=? AND ISNULL(领料类型,N'组装')=N'组装' AND 状态<>N'已作废'"),
                rs -> {
                    Balance b = new Balance(rs.getBigDecimal(4),rs.getBigDecimal(5),rs.getBigDecimal(7));
                    boolean open = WoPickDocService.STATE_OPEN.equals(rs.getString(2));
                    // 手工结单释放未领部分，保留原需求快照供重开和追溯。
                    var value = open ? new Reservation(b.needQty(),b.remainingQty())
                            : new Reservation(b.needQty().min(b.gotQty()),BigDecimal.ZERO);
                    sums.merge(rs.getString(3).trim(), value, Reservation::plus);
                }, wo,line);
        return sums;
    }

    // 【上线前改写】见 docs/development/上线前必验-库存批次追溯.md。无结存时由现场选启用仓库。
    public List<Map<String,Object>> warehouseChoices() {
        return jdbc.queryForList("""
                SELECT 仓库编码,仓库名称 AS 仓库,0 AS 现存量,N'' AS 批号
                FROM dbo.bs_wh WHERE ISNULL(状态,N'启用')=N'启用' ORDER BY 仓库编码
                """);
    }

    public void requireWarehouses(List<Map<String,Object>> parts) {
        var choices = warehouseChoices();
        for (var part : parts) {
            String code = Objects.toString(part.get("仓库编码"),"").trim();
            String name = Objects.toString(part.get("仓库"),"").trim();
            var match = choices.stream().filter(w -> code.isEmpty()
                    ? name.equals(w.get("仓库")) : code.equals(w.get("仓库编码"))).findFirst()
                    .orElseThrow(() -> new IllegalStateException("仓库档案不存在或已停用 " + name + " " + code));
            part.put("仓库",match.get("仓库"));
            part.put("仓库编码",match.get("仓库编码"));
        }
    }

    public void enrich(List<Map<String,Object>> cards) {
        if (cards.isEmpty()) return;
        Map<Long,Map<String,Object>> lookup = new HashMap<>();
        Set<Long> unknownUnits = new HashSet<>();
        for (var card : cards) lookup.put(((Number)card.get("id")).longValue(), card);
        String marks = String.join(",", Collections.nCopies(lookup.size(), "?"));
        jdbc.query(BALANCES.formatted("id IN (" + marks + ")"), rs -> {
            var card = lookup.get(rs.getLong(1));
            if (rs.getString(3).toUpperCase(Locale.ROOT).contains("**TB")) return;
            double need = rs.getDouble(4), got = rs.getDouble(5);
            // 旧合计仍供结单/重开判定使用。混料卡片不能把克和千克直接相加。
            if ("混料".equals(card.get("领料类型"))) {
                String unit = Objects.toString(rs.getString(6), "").trim().toLowerCase(Locale.ROOT);
                if (WEIGHTS.contains(unit)) {
                    addKg(card, "需求千克", need, unit);
                    addKg(card, "已发千克", got, unit);
                } else unknownUnits.add(rs.getLong(1));
            }
            add(card,"需求数量合计",need);
            add(card,"已领数量合计",got);
            add(card,"可领数量合计",Math.max(0,need-got));
            if (got > need) card.put("超领",true);
            if (need > 0) {
                add(card,"需求项数",1);
                add(card,"领满项数",got >= need ? 1 : 0);
            }
        },lookup.keySet().toArray());
        for (var card : cards) {
            if (unknownUnits.contains(((Number)card.get("id")).longValue())) {
                card.remove("需求千克");
                card.remove("已发千克");
            }
            if (card.containsKey("需求项数")) card.put("已领项数",card.get("领满项数"));
        }
    }

    private static final Set<String> WEIGHTS = Set.of("g","克","kg","kgs","千克","公斤","毫克","mg","吨","t");

    private static void addKg(Map<String,Object> card, String key, double value, String unit) {
        double old = ((Number)card.getOrDefault(key, 0)).doubleValue();
        card.put(key, old + MixData.kgOf(value, unit));
    }

    private static void add(Map<String,Object> row,String key,double n) {
        row.put(key,round(((Number)row.getOrDefault(key,0)).doubleValue()+n));
    }

    public void close(long id, String user) {
        var d = lock(id);
        if (WoPickDocService.STATE_DONE.equals(d.state())) return;
        if (!jdbc.queryForList("SELECT TOP 1 id FROM dbo.wo_pick_line WHERE 单头id=? AND 实领数量>0 AND ISNULL(asp_cancel,'N')<>'Y'",
                Long.class,id).isEmpty()) throw new IllegalStateException("还有未提交的数量，请先提交或清零");
        docs.markDone(id,WoPickDocService.FINISH_CLOSE,user);
        ProductionClosure.retry(jdbc,d.woNo(),d.woLine(),user);
    }

    public void reopen(long id,String user) {
        var d = lock(id);
        if (!WoPickDocService.STATE_DONE.equals(d.state())) return;
        boolean manual = WoPickDocService.FINISH_CLOSE.equals(d.finishMode());
        var rows = balances(id);
        boolean legacy = rounds.ofDoc(id).isEmpty() && !rows.isEmpty();
        if (!manual && !(legacy && rows.values().stream().anyMatch(b -> b.remaining()>0)))
            throw new IllegalStateException("只有手工结单或历史未领满的批次可以重开");
        if (legacy) {
            double qty = rows.values().stream().mapToDouble(Balance::got).sum();
            if (qty>0) {
                rounds.append(id,1,d.outNo(),qty,"legacy-"+id,user);
                rounds.recalcSubmitted(id);
            }
            docs.clearPickedQty(id,user);
        }
        jdbc.update("""
                UPDATE dbo.wo_pick_doc SET 状态=N'未完成',完成方式=NULL,提交人=NULL,提交时间=NULL,
                    asp_user2=?,asp_time2=SYSDATETIME() WHERE id=?
                """,user,id);
    }
}
