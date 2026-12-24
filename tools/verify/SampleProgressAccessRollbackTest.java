package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 一起编译。复用本机测试库已有角色，不修改账号和授权。 */
public class SampleProgressAccessRollbackTest {
    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        String no = "P" + UUID.randomUUID().toString().substring(0, 12);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    var query = ctx.getBean(QueryService.class);
                    var buttons = ctx.getBean(ButtonService.class);
                    verify(db, query, buttons, no, "RD_SAMPLE_EXT", "rd_sample_ext_head");
                    verify(db, query, buttons, no, "RD_SAMPLE_ND", "rd_sample_nondev_head");
                });
            } finally {
                check(0 == db.queryForObject("""
                        SELECT (SELECT COUNT(*) FROM rd_sample_ext_head WHERE 单据编号=?)
                             + (SELECT COUNT(*) FROM rd_sample_nondev_head WHERE 单据编号=?)
                             + (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no=?)
                             + (SELECT COUNT(*) FROM yj_form_approval WHERE form_no=?)
                        """, Integer.class, no, no, no, no), "临时样品单、状态、审批记录残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    static String account(JdbcTemplate db, String panel, boolean modify, boolean viewAll) {
        return db.queryForObject("""
                SELECT TOP 1 u.username FROM dbo.yj_user u JOIN dbo.yj_role_panel r ON r.role_id=u.role_id
                CROSS APPLY (SELECT CONCAT(',',REPLACE(r.perms,' ',''),',') AS words) p
                WHERE ISNULL(u.is_admin,'N')<>'Y' AND r.panel_code=? AND p.words LIKE '%,view,%'
                  AND CASE WHEN p.words LIKE '%,modify,%' THEN 1 ELSE 0 END=?
                  AND CASE WHEN p.words LIKE '%,view_all,%' THEN 1 ELSE 0 END=?
                ORDER BY u.username
                """, String.class, panel, modify ? 1 : 0, viewAll ? 1 : 0);
    }

    static Map<String, Object> row(QueryService query, String panel, String no) {
        return query.sampleFlowRows(panel).stream().filter(r -> no.equals(r.get("单据编号"))).findFirst().orElse(null);
    }

    static void verify(JdbcTemplate db, QueryService query, ButtonService buttons, String no, String panel, String table) {
        boolean ext = "RD_SAMPLE_EXT".equals(panel);
        String editor = account(db, panel, true, ext);
        String restricted = account(db, panel, ext, false);
        db.update("INSERT INTO dbo." + table + "(单据编号,单据日期,asp_user1,asp_cancel) VALUES(?,GETDATE(),?, 'N')",
                no, ext ? "admin" : restricted);
        actor(restricted);
        if (ext) {
            check(row(query, panel, no) == null, "开发样品无 view_all 时 modify 不扩大可见范围");
            blocked(AccessDeniedException.class, () -> buttons.updateSampleProgress(panel, no, "越权"), "已知单号仍不能改不可见单据");
        } else {
            check(Boolean.TRUE.equals(row(query, panel, no).get("可编辑进度")), "非开发样品无 modify 的创建人仍能维护草稿");
            buttons.updateSampleProgress(panel, no, "已接收");
        }
        db.update("INSERT INTO yj_doc_status(panel_code,doc_no,archived,update_at) VALUES(?,?,'Y',GETDATE())", panel, no);
        db.update("INSERT INTO yj_form_approval(panel_code,form_no,action,result,node_no,operator,create_time)"
                + " VALUES(?,?,'SUBMIT','PENDING',1,?,GETDATE())", panel, no, "admin");
        if (!ext) {
            check(Boolean.FALSE.equals(row(query, panel, no).get("可编辑进度")), "无 modify 的原创建人不能改他人已提交单");
            blocked(AccessDeniedException.class, () -> buttons.updateSampleProgress(panel, no, "越权"), "只读账号直接写入也被拒绝");
        }
        actor(editor);
        check(Boolean.TRUE.equals(row(query, panel, no).get("可编辑进度")), panel + " 修改权可维护他人提交的进度");
        buttons.updateSampleProgress(panel, no, " 正在打样 ");
        check("正在打样".equals(row(query, panel, no).get("进度描述")), panel + " 保存回读一致");
        db.update("UPDATE yj_doc_status SET deleting='Y' WHERE panel_code=? AND doc_no=?", panel, no);
        check(Boolean.FALSE.equals(row(query, panel, no).get("可编辑进度")), panel + " 删除申请中仅可查看");
        blocked(AccessDeniedException.class, () -> buttons.updateSampleProgress(panel, no, "越权"), "删除申请中拒绝写入");
        db.update("UPDATE yj_doc_status SET deleting='N',canceled='Y' WHERE panel_code=? AND doc_no=?", panel, no);
        check(row(query, panel, no) == null, panel + " 作废单不可见");
        blocked(AccessDeniedException.class, () -> buttons.updateSampleProgress(panel, no, "越权"), "作废单拒绝写入");
        db.update("UPDATE yj_doc_status SET canceled='N' WHERE panel_code=? AND doc_no=?", panel, no);
        db.update("UPDATE dbo." + table + " SET asp_cancel='Y' WHERE 单据编号=?", no);
        blocked(AccessDeniedException.class, () -> buttons.updateSampleProgress(panel, no, "越权"), "已删除单拒绝写入");
    }
}
