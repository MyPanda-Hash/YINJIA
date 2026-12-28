package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 一起编译。仅 --rollback-test-db 进入本机测试库的回滚事务。 */
public class ProdMoldAddRollbackTest {
    private static final String USER = "liulei", PANEL = "PROD_MOLD";

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor(USER);
        String model = "M-" + UUID.randomUUID().toString().substring(0, 12);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var perms = ctx.getBean(PanelPermissionService.class);
            var original = perms.permsOf(USER);
            check(Set.of("view", "query").equals(original.get(PANEL)), "liulei 初始只有生产模具查看、查询权限");
            int role = db.queryForObject("SELECT role_id FROM yj_user WHERE username=?", Integer.class, USER);
            var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
            check("rd_sinter_tolerance".equals(def.lineTable()) && "型号".equals(def.byLabel("炭棒尺寸").col()),
                    "生产模具表及炭棒尺寸物理列与元数据一致");
            check(countRows(db, model) == 0, "临时型号未占用 " + model);
            int logs = countLogs(db);
            int[] temp = { -1 };
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                    tx.setRollbackOnly();
                    var buttons = ctx.getBean(ButtonService.class);
                    var row = Map.of("车间", "1", "炭棒尺寸", model, "外模规格", "46", "中心杆规格", "26",
                            "炭棒外径尺寸", "45", "炭棒外径公差", "±0.5", "炭棒内径尺寸", "25",
                            "炭棒内径公差", "±0.2", "可生产炭棒长度范围", "100-200", "模具数量", "2");
                    Runnable save = () -> buttons.callButton(PANEL, "保存",
                            new LinkedHashMap<>(Map.of("detail", Map.of(def.tabKey(), List.of(new LinkedHashMap<>(row))))),
                            Map.of("只提交改动行", true));
                    blocked(AccessDeniedException.class, () -> perms.requireButton(PANEL, "新增"), "新增按钮拒绝");
                    blocked(AccessDeniedException.class, save, "直接保存新增行也拒绝");
                    check(countRows(db, model) == 0 && countLogs(db) == logs, "拒绝后无模具行和日志");

                    // 临时克隆该用户的角色，原共享角色与其他账号均不修改。
                    temp[0] = db.queryForObject("INSERT INTO yj_role(role_code,role_name,is_admin)"
                            + " OUTPUT INSERTED.id VALUES (?,?,'N')", Integer.class, model, model);
                    db.update("INSERT INTO yj_role_panel(role_id,panel_code,can_approve,perms)"
                            + " SELECT ?,panel_code,can_approve,perms FROM yj_role_panel WHERE role_id=?", temp[0], role);
                    check(db.update("UPDATE yj_role_panel SET perms='view,query,add' WHERE role_id=? AND panel_code=?",
                            temp[0], PANEL) == 1 && db.update("UPDATE yj_user SET role_id=? WHERE username=? AND role_id=?",
                            temp[0], USER, role) == 1, "仅临时角色生产模具授权行和目标用户各一行");
                    var expected = new LinkedHashMap<>(original);
                    expected.put(PANEL, Set.of("view", "query", "add"));
                    check(expected.equals(perms.permsOf(USER)), "权限矩阵仅生产模具增加 add");
                    perms.requireButton(PANEL, "新增");
                    perms.requireButton(PANEL, "保存");
                    save.run();
                    check(countRows(db, model) == 1 && countLogs(db) == logs + 1, "新增模具、档案日志各一行");
                    var res = ctx.getBean(QueryService.class).queryFormDataList(PANEL, "", Map.of("炭棒尺寸", model), 1, 50);
                    var doc = (Map<?, ?>) ((List<?>) res.get("list")).getFirst();
                    var items = (List<?>) ((Map<?, ?>) doc.get("detail")).get(def.tabKey());
                    check(items.size() == 1, "按临时型号查询仅一行");
                    var actual = (Map<?, ?>) items.getFirst();
                    row.forEach((key, value) -> check(value.equals(String.valueOf(actual.get(key)).trim()), key + " 回读一致"));
                });
            } finally {
                check(original.equals(perms.permsOf(USER)) && role == db.queryForObject(
                        "SELECT role_id FROM yj_user WHERE username=?", Integer.class, USER), "回滚后用户角色和权限完全恢复");
                check(db.queryForObject("SELECT COUNT(*) FROM yj_role WHERE role_code=?", Integer.class, model) == 0
                        && db.queryForObject("SELECT COUNT(*) FROM yj_role_panel WHERE role_id=?", Integer.class, temp[0]) == 0,
                        "临时角色和授权残留 0");
                check(countRows(db, model) == 0 && countLogs(db) == logs, "模具行和新增日志残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int countRows(JdbcTemplate db, String model) {
        return db.queryForObject("SELECT COUNT(*) FROM rd_sinter_tolerance WHERE [型号]=?", Integer.class, model);
    }

    private static int countLogs(JdbcTemplate db) {
        return db.queryForObject("SELECT COUNT(*) FROM yj_archive_change_log WHERE panel_code=? AND user_name=?",
                Integer.class, PANEL, USER);
    }
}
