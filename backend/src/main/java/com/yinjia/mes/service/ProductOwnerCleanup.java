package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

/** 只处理产品信息表退回时由二级审批人带出的姓名。分发记录和审批留痕均保留。 */
final class ProductOwnerCleanup {
    private ProductOwnerCleanup() {}

    /** 在原审批事务内、清签名前调用。状态行已由退回动作锁定，修改中和其他在途流程仍需原负责人。 */
    static void onReturn(JdbcTemplate jdbc, PanelRegistry.PanelDef def, String no) {
        if (!"RD_PROD_INFO".equals(def.code())) return;
        var status = jdbc.queryForList("""
                SELECT pending, approve_node, shr, canceled, stopped, archived, deleting, modify_state, effective, erp_close_state
                FROM yj_doc_status WHERE panel_code=? AND doc_no=?
                """, def.code(), no);
        if (status.size() != 1 || !"草稿".equals(QueryService.docStatus(def.code(), status.getFirst()))) return;

        // 旧版驳回会清掉二级签名却留下负责人，重新提交后首审前撤回也要能清理。
        // 已有不同署名或真实分工的保留。老任务可能没有源单号，规格书分派的单号则是规格书号。
        int changed = jdbc.update("""
                UPDATE rd_prod_info_head SET %1$s = NULL
                 WHERE %2$s = ? AND ISNULL(asp_cancel,'N') <> 'Y' AND %1$s IS NOT NULL
                   AND (NULLIF(LTRIM(RTRIM(%3$s)),N'') IS NULL OR %3$s = %1$s)
                   AND NOT EXISTS (
                       SELECT 1 FROM rd_dev_task t WHERE ISNULL(t.asp_cancel,'N') <> 'Y'
                         AND (t.源单据号 = rd_prod_info_head.%2$s
                              OR (NULLIF(t.源单据号,N'') IS NULL AND t.产品编号 = rd_prod_info_head.%4$s)))
                   AND NOT EXISTS (
                       SELECT 1 FROM rd_spec_assign a WHERE ISNULL(a.asp_cancel,'N') <> 'Y'
                         AND a.产品编号 = rd_prod_info_head.%4$s)
                """.formatted(column(def, "产品负责人"), column(def, "单据编号"),
                        column(def, "审核人（二级审批人）"), column(def, "产品编号")), no);
        if (changed > 1) throw new IllegalStateException("产品信息表单号重复，退回操作已取消：" + no);
    }

    private static String column(PanelRegistry.PanelDef def, String label) {
        return "[" + def.byLabel(label).col().replace("]", "]]") + "]";
    }
}
