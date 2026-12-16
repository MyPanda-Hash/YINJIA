package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 同一工单行可以分多轮出库。退料按已审出库行核销，含待审草稿的有效退料只抵减一次。 */
@Service
public class WoPickReturnService {
    private final JdbcTemplate jdbc;
    private final UnitQtyNormalizer units;

    public WoPickReturnService(JdbcTemplate jdbc, UnitQtyNormalizer units) {
        this.jdbc = jdbc;
        this.units = units;
    }

    public List<Map<String, Object>> load(String woNo, int line, String code) {
        List<Map<String, Object>> issued = jdbc.queryForList("""
                SELECT l.id AS 来源行id, l.行号, l.材料编码 AS 编码, l.材料名称 AS 名称,
                       l.原物料编号, l.原物料名称, l.替代规则ID,
                       l.规格型号 AS 规格, l.计量单位 AS 单位, l.仓库, l.仓库编码,
                       l.批号, l.数量, l.单价, h.单据编号 AS 领料单号, h.领料类型
                  FROM dbo.bl_material_out l
                  JOIN dbo.bd_material_out h ON h.单据编号 = l.单据编号
                  JOIN dbo.yj_doc_status s ON s.panel_code = N'MATERIAL_OUT' AND s.doc_no = h.单据编号
                 WHERE h.加工单号 = ? AND h.工单行号 = ?
                   AND ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y'
                   AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(s.shr,N'') <> N''
                   AND l.数量 > 0 AND (? = N'' OR l.材料编码 = ?)
                 ORDER BY h.单据编号, TRY_CAST(l.行号 AS int), l.id
                """, woNo, line, code, code);
        if (issued.isEmpty()) return issued;
        // 手机提交后即占用可退量。作废时 ButtonService.voidDoc 同步释放台账，弃审变回草稿仍占用。
        List<Map<String, Object>> returns = jdbc.queryForList("""
                SELECT 物料编码 AS 编码, 仓库, 批号, 领料单号, 备注, 退料数量
                  FROM dbo.wo_pick_return
                 WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'
                   AND (? = N'' OR 物料编码 = ?)
                """, woNo, line, code, code);
        return balances(issued, returns);
    }

    /** 出库与退料按实物+批次核销，回到手机申请才按原料分组。多行可共用同一替代料。 */
    public Map<String,Double> byOriginal(WoPickDocService.PickDoc doc, List<WoPickRoundService.Round> rounds,
                                          List<Map<String,Object>> items) {
        var totals = new HashMap<String,Double>();
        var numbers = new java.util.HashSet<String>();
        if (rounds.isEmpty()) {
            if (doc.outNo() != null && !doc.outNo().isBlank()) numbers.add(doc.outNo());
        } else {
            for (var round : rounds) if (!round.canceled()) numbers.add(round.outNo());
        }
        if (numbers.isEmpty()) return totals;
        boolean substituted = items.stream().anyMatch(row -> row.get("替代领料记录") instanceof List<?> list && !list.isEmpty());
        if (substituted) {
            for (var row : load(doc.woNo(), doc.woLine(), "")) {
                if (!numbers.contains(text(row, "领料单号"))) continue;
                var original = text(row, "原物料编号");
                totals.merge(original.isEmpty() ? text(row, "编码") : original,
                        amount(row, "已退数量").doubleValue(), Double::sum);
            }
        } else {
            for (var no : numbers) {
                jdbc.query("""
                        SELECT 物料编码,SUM(退料数量) FROM dbo.wo_pick_return
                        WHERE 领料单号=? AND ISNULL(asp_cancel,'N')<>'Y' GROUP BY 物料编码
                        """, rs -> { totals.merge(rs.getString(1), rs.getDouble(2), Double::sum); }, no);
            }
        }
        return totals;
    }

    private record Lot(String code, String warehouse, String batch) {
        static Lot of(Map<String, Object> row) {
            return new Lot(text(row, "编码"), text(row, "仓库"), text(row, "批号"));
        }
    }

    private record Source(Lot lot, String doc, String id) {}
    // 台账已有来源单号、仓库和批号。同一单内仍可能拆成多行，附记来源明细主键以区分其单价和余额。
    private static final String LINE_MARK = "，出库行ID=";

    static List<Map<String, Object>> balances(List<Map<String, Object>> issued,
                                               List<Map<String, Object>> returns) {
        Map<Source, BigDecimal> totals = new HashMap<>();
        for (var ret : returns) {
            String note = text(ret, "备注");
            int i = note.lastIndexOf(LINE_MARK);
            String id = i < 0 ? "" : note.substring(i + LINE_MARK.length());
            totals.merge(new Source(Lot.of(ret), text(ret, "领料单号"), id),
                    amount(ret, "退料数量"), BigDecimal::add);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (var issue : issued) {
            var row = new LinkedHashMap<>(issue);
            row.put("可退数量", amount(row, "数量"));
            rows.add(row);
        }
        // 精确来源先占用。旧记录没有行主键，按来源单内行序抵扣；来源单失配的历史量仅在同仓同批内分摊。
        for (int depth = 2; depth >= 0 && !totals.isEmpty(); depth--) {
            for (var row : rows) {
                var key = new Source(Lot.of(row), depth >= 1 ? text(row, "领料单号") : "",
                        depth == 2 ? text(row, "来源行id") : "");
                BigDecimal debit = totals.get(key);
                if (debit == null) continue;
                BigDecimal free = amount(row, "可退数量");
                var take = free.min(debit);
                row.put("可退数量", free.subtract(take));
                if (take.compareTo(debit) == 0) totals.remove(key);
                else totals.put(key, debit.subtract(take));
            }
            Map<Source, BigDecimal> remaining = new HashMap<>();
            for (var e : totals.entrySet()) {
                var src = e.getKey();
                remaining.merge(new Source(src.lot(), depth == 2 ? src.doc() : "", ""),
                        e.getValue(), BigDecimal::add);
            }
            totals = remaining;
        }
        for (var row : rows) row.put("已退数量", amount(row, "数量").subtract(amount(row, "可退数量")));
        return rows;
    }

    /** 逐项核对客户端选中的来源。多次传同一行也只能共同消费该行余额。 */
    static List<Map<String, Object>> allocate(List<Map<String, Object>> rows, List<Map<String, Object>> items) {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (var it : items) {
            String code = text(it, "code");
            BigDecimal left = amount(it, "qty");
            if (code.isEmpty() || left.signum() <= 0) throw new IllegalArgumentException("请填写物料编码和正数退料数量");
            var matched = rows.stream().filter(row -> code.equals(text(row, "编码")))
                    .filter(row -> matches(it, row)).toList();
            if (matched.isEmpty()) throw new IllegalStateException("物料 " + code + " 的出库来源已变化，请刷新后重试");
            // 兼容只传编码和数量的旧客户端，存在多个仓库或批次时不能替操作员猜选。
            if (matched.stream().map(Lot::of).distinct().count() > 1) {
                throw new IllegalStateException("物料 " + code + " 有多个仓库或批号，请刷新后按批退料");
            }
            if (matched.stream().map(r -> text(r, "原物料编号")).distinct().count() > 1)
                throw new IllegalStateException("物料 " + code + " 对应多个原料，请选择来源行退料");
            for (var row : matched) {
                var free = amount(row, "可退数量");
                var take = free.min(left);
                if (take.signum() <= 0) continue;
                var part = new LinkedHashMap<String, Object>();
                for (String field : List.of("编码", "名称", "规格", "单位", "仓库", "仓库编码", "批号", "来源行id")) {
                    part.put(field, text(row, field));
                }
                part.put("来源领料单号", text(row, "领料单号"));
                part.put("单价", row.get("单价"));
                part.put("数量", take);
                lines.add(part);
                row.put("可退数量", free.subtract(take));
                row.put("已退数量", amount(row, "已退数量").add(take));
                left = left.subtract(take);
                if (left.signum() == 0) break;
            }
            if (left.signum() > 0) throw new IllegalStateException("物料 " + code + " 超过该来源可退数量，请刷新后重试");
        }
        if (lines.isEmpty()) throw new IllegalArgumentException("请先扫码并填写退料数量");
        return lines;
    }

    private static boolean matches(Map<String, Object> item, Map<String, Object> row) {
        if (item.containsKey("来源领料单号") && !text(item, "来源领料单号").equals(text(row, "领料单号"))) return false;
        for (String key : List.of("仓库", "仓库编码", "批号", "来源行id")) {
            if (item.containsKey(key) && !text(item, key).equals(text(row, key))) return false;
        }
        return true;
    }

    public List<Map<String, Object>> prepare(List<Map<String, Object>> rows, List<Map<String, Object>> items) {
        var lines = allocate(rows, items);
        for (var row : lines) {
            double qty = amount(row, "数量").doubleValue();
            if (Math.abs(units.floorQty(qty, row) - qty) > 1e-9) {
                throw new IllegalArgumentException("物料 " + text(row, "编码") + " 退料数量不符合计量单位精度");
            }
        }
        return lines;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void reserve(String woNo, int line, String backNo, String user, List<Map<String, Object>> lines) {
        for (var row : lines) {
            String source = text(row, "来源领料单号");
            jdbc.update("""
                    INSERT INTO dbo.wo_pick_return
                      (领料单号, 工单号, 工单行号, 物料编码, 物料名称, 计量单位, 仓库, 批号,
                       退料数量, 退料单号, 退料人, 退料时间, 备注, asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),?,?,SYSDATETIME(),?,SYSDATETIME(),'N')
                    """, source, woNo, line, text(row, "编码"), text(row, "名称"), text(row, "单位"),
                    text(row, "仓库"), text(row, "批号"), amount(row, "数量"), backNo, user,
                    "退自领料单 " + source + LINE_MARK + text(row, "来源行id"), user, user);
        }
    }

    private static String text(Map<String, Object> row, String key) {
        return row.get(key) == null ? "" : row.get(key).toString().trim();
    }

    private static BigDecimal amount(Map<String, Object> row, String key) {
        try {
            return new BigDecimal(text(row, key)).setScale(4, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException | NumberFormatException e) {
            throw new IllegalArgumentException("退料数量必须为有效数字，最多保留四位小数", e);
        }
    }
}
