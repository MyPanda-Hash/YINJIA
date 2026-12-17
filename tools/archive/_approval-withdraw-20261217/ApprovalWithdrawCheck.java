import com.yinjia.mes.service.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.*;

/** 本机测试库单连接、临时表、全程回滚。执行真实的权限检查和 ButtonService.callButton。 */
class ApprovalWithdrawCheck {
    static final String PANEL = "RD_ASM_BOM", NO = "WITHDRAW-TEST";
    static final String UNDO = "撤回审批", SUBMIT = "提交审批";
    final JdbcTemplate db;
    final ButtonService buttons;
    final PanelPermissionService permissions;

    public static void main(String[] args) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=5";
        try (var raw = DriverManager.getConnection(url, "yinjia",
                Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS"), "YINJIA_SQL_PASS"))) {
            raw.setAutoCommit(false);
            var setup = new JdbcTemplate(new SingleConnectionDataSource(raw, true));
            try {
                check("HSDZ_MES_TEST".equals(setup.queryForObject("SELECT DB_NAME()", String.class)), "仅允许测试库");
                setup.execute("""
                    SELECT TOP (0) panel_code, doc_no, shr, shsj, canceled, stopped, pending, pending_by,
                        pending_at, archived, deleting, modify_state, modify_req_by, modify_req_at,
                        modify_appr_by, modify_appr_at, modify_reason, approve_node, l2_approver, effective,
                        erp_close_state, saved, update_at INTO #yj_doc_status FROM dbo.yj_doc_status;
                    SELECT TOP (0) * INTO #yj_form_approval FROM dbo.yj_form_approval;
                    SELECT 'WITHDRAW-TEST' AS doc_no, 'other' AS asp_user1, 'N' AS asp_cancel INTO #paper;
                    SELECT username, role_id, is_admin INTO #yj_user FROM (VALUES
                        ('owner',1,'N'),('other',2,'N'),('admin',3,'Y'),('viewer',4,'N')
                    ) u(username, role_id, is_admin);
                    SELECT 'RD_ASM_BOM' AS panel_code, role_id, perms, 'N' AS can_approve INTO #yj_role_panel
                        FROM (VALUES (1,'view,add'),(2,'view,modify'),(4,'view')) p(role_id,perms);
                    INSERT INTO #yj_doc_status (panel_code,doc_no,saved,canceled,stopped,pending,archived,
                        deleting,modify_state,effective,update_at)
                        VALUES ('RD_ASM_BOM','WITHDRAW-TEST','Y','N','N','N','N','N','N','N',GETDATE());
                    """);
                new ApprovalWithdrawCheck(isolate(raw)).run();
            } finally {
                SecurityContextHolder.clearContext();
                raw.rollback();
                check(setup.queryForObject("""
                    SELECT COUNT(*) FROM (VALUES ('#paper'),('#yj_doc_status'),('#yj_form_approval'),
                        ('#yj_user'),('#yj_role_panel')) t(n) WHERE OBJECT_ID('tempdb..'+n) IS NOT NULL
                    """, Integer.class) == 0, "回滚后仍有临时表");
                System.out.println("PASS rollback, 0 temporary tables remaining");
            }
        }
    }

    // 仅将表名指向同连接的临时副本。未识别的写入在交给驱动前中止。
    static Connection isolate(Connection raw) {
        return (Connection) Proxy.newProxyInstance(ApprovalWithdrawCheck.class.getClassLoader(),
                new Class<?>[]{Connection.class}, (proxy, method, args) -> {
            switch (method.getName()) {
                case "createStatement", "prepareCall", "commit" -> throw new AssertionError(method.getName());
                case "prepareStatement" -> {
                    String sql = ((String) args[0]).stripLeading()
                            .replaceAll("(?i)\\b(yj_doc_status|yj_form_approval|yj_user|yj_role_panel)\\b", "#$1");
                    check(sql.matches("(?is)(SELECT|(?:INSERT INTO|UPDATE|MERGE) #yj_(?:doc_status|form_approval))\\b.*"),
                            "未识别的 SQL " + sql);
                    args[0] = sql;
                }
            }
            try { return method.invoke(raw, args); }
            catch (InvocationTargetException e) { throw e.getCause(); }
        });
    }

    ApprovalWithdrawCheck(Connection conn) throws Exception {
        db = new JdbcTemplate(new SingleConnectionDataSource(conn, true));
        var registry = new PanelRegistry(db) {
            @Override public PanelDef panel(String code) {
                return new PanelDef(code, code, null, null, "doc", null, "#paper", "doc_no",
                        null, "doc_no", null, null, null, null, null, null, List.of());
            }
        };
        permissions = new PanelPermissionService(db, registry);
        var messages = new MessageService(db, registry) {
            @Override public int sendToApprovers(String panel, String event, String no,
                                                Map<String, Object> params, String actor) { return 0; }
        };
        Map<Class<?>, Object> deps = Map.of(JdbcTemplate.class, db, PanelRegistry.class, registry,
                PanelPermissionService.class, permissions, WoReportService.class, new WoReportService(db, null),
                MessageService.class, messages);
        var ctor = ButtonService.class.getConstructors()[0];
        buttons = (ButtonService) ctor.newInstance(Arrays.stream(ctor.getParameterTypes()).map(deps::get).toArray());
    }

    Map<String,Object> call(String user, String button, String version) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(user, null, List.of()));
        permissions.requireButton(PANEL, button);
        Map<String,Object> form = new HashMap<>(Map.of("编号", NO, "提交人", user, "单据状态", "审批中"));
        if (version != null) form.put("审批版本", version);
        return buttons.callButton(PANEL, button, form, Map.of());
    }

    List<?> snapshot() {
        return List.of(db.queryForList("SELECT * FROM yj_doc_status WHERE doc_no=?", NO),
                db.queryForList("SELECT * FROM yj_form_approval WHERE form_no=? ORDER BY id", NO));
    }

    void deny(String label, Class<? extends RuntimeException> error, Runnable fn) {
        var before = snapshot();
        try { fn.run(); throw new AssertionError("意外放行 " + label); }
        catch (RuntimeException e) {
            if (!error.isInstance(e)) throw e;
            if (label.startsWith("重提后") || label.equals("旧版本撤回"))
                check("单据状态已变化，请刷新后重试".equals(e.getMessage()), label + " 未命中版本校验");
            check(before.equals(snapshot()), label + " 拒绝后状态或留痕有变化");
        }
        System.out.println("PASS " + label);
    }

    void success(String user, String action, String expected) {
        success(user, action, expected, null);
    }

    void success(String user, String action, String expected, String version) {
        var result = call(user, action, version);
        check(expected.equals(result.get("单据状态")), "状态错误 " + result);
        if (UNDO.equals(action)) {
            check(db.queryForObject("""
                    SELECT COUNT(*) FROM yj_doc_status WHERE doc_no=? AND pending='N' AND saved='Y'
                    AND pending_by IS NULL AND pending_at IS NULL AND approve_node IS NULL AND l2_approver IS NULL
                    """, Integer.class, NO) == 1, "撤回后仍有待审信息");
        }
        System.out.println("PASS " + user + " " + action + " → " + expected);
    }

    void run() {
        deny("只读角色不能撤回", AccessDeniedException.class, () -> call("viewer", UNDO, null));
        deny("填写人没有审核权", AccessDeniedException.class, () -> call("owner", "审批通过", null));
        success("owner", SUBMIT, "审批中");
        // 保存即送审的历史记录中 approve_node 可以为空。
        db.update("UPDATE yj_doc_status SET approve_node=NULL, pending_at='20000101' WHERE doc_no=?", NO);
        String firstVersion = "2000-01-01T00:00/1";
        for (String user : List.of("other", "admin"))
            deny(user + " 伪造提交人", AccessDeniedException.class, () -> call(user, UNDO, null));
        deny("旧版本撤回", IllegalStateException.class, () -> call("owner", UNDO, "stale"));
        success("owner", UNDO, "草稿", firstVersion);
        deny("重复撤回", IllegalStateException.class, () -> call("owner", UNDO, null));
        success("other", SUBMIT, "审批中");
        for (String action : List.of("审批通过", "审批驳回"))
            deny("重提后拒绝旧页面" + action, IllegalStateException.class, () -> call("admin", action, firstVersion));
        deny("前轮提交人", AccessDeniedException.class, () -> call("owner", UNDO, null));
        success("other", UNDO, "草稿");
        check(db.queryForList("""
                SELECT action + '/' + result + '/' + operator FROM yj_form_approval WHERE form_no=? ORDER BY id
                """, String.class, NO).equals(List.of("SUBMIT/PENDING/owner", "WITHDRAW/WITHDRAWN/owner",
                "SUBMIT/PENDING/other", "WITHDRAW/WITHDRAWN/other")), "审批历史错误");
        db.update("UPDATE yj_doc_status SET modify_state='Y' WHERE doc_no=?", NO);
        success("owner", SUBMIT, "审批中");
        success("owner", UNDO, "修改中");
        success("owner", SUBMIT, "审批中");
        db.update("UPDATE yj_doc_status SET modify_state='N',approve_node=2,l2_approver='admin' WHERE doc_no=?", NO);
        deny("首审已通过", IllegalStateException.class, () -> call("owner", UNDO, null));
        db.update("UPDATE yj_doc_status SET pending='N',approve_node=NULL,shr='admin' WHERE doc_no=?", NO);
        deny("已审核", IllegalStateException.class, () -> call("owner", UNDO, null));
        db.update("UPDATE yj_doc_status SET pending='Y',approve_node=1,shr=NULL,canceled='Y' WHERE doc_no=?", NO);
        deny("已作废", IllegalStateException.class, () -> call("owner", UNDO, null));
        db.update("UPDATE yj_doc_status SET canceled='N',l2_approver=NULL WHERE doc_no=?", NO);
        db.update("UPDATE yj_form_approval SET operator='other' WHERE id=(SELECT MAX(id) FROM yj_form_approval WHERE form_no=?)", NO);
        deny("留痕提交人与状态不符", IllegalStateException.class, () -> call("owner", UNDO, null));
        db.update("UPDATE yj_form_approval SET operator='owner', result='REJECTED' WHERE id=(SELECT MAX(id) FROM yj_form_approval WHERE form_no=?)", NO);
        deny("末条留痕无效", IllegalStateException.class, () -> call("owner", UNDO, null));
    }

    static void check(boolean valid, String reason) {
        if (!valid) throw new AssertionError(reason);
    }
}
