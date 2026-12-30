package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** 独立回归。运行时将 H2 2.3.232 加到测试类路径，在内存库执行实际审批查询。 */
public final class PendingApprovalTrailTest {
    private final JdbcTemplate db = new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:h2:mem:approval;MODE=MSSQLServer;DB_CLOSE_DELAY=-1"));
    private final PendingApproval pending = new PendingApproval("RD_PROD_INFO", "D", "writer", 1);

    private void add(String action, String result) {
        db.update("INSERT INTO yj_form_approval(panel_code,form_no,action,result,operator,node_no)"
                + " VALUES ('RD_PROD_INFO','D',?,?,'writer',1)", action, result);
    }

    private void blocked(boolean withdrawing) {
        try {
            pending.requireSubmission(db, withdrawing);
            throw new AssertionError("无有效提交时不得继续审批或撤回");
        } catch (IllegalStateException expected) {
            if (!expected.getMessage().contains(withdrawing ? "提交记录异常" : "尚未提交审批")) throw expected;
        }
    }

    private void run() {
        db.execute("CREATE TABLE yj_form_approval(id INT IDENTITY PRIMARY KEY, panel_code VARCHAR(40),"
                + " form_no VARCHAR(40), action VARCHAR(40), result VARCHAR(40), operator VARCHAR(40), node_no INT)");
        add("DELETE_WITHDRAW", "WITHDRAWN");
        blocked(false);
        add("SUBMIT", "PENDING");
        add("DELETE_WITHDRAW", "WITHDRAWN");
        pending.requireSubmission(db, false);
        add("DELETE_REJECT", "REJECTED");
        pending.requireSubmission(db, false);
        pending.requireSubmission(db, true);
        db.update("UPDATE yj_form_approval SET operator='other' WHERE action='SUBMIT'");
        blocked(true);
        db.update("UPDATE yj_form_approval SET operator='writer', node_no=2 WHERE action='SUBMIT'");
        blocked(true);
        for (String action : new String[]{"WITHDRAW", "REJECT", "APPROVE_L1", "APPROVE", "DELETE_APPROVE", "SUBMIT"}) {
            add("SUBMIT", "PENDING");
            add(action, "WITHDRAW".equals(action) ? "WITHDRAWN" : "APPROVED");
            add("DELETE_REJECT", "REJECTED");
            blocked(false);
            blocked(true);
        }
    }

    public static void main(String[] args) {
        new PendingApprovalTrailTest().run();
        System.out.println("PendingApprovalTrailTest PASS");
    }
}
