package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 扫码混料。工单行绑定一个混料主单，每次提交只封存当前锅。 */
@Service
public class MixScanService extends MixData {
    private static final String DOC_PREFIX = "PL";
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyMMdd");
    private static final DateTimeFormatter BATCH_DAY_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");

    private static final double MIN_BATCH_KG = 1e-4;

    private final MixWeigh weigh;
    private final MixRecords records;
    private final MaterialSubstituteService substitutes;

    public MixScanService(JdbcTemplate jdbc, MixBomService mixBom) {
        this(jdbc, mixBom, new MaterialSubstituteService(jdbc));
    }

    private final ScaleReadingService scale;

    public MixScanService(JdbcTemplate jdbc, MixBomService mixBom, MaterialSubstituteService substitutes) {
        this(jdbc, mixBom, substitutes, new ScaleReadingService(jdbc));
    }

    @org.springframework.beans.factory.annotation.Autowired
    public MixScanService(JdbcTemplate jdbc, MixBomService mixBom, MaterialSubstituteService substitutes,
                          ScaleReadingService scale) {
        super(jdbc, mixBom);
        this.substitutes = substitutes;
        this.scale = scale;
        this.weigh = new MixWeigh(jdbc,mixBom);
        this.records = new MixRecords(jdbc,mixBom,weigh);
    }

    public List<Map<String, Object>> bomOf(String productCode) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> b : bomRowsOf(productCode)) {
            Map<String, Object> v = new LinkedHashMap<>();

            v.put("子件代码", b.get("物料编号"));
            v.put("子件名称", b.get("物料名称"));
            v.put("规格型号", b.get("规格型号"));
            v.put("子件单位", b.get("单位"));
            v.put("标准用量", b.get("标准用量"));
            v.put("配方比例", b.get("添加比例"));
            v.put("允许误差百分比", b.get("允许误差百分比"));
            v.put("损耗量", b.get("损耗量"));
            v.put("备注", b.get("备注"));
            out.add(v);
        }
        return out;
    }

    private static double requiredOf(double standard, double loss, double planQty) {
        if (loss == 0) return MixBomService.netRequirement(standard, planQty);
        return round4(standard * planQty + loss).doubleValue();
    }

    private record BatchPlan(Map<String, Double> required, Map<String, Double> done, Map<String, Double> remain,
                             Map<String, Double> batchNeed, Map<String, String> units,
                             double requiredKg, double doneKg, double remainKg,
                             double maxWeight, double batchKg, int batches) {
    }

    // 只扣已提交实投，旧记录实投为空时才退回原计划量。读数失败不能按零处理。
    static final String DONE_QTY_SQL =
            "WITH pots AS (SELECT " + ORIGINAL_CODE_SQL + " AS code,实际用量,计划用量,混料批次,"
            + " MAX(混料批次) OVER () AS latest"
            + " FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ?"
            + "   AND ISNULL(asp_cancel,'N') <> 'Y'"
            + "   AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
            + ") SELECT code, SUM(CASE WHEN ISNULL(实际用量,0) > 0 THEN 实际用量 ELSE ISNULL(计划用量,0) END) AS q,"
            + " SUM(CASE WHEN 混料批次=latest THEN 实际用量 ELSE 0 END) AS lastReal,"
            + " SUM(CASE WHEN 混料批次=latest THEN 计划用量 ELSE 0 END) AS lastPlan FROM pots GROUP BY code";

    /** 同次提交前后共用配方和需求基数，只重读已投数量和锅次。 */
    private record Recipe(Map<String,Object> order, MixBomService.Doc doc, double demandBase, BatchPlan plan) {}

    private Recipe recipeOf(String wo, int lineNo, double maxWeight) {
        if (wo.isEmpty()) throw new IllegalArgumentException("请先扫工单码或输入工单号");
        var order = tail(workOrderLines(wo, lineNo));
        if (order == null) throw new IllegalArgumentException(lineNo > 0
                ? "没有找到工单行 " + wo + " #" + lineNo : "没有找到工单 " + wo);
        var doc = mixBom.of(trim(order.get("产品编码")));
        // 扫码按工单产品直接取配方，未展开组装清单。排产数量仍按成品支数返回。
        double base = mixBom.demandBase(longOf(order.get("行id")), doc, dbl(order.get("排产数量")), 1d);
        return new Recipe(order, doc, base, batchPlanOf(wo, intOf(order.get("工单行号")), doc, base, maxWeight));
    }

    private BatchPlan batchPlanOf(String wo, int lineNo, MixBomService.Doc doc, double base, double maxWeight) {
        Map<String, Double> required = new LinkedHashMap<>();
        Map<String, String> units = new LinkedHashMap<>();
        Map<String, Double> tolerances = new LinkedHashMap<>();
        for (var b : doc.lines()) {
            String code = trim(b.get("物料编号"));
            if (code.isEmpty() || required.containsKey(code)) continue;
            required.put(code, requiredOf(dbl(b.get("标准用量")), dbl(b.get("损耗量")), base));
            units.put(code, trim(b.get("单位")));
            tolerances.put(code, dbl(b.get("允许误差百分比")));
        }
        Map<String, Double> done = new LinkedHashMap<>();
        var finished = new java.util.HashSet<String>();
        for (var d : jdbc.queryForList(DONE_QTY_SQL, wo, lineNo, MARK_SAVED)) {
            String code = trim(d.get("code"));
            if (!required.containsKey(code)) continue;
            double actual = dbl(d.get("q"));
            done.put(code, actual);
            // 只有上一锅的计划正好覆盖该料全部余量，且累计实投合格，才免去尾差补锅。
            // 中间锅仍按实投扣减，已投合计永远保留真实重量。
            double last = dbl(d.get("lastPlan"));
            double real = dbl(d.get("lastReal"));
            if (last > 0 && real < last && round4(actual - real + last).equals(round4(required.get(code)))
                    && MixTolerance.of(last, units.get(code), tolerances.get(code)).accepts(real))
                finished.add(code);
        }
        return computePlan(required, units, done, maxWeight, nextPot(wo, lineNo) - 1, finished);
    }

    static BatchPlan computePlan(Map<String, Double> required, Map<String, String> units,
                                 Map<String, Double> done, double maxWeight, int batches) {
        return computePlan(required, units, done, maxWeight, batches, java.util.Set.of());
    }

    private static BatchPlan computePlan(Map<String, Double> required, Map<String, String> units,
                                 Map<String, Double> done, double maxWeight, int batches, java.util.Set<String> finished) {
        Map<String, Double> remain = new LinkedHashMap<>();
        Map<String, Double> need = new LinkedHashMap<>();
        double requiredKg = 0;
        double doneKg = 0;
        double remainKg = 0;
        for (Map.Entry<String, Double> e : required.entrySet()) {
            String code = e.getKey();
            double r = finished.contains(code) ? 0d : Math.max(round4(e.getValue()).doubleValue() - done.getOrDefault(code, 0d), 0d);
            remain.put(code, round4(r).doubleValue());
            requiredKg += kgOf(e.getValue(), units.get(code));
            doneKg += kgOf(done.getOrDefault(code, 0d), units.get(code));
            remainKg += kgOf(r, units.get(code));
        }
        requiredKg = round4(requiredKg).doubleValue();
        doneKg = round4(doneKg).doubleValue();
        remainKg = round4(remainKg).doubleValue();
        double batchKg = remainKg <= MIN_BATCH_KG ? 0d
                : (maxWeight > MIN_BATCH_KG ? Math.min(maxWeight, remainKg) : remainKg);
        if (remainKg > MIN_BATCH_KG) {
            for (Map.Entry<String, Double> e : remain.entrySet()) {
                need.put(e.getKey(), round4(e.getValue() * batchKg / remainKg).doubleValue());
            }
        }
        return new BatchPlan(required, done, remain, need, units, requiredKg, doneKg, remainKg,
                maxWeight, round4(batchKg).doubleValue(), batches);
    }

    // 只与同工单行的上一锅比较。排序与重量不参与，配方原料、实物、批次的对应关系及提交日须一致。
    private String batchNoFor(String woNo, int lineNo, List<Map<String, Object>> draft, LocalDate today) {
        String sig = batchSignature(draft);
        String lastDoc = first(jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N')<>'Y' AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                        + " ORDER BY id DESC", String.class, woNo, lineNo, MARK_SAVED));
        if (lastDoc != null && !lastDoc.trim().isEmpty()) {
            List<Map<String, Object>> prev = jdbc.queryForList(
                    "SELECT 原物料编号, ISNULL(物料编号,N'') AS 物料编号, ISNULL(物料批次,N'') AS 物料批次"
                            + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND 标记 = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", lastDoc.trim(), MARK_SAVED);
            if (sig.equals(batchSignature(prev))) {
                String no = first(jdbc.queryForList(
                        "SELECT TOP 1 配料批次号 FROM dbo.wo_mixing_list WHERE 单据编号 = ?"
                                + " AND 标记='Y' AND ISNULL(asp_cancel,'N')<>'Y'" + MATERIAL + " ORDER BY id",
                        String.class, lastDoc.trim()));
                if (reusableSameDay(no, today)) {
                    log.info("[扫码混料] 物料批次与上一锅一致且是今天的号,沿用配料批次号 {} 工单={} 行={}",
                            no.trim(), woNo, lineNo);
                    return no.trim();
                }
                log.info("[扫码混料] 物料批次与上一锅一致,但上一锅的号 {} 不是今天的(跨天/历史号),取新号 工单={} 行={}",
                        trim(no), woNo, lineNo);
            }
        }
        return nextBatchNo(today);
    }

    private static boolean reusableSameDay(String batchNo, LocalDate today) {
        String v = trim(batchNo);
        if (v.length() < 10) return false; // yyyyMMdd + 至少 2 位流水
        for (int i = 0; i < v.length(); i++) {
            if (!Character.isDigit(v.charAt(i))) return false;
        }
        return v.startsWith(today.format(BATCH_DAY_FMT));
    }

    private static String batchSignature(List<Map<String, Object>> rows) {
        java.util.TreeSet<String> set = new java.util.TreeSet<>();
        for (Map<String, Object> r : rows) {
            String code = trim(r.get("物料编号"));
            if (code.isEmpty()) continue;
            String original = originalOf(r);
            String batch = trim(r.get("物料批次"));
            set.add(original.length() + ":" + original + code.length() + ":" + code + batch.length() + ":" + batch);
        }
        return String.join(";", set);
    }

    private String lastBatchNoOf(String woNo, int lineNo) {
        String wo = trim(woNo);
        if (wo.isEmpty()) return "";
        try {
            String no = first(jdbc.queryForList(
                    "SELECT TOP 1 配料批次号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                            + " AND 标记 = ? AND ISNULL(asp_cancel,'N')<>'Y' AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                            + " ORDER BY id DESC", String.class, wo, lineNo, MARK_SAVED));
            return no == null ? "" : no.trim();
        } catch (Exception e) {
            return "";
        }
    }

    private String nextBatchNo(LocalDate today) {
        String day = today.format(BATCH_DAY_FMT);
        Integer m = jdbc.queryForObject(
                "SELECT MAX(TRY_CAST(SUBSTRING(RTRIM(配料批次号), 9, 10) AS int)) FROM dbo.wo_mixing_list"
                        + " WHERE LEN(RTRIM(配料批次号)) >= 10 AND RTRIM(配料批次号) LIKE ?",
                Integer.class, day + "[0-9]%");
        int max = m == null ? 0 : Math.max(m, 0);
        int seq = max + 1;
        return day + String.format("%02d", seq);
    }

    private String nextDocNo(LocalDate today) {
        String day = today.format(DAY_FMT);
        String prefix = DOC_PREFIX + day;
        Integer max = jdbc.queryForObject(
                "SELECT MAX(TRY_CAST(RIGHT(RTRIM(单据编号), 4) AS int)) FROM dbo.wo_mixing_list"
                        + " WHERE RTRIM(单据编号) LIKE ?", Integer.class, prefix + "[0-9][0-9][0-9][0-9]");
        int seq = (max == null ? 0 : max) + 1;
        if (seq > 9999) throw new IllegalStateException("当天混料记录号已用完");
        return prefix + String.format("%04d", seq);
    }

    public Map<String, Object> taskOf(String orderNo, int lineNo, double maxWeight) {
        String woNo = trim(orderNo);
        var recipe = recipeOf(woNo, lineNo, maxWeight);
        var wo = recipe.order();
        var plan = recipe.plan();
        int useLine = intOf(wo.get("工单行号"));
        String product = trim(wo.get("产品编码"));
        double planQty = dbl(wo.get("排产数量"));

        var draft = new LinkedHashMap<String, Map<String,Object>>();
        for (var d : draftRows(woNo, useLine)) draft.put(originalOf(d), d);
        var bom = recipe.doc().lines();
        var options = substitutes.options(product, plan.required().keySet());
        List<Map<String, Object>> lines = new ArrayList<>();
        for (var b : bom) {
            String code = trim(b.get("物料编号"));
            var row = recipeLine(plan, b, draft.remove(code));
            row.put("可替代料", options.getOrDefault(code, List.of()));
            lines.add(row);
        }

        // 已称后配方被更新的旧行仍可撤回，但不作为新的扫码 / 替代目标。
        for (var d : draft.values()) {
            double actual = dbl(d.get("实际用量"));
            var row = lineRow(originalOf(d), trim(d.get("原物料名称")), "", trim(d.get("重量单位")),
                    actual, 0d, 0d, actual, actual, trim(d.get("物料批次")), longOf(d.get("行id")));
            putActual(row, d);
            row.put("可替代料", List.of());
            lines.add(row);
        }

        var history = weigh.history(woNo, useLine, "");
        int done = 0;
        int total = 0;
        for (Map<String, Object> l : lines) {
            l.put("称量明细",history.getOrDefault(longOf(l.get("行id")),List.of()));
            if (dbl(l.get("本批应投")) > 0 || dbl(l.get("实投")) > 0) {
                total++;
                if (Boolean.TRUE.equals(l.get("已确认"))) done++;
            }
        }

        String lastDocNo = first(jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N')<>'Y' AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                        + " ORDER BY id DESC", String.class, woNo, useLine, MARK_SAVED));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("混料主单号", mainNo(woNo,useLine));
        out.put("工单号", woNo);
        out.put("工单行号", useLine);
        out.put("工单行id", longOf(wo.get("行id")));
        out.put("产品编码", product);
        out.put("产品名称", trim(wo.get("产品名称")));
        out.put("规格型号", bom.isEmpty() ? "" : trim(bom.getFirst().get("规格型号")));
        out.put("计量单位", bom.isEmpty() ? "" : trim(bom.getFirst().get("单位")));
        out.put("生产线", trim(wo.get("生产线")));
        out.put("排产数量", planQty);
        out.put("批号", trim(wo.get("批号")));
        out.put("上次单号", lastDocNo == null ? "" : lastDocNo);

        out.put("配方版本号", trim(recipe.doc().version()));
        out.put("开始时间", fmtTs(first(jdbc.queryForList(
                "SELECT MIN(asp_time1) FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                java.sql.Timestamp.class, woNo, useLine, MARK_DRAFT))));

        out.put("转速选项", speedOptions());

        out.put("超额数量", bom.isEmpty() ? "" : trim(bom.get(0).get("超额数量")));
        out.put("应投合计", plan.requiredKg());

        out.put("最大混料重量", plan.maxWeight());
        out.put("整单应投合计", plan.requiredKg());
        out.put("已投合计", plan.doneKg());
        out.put("剩余应投合计", plan.remainKg());
        out.put("本批混料重量", plan.batchKg());
        out.put("已混批次", plan.batches());

        out.put("上次配料批次号", lastBatchNoOf(woNo, useLine));
        out.put("明细", lines);
        Map<String, Object> prog = new LinkedHashMap<>();
        prog.put("done", done);
        prog.put("total", total);
        prog.put("ok", total > 0 && done == total);
        out.put("进度", prog);
        return out;
    }

    private static void putActual(Map<String,Object> row, Map<String,Object> d) {
        row.put("实投物料编号", trim(d.get("物料编号")));
        row.put("实投物料名称", trim(d.get("物料名称")));
        row.put("替代规则ID", longOf(d.get("替代规则ID")));
    }

    private static MixTolerance tolerance(BatchPlan plan, Map<String,Object> b) {
        String code = trim(b.get("物料编号"));
        return MixTolerance.of(plan.batchNeed().getOrDefault(code, 0d), plan.units().get(code),
                dbl(b.get("允许误差百分比")));
    }

    private Map<String,Object> recipeLine(BatchPlan plan, Map<String,Object> b, Map<String,Object> draft) {
        String code = trim(b.get("物料编号"));
        var d = draft == null ? Map.<String,Object>of() : draft;
        var row = lineRow(code, trim(b.get("物料名称")), trim(b.get("规格型号")), trim(b.get("单位")),
                plan.required().get(code), plan.done().getOrDefault(code, 0d), plan.remain().getOrDefault(code, 0d),
                plan.batchNeed().getOrDefault(code, 0d), dbl(d.get("实际用量")), trim(d.get("物料批次")), longOf(d.get("行id")));
        row.put("配方比例", trim(b.get("添加比例")));
        tolerance(plan, b).putOn(row);
        putActual(row, d);
        return row;
    }

    private Map<String, Object> lineRow(String code, String name, String spec, String uom,
                                        double required, double done, double remain, double need,
                                        double actual, String batch, long rowId) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("行id", rowId);
        v.put("物料编号", code);
        v.put("物料名称", name);
        v.put("规格型号", spec);
        v.put("单位", uom);

        v.put("应投", round4(required).doubleValue());
        v.put("整单应投", round4(required).doubleValue());
        v.put("已投", round4(done).doubleValue());
        v.put("剩余应投", round4(remain).doubleValue());
        v.put("本批应投", round4(need).doubleValue());
        v.put("实投", round4(actual).doubleValue());
        v.put("待投", round4(need - actual).doubleValue());
        v.put("物料批次", batch == null ? "" : batch);

        v.put("已确认", actual > 0 && round4(actual).compareTo(round4(need)) >= 0);
        return v;
    }

    public Map<String, Object> scanMaterial(String orderNo, int lineNo, String code, double maxWeight) {
        return scanMaterial(orderNo, lineNo, code, maxWeight, "", "");
    }

    public Map<String,Object> scanMaterial(String wo, int line, String code, double max, String batch) {
        return scanMaterial(wo, line, code, max, batch, "");
    }

    /** 扫码和每次称量保存共用。只以工单实际产品、在用清单和数据库规则判定，无客户端授权字段。 */
    public Map<String,Object> scanMaterial(String orderNo, int lineNo, String code, double maxWeight,
                                            String batch, String requestedOriginal) {
        String woNo = trim(orderNo);
        String matCode = trim(code);
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码");
        if (matCode.isEmpty()) throw new IllegalArgumentException("请先扫描或输入物料编码");
        var recipe = recipeOf(woNo, lineNo, maxWeight);
        var wo = recipe.order();
        var plan = recipe.plan();
        int useLine = intOf(wo.get("工单行号"));
        String product = trim(wo.get("产品编码"));
        if (recipe.doc().isEmpty()) throw new IllegalArgumentException(
                "该产品在《混料物料清单》里还没有维护用料，请先归档工艺清单或到数据建模 → 物料及价格 → 混料物料清单维护");
        var match = substitutes.resolve(product, plan.required().keySet(), matCode, trim(requestedOriginal));
        String original = trim(match.get("原物料编号"));
        var b = recipe.doc().lines().stream().filter(r -> original.equals(trim(r.get("物料编号"))))
                .findFirst().orElseThrow(() -> new IllegalStateException("配方已变动，请刷新后核对"));
        if (plan.remainKg() <= MIN_BATCH_KG)
            throw new IllegalStateException("本工单行已经混完了(剩余应投为 0):"
                    + "要再配一锅请先核对《混料物料清单》或已混数量");
        if (plan.batchNeed().getOrDefault(original, 0d) <= 0)
            throw new IllegalStateException("此物料本锅无需再投");
        var draft = checkDraft(draftRows(woNo, useLine), match, batch, plan.units().get(original));
        var out = recipeLine(plan, b, draft);
        out.put("原物料编号", original);
        out.put("原物料名称", b.get("物料名称"));
        out.put("替代规则ID", longOf(match.get("规则ID")));
        if (!original.equals(trim(match.get("物料编号")))) {
            out.put("物料编号", match.get("物料编号"));
            out.put("物料名称", match.get("物料名称"));
            out.put("规格型号", match.get("规格型号"));
        }
        out.put("工单号", woNo);
        out.put("工单行号", useLine);
        out.put("工单行id", wo.get("行id"));
        out.put("产品编码", product);
        out.put("排产数量", wo.get("排产数量"));
        out.put("应投合计", plan.requiredKg());
        out.put("本批混料重量", plan.batchKg());
        out.put("剩余应投合计", plan.remainKg());
        out.put("已混批次", plan.batches());
        return out;
    }

    private static void checkSnapshot(Map<String,Object> row, Map<String,Object> match, String unit) {
        if (!originalOf(row).equals(trim(match.get("原物料编号")))
                || longOf(row.get("替代规则ID")) != longOf(match.get("规则ID")))
            throw new IllegalStateException("替代规则已变更，请核对原称量");
        if (!trim(row.get("重量单位")).isEmpty() && !trim(row.get("重量单位")).equals(unit))
            throw new IllegalStateException("物料计量单位已变更，请核对原称量");
    }

    /** 一锅一个配方行只认一种实物。同一实物用于不同配方行时独立计量，批次仍须相同。 */
    static Map<String,Object> checkDraft(List<Map<String,Object>> rows, Map<String,Object> match,
                                          String batch, String unit) {
        String original = trim(match.get("原物料编号"));
        String material = trim(match.get("物料编号"));
        var same = rows.stream().filter(r -> original.equals(originalOf(r))).toList();
        var d = first(same);
        if (d != null) {
            if (!material.equals(trim(d.get("物料编号"))))
                throw new IllegalStateException("本锅 " + original + " 已称 " + d.get("物料编号") + "，换料前请撤回该行全部称量");
            checkSnapshot(d, match, unit);
        }
        String conflict = batchConflict(material, same, batch);
        if (!conflict.isEmpty()) throw new IllegalStateException(conflict + "。换批次请先提交本锅，扫错可撤回");
        String effectiveBatch = trim(batch).isEmpty() && d != null ? trim(d.get("物料批次")) : trim(batch);
        for (var other : rows) {
            if (material.equals(trim(other.get("物料编号"))) && !original.equals(originalOf(other))
                    && !effectiveBatch.equals(trim(other.get("物料批次"))))
                throw new IllegalStateException("同一物料本锅只能有一个物料批次，请核对 " + material);
        }
        return d;
    }

    public List<Map<String, Object>> draftRows(String orderNo, int lineNo) {
        String woNo = trim(orderNo);
        if (woNo.isEmpty()) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 序号, 物料编号, 物料名称, 原物料编号, 原物料名称, 替代规则ID, 重量单位, 计划用量, 实际用量, 物料批次 FROM dbo.wo_mixing_list"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND ISNULL(单据编号,N'')=N'' ORDER BY id", woNo, lineNo, MARK_DRAFT);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", longOf(r.get("id")));
            v.put("物料批次", trim(r.get("物料批次")));
            v.put("序号", trim(r.get("序号")));
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名称", trim(r.get("物料名称")));
            copyOriginal(r, v);
            v.put("重量单位", trim(r.get("重量单位")));
            v.put("计划用量", dbl(r.get("计划用量")));
            v.put("实际用量", dbl(r.get("实际用量")));
            out.add(v);
        }
        return out;
    }

    private List<String> speedOptions() {
        try {
            List<String> out = new ArrayList<>();
            for (String v : jdbc.queryForList(
                    "SELECT DISTINCT TOP 20 转速 FROM dbo.wo_mixing_list"
                            + " WHERE ISNULL(asp_cancel,'N') <> 'Y' AND LTRIM(RTRIM(ISNULL(转速,''))) <> ''"
                            + " ORDER BY 转速 DESC", String.class)) {
                String t = trim(v);
                if (!t.isEmpty()) out.add(t);
            }
            return out;
        } catch (Exception e) {
            log.warn("混料转速候选取数失败(页面退化成纯输入):{}", e.getMessage());
            return List.of();
        }
    }

    static String batchConflict(String materialCode, List<Map<String, Object>> sameMaterial, String newBatch) {
        if (sameMaterial.size() > 1) {
            java.util.TreeSet<String> batches = new java.util.TreeSet<>();
            for (Map<String, Object> r : sameMaterial) {
                String b = trim(r.get("物料批次"));
                batches.add(b.isEmpty() ? "(未带批号)" : b);
            }
            return materialCode + " 在本锅已有多条批次记录(" + String.join(" / ", batches) + ")";
        }
        if (sameMaterial.isEmpty()) return "";
        String old = trim(sameMaterial.get(0).get("物料批次"));
        String now = trim(newBatch);
        if (!old.isEmpty() && !now.isEmpty() && !old.equals(now)) {
            return materialCode + " 已投批次 " + old + ",本次扫到 " + now;
        }
        return "";
    }

    private static String multiBatchMaterial(List<Map<String, Object>> draft) {
        var originals = new java.util.HashSet<String>();
        var batches = new LinkedHashMap<String,String>();
        for (var d : draft) {
            if (!originals.add(originalOf(d))) return originalOf(d);
            String code = trim(d.get("物料编号")), batch = trim(d.get("物料批次"));
            String prev = batches.putIfAbsent(code, batch);
            if (prev != null && !prev.equals(batch)) return code;
        }
        return "";
    }

    private static java.sql.Timestamp parseTs(Object v, String label) {
        String s = trim(v);
        if (s.isEmpty()) return null;
        String t = s.replace('T', ' ').replace('/', '-').trim();
        if (t.length() == 10) t = t + " 00:00:00";
        else if (t.length() == 16) t = t + ":00";
        try {
            return java.sql.Timestamp.valueOf(t);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException(label + "格式不对:" + s + "(应为 yyyy-MM-dd HH:mm)");
        }
    }

    @Transactional
    public Map<String, Object> confirmDoc(String docNo, String user) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供混料单号");
        // 最后一锅签名后工单可能随即结案。网络重试只读原签名，不再执行生产写入。
        String confirmed = potSigner(no);
        if (!confirmed.isEmpty()) return confirmation(no, confirmed, 0);
        SemiReweigh.lockActivePot(jdbc, no);
        // 旧版单秤提交也有成品件。未开始复称或整锅重称撤回后，没有待提交的秤次也不能签名。
        if (jdbc.queryForList("SELECT TOP 1 id FROM dbo.wo_semi_print WHERE 混料单号=?"
                + " AND ISNULL(asp_cancel,'N')<>'Y' AND 重量>0", no).isEmpty()
                || jdbc.queryForObject("SELECT COUNT(*) FROM dbo.wo_semi_weigh WHERE 混料单号=?"
                + " AND asp_cancel='N' AND 半成品件id IS NULL", Integer.class, no) > 0)
            throw new IllegalStateException("本锅仍在复称，请先完成称重提交");
        String signer = realNameOf(user);
        int n = jdbc.update("UPDATE dbo.wo_mixing_list SET 确认人 = ?, asp_user2 = ?, asp_time2 = ?"
                        + " WHERE 单据编号 = ? AND 标记='Y' AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND LTRIM(RTRIM(ISNULL(确认人,N''))) = N''",
                signer, user, factoryNow(), no);
        if (n > 0) ProductionClosure.afterMixConfirmation(jdbc, no, user);
        return confirmation(no, n > 0 ? signer : potSigner(no), n);
    }

    private String potSigner(String no) {
        return trim(jdbc.queryForObject("SELECT MIN(LTRIM(RTRIM(ISNULL(确认人,N'')))) FROM dbo.wo_mixing_list"
                + " WHERE 单据编号=? AND 标记='Y' AND ISNULL(asp_cancel,'N')<>'Y'", String.class, no));
    }

    private Map<String,Object> confirmation(String no, String signer, int changed) {
        if (signer.isEmpty()) throw new IllegalArgumentException("没有找到混料单 " + no + "(或它已作废)");
        return Map.of("单据编号", no, "确认人", realNameOf(signer), "更新行数", changed, "是否已确认过", changed == 0);
    }

    public List<Map<String, Object>> openDocs(String keyword) {
        return records.openDocs(keyword);
    }

    public List<Map<String, Object>> docsOf(String orderNo, int lineNo, String keyword) {
        return records.docsOf(orderNo,lineNo,keyword);
    }

    public Map<String, Object> recordDocs(String keyword,String from,String to,int page,int size) {
        return records.recordDocs(keyword,from,to,page,size);
    }

    public Map<String, Object> docRows(String no) {
        return records.docRows(no);
    }

    public Map<String, Object> semiLookup(String code, String batch, String qr) {
        return records.semiLookup(code, batch, qr);
    }

    public List<Map<String, Object>> unconfirmedDocs(String keyword,int limit) {
        return records.unconfirmedDocs(keyword,limit);
    }

    public int markPrinted(String no) {
        return records.markPrinted(no);
    }

    @Transactional
    public int undoScan(long id, long expected, String user) {
        return weigh.undo(id,expected,user);
    }

    private void checkPot(Map<String,Object> body, int next) {
        if (body.containsKey("本次锅次") && intOf(body.get("本次锅次")) != next)
            throw new IllegalStateException("本锅已变动，请刷新后再操作");
    }

    @Transactional
    public Map<String,Object> saveScan(Map<String,Object> body, String user) {
        String wo = trim(body.get("工单号"));
        int line = intOf(body.get("工单行号"));
        if (wo.isEmpty() || line < 1) throw new IllegalArgumentException("请指定工单行");
        ProductionOrderGuard.requireActive(jdbc, wo, line);
        lockLine(wo,line);
        var old = weigh.replay(body,user);
        if (old != null) return old;
        var hit = scanMaterial(wo,line,trim(body.get("物料编号")),dbl(body.get("最大混料重量")),
                trim(body.get("物料批次")),trim(body.get("原物料编号")));
        checkPot(body,intOf(hit.get("已混批次")) + 1);
        // 请求号重试已在上面处理。新请求还要校验扫码时的单位和累计量，避免多台设备重复记入同一秤。
        if (body.containsKey("单位") && !trim(hit.get("单位")).equals(trim(body.get("单位"))))
            throw new IllegalStateException("物料计量单位已变更，请刷新核对后再称");
        if (body.containsKey("前次实投") && !round4(hit.get("实投")).equals(round4(body.get("前次实投"))))
            throw new IllegalStateException("累计实投已变动，请刷新核对本锅称量明细");
        scale.claim(body,user,round4(body.get("实际用量")),trim(hit.get("单位")));
        return weigh.append(body,user,hit);
    }

    /** 尾锅中已经投足的原料保留在进度中供核对，不能要求再称一次。 */
    private void requireAllConfirmed(Recipe recipe, List<Map<String,Object>> draft) {
        var plan = recipe.plan();
        String product = trim(recipe.order().get("产品编码"));
        var confirmed = new java.util.HashSet<String>();
        var limits = new LinkedHashMap<String,MixTolerance>();
        for (var line : recipe.doc().lines())
            limits.put(trim(line.get("物料编号")), tolerance(plan, line));
        var outside = new ArrayList<String>();
        for (var row : draft) {
            String code = originalOf(row);
            if (!plan.required().containsKey(code))
                throw new IllegalStateException("物料清单已变化，请核对已称物料 " + code);
            var match = substitutes.resolve(product, plan.required().keySet(), trim(row.get("物料编号")), code);
            checkSnapshot(row, match, plan.units().get(code));
            if (dbl(row.get("实际用量")) > 0) confirmed.add(code);
            if (!limits.get(code).accepts(row.get("实际用量"))) outside.add(code);
        }
        var missing = new ArrayList<String>();
        plan.batchNeed().forEach((code,qty) -> {
            if (qty > 0 && !confirmed.contains(code)) missing.add(code);
        });
        if (!missing.isEmpty()) throw new IllegalStateException("以下物料尚未确认投料：" + String.join("、",missing));
        // 只校验各原料的累计实投，旧客户端的「已确认偏差」不能绕过上下限。
        if (!outside.isEmpty())
            throw new IllegalStateException("累计实投超出允许范围，请补称或撤回上一秤：" + String.join("、",outside));
    }

    @Transactional
    public Map<String,Object> saveDoc(Map<String,Object> body, String user) {
        String wo = trim(body.get("工单号"));
        int line = intOf(body.get("工单行号"));
        if (wo.isEmpty() || line < 1) throw new IllegalArgumentException("请指定工单行");
        ProductionOrderGuard.requireActive(jdbc, wo, line);
        lockLine(wo,line);
        var draft = draftRows(wo,line);
        if (draft.isEmpty()) throw new IllegalStateException("本锅还没有确认过的料");
        String dup = multiBatchMaterial(draft);
        if (!dup.isEmpty()) throw new IllegalStateException("同一物料本锅只能有一个物料批次，请撤回多余行：" + dup);
        var recipe = recipeOf(wo,line,dbl(body.get("最大混料重量")));
        var plan = recipe.plan();
        if (plan.batchKg() <= MIN_BATCH_KG) throw new IllegalStateException("本工单行已没有可混的料");
        int seq = plan.batches()+1;
        checkPot(body,seq);
        requireAllConfirmed(recipe,draft);

        var start = parseTs(body.get("开始时间"),"开始时间");
        var end = parseTs(body.get("结束时间"),"结束时间");
        if (start != null && end != null && end.before(start)) throw new IllegalArgumentException("结束时间不能早于开始时间");
        String speed = trim(body.get("转速"));
        String moisture = trim(body.get("物料水分")); // 兼容旧版。新版每锅在成品称重时填写。
        var ratios = new LinkedHashMap<String,String>();
        for (var b : recipe.doc().lines())
            ratios.put(trim(b.get("物料编号")),trim(b.get("添加比例")));
        String version = trim(recipe.doc().version());
        String job = ensureJob(wo,line,user);
        lock("number");
        var at = factoryNow();
        String no = nextDocNo(at.toLocalDate());
        String batch = batchNoFor(wo,line,draft,at.toLocalDate());
        attachPot(job,no,seq,user,at);
        for (var row : draft) {
            String code = originalOf(row);
            int changed = jdbc.update("UPDATE dbo.wo_mixing_list SET 单据编号=?, 标记='Y', 计划用量=?,"
                    + " asp_user2=?, asp_time2=?, 开始时间=?, 结束时间=?, 转速=?,"
                    + " 物料水分=COALESCE(NULLIF(?,N''),物料水分), 确认人=NULL, 配方版本=?,"
                    + " 配料批次号=?, 混料重量=?, 混料批次=?, 配方比例快照=?, 重量单位=?"
                    + " WHERE id=? AND 标记='N' AND ISNULL(asp_cancel,'N')<>'Y'",
                    no,round4(plan.batchNeed().get(code)),user,at,start,end,speed,moisture,version,
                    batch,plan.batchKg(),seq,ratios.get(code),plan.units().get(code),row.get("行id"));
            if (changed != 1) throw new IllegalStateException("投料明细已变动，请刷新后再提交");
        }

        double remain = batchPlanOf(wo, line, recipe.doc(), recipe.demandBase(), 0d).remainKg();
        Map<String,Object> out = new LinkedHashMap<>();
        out.put("混料主单号",job);
        out.put("单据编号",no);
        out.put("工单号",wo);
        out.put("工单行号",line);
        out.put("行数",draft.size());
        out.put("配料批次号",batch);
        out.put("混料重量",plan.batchKg());
        out.put("混料批次",seq);
        out.put("最大混料重量",plan.maxWeight());
        out.put("已混批次",seq);
        out.put("剩余应投合计",remain);
        out.put("是否混完",remain<=MIN_BATCH_KG);
        var sheet = docRows(no);
        out.put("实际用量合计",sheet.get("实际用量合计"));
        out.put("明细",sheet.get("明细"));
        return out;
    }
}
