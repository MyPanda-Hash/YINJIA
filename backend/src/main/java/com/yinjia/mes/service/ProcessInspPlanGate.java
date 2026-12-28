package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 「这个产品要不要做过程检验」的**唯一判据**(2026-11-24 用户口径,取代商品档案
 * {@code bs_inv.是否过程检验} 开关)。
 *
 * <h3>用户口径(2026-11-24 原话)</h3>
 * <blockquote>
 * ① 「需要自动出单,但是实现方式不一样,需要实现当前产品编码存在对应的出货检验计划就出什么单:
 *    存在 1PCS 就出功能,存在 1% 出表观,而不是在商品中选择对这个商品选择是或否。」<br>
 * ② 「首件检验单获取的和出货检验的不同,选取的是成型工艺清单,也是当前存在对应的产品编码就产生。」<br>
 * ③ 「产成品的门禁需要修改,就是存在对应的检验需要完成情况下才需要阻拦……都没有就可以直接入库了。」
 * </blockquote>
 *
 * <h3>判据(全部按**产品编码**,取最新一张存活单据)</h3>
 * <ul>
 *   <li><b>首件检验单 QC_FIRST_INSP</b> ← 《成型工艺清单》{@code rd_mold_proc_head} 里存在该
 *       {@code 产品编号} 的存活单据;</li>
 *   <li><b>出货检验(功能)QC_PROC_INSP</b> ← 《出货检验计划》{@code rd_insp_plan_head} 最新一张存活
 *       计划的明细里,{@code 检测频率} 含 {@code 1PCS};</li>
 *   <li><b>出货检验(表观)QC_ASM_INSP</b> ← 同一张计划的明细里,{@code 检测频率} 含 {@code 1%}
 *       (实测库里写作「生产量*1%」,故按包含判)。</li>
 * </ul>
 *
 * <p>⚠ 频率判定用 {@code CHARINDEX} 而不是 {@code LIKE}:标记 {@code 1%} 里的 % 是 LIKE 通配符,
 * 写成 {@code LIKE '%1%%'} 会恒真。{@code 1PCS} 用 {@code UPPER(...)} 兜大小写。</p>
 *
 * <p>⚠ 三处调用方(自动出单 {@link QcInspAutoService}、产成品入库门禁 {@code ButtonService})必须
 * 共用本类,**禁止各写一份 SQL** —— 否则「出不出单」和「入库拦不拦」会漂移。</p>
 *
 * <p>本类只读,不写任何数据。查不到/参数为空 = 该单不需要(false);SQL 异常**向上抛**,
 * 由调用方决定兜底方向(自动出单选择「不出单并写原因」,门禁选择 fail-closed)。</p>
 */
public final class ProcessInspPlanGate {

    private ProcessInspPlanGate() { }

    /** 功能单标记(出货检验计划明细 检测频率 含它就出功能单) */
    public static final String FUNC_FREQ_MARK = "1PCS";
    /** 表观单标记(检测频率 含它就出表观单;库里实测「生产量*1%」) */
    public static final String LOOK_FREQ_MARK = "1%";

    /**
     * 一个产品需要哪几张过程检验单。
     *
     * @param first 首件检验单(成型工艺清单里有该产品)
     * @param func  出货检验(功能)(计划明细有 1PCS)
     * @param look  出货检验(表观)(计划明细有 1%)
     */
    public record Needs(boolean first, boolean func, boolean look) {
        /** 一张都不要 ⇒ 这个产品不走过程检验(不出单、入库也不拦) */
        public boolean none() { return !first && !func && !look; }

        /** 给回执/日志用的一句话 */
        public String text() {
            StringBuilder sb = new StringBuilder();
            if (first) sb.append("首件");
            if (func) sb.append(sb.length() > 0 ? "+功能" : "功能");
            if (look) sb.append(sb.length() > 0 ? "+表观" : "表观");
            return sb.length() == 0 ? "无" : sb.toString();
        }
    }

    /** 按产品编码一次算齐三张单要不要(空编码 = 都不要) */
    public static Needs of(JdbcTemplate jdbc, String productCode) {
        String code = productCode == null ? "" : productCode.trim();
        if (code.isEmpty()) return new Needs(false, false, false);
        return byProduct(jdbc, List.of(code)).get(code);
    }

    static String liveMoldSource(int codeCount) {
        return liveMoldSource(String.join(",", java.util.Collections.nCopies(codeCount, "?")));
    }

    private static String liveMoldSource(String in) {
        return " FROM dbo.rd_mold_proc_head h"
                + " WHERE LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) IN (" + in + ")"
                + " AND ISNULL(h.asp_cancel,'N')<>'Y'"
                + " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code=N'RD_MOLD_PROC'"
                + " AND s.doc_no=h.单据编号 AND s.canceled='Y')";
    }

    private static String planSource(String product) {
        return " FROM dbo.rd_insp_plan_head h WHERE LTRIM(RTRIM(h.产品编号))=" + product
                + " AND ISNULL(h.asp_cancel,'N')<>'Y'"
                + " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code=N'RD_INSP_PLAN'"
                + " AND s.doc_no=h.单据编号 AND (s.canceled='Y' OR s.stopped='Y')) ORDER BY h.id DESC";
    }

    /** 手工带入和自动出单始终读取同一张有效计划。 */
    public static List<Map<String,Object>> latestPlan(JdbcTemplate jdbc, String code) {
        return jdbc.queryForList("SELECT TOP 1 h.单据编号 AS planNo,ISNULL(h.标题,N'') AS title,"
                + " ISNULL(h.版本号,N'') AS version,ISNULL(h.客户项目名称,N'') AS customerProject,"
                + " ISNULL(h.产品整体尺寸,N'') AS productSize" + planSource("?"), code.trim());
    }

    static final String ITEM_FILTER = " AND ISNULL(d.asp_cancel,'N')<>'Y'"
            + " AND LTRIM(RTRIM(ISNULL(d.控制项目,N'')))<>N'' AND ISNULL(d.表区,N'')<>N'修订记录'";

    /** 旧工单的免检空草稿不占待办，仍可从全部和单号打开。人工录入、送审或已有结论的不能隐藏。 */
    static void excludeExemptShells(PanelRegistry.PanelDef def, StringBuilder where, List<Object> args) {
        String marker = switch (def.code()) {
            case "QC_ASM_INSP" -> LOOK_FREQ_MARK;
            case "QC_PROC_INSP" -> FUNC_FREQ_MARK;
            default -> null;
        };
        if (marker == null || def.byLabel("产品编码") == null) return;
        String no = "t.[" + def.groupCol() + "]";
        String product = "LTRIM(RTRIM(t.[" + def.byLabel("产品编码").col() + "]))";
        where.append(" AND NOT (ISNULL(").append(product).append(",N'')<>N''")
                .append(" AND ISNULL(t.[工单号],N'')<>N'' AND ISNULL(t.[总结论],N'')=N'' AND ISNULL(t.[检验数量],0)=0")
                .append(" AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status st WHERE st.panel_code=? AND st.doc_no=")
                .append(no).append(" AND (st.pending='Y' OR st.shr IS NOT NULL OR st.deleting='Y' OR st.stopped='Y'))")
                .append(" AND NOT EXISTS (SELECT 1 FROM ").append(def.lineTable()).append(" l WHERE l.[")
                .append(def.groupCol()).append("]=").append(no).append(" AND ISNULL(l.asp_cancel,'N')<>'Y')")
                .append(" AND NOT EXISTS (SELECT 1 FROM dbo.rd_insp_plan_detail d WHERE d.单据编号=(SELECT TOP 1 h.单据编号")
                .append(planSource(product)).append(")").append(ITEM_FILTER)
                .append(" AND CHARINDEX(?,UPPER(d.检测频率))>0))");
        args.add(def.code());
        args.add(marker);
    }

    /** 批量取实际工艺编号。一个产品可有多根炭棒，不能把候选截成固定三列。 */
    private static java.util.Set<String> firstRequired(JdbcTemplate jdbc, List<String> products) {
        var forms = MoldRodCodes.forWorkOrders(jdbc, products);
        var codes = forms.values().stream().flatMap(List::stream).distinct().toList();
        var live = new java.util.TreeSet<String>(String.CASE_INSENSITIVE_ORDER);
        for (int i = 0; i < codes.size(); i += 1000) {
            var page = codes.subList(i, Math.min(i + 1000, codes.size()));
            live.addAll(jdbc.queryForList("SELECT DISTINCT LTRIM(RTRIM(h.[产品编号]))"
                    + liveMoldSource(page.size()), String.class, page.toArray()));
        }
        var required = new java.util.HashSet<String>();
        forms.forEach((product, candidates) -> {
            if (candidates.stream().anyMatch(live::contains)) required.add(product);
        });
        return required;
    }

    static Map<String,Needs> byProduct(JdbcTemplate jdbc, List<String> products) {
        var codes = products.stream().filter(java.util.Objects::nonNull)
                .map(String::trim).filter(s -> !s.isEmpty()).distinct().toList();
        if (codes.isEmpty()) return Map.of();
        // 整单追溯的行数可能高于看板上限，分批避免超过 SQL Server 的 2100 个参数。
        if (codes.size() > 500) {
            var result = new HashMap<String,Needs>();
            for (int i = 0; i < codes.size(); i += 500)
                result.putAll(byProduct(jdbc, codes.subList(i, Math.min(i + 500, codes.size()))));
            return result;
        }
        var first = firstRequired(jdbc, codes);
        var params = new ArrayList<>(codes);
        String values = String.join(",", java.util.Collections.nCopies(codes.size(), "(?)"));
        String sql = "SELECT k.code, flags.needFunc, flags.needLook FROM (VALUES " + values + ") k(code)"
                + " OUTER APPLY (SELECT TOP 1 h.单据编号" + planSource("k.code") + ") p"
                + " OUTER APPLY (SELECT MAX(CHARINDEX(?,UPPER(d.检测频率))) AS needFunc,"
                + " MAX(CHARINDEX(?,UPPER(d.检测频率))) AS needLook FROM dbo.rd_insp_plan_detail d"
                + " WHERE d.单据编号=p.单据编号" + ITEM_FILTER + ") flags";
        params.add(FUNC_FREQ_MARK);
        params.add(LOOK_FREQ_MARK);
        var result = new HashMap<String,Needs>();
        jdbc.query(sql, (org.springframework.jdbc.core.RowCallbackHandler) rs -> {
            String code = rs.getString("code");
            result.put(code, new Needs(first.contains(code),
                    rs.getInt("needFunc") > 0, rs.getInt("needLook") > 0));
        }, params.toArray());
        if (result.size() != codes.size()) throw new IllegalStateException("未能完整核对产品检验计划");
        return result;
    }
}
