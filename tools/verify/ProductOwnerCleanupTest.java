package com.yinjia.mes.service;

import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

/** 离线执行退回清理 SQL。JDK 25，类路径为后端类、运行依赖及 H2 2.3.232。 */
public final class ProductOwnerCleanupTest {
    private static final String PANEL = "RD_PROD_INFO";
    private static final DriverManagerDataSource DS = new DriverManagerDataSource(
            "jdbc:h2:mem:owner;MODE=MSSQLServer;DATABASE_TO_UPPER=FALSE;DB_CLOSE_DELAY=-1");
    private static final JdbcTemplate DB = new JdbcTemplate(DS);
    private static int checks;

    private static PanelRegistry.FieldDef field(String label, String col) {
        return new PanelRegistry.FieldDef(col, label, null, null, null, null, null, null,
                null, "header", 1, false, false, false, null, null, true, null, null);
    }

    private static PanelRegistry.PanelDef panel(String code) {
        return new PanelRegistry.PanelDef(code, null, null, null, "doc", null, "rd_prod_info_head",
                "单据编号", null, null, null, null, null, null, null, null, List.of(
                field("单据编号", "单据编号"), field("产品编号", "产品编号"),
                field("审核人（二级审批人）", "审核人二级"), field("产品负责人", "责任人")));
    }

    private static void expect(String no, String expected) {
        String actual = DB.queryForObject("SELECT 责任人 FROM rd_prod_info_head WHERE 单据编号=?", String.class, no);
        if (!Objects.equals(actual, expected)) throw new AssertionError(no + " 负责人异常 " + actual);
        checks++;
    }

    private static void draft(String no, String reviewer) {
        DB.update("INSERT INTO rd_prod_info_head VALUES (?,?,?,N'甲','N')", no, "P-" + no, reviewer);
        DB.update("INSERT INTO yj_doc_status(panel_code,doc_no) VALUES (?,?)", PANEL, no);
    }

    public static void main(String[] args) {
        DB.execute("CREATE TABLE rd_prod_info_head(单据编号 varchar PRIMARY KEY,产品编号 varchar,审核人二级 varchar,责任人 varchar,asp_cancel char)");
        DB.execute("""
                CREATE TABLE yj_doc_status(panel_code varchar,doc_no varchar,pending char,approve_node int,
                  shr varchar,canceled char,stopped char,archived char,deleting char,modify_state char,
                  effective char,erp_close_state char)
                """);
        DB.execute("CREATE TABLE rd_dev_task(源单据号 varchar,产品编号 varchar,asp_cancel char)");
        DB.execute("CREATE TABLE rd_spec_assign(产品编号 varchar,asp_cancel char)");
        var product = panel(PANEL);
        draft("old", null); // 旧版驳回后已无签名，仍留着上轮姓名
        draft("reject", "甲");
        draft("unaudit", "甲");
        draft("another", "甲");
        ProductOwnerCleanup.onReturn(DB, panel("RD_APPROVAL"), "old");
        expect("old", "甲");
        DB.update("INSERT INTO rd_dev_task VALUES ('reject','P-reject','Y'),('other','P-unaudit','N')");
        DB.update("INSERT INTO rd_spec_assign VALUES ('P-unaudit','Y')");
        for (String no : List.of("old", "reject", "unaudit", "old")) {
            ProductOwnerCleanup.onReturn(DB, product, no);
            expect(no, null);
        }
        expect("another", "甲");
        draft("different", "乙");
        draft("task", "甲");
        draft("legacy", null);
        draft("spec", "甲");
        draft("void", null);
        DB.update("UPDATE rd_prod_info_head SET asp_cancel='Y' WHERE 单据编号='void'");
        DB.update("INSERT INTO rd_dev_task VALUES ('task','P-task','N'),(NULL,'P-legacy','N')");
        DB.update("INSERT INTO rd_spec_assign VALUES ('P-spec','N')");
        for (String no : List.of("different", "task", "legacy", "spec", "void")) {
            ProductOwnerCleanup.onReturn(DB, product, no);
            expect(no, "甲");
        }
        for (String state : List.of("pending='Y'", "archived='Y'", "deleting='Y'", "modify_state='R'",
                "modify_state='Y'", "shr='user'", "canceled='Y'", "stopped='Y'")) {
            draft(state, "甲");
            DB.update("UPDATE yj_doc_status SET " + state + " WHERE doc_no=?", state);
            ProductOwnerCleanup.onReturn(DB, product, state);
            expect(state, "甲");
        }
        new TransactionTemplate(new DataSourceTransactionManager(DS)).executeWithoutResult(tx -> {
            ProductOwnerCleanup.onReturn(DB, product, "another");
            expect("another", null);
            tx.setRollbackOnly();
        });
        expect("another", "甲");
        System.out.println("PASS ProductOwnerCleanupTest " + checks);
    }
}
