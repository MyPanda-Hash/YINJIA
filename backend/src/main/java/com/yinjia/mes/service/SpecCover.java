package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/** 规格书首页「客户（项目）名称」只有一格，与手动引用产品信息表的 prodPick.map 同序。 */
final class SpecCover {
    private SpecCover() {}

    /** 分发自动建草稿和手工保存都先取本单项目名称，空白才用客户名称。 */
    static void fillCustomerProject(Map<String, Object> head) {
        if (!text(head, "客户项目名称").isEmpty()) return;
        String customer = text(head, "客户名称");
        if (!customer.isEmpty()) head.put("客户项目名称", customer);
    }

    /** 旧单先读自己的快照。两格都空时只认分发记录指向的唯一源单，同产品的其他版本不参与。
     *  一批规格书最多另查一次，只补返回值，随后正常保存才会落库。 */
    static void fillLoadedHeads(JdbcTemplate jdbc, Map<String, Map<String, Object>> heads) {
        heads.values().forEach(SpecCover::fillCustomerProject);
        List<String> missing = heads.entrySet().stream()
                .filter(e -> text(e.getValue(), "客户项目名称").isEmpty() && !text(e.getValue(), "产品编号").isEmpty())
                .map(Map.Entry::getKey).toList();
        if (missing.isEmpty()) return;
        String sql = """
                SELECT h.[单据编号], MAX(p.[客户项目名称]) AS [客户项目名称], MAX(p.[客户名称]) AS [客户名称]
                  FROM rd_spec_doc_head h
                  JOIN rd_dev_task t ON t.[目标面板]='RD_SPEC_DOC' AND t.[产品编号]=h.[产品编号]
                  JOIN rd_prod_info_head p ON p.[单据编号]=t.[源单据号] AND p.[产品编号]=t.[产品编号]
                  LEFT JOIN yj_doc_status s ON s.panel_code='RD_PROD_INFO' AND s.doc_no=p.[单据编号]
                 WHERE h.[单据编号] IN (%s) AND ISNULL(h.asp_cancel,'N')<>'Y'
                   AND ISNULL(t.asp_cancel,'N')<>'Y' AND ISNULL(p.asp_cancel,'N')<>'Y'
                   AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(t.[源单据号],N'')<>N''
                 GROUP BY h.[单据编号]
                HAVING COUNT(*)=1 AND (ISNULL(MAX(h.[客户编码]),N'')=N'' OR MAX(h.[客户编码])=MAX(p.[客户编码]))
                """.formatted(String.join(",", Collections.nCopies(missing.size(), "?")));
        for (var source : jdbc.queryForList(sql, missing.toArray())) {
            fillCustomerProject(source);
            String name = text(source, "客户项目名称");
            if (!name.isEmpty()) heads.get(source.get("单据编号")).put("客户项目名称", name);
        }
    }

    private static String text(Map<String, Object> row, String key) {
        return row.get(key) == null ? "" : row.get(key).toString().strip();
    }
}
