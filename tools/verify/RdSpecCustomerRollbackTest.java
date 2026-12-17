package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 一起编译。无参只跑离线用例，--rollback-test-db 在本机测试账套内回滚。 */
public class RdSpecCustomerRollbackTest {
    private static final String PANEL = "RD_SPEC_DOC";

    public static void main(String[] args) {
        var head = new HashMap<String, Object>(Map.of("客户名称", " 客户甲 ", "客户项目名称", " "));
        SpecCover.fillCustomerProject(head);
        check("客户甲".equals(head.get("客户项目名称")), "项目名空白时封面读客户名称");
        head.put("客户项目名称", "手填项目");
        SpecCover.fillCustomerProject(head);
        check("手填项目".equals(head.get("客户项目名称")), "保留手填项目名");
        head.clear();
        SpecCover.fillCustomerProject(head);
        check(head.isEmpty(), "两项都空时不生成字段");
        if (args.length == 0) return;
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) throw new IllegalArgumentException("--rollback-test-db");

        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        String token = "TSC-" + UUID.randomUUID().toString().substring(0, 12);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            String counts = """
                    SELECT (SELECT COUNT(*) FROM rd_prod_info_head) products, (SELECT COUNT(*) FROM rd_dev_task) tasks,
                           (SELECT COUNT(*) FROM rd_spec_doc_head) heads, (SELECT COUNT(*) FROM rd_spec_doc_detail) lines,
                           (SELECT COUNT(*) FROM yj_doc_status) statuses, (SELECT COUNT(*) FROM yj_form_approval) trail,
                           (SELECT COUNT(*) FROM s_allno) numbers
                    """;
            var before = db.queryForMap(counts);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exercise(ctx, db, token);
                });
            } finally {
                check(before.equals(db.queryForMap(counts)), "回滚后产品、任务、规格书头行、状态、审批记录、号池七表行数不变");
                check(db.queryForObject("SELECT COUNT(*) FROM rd_spec_doc_head WHERE 产品编号=?", Integer.class, token) == 0,
                        "临时规格书残留 0 " + token);
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static void exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String token) {
        var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
        var buttons = ctx.getBean(ButtonService.class);
        var queries = ctx.getBean(QueryService.class);
        String project = "[" + def.byLabel("客户项目名称").col() + "]";
        String customer = "[" + def.byLabel("客户名称").col() + "]";
        String code = "[" + def.byLabel("客户编码").col() + "]";
        String source = "PI-" + token;
        String productSql = "INSERT INTO rd_prod_info_head(单据编号, 产品编号, 客户名称, 客户编码) VALUES (?,?,?,?)";
        db.update(productSql, source, token, "源客户", "A-32");
        db.update("INSERT INTO yj_doc_status(panel_code,doc_no,archived) VALUES ('RD_PROD_INFO',?,'Y')", source);
        var picks = Map.of(PANEL, "admin", "RD_MOLD_PROC", "admin", "RD_ASM_PROC", "admin", "RD_INSP_PLAN", "admin");
        var dispatch = buttons.callButton("RD_PROD_INFO", "分发责任人", Map.of("编号", source, "分发责任人", picks), Map.of());
        String no = String.valueOf(dispatch.get("specDraftNo"));
        String stored = "SELECT " + project + " FROM rd_spec_doc_head WHERE 单据编号=?";
        check("源客户".equals(db.queryForObject(stored, String.class, no)), "分发建草稿时封面客户真实落库 " + no);
        var opened = queries.loadOneDoc(def, no);
        check("源客户".equals(opened.get("客户项目名称")) && "A-32".equals(opened.get("客户编码")), "打开草稿同时带出客户和编码");
        String legacy = "UPDATE rd_spec_doc_head SET " + project + "=NULL, " + customer + "=?, " + code + "=? WHERE 单据编号=?";
        db.update(legacy, "历史客户", "A-32", no);
        check("历史客户".equals(queries.loadOneDoc(def, no).get("客户项目名称")), "历史单优先本单客户名称");
        db.update(productSql, source + "-2", token, "另一版本", "A-32");
        db.update(legacy, null, "A-32", no);
        check("源客户".equals(queries.loadOneDoc(def, no).get("客户项目名称")), "同产品有其他版本时只认分发源单");
        check(db.queryForObject(stored, String.class, no) == null, "只读打开未写库");
        db.update(legacy, null, "A-33", no);
        check(queries.loadOneDoc(def, no).get("客户项目名称") == null, "客户编码不匹配不补");
        db.update(legacy, null, "A-32", no);
        buttons.callButton(PANEL, "保存为草稿", Map.of("编号", no, "客户项目名称", "手填项目", "客户名称", "源客户"), Map.of());
        check("手填项目".equals(db.queryForObject(stored, String.class, no)), "保存保留手填值");
        db.update(legacy, null, "A-32", no);
        db.update("UPDATE yj_doc_status SET archived='Y' WHERE panel_code='RD_SPEC_DOC' AND doc_no=?", no);
        check("源客户".equals(ctx.getBean(DevTaskService.class).specByProduct(token).get("客户项目名称")), "下游读取与封面一致");
        db.update("UPDATE yj_doc_status SET canceled='Y' WHERE panel_code='RD_PROD_INFO' AND doc_no=?", source);
        check(queries.loadOneDoc(def, no).get("客户项目名称") == null, "分发源单作废不改用其他版本");
    }
}
