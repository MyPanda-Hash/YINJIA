package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 生产按工单行逐料申请，仓库按申请逐轮发放。扫码暂存不再占一次工单需求。 */
@Service
public class WoPickDemandService {
    private final JdbcTemplate jdbc;
    private final WoPickProgressService progress;
    private final UnitQtyNormalizer units;

    public WoPickDemandService(JdbcTemplate jdbc, WoPickProgressService progress, UnitQtyNormalizer units) {
        this.jdbc = jdbc;
        this.progress = progress;
        this.units = units;
    }

    /** 与领料台账锁顺序固定为先工单行、后台账。必须在事务内调用。 */
    public void lockOrder(String wo, int line) {
        if (!lockOrderIfPresent(wo, line)) throw new IllegalStateException("工单行不存在，请刷新后重试");
    }

    /** 历史撤回切单遗留的请领允许清零和手工结单。申请、发料和退料仍要求工单存在。 */
    public boolean lockOrderIfPresent(String wo, int line) {
        var ids = jdbc.queryForList("""
                SELECT id FROM dbo.plang WITH (UPDLOCK, ROWLOCK)
                WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, Long.class, wo, line);
        if (ids.size() > 1) throw new IllegalStateException("工单行不唯一，请刷新后重试");
        return !ids.isEmpty();
    }

    // 按单号先筛有效组装出库单。退料按原出库单回溯，不能直接联出库明细，否则同料拆批会重复退回。
    private static final String MOVEMENTS = """
            WITH src AS (
                SELECT h.单据编号, CASE WHEN ISNULL(s.shr,N'')=N'' THEN 0 ELSE 1 END audited
                FROM dbo.bd_material_out h
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_OUT' AND s.doc_no=h.单据编号
                LEFT JOIN dbo.wo_pick_round r ON r.领料单号=h.单据编号 AND ISNULL(r.asp_cancel,'N')<>'Y'
                LEFT JOIN dbo.wo_pick_doc dr ON dr.id=r.台账id
                LEFT JOIN dbo.wo_pick_doc dl ON dl.领料单号=h.单据编号 AND ISNULL(dl.asp_cancel,'N')<>'Y'
                WHERE h.加工单号=? AND h.工单行号=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                  AND ISNULL(s.canceled,'N')<>'Y'
                  AND COALESCE(NULLIF(h.领料类型,N''), dr.领料类型, dl.领料类型, N'组装')=N'组装'
            ), flow AS (
                SELECT l.材料编码 code, src.audited stage, l.数量 qty
                FROM src JOIN dbo.bl_material_out l ON l.单据编号=src.单据编号
                WHERE ISNULL(l.asp_cancel,'N')<>'Y'
                UNION ALL
                SELECT a.物料编码, 2, a.退料数量
                FROM src JOIN dbo.wo_pick_return a ON a.领料单号=src.单据编号
                JOIN dbo.bd_material_ret t ON t.单据编号=a.退料单号
                JOIN dbo.yj_doc_status st ON st.panel_code=N'MATERIAL_RET' AND st.doc_no=t.单据编号
                WHERE src.audited=1 AND ISNULL(a.asp_cancel,'N')<>'Y' AND ISNULL(t.asp_cancel,'N')<>'Y'
                  AND ISNULL(st.canceled,'N')<>'Y' AND ISNULL(st.shr,N'')<>N''
            )
            SELECT code, SUM(CASE WHEN stage=0 THEN qty ELSE 0 END),
                         SUM(CASE WHEN stage=1 THEN qty ELSE 0 END),
                         SUM(CASE WHEN stage=2 THEN qty ELSE 0 END)
            FROM flow GROUP BY code
            """;

    public record Movement(double draft, double audited, double returned) {
        public double net() { return Math.max(0, round(audited - returned)); }
        public double free(double need, double unissued) { return round(need - unissued - draft - net()); }
    }

    public List<Map<String,Object>> rows(String wo, int line, double plan, List<Map<String,Object>> bom) {
        var held = progress.reservations(wo, line);
        var movements = new TreeMap<String,Movement>(String.CASE_INSENSITIVE_ORDER);
        jdbc.query(MOVEMENTS, rs -> {
            movements.put(rs.getString(1).trim(), new Movement(rs.getDouble(2),rs.getDouble(3),rs.getDouble(4)));
        },wo,line);
        var rows = new ArrayList<Map<String,Object>>();
        for (var b : merge(bom)) {
            String code = text(b.get("物料编号"));
            boolean semi = code.toUpperCase(Locale.ROOT).contains("**TB");
            double unit = value(b,"用量");
            double need = semi ? 0 : round(unit * plan);
            var movement = movements.getOrDefault(code, new Movement(0,0,0));
            var pending = held.get(code);
            double unissued = pending == null ? 0 : pending.remaining();
            double free = semi ? 0 : movement.free(need, unissued);
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("行序",rows.size()+1);
            row.put("物料编码",code);
            row.put("物料名称",b.get("物料名"));
            row.put("规格型号",b.get("物料规格"));
            row.put("计量单位",b.get("计量单位"));
            row.put("是否半成品",semi);
            row.put("单件用量",unit);
            row.put("总需求数量",need);
            row.put("待发数量",unissued);
            row.put("待审核数量",movement.draft());
            row.put("净已领数量",movement.net());
            row.put("已退数量",movement.returned());
            row.put("已扣减数量",round(need-free));
            row.put("剩余数量",Math.max(0,free));
            row.put("超额数量",Math.max(0,-free));
            rows.add(row);
        }
        return rows;
    }

    /** 同一编码可在 BOM 出现多处。统一单位后汇总单耗，禁止把一个输入量套用多次。 */
    public static Collection<Map<String,Object>> merge(List<Map<String,Object>> bom) {
        var byCode = new LinkedHashMap<String,Map<String,Object>>();
        for (var line : bom) {
            String code = text(line.get("物料编号")).toUpperCase(Locale.ROOT);
            var prev = byCode.putIfAbsent(code, new LinkedHashMap<>(line));
            if (prev == null) continue;
            if (!text(prev.get("计量单位")).equals(text(line.get("计量单位"))))
                throw new IllegalStateException("物料 " + code + " 的 BOM 计量单位不一致，请先核对");
            prev.put("用量",value(prev,"用量")+value(line,"用量"));
        }
        return byCode.values();
    }

    public List<Map<String,Object>> select(List<Map<String,Object>> rows, Object input) {
        var choices = new HashMap<String,Double>();
        if (input instanceof List<?> list) for (Object item : list) {
            if (!(item instanceof Map<?,?> m)) throw new IllegalArgumentException("请领明细格式错误");
            String code = text(m.get("物料编码"));
            double qty = quantity(m.get("数量"));
            if (code.isEmpty() || choices.putIfAbsent(code,qty) != null)
                throw new IllegalArgumentException("物料编码为空或重复 " + code);
        }
        var selected = new ArrayList<Map<String,Object>>();
        for (var row : rows) {
            String code = text(row.get("物料编码"));
            Double qty = choices.remove(code);
            if (qty == null || qty == 0) continue;
            if (Boolean.TRUE.equals(row.get("是否半成品"))) throw new IllegalStateException("半成品不需请领 " + code);
            if (text(row.get("计量单位")).isEmpty()) throw new IllegalStateException("请先补全物料计量单位 " + code);
            if (qty > value(row,"剩余数量")) throw new IllegalStateException(
                    "物料 " + code + " 超出可请领数量，当前还可请领 " + row.get("剩余数量") + row.get("计量单位"));
            checkPrecision(qty,row);
            var b = new LinkedHashMap<String,Object>();
            b.put("物料编号",code);
            b.put("物料名",row.get("物料名称"));
            b.put("物料规格",row.get("规格型号"));
            b.put("计量单位",row.get("计量单位"));
            b.put("用量",row.get("单件用量"));
            b.put("需求数量",qty);
            b.put("需求说明","本批请领");
            selected.add(b);
        }
        if (!choices.isEmpty()) throw new IllegalStateException("物料不在当前工单 BOM 中 " + choices.keySet());
        if (selected.isEmpty()) throw new IllegalArgumentException("请至少填写一项请领数量");
        return selected;
    }

    /** 结单释放的未发量可能已用于另一张申请，重开时须再次占用。 */
    public static void checkOrder(List<Map<String,Object>> rows, Map<String,WoPickProgressService.Balance> balances,
                                  boolean reopen) {
        var capacities = new TreeMap<String,Double>(String.CASE_INSENSITIVE_ORDER);
        for (var row : rows) capacities.put(text(row.get("物料编码")),
                value(row,"剩余数量") - value(row,"超额数量"));
        balances.forEach((code,b) -> {
            if (code.toUpperCase(Locale.ROOT).contains("**TB") || b.remaining()<=0) return;
            // 其他批次超发后，仓库仍可按已开申请发料。重开才需要重新占额。
            if (!capacities.containsKey(code) || (reopen && capacities.get(code) < b.remaining()))
                throw new IllegalStateException("物料 " + code + " 已超出工单可请领量或 BOM 已变更，请核对申请");
        });
    }

    public void checkIssue(Map<String,Object> item, double qty) {
        if (qty > 0) checkPrecision(qty,item);
    }

    private void checkPrecision(double qty, Map<String,Object> row) {
        if (units.floorQty(qty,row) != qty)
            throw new IllegalArgumentException("数量不符合计量单位精度，请核对 " + row.getOrDefault("物料编码",row.get("编码")));
    }

    public static double quantity(Object raw) {
        try {
            var q = new BigDecimal(text(raw));
            if (q.signum() >= 0 && q.stripTrailingZeros().scale() <= 4 && q.compareTo(BigDecimal.TEN.pow(14))<0)
                return q.doubleValue();
        } catch (NumberFormatException ignored) { }
        throw new IllegalArgumentException("数量必须为非负数，最多四位小数");
    }

    public static String revision(Object... fields) {
        try {
            byte[] bytes = Arrays.deepToString(fields).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    public static String issueVersion(WoPickDocService.PickDoc doc, List<Map<String,Object>> items) {
        return revision(doc.id(),doc.state(),doc.outNo(),doc.deptCode(),items);
    }

    public static void checkVersion(Map<String,Object> body, WoPickDocService.PickDoc doc, List<Map<String,Object>> items) {
        if (!issueVersion(doc,items).equals(body.get("revision")))
            throw new IllegalStateException("发料明细已变化或客户端版本过旧，请刷新后重试");
    }

    private static double round(double n) { return Math.round(n*10000d)/10000d; }
    private static double value(Map<String,Object> row,String key) { return ((Number)row.get(key)).doubleValue(); }
    private static String text(Object v) { return Objects.toString(v,"").trim(); }
}
