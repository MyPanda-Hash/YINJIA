package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.service.ProductBomApprovalService.Content;
import com.yinjia.mes.service.ProductBomApprovalService.Progress;
import com.yinjia.mes.service.ProductBomApprovalService.Sheet;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.lang.reflect.Proxy;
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
        String product = "TBOM-" + UUID.randomUUID().toString().substring(0, 12);
        String[] created = new String[1];
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            JdbcTemplate db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            check(db.queryForObject("SELECT COUNT(*) FROM rd_prod_info_head WHERE 产品编号=?", Integer.class, product) == 0,
                    "临时产品编号未占用 " + product);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                    tx.setRollbackOnly();
                    exercise(ctx, db, product, created);
                });
            } finally {
                if (created[0] != null) check(remaining(db, created[0]) == 0,
                        created[0] + " 回滚后头、行、状态、租约、整单与专项审批记录均为 0");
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
                     + (SELECT COUNT(*) FROM yj_doc_edit_lease WHERE panel_code=? AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code IN (?,?) AND form_no=?)
                """, Integer.class, no, no, PANEL, no, PANEL, no, PANEL, TRAIL, no);
    }

    static void exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String product, String[] created) {
        var registry = ctx.getBean(PanelRegistry.class);
        var buttons = ctx.getBean(ButtonService.class);
        var service = ctx.getBean(ProductBomApprovalService.class);
        var edits = ctx.getBean(DocEditService.class);
        var payload = new LinkedHashMap<String, Object>(SIZE);
        payload.put("产品编号", product);
        payload.put("detail", Map.of("items", List.of(new LinkedHashMap<>(PART))));
        var draft = buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        String no = created[0] = (String) draft.get("编号");
        payload.put("编号", no);
        var sheet = new Sheet(no, SIZE, List.of(PART));
        check("草稿".equals(draft.get("单据状态")) && draft.get("__editLease") != null, "新建草稿自动发号并获得编辑权");
        edits.edit(new DocEditService.Command(PANEL, no, "release", (String) draft.get("__editLease"), null), "admin");
        check("PENDING".equals(service.status(sheet).state()), "从真实字段和物理列读取未确认状态");
        checkUnsignedProgress(service, no, "PENDING");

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
        var expected = new Progress("APPROVED", stamp.operator(), stamp.time());
        check(expected.equals(service.progressByDoc().get(no)), "产品进度与专项审批的签认人和时间一致");
        var products = (List<?>) ctx.getBean(RdDevProductService.class).overview().get("products");
        var row = products.stream().map(item -> (Map<?, ?>) item)
                .filter(item -> no.equals(item.get("单据编号"))).findFirst().orElseThrow();
        check(expected.equals(row.get("bomApproval")) && row.get("nodes") instanceof List<?> nodes
                && nodes.size() == 4 && Integer.valueOf(0).equals(row.get("doneCount")),
                "产品进度按单号展示专项审核，签认不计入四个受控文件的完成数");
        var history = buttons.queryApprovalHistory(PANEL, no);
        check(history.size() == 2 && history.stream().anyMatch(r -> "BOM_APPROVE".equals(r.get("action"))
                && "".equals(r.get("opinion")) && r.get("nodeNo") == null), "审批情况只追加一次，不泄露指纹或冒充首审");
        buttons.callButton(PANEL, "撤回审批", Map.of("编号", no), Map.of());
        check(stamp.equals(service.status(sheet)), "撤回整单保留确认");
        submit(db, no);
        check(stamp.equals(service.status(sheet)), "重新送审保留确认");
        stamp = exerciseRevoke(db, buttons, service, regular, reviewer, sheet, stamp.approvalId());
        buttons.callButton(PANEL, "撤回审批", Map.of("编号", no), Map.of());

        var current = edits.edit(new DocEditService.Command(PANEL, no, "status", null, null), "admin");
        var lease = edits.edit(new DocEditService.Command(PANEL, no, "acquire", null, current.revision()), "admin");
        check(lease.granted(), "撤回后按最新版本重新获得编辑权");
        payload.put("备注", "仅改备注");
        long revision = saveDraft(buttons, payload, lease.leaseId(), lease.revision());
        check(stamp.equals(service.status(sheet)), "保存其他章节不丢确认");
        payload.put("整体长度", "200±1");
        revision = saveDraft(buttons, payload, lease.leaseId(), revision);
        check("STALE".equals(service.status(sheet).state()), "旧尺寸不得显示已确认");
        payload.put("整体长度", SIZE.get("整体长度"));
        revision = saveDraft(buttons, payload, lease.leaseId(), revision);
        check("CHANGED".equals(service.status(sheet).state()), "改回原值也须重新确认");
        checkUnsignedProgress(service, no, "CHANGED");
        check("APPROVED".equals(service.approve(sheet).state()), "管理员可重新签认");
        var updated = new LinkedHashMap<>(PART);
        updated.put("数量", "2");
        payload.put("detail", Map.of("items", List.of(new LinkedHashMap<>(updated))));
        saveDraft(buttons, payload, lease.leaseId(), revision);
        check("CHANGED".equals(service.status(new Sheet(no, SIZE, List.of(updated))).state()), "改 BOM 数量后失效");
        checkUnsignedProgress(service, no, "CHANGED");
        check(buttons.queryApprovalHistory(PANEL, no).stream().filter(r -> "BOM_EXPIRE".equals(r.get("action"))).count() == 2,
                "尺寸和 BOM 两次改动均有失效留痕");
        check(db.update("UPDATE rd_prod_info_detail SET asp_cancel='Y' WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", no) == 1,
                "仅将本次临时单的唯一有效明细标为作废");
        check("EMPTY".equals(service.status(new Sheet(no, SIZE, List.of())).state()), "缺少有效明细时待填写");
        checkUnsignedProgress(service, no, "EMPTY");
    }

    static void checkUnsignedProgress(ProductBomApprovalService service, String no, String state) {
        check(new Progress(state, "", "").equals(service.progressByDoc().get(no)),
                "产品进度 " + state + " 不显示历史签认人和时间");
    }

    // 只在保存请求内携带租约。普通「保存」会自动送审并同步物料清单，内容失效测试仅保存草稿。
    static long saveDraft(ButtonService buttons, Map<String, Object> payload, String lease, long revision) {
        var headers = Map.of("X-Edit-Lease", lease, "X-Edit-Revision", Long.toString(revision));
        var request = (HttpServletRequest) Proxy.newProxyInstance(ProductBomApprovalRollbackTest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (p, method, args) ->
                        method.getName().equals("getHeader") ? headers.get(args[0]) : null);
        var previous = RequestContextHolder.getRequestAttributes();
        try {
            RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
            var saved = buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
            check(lease.equals(saved.get("__editLease")) && Long.valueOf(revision + 1).equals(saved.get("__editRevision")),
                    "保存草稿保留租约并推进版本");
            return (Long) saved.get("__editRevision");
        } finally {
            RequestContextHolder.setRequestAttributes(previous);
        }
    }

    static ProductBomApprovalService.Status exerciseRevoke(JdbcTemplate db, ButtonService buttons,
            ProductBomApprovalService admin, ProductBomApprovalService regular, ProductBomApprovalService reviewer,
            Sheet sheet, String id) {
        String no = sheet.docNo();
        String nodeSql = "SELECT pending, pending_by, pending_at, approve_node FROM yj_doc_status WHERE panel_code=? AND doc_no=?";
        var node = db.queryForMap(nodeSql, PANEL, no);
        var before = buttons.queryApprovalHistory(PANEL, no);
        actor(no);
        check(!id.isBlank() && reviewer.status(sheet).canRevoke(), "原签认人持专项权限可弃审");
        check(!regular.status(sheet).canRevoke(), "原签认人失去专项权限后不可弃审");
        blocked(AccessDeniedException.class, () -> regular.revoke(sheet, id), "整单审批权限不能代替专项弃审权限");
        actor(no + "-other");
        check(!reviewer.status(sheet).canRevoke(), "其他专项审批人不可代撤");
        blocked(AccessDeniedException.class, () -> reviewer.revoke(sheet, id), "拒绝其他专项审批人代撤");
        actor(no);
        blocked(IllegalStateException.class, () -> reviewer.revoke(sheet, ""), "缺少签认版本不得弃审");
        var changed = new LinkedHashMap<>(PART);
        changed.put("数量", "3");
        blocked(IllegalStateException.class, () -> reviewer.revoke(new Sheet(no, SIZE, List.of(changed)), id),
                "拒绝按已变化的页面内容弃审");
        var pending = reviewer.revoke(sheet, id);
        check("PENDING".equals(pending.state()) && !pending.canRevoke() && pending.equals(reviewer.status(sheet)),
                "原签认人弃审后状态查询和返回值均为待审批");
        checkUnsignedProgress(reviewer, no, "PENDING");
        blocked(IllegalStateException.class, () -> reviewer.revoke(sheet, id), "同一签认不能重复弃审");
        var next = reviewer.approve(sheet);
        check("APPROVED".equals(next.state()) && !next.approvalId().isBlank() && !id.equals(next.approvalId()),
                "同一人同一内容重签生成新版本");
        blocked(IllegalStateException.class, () -> reviewer.revoke(sheet, id), "旧页面不能误撤同内容重签");
        check(next.equals(reviewer.status(sheet)), "旧版弃审失败后保留新签认");
        actor("admin");
        check(admin.status(sheet).canRevoke() && "PENDING".equals(admin.revoke(sheet, next.approvalId()).state()),
                "管理员可以撤销其他人的签认");
        var after = buttons.queryApprovalHistory(PANEL, no);
        check(node.equals(db.queryForMap(nodeSql, PANEL, no)) && after.subList(0, before.size()).equals(before),
                "整单提交人、提交时间、审批节点和已有历史均不变");
        var added = after.subList(before.size(), after.size());
        check(added.stream().map(r -> r.get("action")).toList().equals(List.of("BOM_REVOKE", "BOM_APPROVE", "BOM_REVOKE"))
                && added.stream().allMatch(r -> r.get("nodeNo") == null && "".equals(r.get("opinion")))
                && added.stream().filter(r -> "REVOKED".equals(r.get("result"))).map(r -> r.get("operator")).toList()
                        .equals(List.of(no, "admin")), "仅成功操作追加专项历史，弃审保留实际操作账号且不占整单节点");
        return admin.approve(sheet);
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
