package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 扫码混料各环节共用的工单、物料、主单及显示口径。 */
abstract class MixData {
    final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(getClass());
    static final String MARK_DRAFT = "N";
    static final String MARK_SAVED = "Y";
    static final String MATERIAL = " AND (NULLIF(LTRIM(RTRIM(物料编号)),N'') IS NOT NULL"
            + " OR NULLIF(LTRIM(RTRIM(物料名称)),N'') IS NOT NULL)";
    static final String JOB_JOIN = " LEFT JOIN dbo.wo_mix_job_head j ON j.工单号=l.工单号 AND j.工单行号=l.工单行号";
    static final String POT_JOIN = JOB_JOIN + " LEFT JOIN dbo.wo_mix_job_detail pot ON pot.混料记录号=l.单据编号";
    // 物料编号始终指实物，原物料编号用于配方抵扣。历史记录按实物直投兼容。
    static final String ORIGINAL_CODE_SQL = "COALESCE(NULLIF(原物料编号,N''),物料编号)";

    static String originalOf(Map<String,Object> row) {
        String original = trim(row.get("原物料编号"));
        return original.isEmpty() ? trim(row.get("物料编号")) : original;
    }

    static void copyOriginal(Map<String,Object> row, Map<String,Object> out) {
        out.put("原物料编号", originalOf(row));
        out.put("原物料名称", trim(row.get("原物料编号")).isEmpty()
                ? trim(row.get("物料名称")) : trim(row.get("原物料名称")));
        out.put("替代规则ID", longOf(row.get("替代规则ID")));
    }

    // 数据库主机可能使用 UTC。称量、提交与批次号统一按工厂本地时间。
    static java.time.LocalDateTime factoryNow() {
        return java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Shanghai"));
    }

    final JdbcTemplate jdbc;
    final MixBomService mixBom;

    MixData(JdbcTemplate jdbc, MixBomService mixBom) {
        this.jdbc = jdbc;
        this.mixBom = mixBom;
    }

    // 同一工单行的追加、撤回和提交共用事务锁，跨设备也不能串锅。取号另按全库串行。
    void lock(String resource) {
        // SQL Server JDBC 以隐式事务运行，首句直接调用 sp_getapplock 时 @@TRANCOUNT 仍为 0。
        // 先读主单表启动当前 Spring 事务，不另开嵌套事务，锁随提交/回滚自动释放。
        Integer rc = jdbc.queryForObject("DECLARE @r int;"
                + " IF @@TRANCOUNT=0 SELECT @r=COUNT(*) FROM dbo.wo_mix_job_head WHERE id=-1;"
                + " EXEC @r=sys.sp_getapplock @Resource=?,"
                + " @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=6000; SELECT @r",
                Integer.class, "mes.mix." + resource);
        if (rc == null || rc < 0) {
            log.warn("混料事务加锁失败 resource={} rc={}",resource,rc);
            throw new IllegalStateException("本次混料正在处理，请稍后重试");
        }
    }

    void lockLine(String wo, int line) {
        lock(wo.toUpperCase(java.util.Locale.ROOT) + "#" + line);
    }

    String mainNo(String wo, int line) {
        return trim(first(jdbc.queryForList("SELECT 混料主单号 FROM dbo.wo_mix_job_head WHERE 工单号=? AND 工单行号=?",
                String.class, wo, line)));
    }

    String ensureJob(String wo, int line, String user) {
        String job = mainNo(wo, line);
        if (!job.isEmpty()) return job;
        return jdbc.queryForObject("INSERT dbo.wo_mix_job_head(工单号,工单行号,asp_user1,asp_time1)"
                + " OUTPUT inserted.混料主单号 VALUES(?,?,?,?)", String.class, wo, line, user, factoryNow());
    }

    int nextPot(String wo, int line) {
        Integer last = jdbc.queryForObject("SELECT ISNULL(MAX(d.锅次),0) FROM dbo.wo_mix_job_detail d"
                + " JOIN dbo.wo_mix_job_head j ON j.id=d.主单id WHERE j.工单号=? AND j.工单行号=?",
                Integer.class, wo, line);
        return last + 1;
    }

    void attachPot(String job, String record, int seq, String user, java.time.LocalDateTime at) {
        int n = jdbc.update("INSERT dbo.wo_mix_job_detail (主单id,混料记录号,锅次,asp_user1,asp_time1)"
                + " SELECT id,?,?,?,? FROM dbo.wo_mix_job_head WHERE 混料主单号=?", record, seq, user, at, job);
        if (n != 1) throw new IllegalStateException("混料主单不存在");
        jdbc.update("UPDATE dbo.wo_mix_job_head SET asp_user2=?,asp_time2=? WHERE 混料主单号=?", user, at, job);
    }

    public List<Map<String, Object>> workOrderLines(String orderNo, int lineNo) {
        String no = trim(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供工单号");
        StringBuilder sql = new StringBuilder(
                "SELECT id, pl_no, pl_xc, dm, mc, scx, pl_sl, lot_no, od_no, pl_date"
                        + " FROM dbo.plang WHERE pl_no = ? AND ISNULL(asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        args.add(no);
        if (lineNo > 0) {
            sql.append(" AND pl_xc = ?");
            args.add(lineNo);
        }
        sql.append(" ORDER BY pl_xc");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", longOf(r.get("id")));
            v.put("工单号", trim(r.get("pl_no")));
            v.put("工单行号", intOf(r.get("pl_xc")));
            v.put("产品编码", trim(r.get("dm")));
            v.put("产品名称", trim(r.get("mc")));
            v.put("生产线", trim(r.get("scx")));
            v.put("排产数量", dbl(r.get("pl_sl")));
            v.put("批号", trim(r.get("lot_no")));
            v.put("销售订单号", trim(r.get("od_no")));
            out.add(v);
        }
        return out;
    }

    public List<Map<String, Object>> bomRowsOf(String productCode) {
        return mixBom.rowsOf(productCode);
    }

    static Map<String, Object> tail(List<Map<String, Object>> list) {
        return list == null || list.isEmpty() ? null : list.get(list.size() - 1);
    }

    String formulaVersionOf(String woNo, int woLine) {
        try {
            Map<String, Object> wo = tail(workOrderLines(woNo, woLine));
            if (wo == null) return "";
            MixBomService.Doc doc = mixBom.of(trim(wo.get("产品编码")));
            return doc == null || doc.version() == null ? "" : trim(doc.version());
        } catch (Exception e) {
            log.warn("混料单取配方版本号失败(纸上那格留空,不拦提交) 工单={} 行={} 原因={}",
                    woNo, woLine, e.getMessage());
            return "";
        }
    }

    static double kgOf(double amount, String unit) {
        String u = trim(unit).toLowerCase(java.util.Locale.ROOT);
        return switch (u) {
            case "吨", "t" -> amount * 1000d;
            case "毫克", "mg" -> amount / 1_000_000d;
            case "克", "g" -> amount / 1000d;
            default -> amount;
        };
    }

    // 汇总只能先按行归一再相加。使用提交时的快照，历史无快照时沿用原读数，不按今天的档案改写。
    static String sumKgSql(String alias, String column) {
        String unit = "LOWER(TRIM(" + alias + ".重量单位))";
        return "ROUND(SUM(ISNULL(" + alias + "." + column + ",0) * CASE"
                + " WHEN " + unit + " IN (N'g',N'克') THEN 0.001"
                + " WHEN " + unit + " IN (N'mg',N'毫克') THEN 0.000001"
                + " WHEN " + unit + " IN (N't',N'吨') THEN 1000 ELSE 1 END),4)";
    }

    static java.sql.Timestamp timestampOf(Object o) {
        if (o instanceof java.sql.Timestamp ts) return ts;
        if (o instanceof java.time.LocalDateTime d) return java.sql.Timestamp.valueOf(d);
        if (o instanceof java.util.Date d) return new java.sql.Timestamp(d.getTime());
        return null;
    }

    String batchSelectCols(String alias) {
        String a = alias == null || alias.isEmpty() ? "" : alias + ".";
        return ", ISNULL(" + a + "配料批次号,N'') AS 配料批次号, ISNULL(" + a + "混料重量,0) AS 混料重量,"
                + " ISNULL(" + a + "混料批次,0) AS 混料批次";
    }

    String batchAggCols(String alias) {
        String a = alias == null || alias.isEmpty() ? "" : alias + ".";
        return ", MAX(ISNULL(" + a + "配料批次号,N'')) AS 配料批次号,"
                + " MAX(ISNULL(" + a + "混料重量,0)) AS 混料重量,"
                + " MAX(ISNULL(" + a + "混料批次,0)) AS 混料批次";
    }

    static String fmtTs(Object o) {
        java.sql.Timestamp ts = timestampOf(o);
        return ts == null ? "" : ts.toLocalDateTime().format(MIN_FMT);
    }

    static <T> T first(List<T> list) {
        return list == null || list.isEmpty() ? null : list.get(0);
    }

    String realNameOf(String account) {
        String acc = trim(account);
        if (acc.isEmpty()) return "";
        try {
            String name = first(jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(real_name,N'') FROM dbo.yj_user WHERE username = ?", String.class, acc));
            return name == null || name.trim().isEmpty() ? acc : name.trim();
        } catch (Exception e) {
            log.warn("混料记录取姓名失败(回退账号) 账号={} 原因={}", acc, e.getMessage());
            return acc;
        }
    }

    Map<String, String> realNamesOf(java.util.Collection<String> accounts) {
        Map<String, String> out = new LinkedHashMap<>();
        java.util.Set<String> accs = new java.util.LinkedHashSet<>();
        for (String a : accounts) {
            String t = trim(a);
            if (!t.isEmpty()) accs.add(t);
        }
        if (accs.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(accs.size(), "?"));
        try {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT ISNULL(username,N'') AS acc, ISNULL(real_name,N'') AS name FROM dbo.yj_user"
                            + " WHERE username IN (" + in + ")", accs.toArray())) {
                String name = trim(r.get("name"));
                if (!name.isEmpty()) out.put(trim(r.get("acc")).toLowerCase(), name);
            }
        } catch (Exception e) {
            log.warn("混料记录批量取姓名失败(回退账号) 原因={}", e.getMessage());
        }
        return out;
    }

    static String nameOf(Map<String, String> names, String account) {
        String acc = trim(account);
        if (acc.isEmpty()) return "";
        String hit = names.get(acc.toLowerCase());
        return hit == null || hit.isEmpty() ? acc : hit;
    }

    private static final DateTimeFormatter MIN_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    static String trim(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    static int intOf(Object o) {
        if (o instanceof Number n) return n.intValue();
        try {
            return (int) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    static long longOf(Object o) {
        if (o instanceof Number n) return n.longValue();
        try {
            return (long) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    static double dbl(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    static BigDecimal round4(Object o) {
        return BigDecimal.valueOf(dbl(o)).setScale(4, RoundingMode.HALF_UP);
    }
}
