package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 「产品名称」的**显示层回退**（2026-12-08 用户口径）。
 *
 * <p>背景：产品信息表的「产品名称」字段早已下线（yj_field visible=0、纸面不画），新单没人填 ⇒
 * 该列在列表里恒空；而规格书有自己的 {@code rd_spec_doc_head.名称}，两张表不互通。用户口径：
 * 「流程追踪 / 产品文件列表 / 产品搜索」这些**看图找单**的地方必须看得到名字 ⇒ 显示层回退到
 * 该产品**最近一张已归档规格书**的名称。</p>
 *
 * <p>为什么抽成一个类：产品文件列表（{@link DevTaskService#board()}）与产品搜索列表
 * （{@link QueryService}）都要这条回退，各写一份 SQL 就会出现「一处改了另一处忘改」的老问题。
 * 流程清单那处（{@link RdDevProductService}）是同口径的**内联 OUTER APPLY**（放在主查询里，
 * 一次查询完成且要参与排序），改这里时请同步核对那一处。</p>
 *
 * <p>⚠ 只查不写：档案/单据里一个字节都不改，产品信息表自身有名称时调用方仍然优先用它。</p>
 */
final class SpecNameLookup {

    private SpecNameLookup() {
    }

    /**
     * 产品编号 → 最近一张已归档规格书的「名称」（只含有值的键）。
     *
     * <p>口径：未取消、未中止、{@code yj_doc_status.archived=Y}；同一产品按 {@code id} 倒序取第一张。
     * 产品编号兼容带 {@code -tb} 后缀的写法（与 {@link #resolve(Map, String)} 同一规则）。</p>
     */
    static Map<String, String> archivedByProduct(JdbcTemplate jdbc, Collection<String> codes) {
        Map<String, String> out = new HashMap<>();
        List<String> wanted = new ArrayList<>();
        List<String> probes = new ArrayList<>();
        for (String c : codes) {
            String t = c == null ? "" : c.trim();
            if (t.isEmpty()) continue;
            wanted.add(t);
            probes.add(t);
            if (!t.toLowerCase().endsWith("-tb")) probes.add(t + "-tb");
        }
        if (probes.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(probes.size(), "?"));
        jdbc.query("SELECT code, nm FROM ("
                        + "  SELECT LTRIM(RTRIM(ISNULL(s.[产品编号],N''))) AS code, ISNULL(s.[名称],N'') AS nm,"
                        + "         ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(ISNULL(s.[产品编号],N''))) ORDER BY s.[id] DESC) AS rn"
                        + "  FROM rd_spec_doc_head s"
                        + "  LEFT JOIN yj_doc_status ss ON ss.panel_code = N'RD_SPEC_DOC' AND ss.doc_no = s.[单据编号]"
                        + "  WHERE ISNULL(s.asp_cancel,'N') <> 'Y' AND ISNULL(ss.canceled,'N') <> 'Y'"
                        + "    AND ISNULL(ss.archived,'N') = 'Y'"
                        + "    AND LTRIM(RTRIM(ISNULL(s.[产品编号],N''))) IN (" + in + ")"
                        + ") x WHERE rn = 1",
                rs -> { out.put(rs.getString("code"), rs.getString("nm")); }, probes.toArray());
        return out;
    }

    /**
     * 产品编号 → **产品信息表当前**的「产品名称」（同名多张取 id 最大、跳过已作废与空值）。
     *
     * <p>为什么产品文件列表要先查这张表：rd_dev_task 里那份「产品名称」是**下发当时抄下来的副本**，
     * 产品信息表后来改了名字它不会跟着变；而矩阵要显示的是"这个产品现在叫什么"。</p>
     */
    static Map<String, String> productInfoNames(JdbcTemplate jdbc, Collection<String> codes) {
        Map<String, String> out = new HashMap<>();
        List<String> probes = new ArrayList<>();
        for (String c : codes) {
            String t = c == null ? "" : c.trim();
            if (t.isEmpty()) continue;
            probes.add(t);
            if (!t.toLowerCase().endsWith("-tb")) probes.add(t + "-tb");
        }
        if (probes.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(probes.size(), "?"));
        jdbc.query("SELECT code, nm FROM ("
                        + "  SELECT LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) AS code, ISNULL(h.[产品名称],N'') AS nm,"
                        + "         ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) ORDER BY h.[id] DESC) AS rn"
                        + "  FROM rd_prod_info_head h"
                        + "  LEFT JOIN yj_doc_status ss ON ss.panel_code = N'RD_PROD_INFO' AND ss.doc_no = h.[单据编号]"
                        + "  WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(ss.canceled,'N') <> 'Y'"
                        + "    AND LTRIM(RTRIM(ISNULL(h.[产品编号],N''))) IN (" + in + ")"
                        + ") x WHERE rn = 1 AND nm <> N''",
                rs -> { out.put(rs.getString("code"), rs.getString("nm")); }, probes.toArray());
        return out;
    }

    /** 从回退表里取该产品的名称：先按原文查，再试 {@code +"-tb"}（编号后缀两种写法都认）。 */
    static String resolve(Map<String, String> byProduct, String productCode) {
        String c = productCode == null ? "" : productCode.trim();
        if (c.isEmpty() || byProduct.isEmpty()) return "";
        String hit = byProduct.get(c);
        if (hit == null && !c.toLowerCase().endsWith("-tb")) hit = byProduct.get(c + "-tb");
        return hit == null ? "" : hit;
    }
}
