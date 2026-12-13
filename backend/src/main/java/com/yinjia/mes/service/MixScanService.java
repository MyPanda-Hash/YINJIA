package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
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

    public MixScanService(JdbcTemplate jdbc, MixBomService mixBom) {
        super(jdbc, mixBom);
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
            v.put("损耗量", b.get("损耗量"));
            v.put("备注", b.get("备注"));
            out.add(v);
        }
        return out;
    }

    private static double requiredOf(double standard, double loss, double planQty) {
        return round4(standard * planQty + loss).doubleValue();
    }

    private record BatchPlan(Map<String, Double> required, Map<String, Double> done, Map<String, Double> remain,
                             Map<String, Double> batchNeed, Map<String, String> units,
                             double requiredKg, double doneKg, double remainKg,
                             double maxWeight, double batchKg, int batches) {
    }

    // 只扣已提交实投，旧记录实投为空时才退回原计划量。读数失败不能按零处理。
    static final String DONE_QTY_SQL =
            "SELECT ISNULL(物料编号,N'') AS code,"
            + " SUM(CASE WHEN ISNULL(实际用量,0) > 0 THEN 实际用量 ELSE ISNULL(计划用量,0) END) AS q"
            + " FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ?"
            + "   AND ISNULL(asp_cancel,'N') <> 'Y'"
            + "   AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
            + " GROUP BY 物料编号";

    private BatchPlan batchPlanOf(String woNo, int lineNo, double maxWeight) {
        String wo = trim(woNo);
        Map<String, Double> required = new LinkedHashMap<>();
        Map<String, String> units = new LinkedHashMap<>();
        if (!wo.isEmpty()) {
            Map<String, Object> row = tail(workOrderLines(wo, lineNo));
            if (row != null) {
                double planQty = dbl(row.get("排产数量"));
                for (Map<String, Object> b : bomRowsOf(trim(row.get("产品编码")))) {
                    String code = trim(b.get("物料编号"));
                    if (code.isEmpty() || required.containsKey(code)) continue;
                    required.put(code, requiredOf(dbl(b.get("标准用量")), dbl(b.get("损耗量")), planQty));
                    units.put(code, trim(b.get("单位")));
                }
            }
        }
        Map<String, Double> done = new LinkedHashMap<>();
        if (!wo.isEmpty()) {
            for (Map<String, Object> d : jdbc.queryForList(DONE_QTY_SQL, wo, lineNo, MARK_SAVED)) {
                String code = trim(d.get("code"));
                if (!code.isEmpty()) done.put(code, dbl(d.get("q")));
            }
        }
        return computePlan(required, units, done, maxWeight, nextPot(wo, lineNo) - 1);
    }

    static BatchPlan computePlan(Map<String, Double> required, Map<String, String> units,
                                 Map<String, Double> done, double maxWeight, int batches) {
        Map<String, Double> remain = new LinkedHashMap<>();
        Map<String, Double> need = new LinkedHashMap<>();
        double requiredKg = 0;
        double doneKg = 0;
        double remainKg = 0;
        for (Map.Entry<String, Double> e : required.entrySet()) {
            String code = e.getKey();
            double r = Math.max(round4(e.getValue()).doubleValue() - done.getOrDefault(code, 0d), 0d);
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

    // 只与同工单行的上一锅比较。排序与重量不参与，原料批次组合及提交日必须完全一致。
    private String batchNoFor(String woNo, int lineNo, List<Map<String, Object>> draft, LocalDate today) {
        String sig = batchSignature(draft);
        String lastDoc = first(jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N')<>'Y' AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                        + " ORDER BY id DESC", String.class, woNo, lineNo, MARK_SAVED));
        if (lastDoc != null && !lastDoc.trim().isEmpty()) {
            List<Map<String, Object>> prev = jdbc.queryForList(
                    "SELECT ISNULL(物料编号,N'') AS 物料编号, ISNULL(物料批次,N'') AS 物料批次"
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
            String batch = trim(r.get("物料批次"));
            set.add(code.length() + ":" + code + batch.length() + ":" + batch);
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
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码或输入工单号");
        Map<String, Object> wo = tail(workOrderLines(woNo, lineNo));
        if (wo == null) {
            throw new IllegalArgumentException(lineNo > 0
                    ? "没有找到工单行 " + woNo + " #" + lineNo
                    : "没有找到工单 " + woNo);
        }
        int useLine = intOf(wo.get("工单行号"));
        String product = trim(wo.get("产品编码"));
        double planQty = dbl(wo.get("排产数量"));

        Map<String, Double> actualOf = new LinkedHashMap<>();
        Map<String, String> batchOf = new LinkedHashMap<>();
        Map<String, Long> rowIdOf = new LinkedHashMap<>();
        for (Map<String, Object> d : draftRows(woNo, useLine)) {
            String code = trim(d.get("物料编号"));
            if (code.isEmpty()) continue;
            actualOf.merge(code, dbl(d.get("实际用量")), Double::sum);
            String batch = trim(d.get("物料批次"));
            if (!batch.isEmpty()) batchOf.put(code, batch);
            rowIdOf.put(code, longOf(d.get("行id")));
        }

        BatchPlan plan = batchPlanOf(woNo, useLine, maxWeight);

        List<Map<String, Object>> bom = bomRowsOf(product);
        List<Map<String, Object>> lines = new ArrayList<>();
        java.util.Set<String> used = new java.util.HashSet<>();
        double requiredSum = 0;
        for (Map<String, Object> b : bom) {
            String code = trim(b.get("物料编号"));
            double required = requiredOf(dbl(b.get("标准用量")), dbl(b.get("损耗量")), planQty);
            requiredSum += required;
            used.add(code);
            lines.add(lineRow(code, trim(b.get("物料名称")), trim(b.get("规格型号")), trim(b.get("单位")),
                    required,
                    plan.done().getOrDefault(code, 0d),
                    plan.remain().getOrDefault(code, 0d),
                    plan.batchNeed().getOrDefault(code, 0d),
                    actualOf.getOrDefault(code, 0d),
                    batchOf.get(code),
                    rowIdOf.getOrDefault(code, 0L)));
        }

        for (Map.Entry<String, Double> e : actualOf.entrySet()) {
            if (used.contains(e.getKey())) continue;
            double actual = e.getValue();
            lines.add(lineRow(e.getKey(), e.getKey(), "", "", actual, 0d, 0d, actual, actual,
                    batchOf.get(e.getKey()), rowIdOf.getOrDefault(e.getKey(), 0L)));
        }

        var history = weigh.history(woNo, useLine, "");
        int done = 0;
        int total = 0;
        for (Map<String, Object> l : lines) {
            l.put("称量明细",history.getOrDefault(longOf(l.get("行id")),List.of()));
            if (dbl(l.get("本批应投")) > 0 || dbl(l.get("实投")) > 0) {
                total++;
                if (dbl(l.get("实投")) > 0) done++;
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
        out.put("规格型号", specOf(product));
        out.put("计量单位", uomOf(product));
        out.put("生产线", trim(wo.get("生产线")));
        out.put("排产数量", planQty);
        out.put("批号", trim(wo.get("批号")));
        out.put("上次单号", lastDocNo == null ? "" : lastDocNo);

        out.put("配方版本号", formulaVersionOf(woNo, useLine));
        out.put("开始时间", fmtTs(first(jdbc.queryForList(
                "SELECT MIN(asp_time1) FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                java.sql.Timestamp.class, woNo, useLine, MARK_DRAFT))));

        out.put("转速选项", speedOptions());

        out.put("超额数量", bom.isEmpty() ? "" : trim(bom.get(0).get("超额数量")));
        out.put("应投合计", round4(requiredSum).doubleValue());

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

        v.put("已确认", round4(actual).doubleValue() > 0);
        return v;
    }

    public Map<String, Object> scanMaterial(String orderNo, int lineNo, String code, double maxWeight) {
        String woNo = trim(orderNo);
        String matCode = trim(code);
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码");
        if (matCode.isEmpty()) throw new IllegalArgumentException("请先扫描或输入物料编码");
        Map<String, Object> task = taskOf(woNo, lineNo, maxWeight);
        int useLine = intOf(task.get("工单行号"));
        double planQty = dbl(task.get("排产数量"));
        String product = trim(task.get("产品编码"));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lines = (List<Map<String, Object>>) task.get("明细");
        Map<String, Object> hit = null;
        for (Map<String, Object> l : lines) {
            if (matCode.equals(trim(l.get("物料编号")))) { hit = l; break; }
        }
        if (hit == null) {

            StringBuilder names = new StringBuilder();
            for (Map<String, Object> l : lines) {
                if (names.length() > 0) names.append("、");
                names.append(trim(l.get("物料编号")));
            }
            throw new IllegalArgumentException("该物料不在本工单行的混料物料清单里:" + matCode
                    + (names.length() == 0
                        ? "(该产品在《混料物料清单》里还没有维护用料,请先归档烧结工艺清单/X烧结工艺清单,"
                            + "或到 数据建模 → 物料及价格 → 混料物料清单 维护)"
                        : "(本单应投:" + names + ")"));
        }
        Map<String, Object> out = new LinkedHashMap<>(hit);
        out.put("工单号", woNo);
        out.put("工单行号", useLine);
        out.put("工单行id", task.get("工单行id"));
        out.put("产品编码", product);
        out.put("排产数量", planQty);
        out.put("应投合计", dbl(task.get("应投合计")));

        out.put("本批混料重量", dbl(task.get("本批混料重量")));
        out.put("剩余应投合计", dbl(task.get("剩余应投合计")));
        out.put("已混批次", intOf(task.get("已混批次")));
        double remain = dbl(task.get("剩余应投合计"));
        if (remain <= MIN_BATCH_KG) {
            throw new IllegalStateException("本工单行已经混完了(剩余应投为 0):"
                    + "要再配一锅请先核对《混料物料清单》或已混数量");
        }
        if (dbl(hit.get("本批应投")) <= 0)
            throw new IllegalStateException("此物料本锅无需再投");
        return out;
    }

    private String specOf(String product) {
        List<Map<String, Object>> bom = bomRowsOf(product);
        return bom.isEmpty() ? "" : trim(bom.get(0).get("规格型号"));
    }

    private String uomOf(String product) {
        List<Map<String, Object>> bom = bomRowsOf(product);
        return bom.isEmpty() ? "" : trim(bom.get(0).get("单位"));
    }

    public List<Map<String, Object>> draftRows(String orderNo, int lineNo) {
        String woNo = trim(orderNo);
        if (woNo.isEmpty()) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 序号, 物料编号, 物料名称, 计划用量, 实际用量, 物料批次 FROM dbo.wo_mixing_list"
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
        Map<String, Integer> count = new LinkedHashMap<>();
        for (Map<String, Object> d : draft) {
            count.merge(trim(d.get("物料编号")), 1, Integer::sum);
        }
        for (Map.Entry<String, Integer> e : count.entrySet()) {
            if (e.getValue() > 1) return e.getKey();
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
        String signer = realNameOf(user);
        int n = jdbc.update("UPDATE dbo.wo_mixing_list SET 确认人 = ?, asp_user2 = ?, asp_time2 = ?"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND LTRIM(RTRIM(ISNULL(确认人,N''))) = N''",
                signer, user, factoryNow(), no);
        String cur = first(jdbc.queryForList(
                "SELECT TOP 1 确认人 FROM dbo.wo_mixing_list WHERE 单据编号 = ?", String.class, no));
        if (n == 0 && (cur == null || cur.trim().isEmpty())) {
            throw new IllegalArgumentException("没有找到混料单 " + no + "(或它已作废)");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);

        out.put("确认人", realNameOf(cur));
        out.put("更新行数", n);
        out.put("是否已确认过", n == 0);
        return out;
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

    public Map<String, Object> semiLookup(String code,String batch) {
        return records.semiLookup(code,batch);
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

    public Map<String,Object> scanMaterial(String wo,int line,String code,double max,String batch) {
        var hit = scanMaterial(wo,line,code,max);
        String old = trim(hit.get("物料批次"));
        if (!old.isEmpty() && !trim(batch).isEmpty() && !old.equals(trim(batch)))
            throw new IllegalStateException("本锅已投批次 " + old + "，换批次请先提交本锅，扫错可撤回");
        return hit;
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
        lockLine(wo,line);
        var old = weigh.replay(body,user);
        if (old != null) return old;
        var hit = scanMaterial(wo,line,trim(body.get("物料编号")),dbl(body.get("最大混料重量")),trim(body.get("物料批次")));
        checkPot(body,intOf(hit.get("已混批次")) + 1);
        return weigh.append(body,user,hit);
    }

    /** 尾锅中已经投足的原料保留在进度中供核对，不能要求再称一次。 */
    private void requireAllConfirmed(BatchPlan plan, List<Map<String,Object>> draft) {
        var confirmed = new java.util.HashSet<String>();
        for (var row : draft) {
            String code = trim(row.get("物料编号"));
            if (!plan.required().containsKey(code))
                throw new IllegalStateException("物料清单已变化，请核对已称物料 " + code);
            if (dbl(row.get("实际用量")) > 0) confirmed.add(code);
        }
        var missing = new ArrayList<String>();
        plan.batchNeed().forEach((code,qty) -> {
            if (qty > 0 && !confirmed.contains(code)) missing.add(code);
        });
        if (!missing.isEmpty()) throw new IllegalStateException("以下物料尚未确认投料：" + String.join("、",missing));
    }

    @Transactional
    public Map<String,Object> saveDoc(Map<String,Object> body, String user) {
        String wo = trim(body.get("工单号"));
        int line = intOf(body.get("工单行号"));
        if (wo.isEmpty() || line < 1) throw new IllegalArgumentException("请指定工单行");
        lockLine(wo,line);
        var draft = draftRows(wo,line);
        if (draft.isEmpty()) throw new IllegalStateException("本锅还没有确认过的料");
        String dup = multiBatchMaterial(draft);
        if (!dup.isEmpty()) throw new IllegalStateException("同一物料本锅只能有一个物料批次，请撤回多余行：" + dup);
        var plan = batchPlanOf(wo,line,dbl(body.get("最大混料重量")));
        if (plan.batchKg() <= MIN_BATCH_KG) throw new IllegalStateException("本工单行已没有可混的料");
        int seq = plan.batches()+1;
        checkPot(body,seq);
        requireAllConfirmed(plan,draft);

        var start = parseTs(body.get("开始时间"),"开始时间");
        var end = parseTs(body.get("结束时间"),"结束时间");
        if (start != null && end != null && end.before(start)) throw new IllegalArgumentException("结束时间不能早于开始时间");
        String speed = trim(body.get("转速"));
        String moisture = trim(body.get("物料水分")); // 兼容旧版。新版每锅在成品称重时填写。
        var product = tail(workOrderLines(wo,line));
        var ratios = new LinkedHashMap<String,String>();
        for (var b : bomRowsOf(trim(product.get("产品编码"))))
            ratios.put(trim(b.get("物料编号")),trim(b.get("添加比例")));
        String version = formulaVersionOf(wo,line);
        String job = ensureJob(wo,line,user);
        lock("number");
        var at = factoryNow();
        String no = nextDocNo(at.toLocalDate());
        String batch = batchNoFor(wo,line,draft,at.toLocalDate());
        attachPot(job,no,seq,user,at);
        for (var row : draft) {
            String code = trim(row.get("物料编号"));
            int changed = jdbc.update("UPDATE dbo.wo_mixing_list SET 单据编号=?, 标记='Y', 计划用量=?,"
                    + " asp_user2=?, asp_time2=?, 开始时间=?, 结束时间=?, 转速=?,"
                    + " 物料水分=COALESCE(NULLIF(?,N''),物料水分), 确认人=NULL, 配方版本=?,"
                    + " 配料批次号=?, 混料重量=?, 混料批次=?, 配方比例快照=?, 重量单位=?"
                    + " WHERE id=? AND 标记='N' AND ISNULL(asp_cancel,'N')<>'Y'",
                    no,round4(plan.batchNeed().get(code)),user,at,start,end,speed,moisture,version,
                    batch,plan.batchKg(),seq,ratios.get(code),plan.units().get(code),row.get("行id"));
            if (changed != 1) throw new IllegalStateException("投料明细已变动，请刷新后再提交");
        }

        double remain = batchPlanOf(wo,line,0d).remainKg();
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
