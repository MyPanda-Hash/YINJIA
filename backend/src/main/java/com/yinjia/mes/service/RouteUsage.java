package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * **「这条工艺路线还在不在用」的唯一判据**(2026-12-04 用户口径)。
 *
 * <h3>用户口径(原话)</h3>
 * <pre>
 *   「他妈的这个工序问题不就是因为修改了已有的工序导致出现的吗?能不能让他已经在使用的工序
 *     不能修改啊,不然之后只要修改工序就出现这个问题」
 * </pre>
 * 背景:2026-12-02 给全部 5 条路线加了首道「投料」(GY-CB-STD 变成 投料→成型→切炭→组装),
 * 而**存量工单的预排台账是排产当时按旧路线生成的**(没有投料行)⇒ 全厂 463 张在制单的
 * 「成型」可加工量变成 0、手机端一道都报不了(详见 {@code WorkReportController.context} 的注释与
 * {@code tools/archive/_mob-report-route-ops-20261204/})。根因不是报工页,而是**路线被就地改了**。
 *
 * <h3>口径</h3>
 * <pre>
 *   在用 = 该路线还挂着**未完工**的工单行:
 *          plang 未作废 且 未结案(PlangClose.notClosed) 且 完工状态 ≠「生产完工」
 * </pre>
 * 为什么这样定:
 * <ul>
 *   <li>未完工的行**一定**有(或将有)按旧路线生成的 {@code wo_process_line} 台账 ——
 *       路线增删一道工序,这道就在台账里没有对应行(或反过来多出一行),按量流转立刻错位;</li>
 *   <li>已完工/已结案的行不拦:历史事实已经落库,改路线不影响它们(它们的报工不会再来);</li>
 *   <li>只被产品档案({@code bs_inv.工艺路线})当默认路线、没有任何未完工工单的路线**不算在用** ——
 *       改它只影响以后新建的工单,那是正常维护。</li>
 * </ul>
 *
 * <p>调用方:{@code ButtonService}(保存工序 / 弃审 / 作废单据 三处闸门)、{@code ProcessFlow}
 * 同族的「按量流转」口径不读本类(它只关心当前路线长什么样)。</p>
 */
public final class RouteUsage {

    private RouteUsage() {}

    /** 在用工单行(提示文案用) */
    public record Row(String woNo, int line, String state) {
        /** 「GD-2026-11-0038#1」 */
        public String label() {
            return woNo + "#" + line;
        }
    }

    /** 该路线未完工的工单行张数(0 = 没在用,可以随便改) */
    public static int activeCount(JdbcTemplate jdbc, String route) {
        String r = route == null ? "" : route.trim();
        if (r.isEmpty()) return 0;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.plang p"
                        + " WHERE ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(p.[工艺路线],N'')=?"
                        + "   AND ISNULL(p.[完工状态],N'')<>N'生产完工'"
                        + "   AND " + PlangClose.notClosed("p"), Integer.class, r);
        return n == null ? 0 : n;
    }

    /**
     * 在用的前几张工单行(给报错文案点名用;按工单号倒序 = 最近的单在前)。
     *
     * @param limit 最多几条(内部夹到 1~20,直接内联进 SQL,不接受外部任意值)
     */
    public static List<Row> activeRows(JdbcTemplate jdbc, String route, int limit) {
        String r = route == null ? "" : route.trim();
        if (r.isEmpty()) return List.of();
        int n = Math.max(1, Math.min(20, limit));
        List<Row> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT TOP (" + n + ") p.pl_no AS 工单号, ISNULL(p.pl_xc,0) AS 工单行号,"
                        + "       ISNULL(p.[完工状态],N'') AS 完工状态"
                        + " FROM dbo.plang p"
                        + " WHERE ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(p.[工艺路线],N'')=?"
                        + "   AND ISNULL(p.[完工状态],N'')<>N'生产完工'"
                        + "   AND " + PlangClose.notClosed("p")
                        + " ORDER BY p.pl_no DESC, p.pl_xc", r)) {
            out.add(new Row(str(row.get("工单号")), (int) num(row.get("工单行号")), str(row.get("完工状态"))));
        }
        return out;
    }

    /**
     * 报错文案里的「点名」片段:`GD-2026-11-0038#1、GD-2026-11-0037#1 等`。
     *
     * @param n 最多点数几张(夹 1~5)
     */
    public static String sampleText(JdbcTemplate jdbc, String route, int n) {
        List<Row> rows = activeRows(jdbc, route, Math.max(1, Math.min(5, n)));
        if (rows.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (Row row : rows) {
            if (sb.length() > 0) sb.append("、");
            sb.append(row.label());
        }
        int total = activeCount(jdbc, route);
        if (total > rows.size()) sb.append(" 等 ").append(total).append(" 张");
        return sb.toString();
    }

    /**
     * 路线明细的**指纹**:按 (加工顺序, 工序名称) 排序后的 {@code 工序名称|换算率|加工顺序}。
     *
     * <p>用来判断「这次保存有没有动工序」—— 没动就放行(标题/备注随便改),动了才拦。
     * 进料两端(库里的行 / 前端提交的行)都走这个方法,口径不可能分叉。
     *
     * @param rows  每行需带 {@code 工序名称}(或经 {@link #resolveOp} 解析过的名称)、{@code 换算率}、{@code 加工顺序}
     * @param names 工序名解析器(前端只提交 {@code 工序编码} 时用它换成名称;见 {@link #nameResolver})
     */
    public static List<String> signature(List<Map<String, Object>> rows,
                                         java.util.function.Function<Map<String, Object>, String> names) {
        List<String[]> items = new ArrayList<>();
        if (rows != null) {
            for (Map<String, Object> row : rows) {
                String op = resolveOp(row, names);
                if (op.isEmpty()) continue;              // 空白行(新增后没选工序)不算一道
                items.add(new String[]{op, rateText(row.get("换算率")), seqText(row.get("加工顺序"))});
            }
        }
        items.sort(Comparator.<String[], String>comparing(a -> a[2]).thenComparing(a -> a[0]));
        List<String> out = new ArrayList<>(items.size());
        for (String[] a : items) out.add(a[0] + "|" + a[1] + "|" + a[2]);
        return out;
    }

    /** 只有 {@code 工序名称}、不需要解析编码时的简写 */
    public static List<String> signature(List<Map<String, Object>> rows) {
        return signature(rows, null);
    }

    /**
     * 工序名解析器:优先行上的 {@code 工序名称};没有就用 {@code 工序编码} 到 {@code bs_op} 换名称。
     *
     * <p>为什么需要:路线明细的「工序名称」是参照字段,部分旧页面/旧缓存只提交「工序编码」;
     * 直接拿空名称去比,会把"根本没改"误判成"改成了空工序"。
     */
    public static java.util.function.Function<Map<String, Object>, String> nameResolver(JdbcTemplate jdbc) {
        Map<String, String> cache = new LinkedHashMap<>();
        return row -> {
            String name = str(row.get("工序名称"));
            if (!name.isEmpty()) return name;
            String code = str(row.get("工序编码"));
            if (code.isEmpty()) return "";
            return cache.computeIfAbsent(code, k -> {
                List<String> hit = jdbc.queryForList(
                        "SELECT TOP 1 ISNULL(工序名称,N'') FROM dbo.bs_op WHERE 工序编码=?", String.class, k);
                return hit.isEmpty() ? "" : hit.get(0).trim();
            });
        };
    }

    private static String resolveOp(Map<String, Object> row,
                                    java.util.function.Function<Map<String, Object>, String> names) {
        if (row == null) return "";
        String name = names == null ? str(row.get("工序名称")) : names.apply(row);
        return name == null ? "" : name.trim();
    }

    /** 换算率:≤0/空 按 1(与 {@link ProcessFlow} 同口径);保留 4 位去尾零 */
    private static String rateText(Object v) {
        double d = num(v);
        if (d <= 0) d = 1;
        return trim(Math.round(d * 10000d) / 10000d);
    }

    /** 加工顺序:空按 999(与各查询的 ISNULL(加工顺序,999) 同口径) */
    private static String seqText(Object v) {
        double d = num(v);
        if (d <= 0) d = 999;
        return String.valueOf((long) d);
    }

    private static String trim(double v) {
        if (Math.abs(v - Math.rint(v)) < 0.00005) return String.valueOf((long) Math.rint(v));
        return java.math.BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static double num(Object o) {
        if (o == null) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(o).trim());
        } catch (Exception e) {
            return 0;
        }
    }
}
