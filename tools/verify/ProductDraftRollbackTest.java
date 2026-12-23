package com.yinjia.mes.service;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 编译。仅限开发机测试库，单号、正文、操作记录和租约均回滚。 */
public class ProductDraftRollbackTest {
    public static void main(String[] args) {
        var doc = new DocEditService.Locked("RD_PROD_INFO", "TEST", "草稿", 2, "T", "writer", true);
        headers("T", 2);
        doc.requireWriter("writer");
        blocked(IllegalStateException.class, () -> doc.requireWriter("other"), "错误账号");
        headers("T", 1);
        blocked(IllegalStateException.class, () -> doc.requireWriter("writer"), "陈旧版本");
        headers("Z", 2);
        blocked(IllegalStateException.class, () -> doc.requireWriter("writer"), "陈旧令牌");
        RequestContextHolder.resetRequestAttributes();
        blocked(IllegalStateException.class, () -> doc.requireWriter("writer"), "旧客户端");
        if (args.length == 0) return;
        if (!List.of(args).equals(List.of("--rollback-test-db"))) throw new IllegalArgumentException();
        System.setProperty("kingdee.push.warmup", "false");
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            JdbcTemplate db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "测试库");
            for (String panel : List.of("RD_PROD_INFO", "RD_APPROVAL")) {
                String key = "LE-" + UUID.randomUUID().toString().substring(0, 9);
                String[] numbers = {"", ""};
                try {
                    new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                        tx.setRollbackOnly();
                        run(ctx, db, panel, key, numbers);
                    });
                } finally {
                    RequestContextHolder.resetRequestAttributes();
                    actor("admin");
                    for (String no : numbers) if (!no.isBlank()) check(db.queryForObject("""
                            SELECT (SELECT COUNT(*) FROM rd_prod_info_head WHERE 单据编号=?)
                                 + (SELECT COUNT(*) FROM rd_prod_info_detail WHERE 单据编号=?)
                                 + (SELECT COUNT(*) FROM rd_approval WHERE 单据编号=?)
                                 + (SELECT COUNT(*) FROM rd_approval_detail WHERE 单据编号=?)
                                 + (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)
                                 + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?)
                                 + (SELECT COUNT(*) FROM yj_doc_edit_lease WHERE panel_code=? AND doc_no=?)
                            """, Integer.class, no, no, no, no, panel, no, panel, no,
                            panel, no) == 0, panel + " " + no + " 测试单据、状态、审批和租约残留 0");
                }
            }
        }
    }

    private static void run(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String panel, String key, String[] id) {
        var def = ctx.getBean(PanelRegistry.class).panel(panel);
        var query = ctx.getBean(QueryService.class);
        var buttons = ctx.getBean(ButtonService.class);
        var edits = ctx.getBean(DocEditService.class);
        boolean product = "RD_PROD_INFO".equals(panel);
        String field = product ? "产品编号" : "立项背景";
        blocked(IllegalArgumentException.class,
                () -> buttons.callButton(panel, "提交", Map.of(), Map.of()), "旧版菜单空提交不再建单");
        Map<String,Object> content = new HashMap<>(product
                ? Map.of("产品编号",key+"S","产品名称","联试","客户名称","验收")
                : Map.of("客户编号","LX","客户名","联试","立项背景",key+"S"));
        for (var f : def.fieldsAt("header")) {
            if (!f.required() || f.hidden() || List.of("单据编号","单据日期","编号","创建时间","编辑日期").contains(f.label())) continue;
            content.putIfAbsent(f.label(), f.label().contains("日期") ? "2026-12-23" : "1");
        }
        var submitted = buttons.callButton(panel, "提交", content, Map.of());
        String sent = id[1] = (String) submitted.get("编号");
        var pending = edits.edit(new DocEditService.Command(panel,sent,"acquire",null,1L), "admin");
        check(!pending.granted() && "审批中".equals(pending.status()) && !submitted.containsKey("__editLease"),
                panel + " 无明细首次保存正常送审，审批中不发锁");
        db.update("UPDATE yj_doc_status SET pending='N',archived='Y' WHERE panel_code=? AND doc_no=?", panel, sent);
        if (product) {
            blocked(IllegalStateException.class, () -> DocEditService.requireAttachment(db, panel,sent,"admin"),
                    "产品归档后附件只读");
        } else {
            DocEditService.requireAttachment(db, panel,sent,"admin");
            check(true, "立项归档后仍可补附件");
        }
        var add = buttons.callButton(panel, "保存为草稿", Map.of(field, key), Map.of());
        String no = id[0] = (String)add.get("编号");
        String first = (String)add.get("__editLease");
        var row = query.loadOneDoc(def, no);
        check(first != null && key.equals(row.get(field)) && "草稿".equals(row.get("单据状态"))
                && Long.valueOf(1).equals(row.get("__editRevision")), panel + " 首次保存无明细保留正文、版本和租约");
        if (product) blocked(IllegalStateException.class,
                () -> buttons.callButton(panel, "保存为草稿", Map.of(field,key), Map.of()), "草稿产品编号判重");
        var acquire = new DocEditService.Command(panel, no, "acquire", null, 1L);
        var denied = edits.edit(acquire, "admin");
        check(!denied.granted() && denied.leaseId() == null && "admin".equals(denied.editor()), "同账号第二页不可抢锁");
        check(!edits.edit(acquire, "tester").granted(), "其他账号不可抢锁");
        check(edits.edit(new DocEditService.Command(panel,no,"renew",first,null),"admin").granted(), "正常续期");
        edits.edit(new DocEditService.Command(panel,no,"release",first,null),"admin");
        var next = edits.edit(acquire, "tester");
        check(next.granted() && !first.equals(next.leaseId()), "非创建人可获得锁");
        edits.edit(new DocEditService.Command(panel,no,"release",first,null),"admin");
        check(edits.edit(new DocEditService.Command(panel,no,"renew",next.leaseId(),null),"tester").granted(),
                "迟到的释放不会清除新租约");
        headers(first, 1);
        for (String action : List.of("保存", "保存为草稿", "提交审批", "审核", "删除")) {
            try {
                buttons.callButton(panel, action, Map.of("编号", no), Map.of());
                throw new AssertionError(action);
            } catch (IllegalStateException e) {
                check(DocEditService.CONFLICT.equals(e.getMessage()), panel + " 过期令牌拒绝 " + action);
            }
        }
        blocked(IllegalStateException.class, () -> DocEditService.requireAttachment(db, panel,no,"admin"), "越权附件被拒");
        actor("tester");
        headers(next.leaseId(), 1);
        DocEditService.requireAttachment(db,panel,no,"tester");
        var update = buttons.callButton(panel, "保存为草稿", Map.of("编号",no,field,key+"2"), Map.of());
        check(next.leaseId().equals(update.get("__editLease")) && Long.valueOf(2).equals(update.get("__editRevision"))
                && (key+"2").equals(query.loadOneDoc(def,no).get(field)), "非创建人保存成功并更新版本");
        blocked(IllegalStateException.class, () -> buttons.callButton(panel, "保存为草稿", Map.of("编号",no), Map.of()),
                "持有令牌的旧版本不可覆盖");
        db.update("UPDATE yj_doc_edit_lease SET expires_at=DATEADD(SECOND,-1,SYSDATETIME()) WHERE panel_code=? AND doc_no=?",panel,no);
        check(!edits.edit(new DocEditService.Command(panel,no,"renew",next.leaseId(),null),"tester").granted(),
                "过期心跳不可复活");
        check(!edits.edit(acquire,"admin").granted(), "过期快照不能获锁");
        var latest = edits.edit(new DocEditService.Command(panel,no,"acquire",null,2L),"admin");
        check(latest.granted(), "超时后接手");
        actor("admin");
        headers(latest.leaseId(), 2);
        if (product) {
            db.update("INSERT rd_prod_info_detail(单据编号) VALUES (?)",key);
            long line = db.queryForObject("SELECT id FROM rd_prod_info_detail WHERE 单据编号=?",Long.class,key);
            var detail = Map.of("items",List.of(new HashMap<>(Map.of("id",line))));
            blocked(IllegalStateException.class, () -> buttons.callButton(panel,"保存为草稿",
                    Map.of("编号",no, "detail",detail),Map.of()),"跨单明细拒绝");
        }
        buttons.callButton(panel,"删除",Map.of("编号", no),Map.of());
        check(!edits.edit(new DocEditService.Command(panel,no,"renew",latest.leaseId(),null),"admin").granted(),
                "作废释放租约");
    }

    private static void headers(String id, int revision) {
        Map<String,String> headers = Map.of("X-Edit-Lease",id,"X-Edit-Revision",String.valueOf(revision));
        var request = (HttpServletRequest) Proxy.newProxyInstance(ProductDraftRollbackTest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (p,m,args) ->
                        m.getName().equals("getHeader") ? headers.get(args[0]) : null);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }
}
