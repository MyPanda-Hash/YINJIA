package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 同编译，显式传 --rollback-test-db。只读已有授权，发送端使用空实现。 */
public class SampleApprovalRollbackTest {
    private static final String PANEL = "RD_SAMPLE_EXT";

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("仅允许 --rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        try (var ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(MoldInspectionRollbackTest.class);
            ctx.registerBean("silentSampleMessages", MessageService.class, () ->
                    new MessageService(ctx.getBean(JdbcTemplate.class), ctx.getBean(PanelRegistry.class)) {
                        @Override public int send(List<String> receivers, String code, String panel, String no,
                                                  Map<String,Object> params, String actor) { return 0; }
                    }, bean -> bean.setPrimary(true));
            ctx.refresh();
            check(ctx.getBean(MessageService.class) == ctx.getBean("silentSampleMessages"), "禁用消息发送");
            var db = ctx.getBean(JdbcTemplate.class);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            String[] issued = new String[1];
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅本机测试账套");
                    exercise(ctx, db, issued);
                });
            } finally {
                if (issued[0] != null) check(remaining(db, issued[0]) == 0,
                        "回滚 " + issued[0] + " 后头、行、审批状态、留痕、号池、消息残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int remaining(JdbcTemplate db, String no) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM rd_sample_ext_head WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM rd_sample_ext_detail WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?)
                     + (SELECT COUNT(*) FROM s_allno WHERE dh=?)
                     + (SELECT COUNT(*) FROM yj_message WHERE 面板编码=? AND 单据编号=?)
                """, Integer.class, no, no, PANEL, no, PANEL, no, no, PANEL, no);
    }

    private record User(String account, String name) {
        String signature() { return name + "/" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy.M.d")); }
    }

    private static User user(JdbcTemplate db, boolean approve) {
        var candidates = db.query("""
                SELECT u.username,u.real_name FROM yj_user u LEFT JOIN yj_role_panel r
                    ON r.role_id=u.role_id AND r.panel_code=?
                CROSS APPLY (SELECT CONCAT(',',REPLACE(r.perms,' ',''),',') AS words) p
                WHERE ISNULL(u.enabled,'1')='1' AND NULLIF(LTRIM(RTRIM(u.real_name)),'') IS NOT NULL AND
                """ + (approve ? """
                    (u.is_admin='Y' OR (r.can_approve='Y' AND p.words LIKE '%,audit,%'
                      AND p.words LIKE '%,view,%' AND p.words LIKE '%,view_all,%'))
                    ORDER BY CASE WHEN u.real_name=N'刘磊' THEN 0 WHEN u.is_admin='Y' THEN 2 ELSE 1 END,u.username
                    """ : """
                    ISNULL(u.is_admin,'N')<>'Y' AND ISNULL(r.can_approve,'N')<>'Y' AND p.words LIKE '%,view,%'
                    AND (p.words LIKE '%,add,%' OR p.words LIKE '%,modify,%')
                    AND p.words NOT LIKE '%,audit,%' AND p.words NOT LIKE '%,selfaudit,%'
                    ORDER BY CASE WHEN u.real_name=N'张莉' THEN 0 ELSE 1 END,u.username
                    """), (rs, i) -> new User(rs.getString(1), rs.getString(2)), PANEL);
        if (candidates.isEmpty()) throw new AssertionError(approve ? "测试库缺少审批人" : "测试库缺少有建单权且无审批权的申请人");
        return candidates.getFirst();
    }

    private static void exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String[] issued) {
        var permissions = ctx.getBean(PanelPermissionService.class);
        var buttons = ctx.getBean(ButtonService.class);
        var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
        User creator = user(db, false), reviewer = user(db, true);
        actor(creator.account());
        permissions.requireButton(PANEL, "保存");
        String no = buttons.previewDocNo(def);
        check(no.matches(SampleNameInitials.of(creator.name()) + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE)
                + "[0-9]{2,}") && remaining(db, no) == 0, "姓名缩写预览未占号 " + no);
        issued[0] = no;
        var line = new LinkedHashMap<String, Object>(Map.of("产品整体规格", "88x22", "炭棒规格", "17*9*58",
                "样品数量", 3, "组装要求", "原组装", "性能要求", "原性能", "配方及工艺要求", "原配方"));
        var saved = buttons.callButton(PANEL, "保存", Map.of("客户名称", "样品回滚验证", "单据日期", LocalDate.now().toString(),
                "detail", Map.of(def.tabKey(), List.of(line))), Map.of());
        check(no.equals(saved.get("编号")) && "草稿".equals(saved.get("单据状态")), "建单与预览一致");
        var target = Map.<String, Object>of("编号", no);
        actor(reviewer.account());
        blocked(IllegalStateException.class, () -> buttons.callButton(PANEL, "审核", target, Map.of()), "直审不能绕过回填");
        actor(creator.account());
        permissions.requireButton(PANEL, "提交审批");
        var submitted = buttons.callButton(PANEL, "提交审批", target, Map.of());
        var pending = status(db, no);
        String version = PendingApproval.version(pending);
        check("审批中".equals(submitted.get("单据状态")) && version.endsWith("/1")
                && creator.account().equals(pending.get("pending_by")), "提交后进入一级审批");
        var detail = db.queryForMap("SELECT * FROM rd_sample_ext_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
        var patch = Map.of("id", detail.get("id"), "组装要求", "新组装", "性能要求", "新性能",
                "配方及工艺要求", "新配方", "样品数量", 99);
        var decision = Map.<String, Object>of("编号", no, "审批版本", version, "明细回填", List.of(patch));
        blocked(AccessDeniedException.class, () -> permissions.requireButton(PANEL, "审批通过"), "无审批权不能操作按钮");
        blocked(AccessDeniedException.class, () -> buttons.callButton(PANEL, "审批通过", decision, Map.of()),
                "无审批权不能直接调用服务回填");
        check("原配方".equals(db.queryForObject("SELECT 配方及工艺要求 FROM rd_sample_ext_detail WHERE id=?",
                String.class, detail.get("id"))), "越权操作未改变配方");
        actor(reviewer.account());
        permissions.requireButton(PANEL, "审批通过");
        var approved = buttons.callButton(PANEL, "审批通过", decision, Map.of());
        var end = status(db, no);
        check("已审核".equals(approved.get("单据状态")) && "N".equals(end.get("pending"))
                && reviewer.account().equals(end.get("shr")) && end.get("l2_approver") == null
                && PendingApproval.nodeOf(end) != 2, "一次审批完成，无二级待办");
        var head = db.queryForMap("SELECT 申请,审核,确认 FROM rd_sample_ext_head WHERE 单据编号=?", no);
        check(creator.signature().equals(head.get("申请")) && reviewer.signature().equals(head.get("审核"))
                && head.get("确认") == null, "申请和审核落款正确，确认格空白");
        var row = db.queryForMap("SELECT * FROM rd_sample_ext_detail WHERE id=?", detail.get("id"));
        check("新组装".equals(row.get("组装要求")) && "新性能".equals(row.get("性能要求"))
                && "新配方".equals(row.get("配方及工艺要求")) && detail.get("样品数量").equals(row.get("样品数量")),
                "回填三项且不采纳额外的样品数量");
        blocked(IllegalStateException.class, () -> buttons.callButton(PANEL, "审批通过", decision, Map.of()),
                "旧版本不能重复审批");
        var trail = db.queryForList("SELECT action FROM yj_form_approval WHERE panel_code=? AND form_no=? ORDER BY id",
                String.class, PANEL, no);
        check(trail.equals(List.of("SUBMIT", "L1_BACKFILL", "APPROVE")), "仅有提交、回填、审批三条留痕");
        check(db.queryForObject("SELECT COUNT(*) FROM yj_message WHERE 面板编码=? AND 单据编号=?",
                Integer.class, PANEL, no) == 0, "测试单无消息发送");
    }

    private static Map<String, Object> status(JdbcTemplate db, String no) {
        return db.queryForMap("SELECT * FROM yj_doc_status WHERE panel_code=? AND doc_no=?", PANEL, no);
    }
}
