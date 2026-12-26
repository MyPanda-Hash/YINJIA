package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.AuthController;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 同编译。仅 --rollback-test-db，复用其本机测试库 URL 白名单。 */
public class SampleStockRollbackTest {
    @org.springframework.transaction.annotation.EnableTransactionManagement(proxyTargetClass = true)
    static class ClassProxies {}
    private final String sourcePanel;
    private final String table;
    private final String spec;
    private static final String IN = "FINISH_IN", OUT = "SALE_OUT";
    private static final String CUSTOMER = "样品生单回滚客户";
    private final String no = "SP" + UUID.randomUUID().toString().substring(0, 12);
    private final JdbcTemplate db;
    private final PxRuntimeService runtime;
    private final AuthController auth;
    private final SysAdminService admin;
    private final String owner = no + "A", peer = no + "B";
    private int roleId;

    private SampleStockRollbackTest(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String panel) {
        sourcePanel = panel;
        boolean nd = panel.equals("RD_SAMPLE_ND");
        table = nd ? "rd_sample_nondev" : "rd_sample_ext";
        spec = nd ? "炭棒规格" : "产品整体规格";
        this.db = db;
        runtime = ctx.getBean(PxRuntimeService.class);
        admin = ctx.getBean(SysAdminService.class);
        // 只调用内部账号的 userinfo，不登录、不切换测试账套或写登录日志。
        auth = new AuthController(db, null, null, null, null, true);
    }

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("仅允许 --rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(ClassProxies.class, MoldInspectionRollbackTest.class);
            ctx.registerBean(org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder.class,
                    () -> new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder());
            ctx.refresh();
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅本机测试账套");
            for (String panel : List.of("RD_SAMPLE_EXT", "RD_SAMPLE_ND")) {
                actor("admin");
                System.out.println(panel);
                run(ctx, db, panel);
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static void run(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String panel) {
        var test = new SampleStockRollbackTest(ctx, db, panel);
        var before = test.snapshot();
        try {
            new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                tx.setRollbackOnly();
                test.exercise();
            });
        } finally {
            check(before.equals(test.snapshot()), "回滚后源单、目标单、状态、占用、临时角色、权限和账号均还原");
        }
    }

    private Map<String, Object> snapshot() {
        return db.queryForMap("""
                SELECT (SELECT COUNT(*) FROM %s_head WHERE 单据编号=?) src,
                       (SELECT COUNT(*) FROM %s_detail WHERE 单据编号=?) lines,
                       (SELECT COUNT(*) FROM bd_finish_in WHERE 匹配来源单号=?) receipts,
                       (SELECT COUNT(*) FROM bd_sale_out WHERE 匹配来源单号=?) shipments,
                       (SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code=? AND source_form_no=?) links,
                       (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?) states,
                       (SELECT COUNT(*) FROM yj_user WHERE username IN (?,?)) accounts,
                       (SELECT COUNT(*) FROM yj_role WHERE role_code=?) roles,
                       (SELECT COUNT(*) FROM yj_role_panel WHERE role_id=? AND role_id>0) panel_count
                """.formatted(table, table), no, no, no, no, sourcePanel, no, sourcePanel, no, owner, peer, no, roleId);
    }

    private void createRole() {
        admin.roleSave(Map.of("roleCode", no, "roleName", no));
        roleId = db.queryForObject("SELECT id FROM yj_role WHERE role_code=?", Integer.class, no);
        for (String name : List.of(owner, peer))
            admin.userSave(Map.of("userName", name, "password", UUID.randomUUID().toString(), "roleId", roleId));
        actor(owner);
        blocked(AccessDeniedException.class, () -> admin.saveRolePanels(roleId, List.of()), "普通用户不能维护角色权限");
    }

    private void grant(String source, String receipt) {
        actor("admin");
        admin.saveRolePanels(roleId, List.of(
                Map.of("panelCode", sourcePanel, "perms", source),
                Map.of("panelCode", IN, "perms", receipt),
                Map.of("panelCode", OUT, "perms", "view,add,samplein,sampleout")));
        var panels = admin.grantedPanels(roleId);
        check(panels.stream().anyMatch(p -> sourcePanel.equals(p.get("panelCode")) && source.equals(p.get("perms")))
                && panels.stream().anyMatch(p -> OUT.equals(p.get("panelCode")) && "view,add".equals(p.get("perms"))),
                "角色回显 " + source + "，其他面板过滤样品生单词并保留原权限");
        for (String name : List.of(owner, peer)) {
            actor(name);
            var perms = (Map<?, ?>) auth.userinfo().getData().get("panelPerms");
            check(source.equals(perms.get(sourcePanel)), "同角色账号 " + name + " 刷新权限得到 " + source);
        }
        actor(owner);
    }

    private Map<String, Object> generate(String panel) {
        return runtime.callButton(sourcePanel, IN.equals(panel) ? "生成产成品入库单" : "生成销售出库单",
                Map.of("编号", no), Map.of());
    }

    private void denied(String panel, String reason) {
        blocked(AccessDeniedException.class, () -> generate(panel), reason);
    }

    private void exercise() {
        createRole();
        grant("view,samplein", "view,add");
        db.update("INSERT INTO " + table + "_head(单据编号,单据日期,客户名称,asp_user1,asp_cancel)"
                + " VALUES(?,GETDATE(),?,?,'N')", no, CUSTOMER, owner);
        for (int qty : List.of(3, 7))
            db.update("INSERT INTO " + table + "_detail(单据编号," + spec + ",样品数量,asp_user1,asp_cancel)"
                    + " VALUES(?,?,?,?,'N')", no, "SP-" + qty, String.valueOf(qty), owner);
        db.update("INSERT INTO yj_doc_status(panel_code,doc_no,saved,update_at) VALUES(?,?,'Y',GETDATE())", sourcePanel, no);
        blocked(IllegalStateException.class, () -> generate(IN), "已授权但源单未审核");
        // 仅模拟这一张临时源单已审，避免审批通知。两种下游均通过真实按钮生成。
        db.update("UPDATE yj_doc_status SET shr='admin' WHERE panel_code=? AND doc_no=?", sourcePanel, no);
        grant("view", "view,add");
        denied(IN, "无角色授权不能入库");
        denied(OUT, "无角色授权不能出库");
        grant("view,samplein", "view,add");
        denied(OUT, "仅有入库授权不能出库");
        grant("query,samplein", "view,add");
        denied(IN, "缺源单可见权");
        grant("view,samplein", "add");
        denied(IN, "缺目标可见权");
        grant("view,samplein", "view");
        denied(IN, "缺目标新增权");
        grant("view,samplein", "view,add");
        db.update("UPDATE " + table + "_head SET asp_user1='admin' WHERE 单据编号=?", no);
        if ("RD_SAMPLE_EXT".equals(sourcePanel)) denied(IN, "无全看权不能凭单号生成他人单据");
        db.update("UPDATE " + table + "_head SET asp_user1=? WHERE 单据编号=?", owner, no);
        check(db.queryForObject("SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code=? AND source_form_no=?",
                Integer.class, sourcePanel, no) == 0, "拒绝路径未占用来源");

        String receipt = draft(IN);
        grant("view,view_all,samplein", "view,add");
        actor(peer);
        check(receipt.equals(generate(IN).get("编号")), "同角色第二人具备全看权时可取回入库草稿");
        grant("view,view_all,sampleout", "view,add");
        actor(peer);
        denied(IN, "角色改授出库后第二人立即失去入库权");
        actor(owner);
        denied(IN, "撤回入库授权后不能取回已有草稿");
        String shipment = draft(OUT);
        check(CUSTOMER.equals(db.queryForObject("SELECT 客户 FROM bd_sale_out WHERE 单据编号=? AND 匹配来源单号=?",
                String.class, shipment, no)), "销售出库按源单带入客户");
        grant("view", "view,add");
        denied(OUT, "撤回出库授权立即生效");
        actor("admin");
        check(receipt.equals(generate(IN).get("编号")) && shipment.equals(generate(OUT).get("编号")),
                "管理员无需额外授权即可取回两个方向草稿");
        grant("view,view_all,samplein,sampleout", "view,add");
        actor("admin");
        int peerId = db.queryForObject("SELECT id FROM yj_user WHERE username=?", Integer.class, peer);
        admin.userSave(Map.of("id", peerId, "userName", peer, "roleId", roleId, "enabled", 0));
        actor(peer);
        denied(IN, "停用账号不能沿用角色入库权");
        denied(OUT, "停用账号不能沿用角色出库权");
        actor(owner);
        runtime.callButton(IN, "删除", Map.of("编号", receipt), Map.of());
        check(links(IN, receipt, "RELEASED") == 2 && links(OUT, shipment, "ACTIVE") == 2,
                "删除入库草稿只释放入库方向");
        db.update("UPDATE " + table + "_detail SET 样品数量=N'3箱' WHERE 单据编号=? AND " + spec + "=N'SP-3'", no);
        blocked(IllegalArgumentException.class, () -> generate(IN), "不能将数量文本转成零或不完整数量");
        db.update("UPDATE " + table + "_detail SET 样品数量=N'3' WHERE 单据编号=? AND " + spec + "=N'SP-3'", no);
        check(!receipt.equals(draft(IN)), "释放后可重新生成入库草稿");
        check(shipment.equals(generate(OUT).get("编号")), "入库再生不影响出库单");
    }

    private String draft(String panel) {
        var created = generate(panel);
        String target = (String) created.get("编号");
        check(target != null && !target.isBlank() && panel.equals(created.get("gotoPanel"))
                && Boolean.FALSE.equals(created.get("已存在")) && "草稿".equals(created.get("单据状态")),
                panel + " 新建待补充草稿");
        var again = generate(panel);
        check(Boolean.TRUE.equals(again.get("已存在")) && target.equals(again.get("编号"))
                && links(panel, target, "ACTIVE") == 2, panel + " 重复请求复用原单且只占用两行");
        String sql = IN.equals(panel) ? """
                SELECT l.规格型号,l.实收数量,l.产品编码 FROM bl_finish_in l JOIN bd_finish_in h ON h.单据编号=l.单据编号
                WHERE h.单据编号=? AND h.匹配来源单号=? ORDER BY l.id
                """ : """
                SELECT l.规格型号,l.数量,l.存货编码 FROM bl_sale_out l JOIN bd_sale_out h ON h.单据编号=l.单据编号
                WHERE h.单据编号=? AND h.匹配来源单号=? ORDER BY l.id
                """;
        var rows = db.query(sql, (rs, i) -> rs.getString(1) + "/" + rs.getBigDecimal(2).intValueExact()
                + "/" + rs.getString(3), target, no);
        check(rows.equals(List.of("SP-3/3/" + no + "-01", "SP-7/7/" + no + "-02")),
                panel + " 按源单逐行带入规格、数量、产品编码和来源单号");
        return target;
    }

    private int links(String panel, String target, String state) {
        return db.queryForObject("""
                SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code=? AND source_form_no=?
                   AND target_panel_code=? AND target_form_no=? AND link_status=?
                """, Integer.class, sourcePanel, no, panel, target, state);
    }
}
