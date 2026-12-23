package com.yinjia.mes.service;

import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.HashMap;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 编译，限开发机测试库，单据及审批留痕全部回滚。 */
public class ProductDraftRollbackTest {
    private static final String PANEL = "RD_PROD_INFO";

    public static void main(String[] args) {
        offline();
        if (args.length == 0) return;
        if (!List.of(args).equals(List.of("--rollback-test-db"))) throw new IllegalArgumentException();
        System.setProperty("kingdee.push.warmup", "false");
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            JdbcTemplate db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "测试库");
            String no = "DRAFT-" + UUID.randomUUID().toString().substring(0, 12);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                    tx.setRollbackOnly();
                    db.update("INSERT rd_prod_info_head(单据编号,asp_user1) VALUES (?, 'tester')", no);
                    var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
                    var query = ctx.getBean(QueryService.class);
                    var buttons = ctx.getBean(ButtonService.class);
                    check("tester".equals(query.loadOneDoc(def, no).get("__draftOwner")), "返回创建人");
                    ProductDraftGuard.requireEditor(db, PANEL, no, "tester");
                    var files = ctx.getBean(AttachmentService.class);
                    try {
                        files.upload(PANEL, no, "附件", null, "admin");
                        throw new AssertionError();
                    } catch (IllegalStateException ex) {
                        check("产品信息表草稿仅允许本人编辑".equals(ex.getMessage()), "越权附件在写磁盘前拒绝");
                    } catch (java.io.IOException e) {
                        throw new AssertionError(e);
                    }
                    db.update("INSERT rd_prod_info_detail(单据编号) VALUES (?)", no);
                    long id = db.queryForObject("SELECT id FROM rd_prod_info_detail WHERE 单据编号=?", Long.class, no);
                    db.update("INSERT rd_prod_info_head(单据编号,asp_user1) VALUES (?, 'admin')", no+"B");
                    var detail = Map.of("items", List.of(new HashMap<>(Map.of("id", id))));
                    try {
                        buttons.callButton(PANEL,"保存为草稿",Map.of("编号",no+"B","detail",detail),Map.of());
                        throw new AssertionError("跨单明细未拦截");
                    } catch (IllegalStateException ex) {
                        check("产品信息表状态已变化，请保留当前填写内容".equals(ex.getMessage()), "跨单明细拒绝");
                    }
                    for (String action : List.of("保存", "保存为草稿", "提交审批", "删除")) {
                        try {
                            buttons.callButton(PANEL, action, Map.of("编号", no, "__draftOwner", "admin"), Map.of());
                            throw new AssertionError(action);
                        } catch (IllegalStateException e) {
                            check("产品信息表草稿仅允许本人编辑".equals(e.getMessage()), "越权拒绝 " + action);
                        }
                    }
                    db.update("INSERT yj_doc_status(panel_code,doc_no,pending) VALUES (?,?, 'Y')", PANEL, no);
                    blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, no, "tester"),
                            "审批中原作者也不可改");
                    db.update("UPDATE yj_doc_status SET pending='N' WHERE panel_code=? AND doc_no=?", PANEL, no);
                    db.update("INSERT yj_form_approval(panel_code,form_no,action,result,operator,node_no,create_time)"
                            + " VALUES (?,?,'SUBMIT','PENDING','previous',1,GETDATE())", PANEL, no);
                    ProductDraftGuard.requireEditor(db, PANEL, no, "previous");
                    check("previous".equals(query.loadOneDoc(def, no).get("__draftOwner")), "回草稿交给上一提交人");
                    db.update("UPDATE yj_doc_status SET modify_state='Y',modify_req_by='editor' WHERE panel_code=? AND doc_no=?", PANEL, no);
                    ProductDraftGuard.requireEditor(db, PANEL, no, "editor");
                    check("editor".equals(query.loadOneDoc(def, no).get("__draftOwner")), "修改申请人");
                    blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, no, "previous"),
                            "修改中仅申请人可改");
                });
            } finally {
                check(db.queryForObject("""
                        SELECT (SELECT COUNT(*) FROM rd_prod_info_head WHERE 单据编号 IN (?,?))
                             + (SELECT COUNT(*) FROM rd_prod_info_detail WHERE 单据编号 IN (?,?))
                             + (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no=?)
                             + (SELECT COUNT(*) FROM yj_form_approval WHERE form_no=?)
                        """, Integer.class, no, no+"B", no, no+"B", no, no) == 0, "测试单据、状态、审批记录残留 0");
            }
        }
    }

    private static void offline() {
        Map<String,Object> state = new HashMap<>(Map.of("__author","A", "modify_req_by","M"));
        var db = new JdbcTemplate() {
            @Override public List<Map<String,Object>> queryForList(String sql, Object... params) {
                if (!sql.contains("WITH (UPDLOCK,HOLDLOCK)") || !sql.contains("a.action='SUBMIT'"))
                    throw new AssertionError(sql);
                return "missing".equals(params[0]) ? List.of() : List.of(state);
            }
        };
        ProductDraftGuard.requireEditor(db, PANEL, "1", "A");
        blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, "1", "admin"), "管理员不能代填");
        blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, "missing", "A"), "失效单号");
        for (var flag : List.of("archived", "pending", "shr", "deleting", "stopped", "canceled")) {
            state.put(flag, "Y");
            blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, "1", "A"), flag);
            state.remove(flag);
        }
        state.put("modify_state","Y");
        ProductDraftGuard.requireEditor(db, PANEL, "1", "M");
        blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, "1", "A"), "修改申请人独占");
        state.put("pending", "Y");
        blocked(IllegalStateException.class, () -> ProductDraftGuard.requireEditor(db, PANEL, "1", "M"), "修改提交后只读");
    }
}
