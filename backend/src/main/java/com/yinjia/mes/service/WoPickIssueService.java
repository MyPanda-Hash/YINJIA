package com.yinjia.mes.service;

import com.yinjia.mes.service.WoPickDocService.PickDoc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

import static com.yinjia.mes.service.WoPickDocService.KIND_MIX;

/**
 * 仓库发料。申请行始终保存需求编码，暂存和出库按实物记录。
 * 混料单头的产品可能是半成品，替代范围与扫码混料共用工单行的产品编码。
 */
@Service
public class WoPickIssueService {
    private final JdbcTemplate jdbc;
    private final MaterialSubstituteService rules;
    private final WoPickBatchService batches;

    public WoPickIssueService(JdbcTemplate jdbc, MaterialSubstituteService rules, WoPickBatchService batches) {
        this.jdbc = jdbc;
        this.rules = rules;
        this.batches = batches;
    }

    private String product(PickDoc doc) {
        var codes = jdbc.queryForList("""
                SELECT dm FROM dbo.plang WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, String.class, doc.woNo(), doc.woLine());
        return codes.size() == 1 ? text(codes.getFirst()) : "";
    }

    private static List<String> originals(List<Map<String,Object>> lines) {
        return lines.stream().filter(row -> !Boolean.TRUE.equals(row.get("半成品")))
                .map(row -> text(row.get("编码"))).toList();
    }

    public List<Map<String,Object>> lines(long id) {
        return jdbc.queryForList("""
                SELECT x.id, x.行号, ISNULL(x.物料编码,N'') AS 编码, ISNULL(x.物料名称,N'') AS 名称,
                       ISNULL(x.规格型号,N'') AS 规格, ISNULL(x.计量单位,N'') AS 单位,
                       ISNULL(x.仓库,N'') AS 仓库, ISNULL(x.仓库编码,N'') AS 仓库编码,
                       ISNULL(x.实领数量,0) AS 数量, ISNULL(x.批号,N'') AS 批号,
                       ISNULL(x.明细备注,N'') AS 明细备注, ISNULL(x.需求数量,0) AS 需求数量,
                       x.实领物料编号, x.实领物料名称, x.替代规则ID
                FROM dbo.wo_pick_line x WHERE x.单头id=? AND ISNULL(x.asp_cancel,'N')<>'Y'
                ORDER BY TRY_CAST(x.行号 AS int), x.id
                """, id);
    }

    /** 历史数据未记录替代时，实物就是需求物料。无暂存量时不显示上轮的选择。 */
    public static void draft(Map<String,Object> item, Map<String,Object> row) {
        if (number(item.get("数量")) <= 0) return;
        boolean substitute = !text(row.get("实领物料编号")).isEmpty();
        item.put("实际物料编号", substitute ? row.get("实领物料编号") : item.get("编码"));
        item.put("实际物料名称", substitute ? row.get("实领物料名称") : item.get("名称"));
        if (row.get("替代规则ID") != null) item.put("替代规则ID", row.get("替代规则ID"));
    }

    /** 动态候选不纳入暂存版本。规则停用后仍允许清零，继续发料须重新校验。 */
    public void describe(PickDoc doc, List<Map<String,Object>> items) {
        if (!KIND_MIX.equals(doc.pickKind())) return;
        String product = WoPickDocService.STATE_OPEN.equals(doc.state()) ? product(doc) : "";
        Map<String,List<Map<String,Object>>> options = product.isEmpty() ? Map.of() : rules.options(product, originals(items));
        for (var item : items) {
            String code = text(item.get("编码"));
            item.put("可替代料", options.getOrDefault(code, List.of()).stream()
                    .filter(o -> validUnit(item, o) && !semi(text(o.get("物料编号")))).toList());
        }
        attachHistory(doc,items);
    }

    public void attachHistory(PickDoc doc, List<Map<String,Object>> items) {
        if (!KIND_MIX.equals(doc.pickKind()) || items.stream().noneMatch(r -> number(r.get("已提交数量"))>0)) return;
        Map<String,List<Map<String,Object>>> byOriginal = new LinkedHashMap<>();
        for (var row : jdbc.queryForList("""
                SELECT r.领料单号,r.轮次,l.原物料编号,l.材料编码 AS 物料编号,l.材料名称 AS 物料名称,
                       l.仓库,l.批号,l.数量,l.计量单位 AS 单位,l.替代规则ID
                FROM dbo.wo_pick_round r
                JOIN dbo.bd_material_out h ON h.单据编号=r.领料单号
                JOIN dbo.bl_material_out l ON l.单据编号=h.单据编号
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_OUT' AND s.doc_no=h.单据编号
                WHERE r.台账id=? AND ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                  AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
                  AND l.替代规则ID IS NOT NULL
                ORDER BY r.轮次,l.行号,l.id
                """, doc.id())) {
            byOriginal.computeIfAbsent(text(row.get("原物料编号")), key -> new ArrayList<>()).add(row);
        }
        for (var row : items) row.put("替代领料记录", byOriginal.getOrDefault(text(row.get("编码")), List.of()));
    }

    /** 扫码和直接暂存只信任当前申请与有效规则。清零按需求编码执行，允许撤回失效的替代。 */
    public Map<String,Object> resolve(PickDoc doc, List<Map<String,Object>> items,
                                      String actual, String requested, boolean clear) {
        Map<String,Object> choice = null;
        String original = actual;
        if (KIND_MIX.equals(doc.pickKind()) && items.stream().noneMatch(i -> actual.equals(text(i.get("编码"))))) {
            String product = product(doc);
            if (product.isEmpty()) throw new IllegalStateException("工单产品不明确，无法使用替代料");
            if (semi(actual)) throw new IllegalArgumentException("半成品不能作为替代料发放");
            choice = rules.resolve(product, originals(items), actual, requested);
            original = text(choice.get("原物料编号"));
        }
        if (!requested.isEmpty() && !requested.equals(original))
            throw new IllegalArgumentException("请核对原物料编号 " + requested);
        for (var row : items) {
            if (!original.equals(text(row.get("编码")))) continue;
            if (!clear && number(row.get("数量")) > 0 && !actual.equals(text(row.get("实际物料编号"))))
                throw new IllegalStateException("本轮已有暂存，换料请先清零 " + original);
            Map<String,Object> hit = new LinkedHashMap<>(row);
            hit.put("原物料编号", original);
            hit.put("原物料名称", row.get("名称"));
            hit.remove("替代规则ID");
            if (choice != null) {
                if (!validUnit(row, choice))
                    throw new IllegalStateException("本次请领和替代料的计量单位不一致 " + original);
                hit.put("编码", actual);
                hit.put("名称", choice.get("物料名称"));
                hit.put("规格", choice.get("规格型号"));
                hit.put("单位", choice.get("单位"));
                hit.put("替代规则ID", choice.get("规则ID"));
            }
            return hit;
        }
        return null;
    }

    private static boolean validUnit(Map<String,Object> row, Map<String,Object> choice) {
        String unit = text(row.get("单位"));
        return !unit.isEmpty() && unit.equalsIgnoreCase(text(choice.get("单位")));
    }

    private static boolean semi(String code) {
        return code.toUpperCase(Locale.ROOT).contains("**TB");
    }

    /** 提交时重读替代许可并校验规则 ID。明细副本用于出库，调用方继续按原始行累计。 */
    public Map<String,Object> forIssue(PickDoc doc, List<Map<String,Object>> items, Map<String,Object> row) {
        String original = text(row.get("编码")), actual = text(row.get("实际物料编号"));
        if (actual.equals(original) && row.get("替代规则ID") == null) return row;
        var hit = resolve(doc, items, actual, original, false);
        if (hit == null || hit.get("替代规则ID") == null
                || !Objects.equals(hit.get("替代规则ID"), row.get("替代规则ID"))
                || !Objects.equals(hit.get("明细id"), row.get("明细id")))
            throw new IllegalStateException("替代领料规则已变化，请清零后重新扫码 " + original);
        return hit;
    }

    /** 同一台账锁和事务内，按原申请明细定位行，按实际发出的编码分摊。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void save(PickDoc doc, Map<String,Object> hit, double qty, Object rawBatches, String user) {
        String actual = text(hit.get("编码"));
        long line = ((Number)hit.get("明细id")).longValue();
        var allocs = parseAllocs(rawBatches, qty, actual);
        if (qty > 0 && allocs.isEmpty()) {
            if (hit.get("替代规则ID") != null) throw new IllegalArgumentException("请为替代料选择实发仓库");
            allocs.add(allocOf(text(hit.get("仓库")), text(hit.get("仓库编码")), "", qty));
        }
        String lot = allocs.stream().map(a -> text(a.get("批号"))).filter(s -> !s.isEmpty()).findFirst().orElse("");
        String note = mergeNote(text(hit.get("明细备注")), allocs);
        boolean substituted = qty > 0 && hit.get("替代规则ID") != null;
        int n = jdbc.update("""
                UPDATE dbo.wo_pick_line SET 实领数量=?,批号=?,明细备注=?,实领物料编号=?,实领物料名称=?,
                       替代规则ID=?,asp_user2=?,asp_time2=SYSDATETIME()
                WHERE id=? AND 单头id=? AND 物料编码=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, qty, lot, note, substituted ? actual : null, substituted ? hit.get("名称") : null,
                substituted ? hit.get("替代规则ID") : null, user, line, doc.id(), hit.get("原物料编号"));
        if (n != 1) throw new IllegalStateException("领料行已变更，请刷新");
        batches.replace(line, doc.id(), actual, allocs, user);
    }

    private static String mergeNote(String old, List<Map<String,Object>> allocs) {
        var parts = new StringJoiner(", ");
        for (var row : allocs) {
            String lot = text(row.get("批号"));
            parts.add((lot.isEmpty() ? "无批次" : lot) + "=" + row.get("数量"));
        }
        var note = new StringJoiner("; ");
        for (String part : old.split("[;；]")) {
            String value = part.trim();
            if (!value.isEmpty() && !value.startsWith("领料批次:")) note.add(value);
        }
        if (parts.length() > 0) note.add("领料批次:" + parts);
        return note.toString().substring(0, Math.min(note.length(), 400));
    }

    private static Map<String,Object> allocOf(String wh, String whCode, String lot, double qty) {
        var m = new LinkedHashMap<String,Object>();
        m.put("仓库", wh);
        m.put("仓库编码", whCode);
        m.put("批号", lot);
        m.put("数量", qty);
        return m;
    }

    /** 合并同仓同批次的拆分。数量最终由原申请核销，各批次都随实际物料出库。 */
    private static List<Map<String,Object>> parseAllocs(Object raw, double qty, String code) {
        var out = new ArrayList<Map<String,Object>>();
        if (!(raw instanceof List<?> list) || list.isEmpty()) return out;
        Map<List<String>,Map<String,Object>> byKey = new LinkedHashMap<>();
        for (Object o : list) {
            if (!(o instanceof Map<?,?> b)) continue;
            double q = WoPickDemandService.quantity(b.get("数量"));
            if (q == 0) continue;
            String wh = text(b.get("仓库")), whCode = text(b.get("仓库编码")), lot = text(b.get("批号"));
            var key = List.of(whCode.isEmpty() ? wh : whCode, lot);
            var existing = byKey.putIfAbsent(key, allocOf(wh, whCode, lot, q));
            if (existing != null) existing.put("数量", round(number(existing.get("数量")) + q));
        }
        out.addAll(byKey.values());
        if (round(out.stream().mapToDouble(a -> number(a.get("数量"))).sum()) != round(qty))
            throw new IllegalStateException("物料 " + code + " 的批次分摊合计与本次领料数量不一致，请重新扫码");
        return out;
    }

    public static void checkBatch(Map<String,Object> row, List<WoPickBatchService.Alloc> allocs) {
        if (row.get("替代规则ID") == null) return;
        if (allocs == null || allocs.isEmpty() || allocs.stream().anyMatch(a -> !a.code().equals(row.get("编码"))))
            throw new IllegalStateException("替代料批次分摊已变化，请重新扫码 " + row.get("编码"));
    }

    public static void source(Map<String,Object> line, Map<String,Object> picked) {
        if (picked.get("替代规则ID") == null) return;
        line.put("原物料编号", picked.get("原物料编号"));
        line.put("原物料名称", picked.get("原物料名称"));
        line.put("替代规则ID", picked.get("替代规则ID"));
        String note = "替代 " + picked.get("原物料编号") + "；" + text(line.get("明细备注"));
        line.put("明细备注", note.substring(0, Math.min(note.length(), 200)));
    }

    public static String printNote(Map<String,Object> row) {
        String original = text(row.get("原物料编号")), lot = text(row.get("批号"));
        if (!original.isEmpty()) return ("替代 " + original + " " + lot).trim();
        // 整张申请重打时，仅将有效轮次中的实物分项注在需求行，保持请领量和实发总数各计一次。
        if (!(row.get("替代领料记录") instanceof List<?> history) || history.isEmpty()) return lot;
        var totals = new LinkedHashMap<String,Double>();
        for (var x : history) {
            if (x instanceof Map<?,?> part)
                totals.merge(text(part.get("物料编号")),number(part.get("数量")),Double::sum);
        }
        var note = new StringJoiner("、", "替代料 ", "");
        totals.forEach((code, qty) -> note.add(code + " × " + round(qty)));
        return note.toString();
    }

    /** 替代来源只在发料事务中固化，普通面板保存不接受这些内部列。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSources(String outNo, List<Map<String,Object>> parts) {
        for (var row : parts) {
            if (row.get("替代规则ID") == null) continue;
            int count = jdbc.update("""
                    UPDATE dbo.bl_material_out SET 原物料编号=?,原物料名称=?,替代规则ID=?
                    WHERE 单据编号=? AND 行号=? AND 材料编码=? AND ISNULL(asp_cancel,'N')<>'Y'
                    """, row.get("原物料编号"), row.get("原物料名称"), row.get("替代规则ID"), outNo,
                    row.get("行号"), row.get("材料编码"));
            if (count != 1) throw new IllegalStateException("领料单替代来源保存失败 " + outNo + " 第 " + row.get("行号") + " 行");
        }
    }

    private static String text(Object o) { return Objects.toString(o, "").trim(); }
    private static double number(Object o) { return o instanceof Number n ? n.doubleValue() : 0; }
    private static double round(double n) { return Math.round(n * 10000d) / 10000d; }
}
