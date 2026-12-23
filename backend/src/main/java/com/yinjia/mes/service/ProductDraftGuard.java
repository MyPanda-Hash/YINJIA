package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

/** 产品信息表每张草稿只允许一位编辑人。角色权限和前端只读提示均不能代替写入时校验。 */
final class ProductDraftGuard {
    private static final Logger log = LoggerFactory.getLogger(ProductDraftGuard.class);
    private static final String PANEL = "RD_PROD_INFO";

    private ProductDraftGuard() {}

    // 历史草稿可能被另一个账号送审；驳回/撤回后交给实际提交人，避免把别人的内容交回空单创建人。
    private static final String AUTHOR = """
            COALESCE((SELECT TOP (1) NULLIF(RTRIM(a.operator), '')
                      FROM yj_form_approval a
                      WHERE a.panel_code='RD_PROD_INFO' AND a.form_no=t.单据编号
                        AND a.action='SUBMIT' ORDER BY a.id DESC), t.asp_user1) AS __author
            """;

    static String projection(String panel) {
        return PANEL.equals(panel) ? AUTHOR + ", " : "";
    }

    static void expose(String panel, String state, Map<String, Object> head, Map<String, Object> status,
                       Map<String, Object> doc) {
        if (PANEL.equals(panel) && editable(state)) {
            doc.put("__draftOwner", owner(state, head, status));
        }
    }

    private static boolean editable(String state) {
        return "草稿".equals(state) || "修改中".equals(state);
    }

    private static String owner(String state, Map<String, Object> head, Map<String, Object> status) {
        Object account = "修改中".equals(state) ? status.get("modify_req_by")
                : head == null ? null : head.get("__author");
        return account == null ? "" : account.toString().trim();
    }

    /** 必须在业务事务内调用。先锁头和状态，再比较数据库中的编辑人，不能信任浏览器传来的账号。 */
    static void requireEditor(JdbcTemplate jdbc, String panel, String no, String user) {
        if (!PANEL.equalsIgnoreCase(panel.trim())) return;
        var rows = jdbc.queryForList("SELECT " + AUTHOR + """
                , s.pending, s.approve_node, s.shr, s.canceled, s.stopped, s.archived,
                  s.deleting, s.modify_state, s.modify_req_by, s.effective, s.erp_close_state
                FROM rd_prod_info_head t WITH (UPDLOCK,HOLDLOCK)
                LEFT JOIN yj_doc_status s WITH (UPDLOCK,HOLDLOCK)
                    ON s.panel_code='RD_PROD_INFO' AND s.doc_no=t.单据编号
                WHERE t.单据编号=? AND ISNULL(t.asp_cancel,'N')<>'Y'
                """, no);
        if (rows.size() != 1) throw new IllegalStateException("产品信息表单据不存在或已作废");
        var row = rows.getFirst();
        String state = QueryService.docStatus(PANEL, row);
        String editor = owner(state, row, row);
        if (!editable(state) || editor.isEmpty() || !editor.equalsIgnoreCase(user)) {
            log.warn("产品信息表写入被拒 panel={} doc={} state={} owner={} user={}", PANEL, no, state, editor, user);
            throw new IllegalStateException(editable(state) ? "产品信息表草稿仅允许本人编辑"
                    : "产品信息表状态已变化，请保留当前填写内容");
        }
    }
}
