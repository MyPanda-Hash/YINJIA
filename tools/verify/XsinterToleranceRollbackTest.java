package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.StdLibController;
import com.yinjia.mes.controller.XsinterToleranceController;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest.java 一起编译。仅 --rollback-test-db 运行，始终回滚。 */
public class XsinterToleranceRollbackTest {
    private static final String OD = "xsinter.od.tol";
    private static final String ID = "xsinter.id.tol";
    private static final String SNAPSHOT = """
            SELECT id,lib_code,item_code,content,enabled,seq,asp_cancel,asp_user2,asp_time2
            FROM dbo.yj_std_lib WHERE lib_code IN (?,?) ORDER BY id
            """;

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class,
                XsinterToleranceController.class, StdLibController.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var before = db.queryForList(SNAPSHOT, OD, ID);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exerciseDefaults(db, ctx.getBean(XsinterToleranceController.class), ctx.getBean(StdLibController.class));
                });
            } finally {
                check(before.equals(db.queryForList(SNAPSHOT, OD, ID)), "内外径公差库条目和修改记录回滚后均与原值一致");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int insert(JdbcTemplate db, String lib, String item, String value) {
        return db.queryForObject("""
                INSERT INTO dbo.yj_std_lib(lib_code,item_code,content,enabled,seq,asp_cancel,asp_user1,asp_time1)
                OUTPUT inserted.id VALUES (?,?,?,1,20,'N','admin',SYSDATETIME())
                """, Integer.class, lib, item, value);
    }

    private static void verifyDefault(JdbcTemplate db, String lib, int expected) {
        var ids = db.queryForList("""
                SELECT id FROM dbo.yj_std_lib WHERE lib_code=? AND item_code=N'默认' AND seq=0
                """, Integer.class, lib);
        check(expected == 0 ? ids.isEmpty() : ids.equals(java.util.List.of(expected)), lib + " 默认条目 " + ids);
    }

    private static void exerciseDefaults(JdbcTemplate db, XsinterToleranceController api, StdLibController std) {
        int first = insert(db, OD, "默认", "±0.1");
        int second = insert(db, OD, "默认", "±0.2");
        int inner = insert(db, ID, "默认", "±0.3");
        int wrongItem = insert(db, OD, "其他", "±0.4");
        int canceled = insert(db, OD, "默认", "±0.5");
        db.update("UPDATE dbo.yj_std_lib SET asp_cancel='Y' WHERE id=?", canceled);
        check(api.setDefault(Map.of("lib", OD, "id", first)).getCode() == 200, "设置外径默认值");
        api.setDefault(Map.of("lib", ID, "id", inner, "clear", false));
        verifyDefault(db, OD, first);
        verifyDefault(db, ID, inner);
        check(std.remove(Map.of("id", first)).getCode() == 200, "授权用户可停用");
        var all = std.list(OD, null, "1").getData();
        check(all.stream().anyMatch(r -> r.get("id").equals(first))
                && all.stream().noneMatch(r -> r.get("id").equals(canceled) || r.get("id").equals(wrongItem)),
                "维护列表含停用项，过滤已作废和其他分组");
        check(std.list(OD, null, null).getData().stream().noneMatch(r -> r.get("id").equals(first)),
                "业务候选不含停用项");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", OD, "id", first)), "停用条目不可设默认");
        api.setDefault(Map.of("lib", OD, "id", second));
        std.enable(Map.of("id", first));
        verifyDefault(db, OD, second);
        blocked(IllegalStateException.class, () -> api.setDefault(Map.of("lib", OD, "id", first, "clear", true)),
                "历史默认项不能取消新默认");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", OD, "id", inner)), "不可跨公差库");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", "spec.test", "id", first)), "不可操作其他标准库");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", OD, "id", wrongItem)), "不可跨条目组");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", OD, "id", canceled)), "拒绝作废项");
        blocked(IllegalArgumentException.class, () -> api.setDefault(Map.of("lib", OD, "id", first + 0.5)), "拒绝小数编号");
        blocked(IllegalArgumentException.class, () -> std.update(Map.of("id", first, "content", "A".repeat(21))),
                "禁止超长公差");
        blocked(IllegalArgumentException.class, () -> std.add(Map.of("lib", OD, "item", "其他", "content", "±1")),
                "通用新增拒绝公差库其他分组");
        blocked(IllegalArgumentException.class, () -> std.remove(Map.of("id", first + (1L << 32))), "拒绝溢出编号");
        blocked(IllegalArgumentException.class, () -> std.enable(Map.of("id", canceled)), "拒绝恢复已作废项");
        actor("T" + UUID.randomUUID().toString().substring(0, 8));
        blocked(AccessDeniedException.class, () -> api.setDefault(Map.of("lib", OD, "id", first)), "无面板权限不能改默认");
        blocked(AccessDeniedException.class, () -> std.list(OD.toUpperCase(java.util.Locale.ROOT), null, "1"), "权限覆盖大小写别名");
        blocked(AccessDeniedException.class, () -> std.add(Map.of("lib", ID, "item", "默认", "content", "±1")), "禁止越权新增");
        blocked(AccessDeniedException.class, () -> std.update(Map.of("id", second, "lib", "other", "content", "±1")), "伪造库名不能修改默认正文");
        blocked(AccessDeniedException.class, () -> std.remove(Map.of("id", first)), "禁止越权停用");
        blocked(AccessDeniedException.class, () -> std.enable(Map.of("id", first)), "禁止越权启用");
        blocked(AccessDeniedException.class, () -> std.destroy(Map.of("id", second)), "禁止越权删除");
        String other = "test." + UUID.randomUUID().toString().substring(0, 8);
        check(std.add(Map.of("lib", other, "item", "其他组", "content", "A".repeat(21))).getCode() == 200,
                "普通标准库沿用原权限、正文长度及分组");
        var otherRow = std.list(other, null, null).getData().getFirst();
        check(std.update(Map.of("id", otherRow.get("id"), "content", "B")).getCode() == 200, "普通库编辑正常");
        check(std.destroy(Map.of("id", otherRow.get("id"))).getCode() == 200, "普通库删除正常");
        actor("admin");
        verifyDefault(db, OD, second);
        verifyDefault(db, ID, inner);
        db.update("UPDATE dbo.yj_std_lib SET enabled=0 WHERE id=?", second);
        api.setDefault(Map.of("lib", OD, "id", second, "clear", true));
        verifyDefault(db, OD, 0);
        verifyDefault(db, ID, inner);
        api.setDefault(Map.of("lib", ID, "id", inner, "clear", true));
        verifyDefault(db, ID, 0);
    }
}
