package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.service.ProductBomApprovalService.Content;
import com.yinjia.mes.service.ProductBomApprovalService.Sheet;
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
import static com.yinjia.mes.service.ProductBomApprovalService.PANEL;
import static com.yinjia.mes.service.ProductBomApprovalService.TRAIL;

/** 与 MoldInspectionRollbackTest 一起编译。默认离线，--rollback-test-db 仅连接本机测试库。 */
public class ProductBomApprovalRollbackTest {
    static final Map<String, String> SIZE = Map.of("整体外径", "48±0.5", "整体内径", "16±0.2", "整体长度", "180±1",
            "炭棒外径", "40±0.5", "炭棒内径", "12±0.2", "炭棒长度", "155±1");
    static final Map<String, String> PART = Map.of("物料编号", "DEMO", "物料名称", "示例件", "尺寸规格", "48×180", "数量", "1");

    public static void main(String[] args) {
        Content saved = Content.of(SIZE, List.of(PART));
        check(!saved.empty() && saved.fingerprint().length() == 64, "规格与 BOM 内容指纹");
        check(!PANEL.equals(TRAIL), "整单与单独确认留痕隔离");
        check(Content.of(Map.of(), List.of(PART)).empty()
                && Content.of(SIZE, List.of(Map.of("序号", 1))).empty(), "空尺寸和占位明细不能签认");
        var head = new LinkedHashMap<>(SIZE);
        head.put("备注", "备注变动");
        check(saved.equals(Content.of(head, List.of(PART, Map.of("序号", "2")))), "其它章节及空占位行不撤销确认");
        for (String key : SIZE.keySet()) {
            var changed = new LinkedHashMap<>(SIZE);
            changed.put(key, "新尺寸");
            check(!saved.fingerprint().equals(Content.of(changed, List.of(PART)).fingerprint()), key + " 变更需重审");
        }
        for (String key : PART.keySet()) {
            var changed = new LinkedHashMap<>(PART);
            changed.put(key, "新值");
            check(!saved.fingerprint().equals(Content.of(SIZE, List.of(changed)).fingerprint()), key + " 变更需重审");
        }
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        String no = "TBOM-" + UUID.randomUUID().toString().substring(0, 12);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            JdbcTemplate db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            check(remaining(db, no) == 0, "临时单号未占用 " + no);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                    tx.setRollbackOnly();
                    exercise(ctx, db, no);
                });
            } finally {
                check(remaining(db, no) == 0, no + " 回滚后头、行、状态、整单与专项审批记录均为 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    static int remaining(JdbcTemplate db, String no) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM rd_prod_info_head WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM rd_prod_info_detail WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code IN (?,?) AND form_no=?)
                """, Integer.class, no, no, PANEL, no, PANEL, TRAIL, no);
    }

    static void exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String no) {
        var registry = ctx.getBean(PanelRegistry.class);
        var buttons = ctx.getBean(ButtonService.class);
        var service = ctx.getBean(ProductBomApprovalService.class);
        var sheet = new Sheet(no, SIZE, List.of(PART));
        var payload = new LinkedHashMap<String, Object>(SIZE);
        payload.put("编号", no);
        payload.put("产品编号", no);
        payload.put("detail", Map.of("items", List.of(new LinkedHashMap<>(PART))));
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check("PENDING".equals(service.status(sheet).state()), "从真实字段和物理列读取未确认状态");

        // 在临时单上构造首审提交。用实际撤回入口验证专项操作不能冒充整单审批或覆盖提交记录。
        submit(db, no);
        actor(no);
        var regular = new ProductBomApprovalService(db, registry, permission(db, registry, "audit", "specapprove"));
        blocked(AccessDeniedException.class, () -> regular.approve(sheet), "整单审批和规格书批准不包含专项权限");
        var reviewer = new ProductBomApprovalService(db, registry, permission(db, registry, "bomapprove"));
        blocked(IllegalStateException.class, () -> reviewer.approve(new Sheet(no, SIZE, List.of())),
                "拒绝过期页面或部分明细");
        var stamp = reviewer.approve(sheet);
        check("APPROVED".equals(stamp.state()) && no.equals(stamp.operator()) && !stamp.time().isBlank(),
                "仅持专项权限即可确认，操作人取自服务端身份");
        check(stamp.equals(reviewer.approve(sheet)), "重复请求保留首次确认人和时间");
        actor("admin");
        var history = buttons.queryApprovalHistory(PANEL, no);
        check(history.size() == 2 && history.stream().anyMatch(r -> "BOM_APPROVE".equals(r.get("action"))
                && "".equals(r.get("opinion")) && r.get("nodeNo") == null), "审批情况只追加一次，不泄露指纹或冒充首审");
        buttons.callButton(PANEL, "撤回审批", Map.of("编号", no), Map.of());
        check(stamp.equals(service.status(sheet)), "撤回整单保留确认");
        submit(db, no);
        check(stamp.equals(service.status(sheet)), "重新送审保留确认");
        buttons.callButton(PANEL, "撤回审批", Map.of("编号", no), Map.of());

        payload.put("备注", "仅改备注");
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check(stamp.equals(service.status(sheet)), "保存其他章节不丢确认");
        payload.put("整体长度", "200±1");
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check("STALE".equals(service.status(sheet).state()), "旧尺寸不得显示已确认");
        payload.put("整体长度", SIZE.get("整体长度"));
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check("CHANGED".equals(service.status(sheet).state()), "改回原值也须重新确认");
        check("APPROVED".equals(service.approve(sheet).state()), "管理员可重新签认");
        var updated = new LinkedHashMap<>(PART);
        updated.put("数量", "2");
        payload.put("detail", Map.of("items", List.of(new LinkedHashMap<>(updated))));
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check("CHANGED".equals(service.status(new Sheet(no, SIZE, List.of(updated))).state()), "改 BOM 数量后失效");
        check(buttons.queryApprovalHistory(PANEL, no).stream().filter(r -> "BOM_EXPIRE".equals(r.get("action"))).count() == 2,
                "尺寸和 BOM 两次改动均有失效留痕");
    }

    // 只替换角色词的来源，不改任何账号、角色或授权数据。实际 requireAnyPerm 仍检查面板和权限词。
    static PanelPermissionService permission(JdbcTemplate db, PanelRegistry registry, String... words) {
        return new PanelPermissionService(db, registry) {
            public Set<String> visiblePanels(String user) { return Set.of(PANEL); }
            public Map<String, Set<String>> permsOf(String user) { return Map.of(PANEL, Set.of(words)); }
        };
    }

    static void submit(JdbcTemplate db, String no) {
        check(db.update("UPDATE yj_doc_status SET pending='Y', pending_by='admin', pending_at=GETDATE(), approve_node=1"
                + " WHERE panel_code=? AND doc_no=?", PANEL, no) == 1, "仅本次临时单进入审批中");
        db.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, create_time)"
                + " VALUES (?, ?, 'SUBMIT','PENDING',1,'admin',SYSDATETIME())", PANEL, no);
    }
}
