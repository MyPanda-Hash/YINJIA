package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 按锅查询和出纸，PL 记录号用于称重、签名和补打。 */
final class MixRecords extends MixData {
    private final MixWeigh weigh;

    MixRecords(JdbcTemplate jdbc, MixBomService mixBom, MixWeigh weigh) {
        super(jdbc, mixBom);
        this.weigh = weigh;
    }

    public List<Map<String, Object>> openDocs(String keyword) {
        String kw = trim(keyword);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 200 l.工单号, l.工单行号, COUNT(*) AS 已确认项数,"
                        + sumKgSql("l","计划用量") + " AS 应投合计, " + sumKgSql("l","实际用量") + " AS 实投合计,"
                        + " MIN(l.asp_time1) AS 开始时间, MAX(ISNULL(l.asp_time2,l.asp_time1)) AS 更新时间,"
                        + " MAX(l.asp_user1) AS 操作人, MAX(l.工单行id) AS 工单行id"
                        + ", MAX(j.混料主单号) AS 混料主单号 FROM dbo.wo_mixing_list l" + JOB_JOIN
                        + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号"
                        + " WHERE l.标记 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND (l.单据编号 IS NULL OR LTRIM(RTRIM(l.单据编号)) = '')");
        List<Object> args = new ArrayList<>();
        args.add(MARK_DRAFT);
        if (!kw.isEmpty()) {
            sql.append(" AND (l.工单号 LIKE ? OR j.混料主单号 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ? OR l.物料编号 LIKE ? OR l.原物料编号 LIKE ?)");
            String like = "%" + kw + "%";
            for (int i = 0; i < 6; i++) args.add(like);
        }
        sql.append(" GROUP BY l.工单号, l.工单行号 ORDER BY MAX(ISNULL(l.asp_time2,l.asp_time1)) DESC");
        List<Map<String, Object>> groups = jdbc.queryForList(sql.toString(), args.toArray());

        List<String> makers = new ArrayList<>();
        for (Map<String, Object> g : groups) makers.add(trim(g.get("操作人")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> g : groups) {
            String woNo = trim(g.get("工单号"));
            int woLine = intOf(g.get("工单行号"));
            Map<String, Object> wo = tail(workOrderLines(woNo, woLine));
            String product = wo == null ? "" : trim(wo.get("产品编码"));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("工单号", woNo);
            v.put("工单行号", woLine);
            v.put("工单行id", wo == null ? longOf(g.get("工单行id")) : longOf(wo.get("行id")));
            v.put("产品编码", product);
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            v.put("排产数量", wo == null ? 0d : dbl(wo.get("排产数量")));
            v.put("已确认项数", intOf(g.get("已确认项数")));

            v.put("明细数", bomRowsOf(product).size());
            v.put("应投合计", dbl(g.get("应投合计")));
            v.put("实投合计", dbl(g.get("实投合计")));
            v.put("开始时间", trim(g.get("开始时间")));
            v.put("更新时间", trim(g.get("更新时间")));
            v.put("操作人", nameOf(names, trim(g.get("操作人"))));

            v.put("单据编号", "");
            v.put("混料主单号", trim(g.get("混料主单号")));
            out.add(v);
        }
        return out;
    }

    public List<Map<String, Object>> docsOf(String orderNo, int lineNo, String keyword) {
        String woNo = trim(orderNo);
        String kw = trim(keyword);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 200 l.单据编号, MIN(COALESCE(pot.asp_time1,l.asp_time1)) AS 保存时间, COUNT(*) AS 行数,"
                        + sumKgSql("l","实际用量") + " AS 实际用量合计, " + sumKgSql("l","计划用量") + " AS 计划用量合计,"
                        + " MAX(ISNULL(l.asp_print,0)) AS 打印次数, MAX(l.asp_user1) AS 操作人,"
                        + " MIN(l.工单行号) AS 工单行号, MIN(l.工单号) AS 工单号"
                        + batchAggCols("l")
                        + ", MAX(j.混料主单号) AS 混料主单号 FROM dbo.wo_mixing_list l" + POT_JOIN
                        + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号"
                        + " WHERE l.标记 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND (NULLIF(LTRIM(RTRIM(l.物料编号)),N'') IS NOT NULL OR NULLIF(LTRIM(RTRIM(l.物料名称)),N'') IS NOT NULL) AND l.单据编号 IS NOT NULL AND LTRIM(RTRIM(l.单据编号)) <> ''");
        List<Object> args = new ArrayList<>();
        args.add(MARK_SAVED);
        if (!woNo.isEmpty()) {
            sql.append(" AND l.工单号 = ?");
            args.add(woNo);
        }
        if (lineNo > 0) {
            sql.append(" AND l.工单行号 = ?");
            args.add(lineNo);
        }
        if (!kw.isEmpty()) {
            sql.append(" AND (l.配料批次号 LIKE ? OR l.单据编号 LIKE ? OR l.工单号 LIKE ? OR j.混料主单号 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append(" GROUP BY l.单据编号 ORDER BY MIN(COALESCE(pot.asp_time1,l.asp_time1)) DESC, l.单据编号 DESC");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());

        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("操作人")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String rowWo = trim(r.get("工单号"));
            int rowLine = intOf(r.get("工单行号"));
            Map<String, Object> wo = rowWo.isEmpty() ? null : tail(workOrderLines(rowWo, rowLine));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", trim(r.get("单据编号")));
            v.put("混料主单号", trim(r.get("混料主单号")));

            String batchNo = trim(r.get("配料批次号"));
            v.put("配料批次号", batchNo.isEmpty() ? trim(r.get("单据编号")) : batchNo);
            v.put("混料重量", dbl(r.get("混料重量")));
            v.put("混料批次", intOf(r.get("混料批次")));

            v.put("保存时间", fmtTs(r.get("保存时间")));
            v.put("行数", intOf(r.get("行数")));
            v.put("实际用量合计", dbl(r.get("实际用量合计")));
            v.put("计划用量合计", dbl(r.get("计划用量合计")));
            v.put("打印次数", intOf(r.get("打印次数")));
            v.put("操作人", nameOf(names, trim(r.get("操作人"))));
            v.put("工单号", rowWo);
            v.put("工单行号", rowLine);
            v.put("产品编码", wo == null ? "" : trim(wo.get("产品编码")));
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            out.add(v);
        }
        return out;
    }

    private static final String RECORD_GKEY =
            "CASE WHEN l.单据编号 IS NULL OR LTRIM(RTRIM(l.单据编号)) = ''"
            + " THEN N'D|' + ISNULL(l.工单号, N'') + N'#' + CONVERT(nvarchar(20), ISNULL(l.工单行号, 0))"
            + " ELSE N'N|' + LTRIM(RTRIM(l.单据编号)) END";

    public Map<String, Object> recordDocs(String keyword, String dateFrom, String dateTo,
                                          int pageNo, int pageSize) {
        String kw = trim(keyword);
        int size = Math.min(Math.max(pageSize, 1), 200);
        int page = Math.max(pageNo, 1);

        StringBuilder where = new StringBuilder(" WHERE ISNULL(l.asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        where.append(" AND l.标记 = ? AND NULLIF(RTRIM(l.单据编号),N'') IS NOT NULL");
        args.add(MARK_SAVED);
        if (!kw.isEmpty()) {
            String like = "%" + kw + "%";
            where.append(" AND (j.混料主单号 LIKE ? OR l.配料批次号 LIKE ? OR l.单据编号 LIKE ? OR l.工单号 LIKE ? OR l.物料编号 LIKE ? OR l.物料名称 LIKE ?"
                    + " OR l.原物料编号 LIKE ? OR l.原物料名称 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ?)");
            for (int i = 0; i < 10; i++) args.add(like);
        }
        String from = trim(dateFrom);
        if (!from.isEmpty()) {
            where.append(" AND COALESCE(pot.asp_time1,l.asp_time1) >= ?");
            args.add(from);
        }
        String to = trim(dateTo);
        if (!to.isEmpty()) {

            where.append(" AND COALESCE(pot.asp_time1,l.asp_time1) < DATEADD(day, 1, CAST(? AS date))");
            args.add(to);
        }
        String fromSql = " FROM dbo.wo_mixing_list l" + POT_JOIN
                + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号";

        Integer total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM (SELECT " + RECORD_GKEY + " AS gkey" + fromSql + where
                        + " GROUP BY " + RECORD_GKEY + ") g", Integer.class, args.toArray());
        int totalSize = total == null ? 0 : total;

        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add((page - 1) * size);
        pageArgs.add(size);
        List<Map<String, Object>> groups = jdbc.queryForList(
                "SELECT " + RECORD_GKEY + " AS gkey, MAX(COALESCE(pot.asp_time1,l.asp_time1)) AS t" + fromSql + where
                        + " GROUP BY " + RECORD_GKEY
                        + " ORDER BY MAX(COALESCE(pot.asp_time1,l.asp_time1)) DESC, " + RECORD_GKEY + " DESC"
                        + " OFFSET ? ROWS FETCH NEXT ? ROWS ONLY", pageArgs.toArray());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("totalSize", totalSize);
        if (groups.isEmpty()) {
            out.put("list", List.of());
            return out;
        }
        List<String> keys = new ArrayList<>();
        for (Map<String, Object> g : groups) keys.add(trim(g.get("gkey")));

        String in = String.join(",", java.util.Collections.nCopies(keys.size(), "?"));
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT " + RECORD_GKEY + " AS gkey, l.id, j.混料主单号,l.重量单位, ISNULL(l.单据编号,N'') AS 单据编号,"
                        + " ISNULL(l.工单号,N'') AS 工单号, ISNULL(l.工单行号,0) AS 工单行号,"
                        + " ISNULL(l.序号,N'') AS 序号, ISNULL(l.物料编号,N'') AS 物料编号,"
                        + " ISNULL(l.物料名称,N'') AS 物料名称, ISNULL(l.物料批次,N'') AS 物料批次,"
                        + " l.原物料编号,l.原物料名称,l.替代规则ID,"
                        + " ISNULL(l.计划用量,0) AS 计划用量, ISNULL(l.实际用量,0) AS 实际用量,"
                        + " ISNULL(l.标记,N'') AS 标记, ISNULL(l.asp_user1,N'') AS 创建人,"
                        + " COALESCE(pot.asp_time1,l.asp_time1) AS asp_time1, l.asp_time2, ISNULL(l.asp_print,0) AS 打印次数"
                        + batchSelectCols("l")
                        + " FROM dbo.wo_mixing_list l" + POT_JOIN
                        + " WHERE ISNULL(l.asp_cancel,'N') <> 'Y' AND " + RECORD_GKEY + " IN (" + in + ")"
                        + " ORDER BY TRY_CAST(l.序号 AS int), l.id", keys.toArray());

        Map<String, Map<String, Object>> invIndex = invIndexOf(rows);

        Map<String, Map<String, Object>> woIndex = woIndexOf(rows);

        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("创建人")));
        Map<String, String> namesIndex = realNamesOf(makers);

        Map<String, List<Map<String, Object>>> byKey = new LinkedHashMap<>();
        for (String k : keys) byKey.put(k, new ArrayList<>());
        for (Map<String, Object> r : rows) {
            List<Map<String, Object>> bucket = byKey.get(trim(r.get("gkey")));
            if (bucket != null) bucket.add(r);
        }

        List<Map<String, Object>> list = new ArrayList<>();
        for (String key : keys) {
            List<Map<String, Object>> bucket = byKey.get(key);
            if (bucket == null || bucket.isEmpty()) continue;
            list.add(recordDocOf(key, bucket, invIndex, woIndex, namesIndex));
        }
        out.put("list", list);
        return out;
    }

    private Map<String, Object> recordDocOf(String key, List<Map<String, Object>> bucket,
                                            Map<String, Map<String, Object>> invIndex,
                                            Map<String, Map<String, Object>> woIndex,
                                            Map<String, String> namesIndex) {

        List<Map<String, Object>> materials = new ArrayList<>();
        for (Map<String, Object> r : bucket) {
            if (!trim(r.get("物料编号")).isEmpty() || !trim(r.get("物料名称")).isEmpty()) materials.add(r);
        }
        Map<String, Object> head = materials.isEmpty() ? bucket.get(0) : materials.get(0);
        String docNo = trim(head.get("单据编号"));
        String woNo = trim(head.get("工单号"));
        int woLine = intOf(head.get("工单行号"));
        Map<String, Object> wo = woIndex.getOrDefault(woNo + "#" + woLine, Map.of());

        double planSum = 0;
        double realSum = 0;
        for (Map<String, Object> r : materials) {
            planSum += kgOf(dbl(r.get("计划用量")), trim(r.get("重量单位")));
            realSum += kgOf(dbl(r.get("实际用量")), trim(r.get("重量单位")));
        }

        List<Map<String, Object>> lines = new ArrayList<>();
        int seq = 0;
        for (Map<String, Object> r : materials) {
            seq += 1;
            Map<String, Object> inv = invIndex.getOrDefault(trim(r.get("物料编号")), Map.of());
            Map<String, Object> v = new LinkedHashMap<>();

            int no = intOf(r.get("序号"));
            v.put("行号", no > 0 ? String.valueOf(no) : String.valueOf(seq));
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名称", trim(r.get("物料名称")));
            copyOriginal(r, v);
            v.put("规格型号", trim(inv.get("规格型号")));
            v.put("单位", trim(r.get("重量单位")).isEmpty() ? trim(inv.get("计量单位")) : trim(r.get("重量单位")));
            v.put("应投数量", round4(r.get("计划用量")).doubleValue());
            v.put("投料数量", round4(r.get("实际用量")).doubleValue());
            v.put("物料批次", trim(r.get("物料批次")));
            lines.add(v);
        }

        java.sql.Timestamp created = timestampOf(head.get("asp_time1"));
        java.sql.Timestamp saved = timestampOf(head.get("asp_time2"));
        boolean isSaved = MARK_SAVED.equals(trim(head.get("标记"))) || !docNo.isEmpty();

        Map<String, Object> v = new LinkedHashMap<>();
        v.put("单据编号", docNo);
        v.put("分组键", key);
        v.put("混料主单号",trim(head.get("混料主单号")));

        String batchNo = trim(head.get("配料批次号"));
        v.put("配料批次号", batchNo.isEmpty() ? docNo : batchNo);
        v.put("混料重量", round4(head.get("混料重量")).doubleValue());
        v.put("混料批次", intOf(head.get("混料批次")));

        v.put("单据状态", isSaved ? "已保存" : "未保存");
        v.put("单据日期", created == null ? "" : created.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd")));
        v.put("创建时间", created == null ? "" : created.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")));
        v.put("保存时间", saved == null ? "" : saved.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")));
        v.put("工单号", woNo);
        v.put("工单行号", woLine);
        v.put("产品编码", trim(wo.get("dm")));
        v.put("产品名称", trim(wo.get("mc")));
        v.put("生产线", trim(wo.get("scx")));
        v.put("操作人", nameOf(namesIndex, trim(head.get("创建人"))));
        v.put("打印次数", intOf(head.get("打印次数")));
        v.put("行数", lines.size());
        v.put("应投合计", round4(planSum).doubleValue());
        v.put("投料合计", round4(realSum).doubleValue());
        v.put("明细", lines);
        return v;
    }

    private Map<String, Map<String, Object>> invIndexOf(List<Map<String, Object>> rows) {
        java.util.Set<String> codes = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String c = trim(r.get("物料编号"));
            if (!c.isEmpty()) codes.add(c);
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (codes.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(codes.size(), "?"));
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(存货编码,N'') AS code, ISNULL(规格型号,N'') AS spec,"
                        + " ISNULL(计量单位,N'') AS unit FROM dbo.bs_inv"
                        + " WHERE 存货编码 IN (" + in + ") AND ISNULL(asp_cancel,'N') <> 'Y'",
                codes.toArray())) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("规格型号", trim(r.get("spec")));
            v.put("计量单位", trim(r.get("unit")));
            out.putIfAbsent(trim(r.get("code")), v);
        }
        return out;
    }

    private Map<String, Map<String, Object>> woIndexOf(List<Map<String, Object>> rows) {
        java.util.Set<String> nos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String no = trim(r.get("工单号"));
            if (!no.isEmpty()) nos.add(no);
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (nos.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(nos.size(), "?"));
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(pl_no,N'') AS pl_no, ISNULL(pl_xc,0) AS pl_xc, ISNULL(dm,N'') AS dm,"
                        + " ISNULL(mc,N'') AS mc, ISNULL(scx,N'') AS scx FROM dbo.plang"
                        + " WHERE pl_no IN (" + in + ") AND ISNULL(asp_cancel,'N') <> 'Y'",
                nos.toArray())) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("dm", trim(r.get("dm")));
            v.put("mc", trim(r.get("mc")));
            v.put("scx", trim(r.get("scx")));
            out.put(trim(r.get("pl_no")) + "#" + intOf(r.get("pl_xc")), v);
        }
        return out;
    }

    public Map<String, Object> docRows(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供混料单号");


        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT TOP 1 工单号, 工单行号, asp_user1, asp_time1, ISNULL(asp_print,0) AS 打印次数,"
                        + " 配方版本, ISNULL(物料批次,'') AS 物料批次"
                        + ", 开始时间, 结束时间, 转速, 物料水分, 确认人"
                        + batchSelectCols("")
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND 标记='Y' AND ISNULL(asp_cancel,'N') <> 'Y'" + MATERIAL
                        + " ORDER BY id", no);
        if (heads.isEmpty()) throw new IllegalArgumentException("没有找到混料单 " + no);
        Map<String, Object> h = heads.get(0);
        String woNo = trim(h.get("工单号"));
        int woLine = intOf(h.get("工单行号"));

        Map<String, Object> wo = null;
        if (!woNo.isEmpty()) {
            List<Map<String, Object>> woRows = jdbc.queryForList(
                    "SELECT TOP 1 scx, dm, mc FROM dbo.plang WHERE pl_no = ? AND pl_xc = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", woNo, woLine);
            if (woRows.isEmpty()) {
                woRows = jdbc.queryForList(
                        "SELECT TOP 1 scx, dm, mc FROM dbo.plang WHERE pl_no = ?"
                                + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY pl_xc", woNo);
            }
            if (!woRows.isEmpty()) wo = woRows.get(0);
        }

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 配方比例快照,重量单位,序号, 物料编号, 物料名称, 计划用量, 实际用量, ISNULL(物料批次,'') AS 物料批次"
                        + ",原物料编号,原物料名称,替代规则ID"
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND 标记='Y' AND ISNULL(asp_cancel,'N') <> 'Y'" + MATERIAL
                        + " ORDER BY TRY_CAST(序号 AS int), id", no);

        var history = weigh.history(woNo, woLine, no);
        double planSum = 0;
        double realSum = 0;
        for (Map<String, Object> r : rows) {
            planSum += kgOf(dbl(r.get("计划用量")),trim(r.get("重量单位")));
            realSum += kgOf(dbl(r.get("实际用量")),trim(r.get("重量单位")));
        }

        // 已提交的实物可能从未列在配方里，也可能已停用替代规则。回显只查实物规格，不重算历史配方。
        var inventory = invIndexOf(rows);

        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            double plan = dbl(r.get("计划用量"));
            double real = dbl(r.get("实际用量"));
            var inv = inventory.getOrDefault(trim(r.get("物料编号")), Map.of());
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名", trim(r.get("物料名称")).isEmpty() ? trim(r.get("物料编号")) : trim(r.get("物料名称")));
            copyOriginal(r, v);

            String unit = trim(r.get("重量单位"));
            String recipe = trim(r.get("配方比例快照"));
            String planned = planSum > 0 ? pct(kgOf(plan,unit) / planSum) : "";
            v.put("配方比例",recipe);
            v.put("本锅应投比例",planned);
            v.put("实际投料比例",realSum > 0 ? pct(kgOf(real,unit) / realSum) : "");
            // 旧接口保留原有含义。新版纸面用快照，历史缺失时明确留空。
            v.put("添加比例",planned);
            v.put("称量明细",history.getOrDefault(longOf(r.get("id")),List.of()));
            v.put("应投重量", num(plan));
            v.put("实投重量", num(real));
            v.put("物料批次", trim(r.get("物料批次")));
            v.put("规格型号", trim(inv.get("规格型号")));
            v.put("单位", !unit.isEmpty() ? unit : trim(inv.get("计量单位")));

            v.put("材料名称", v.get("物料名"));
            v.put("请领数量", plan);
            v.put("实发数量", real);
            v.put("备注", trim(r.get("物料批次")));
            v.put("序号", trim(r.get("序号")));
            lines.add(v);
        }

        List<Map<String, Object>> times = jdbc.queryForList(
                "SELECT MIN(asp_time1) AS 开始时间, MAX(ISNULL(asp_time2, asp_time1)) AS 结束时间"
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ?", no);
        Object rawStart = times.isEmpty() ? null : times.get(0).get("开始时间");

        Object colStart = h.get("开始时间");
        Object colEnd = h.get("结束时间");
        String startAt = fmtTs(colStart != null ? colStart : rawStart);
        String endAt = fmtTs(colEnd != null ? colEnd : (times.isEmpty() ? null : times.get(0).get("结束时间")));

        String formulaVer = trim(h.get("配方版本"));
        if (formulaVer.isEmpty()) formulaVer = formulaVersionOf(woNo, woLine);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", PagePanelRegistry.MIX_SCAN);
        out.put("单据编号", no);

        out.put("标题", "成型配料记录");
        out.put("文件编码", "YJ-QR-147");
        String job = mainNo(woNo,woLine);
        var pots = jdbc.queryForList("SELECT d.混料记录号,d.锅次,d.asp_time1 AS 提交时间 FROM dbo.wo_mix_job_detail d"
                + " JOIN dbo.wo_mix_job_head j ON j.id=d.主单id WHERE j.混料主单号=? AND d.asp_cancel='N'"
                + " AND EXISTS(SELECT 1 FROM dbo.wo_mixing_list l WHERE l.单据编号=d.混料记录号"
                + " AND l.标记='Y' AND ISNULL(l.asp_cancel,'N')<>'Y') ORDER BY d.锅次", job);
        var pot = pots.stream().filter(p -> no.equals(trim(p.get("混料记录号")))).findFirst().orElse(null);
        int seq = intOf(pot == null ? h.get("混料批次") : pot.get("锅次"));
        String submitted = pot == null ? "" : fmtTs(pot.get("提交时间"));
        out.put("混料主单号",job);
        out.put("同单锅次",pots);
        out.put("序号",seq);
        out.put("工单号", woNo);
        out.put("工单行号", woLine);
        out.put("车间", wo == null ? "" : trim(wo.get("scx")));
        out.put("产品编号", wo == null ? "" : trim(wo.get("dm")));
        out.put("产品名称", wo == null ? "" : trim(wo.get("mc")));
        out.put("配方版本号", formulaVer);
        out.put("开始时间", startAt);
        out.put("结束时间", endAt);
        out.put("转速", trim(h.get("转速")));

        String batchNo = trim(h.get("配料批次号"));
        out.put("配料批次号", batchNo.isEmpty() ? no : batchNo);
        out.put("混料重量", round4(h.get("混料重量")).doubleValue());
        out.put("混料批次", seq);
        out.put("物料水分", trim(h.get("物料水分")));

        out.put("配料人", realNameOf(trim(h.get("asp_user1"))));
        out.put("确认人", realNameOf(trim(h.get("确认人"))));

        out.put("单据日期", submitted.isEmpty() ? startAt : submitted);

        out.put("保存时间", !submitted.isEmpty() ? submitted : fmtTs(times.isEmpty() ? null : times.get(0).get("结束时间")));
        out.put("部门", trim(h.get("asp_user1")));
        out.put("创建人", realNameOf(trim(h.get("asp_user1"))));
        out.put("打印次数", intOf(h.get("打印次数")));
        out.put("计划用量合计", num(planSum));
        out.put("实际用量合计", num(realSum));
        out.put("明细", lines);
        return out;
    }

    private static String pct(double v) {
        return BigDecimal.valueOf(v * 100).setScale(2, RoundingMode.HALF_UP).toPlainString() + "%";
    }

    private static String num(double v) {
        return BigDecimal.valueOf(v).setScale(4, RoundingMode.HALF_UP)
                .stripTrailingZeros().toPlainString();
    }

    public int markPrinted(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) return 0;
        try {
            jdbc.update("UPDATE dbo.wo_mixing_list SET asp_print = ISNULL(asp_print,0) + 1 WHERE 单据编号 = ?", no);
            Integer n = jdbc.queryForObject(
                    "SELECT MAX(ISNULL(asp_print,0)) FROM dbo.wo_mixing_list WHERE 单据编号 = ?", Integer.class, no);
            return n == null ? 0 : n;
        } catch (Exception e) {
            log.warn("混料单打印次数累加失败(不影响出纸):{}", e.getMessage());
            return 0;
        }
    }

    public List<Map<String, Object>> unconfirmedDocs(String keyword, int limit) {
        int top = Math.min(Math.max(limit, 1), 300);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP " + top + " m.单据编号 AS no, MIN(m.工单号) AS wo, MIN(m.工单行号) AS wl,"
                        + " MAX(j.混料主单号) AS job,MAX(m.配料批次号) AS batch,MAX(d.锅次) AS pot,"
                        + " MIN(COALESCE(d.asp_time1,m.asp_time2)) AS savedAt, MAX(m.asp_user1) AS maker, COUNT(*) AS lineCount,"
                        + sumKgSql("m","实际用量") + " AS realSum,"
                        + " (SELECT COUNT(*) FROM dbo.wo_semi_weigh w WHERE w.混料单号=m.单据编号 AND w.asp_cancel='N') AS weighCount,"
                        + " (SELECT SUM(w.重量) FROM dbo.wo_semi_weigh w WHERE w.混料单号=m.单据编号 AND w.asp_cancel='N') AS weighTotal,"
                        + " (SELECT COUNT(*) FROM dbo.wo_semi_print s WHERE s.混料单号 = m.单据编号"
                        + "     AND ISNULL(s.asp_cancel,'N') <> 'Y') AS pieces,"
                        + " (SELECT COUNT(*) FROM dbo.wo_semi_print s WHERE s.混料单号 = m.单据编号"
                        + "     AND ISNULL(s.asp_cancel,'N') <> 'Y' AND ISNULL(s.asp_print,0) > 0) AS printed"
                        + " FROM dbo.wo_mixing_list m"
                        + " LEFT JOIN dbo.wo_mix_job_detail d ON d.混料记录号=m.单据编号"
                        + " LEFT JOIN dbo.wo_mix_job_head j ON j.id=d.主单id"
                        + " WHERE (NULLIF(LTRIM(RTRIM(m.物料编号)),N'') IS NOT NULL OR NULLIF(LTRIM(RTRIM(m.物料名称)),N'') IS NOT NULL)"
                        + " AND m.标记 = ? AND ISNULL(m.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(m.单据编号,N'') <> N''"
                        + "   AND LTRIM(RTRIM(ISNULL(m.确认人,N''))) = N''");
        List<Object> args = new ArrayList<>();
        args.add(MARK_SAVED);
        String kw = trim(keyword);
        if (!kw.isEmpty()) {
            sql.append(" AND (j.混料主单号 LIKE ? OR m.配料批次号 LIKE ? OR m.单据编号 LIKE ? OR m.工单号 LIKE ? OR EXISTS (SELECT 1 FROM dbo.plang p"
                    + "   WHERE p.pl_no = m.工单号 AND p.pl_xc = m.工单行号"
                    + "   AND (p.dm LIKE ? OR p.mc LIKE ?)))");
            String like = "%" + kw + "%";
            for (int i = 0; i < 6; i++) args.add(like);
        }
        sql.append(" GROUP BY m.单据编号 ORDER BY MIN(COALESCE(d.asp_time1,m.asp_time2)) DESC, m.单据编号 DESC");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());

        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("maker")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String no = trim(r.get("no"));
            String woNo = trim(r.get("wo"));
            int woLine = intOf(r.get("wl"));
            Map<String, Object> wo = woNo.isEmpty() ? null : tail(workOrderLines(woNo, woLine));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", no);
            v.put("混料主单号",trim(r.get("job")));
            v.put("配料批次号",trim(r.get("batch")));
            v.put("混料批次",intOf(r.get("pot")));
            v.put("工单号", woNo);
            v.put("工单行号", woLine);
            v.put("产品编码", wo == null ? "" : trim(wo.get("产品编码")));
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            v.put("配料人", nameOf(names, trim(r.get("maker"))));
            v.put("保存时间", fmtTs(r.get("savedAt")));
            v.put("行数", intOf(r.get("lineCount")));
            v.put("投料合计", round4(r.get("realSum")).doubleValue());
            v.put("复称次数", intOf(r.get("weighCount")));
            v.put("复称合计", round4(r.get("weighTotal")).doubleValue());
            int pieces = intOf(r.get("pieces"));
            int printed = intOf(r.get("printed"));
            v.put("件数", pieces);
            v.put("已打件数", printed);
            v.put("未打件数", Math.max(pieces - printed, 0));
            out.add(v);
        }
        return out;
    }

    public Map<String, Object> semiLookup(String code, String batch, String qr) {
        String c = trim(code);
        String b = trim(batch);
        String raw = trim(qr);
        boolean bag = !raw.isEmpty();
        if (c.isEmpty()) throw new IllegalArgumentException("请扫描半成品标识卡上的二维码(或输入物料编码)");
        String base = "SELECT " + (bag ? "二维码内容," : "TOP 200 ") + "id, ISNULL(混料单号,N'') AS no, ISNULL(工单号,N'') AS wo,"
                + " ISNULL(工单行号,0) AS wl, ISNULL(序号,0) AS seq, ISNULL(重量,0) AS w,"
                + " ISNULL(批次号,N'') AS batch,"

                + " CONVERT(nvarchar(10), asp_time1, 120) AS madeAt,"
                + " ISNULL(asp_print,0) AS printed"
                + " FROM dbo.wo_semi_print WHERE 产品编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'";
        List<Map<String, Object>> rows = new ArrayList<>();
        String mode = "";
        if (bag) {
            // 只从有效原件定位混料单，再取整锅；作废、错码或多余段都不降级查询。
            mode = "完整袋码";
            String[] parts = raw.split("\\|", -1);
            if (SemiBagCode.valid(raw) && c.equals(parts[0]) && (b.isEmpty() || b.equals(parts[1]))) {
                b = parts[1];
                rows = jdbc.queryForList(base + """
                         AND 混料单号 = (
                            SELECT NULLIF(s.混料单号,N'') FROM dbo.wo_semi_print s
                            WHERE s.二维码内容 COLLATE Latin1_General_100_BIN2=?
                              AND s.产品编码=? AND s.批次号=? AND s.重量>0 AND ISNULL(s.asp_cancel,'N')<>'Y'
                         ) ORDER BY 序号,id
                        """, c, raw, c, b);
            }
        } else if (!b.isEmpty()) {
            rows = jdbc.queryForList(base + " AND 批次号 = ? ORDER BY id DESC", c, b);
            if (!rows.isEmpty()) mode = "编码+批次";
        }
        if (!bag && rows.isEmpty()) {
            rows = jdbc.queryForList(base + " ORDER BY id DESC", c);
            if (!rows.isEmpty()) mode = b.isEmpty() ? "编码" : "编码(该批次没有件,退回按编码)";
        }
        List<Map<String, Object>> pieces = new ArrayList<>();
        int bagNo = 0;
        Map<String, List<Map<String, Object>>> byDoc = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("行id", longOf(r.get("id")));
            p.put("混料单号", trim(r.get("no")));
            p.put("工单号", trim(r.get("wo")));
            p.put("工单行号", intOf(r.get("wl")));
            p.put("序号", intOf(r.get("seq")));
            if (bag) {
                boolean current = raw.equals(trim(r.get("二维码内容")));
                p.put("当前袋", current);
                if (current) bagNo = intOf(r.get("seq"));
            }
            p.put("重量", round4(r.get("w")).doubleValue());
            p.put("物料批次号", trim(r.get("batch")));
            p.put("生产日期", trim(r.get("madeAt")));
            p.put("打印次数", intOf(r.get("printed")));
            pieces.add(p);
            String no = trim(r.get("no"));
            if (!no.isEmpty()) byDoc.computeIfAbsent(no, k -> new ArrayList<>()).add(p);
        }
        List<Map<String, Object>> docs = new ArrayList<>();
        for (Map.Entry<String, List<Map<String, Object>>> e : byDoc.entrySet()) {
            Map<String, Object> sheet;
            try {
                sheet = docRows(e.getKey());
            } catch (RuntimeException ex) {
                log.warn("扫半成品反查混料记录失败:单号={} 原因={}", e.getKey(), ex.getMessage());
                continue;
            }
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("单据编号", trim(sheet.get("单据编号")));
            d.put("工单号", trim(sheet.get("工单号")));
            for (String key : List.of("混料主单号","配料批次号","混料批次","混料重量"))
                d.put(key,sheet.get(key));
            d.put("工单行号", intOf(sheet.get("工单行号")));
            d.put("产品名称", trim(sheet.get("产品名称")));
            d.put("产品编号", trim(sheet.get("产品编号")));
            d.put("车间", trim(sheet.get("车间")));
            d.put("配料人", trim(sheet.get("配料人")));
            d.put("确认人", trim(sheet.get("确认人")));
            d.put("开始时间", trim(sheet.get("开始时间")));
            d.put("结束时间", trim(sheet.get("结束时间")));
            d.put("转速", trim(sheet.get("转速")));
            d.put("物料水分", trim(sheet.get("物料水分")));
            d.put("配方版本号", trim(sheet.get("配方版本号")));

            d.put("计划用量合计", sheet.get("计划用量合计"));
            d.put("实际用量合计", sheet.get("实际用量合计"));
            d.put("件数", e.getValue().size());
            d.put("件", e.getValue());
            d.put("明细", sheet.get("明细"));
            docs.add(d);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("物料编码", c);
        out.put("物料批次号", b);
        out.put("匹配方式", mode);
        if (bagNo > 0) out.put("袋号", bagNo);
        out.put("件", pieces);
        out.put("单据", docs);
        return out;
    }

}
