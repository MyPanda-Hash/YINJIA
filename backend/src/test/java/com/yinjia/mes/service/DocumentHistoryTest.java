package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.sql.DriverManager;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 直接运行 main 检查分页边界；带 --test-db 在本机测试账套验证实际 SQL，所有写入在同一事务回滚。 */
public final class DocumentHistoryTest {
    private static void check(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }

    public static void main(String[] args) throws Exception {
        check(DocumentHistory.Page.from(null).offset() == 0, "默认第一页");
        check(DocumentHistory.Page.from(Map.of("pageNo", -1, "pageSize", 500)).size() == 100, "限制单页大小");
        check(DocumentHistory.Page.from(Map.of("pageNo", Integer.MAX_VALUE, "pageSize", 100)).offset()
                == 214748364600L, "大页码不溢出");
        if (List.of(args).equals(List.of("--test-db"))) verifySql();
        System.out.println("[PASS] DocumentHistoryTest");
    }

    private static void verifySql() throws Exception {
        String panel = "HT_" + UUID.randomUUID().toString().replace("-", "");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=5";
        try (var c = DriverManager.getConnection(url, "yinjia", System.getenv("YINJIA_SQL_PASS"))) {
            JdbcTemplate db = new JdbcTemplate(new SingleConnectionDataSource(c, true));
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "测试账套");
            c.setAutoCommit(false);
            try {
                verifyDocument(db, panel);
                verifyArchive(db, panel + "A");
            } finally {
                c.rollback();
            }
            for (String table : List.of("yj_usage_log", "yj_doc_status", "yj_doc_modify_log",
                    "yj_form_approval", "yj_archive_change_log")) {
                Integer count = db.queryForObject("SELECT COUNT(*) FROM " + table
                        + " WHERE panel_code IN (?,?)", Integer.class, panel, panel + "A");
                check(Integer.valueOf(0).equals(count), table + " 清理");
            }
            check(db.queryForObject("SELECT COUNT(*) FROM yj_usage_log WHERE panel_name=?", Integer.class,
                    panel) == 0, "历史记录清理");
            System.out.println("[PASS] rolled back all five tables");
        }
    }

    private static PanelRegistry.PanelDef panel(String code, String mode) {
        return new PanelRegistry.PanelDef(code, code, "", "", mode, "", "", "", "", "", "", "",
                10, "", "", "", List.of());
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> page(DocumentHistory service, PanelRegistry.PanelDef panel,
                                                  int number, int expected) {
        Map<String, Object> result = service.modifications(panel, "D1", Map.of("pageNo", number, "pageSize", 2));
        check(((Number) result.get("total")).intValue() == expected, "总数 " + result);
        return (List<Map<String, Object>>) result.get("records");
    }

    private static void verifyDocument(JdbcTemplate db, String code) {
        var history = new DocumentHistory(db);
        var def = panel(code, "doc");
        check(page(history, def, 1, 0).isEmpty(), "空记录");
        db.update("""
                INSERT INTO yj_doc_status(panel_code,doc_no,delete_req_by,delete_req_at)
                VALUES (?,'D1','requester','20260102')
                """, code);
        db.update("""
                INSERT INTO yj_usage_log(event_type,panel_name,user_name,real_name,action_name,doc_no,created_at)
                VALUES ('action',?,'requester','requester',N'删除','D1','20260102')
                """, code);
        db.update("""
                INSERT INTO yj_form_approval(panel_code,form_no,action,result,operator,create_time)
                VALUES (?,'D1','SUBMIT','PENDING','maker','20260101'),
                       (?,'D1','DELETE_WITHDRAW','WITHDRAWN','requester','20260103')
                """, code, code);
        db.update("""
                INSERT INTO yj_doc_modify_log(panel_code,doc_no,apply_by,apply_at,changes,change_meta)
                VALUES (?,'D1','maker','20260101','[]','{}')
                """, code);
        var usage = new UsageLogService(db);
        db.update("""
                INSERT INTO yj_usage_log(event_type,panel_name,user_name,real_name,action_name,doc_no,created_at)
                VALUES ('action',?,'maker','maker',N'提交审批','D1','20260101'),
                       ('action',?,'approver','reviewer',N'审批通过','D2','20260101')
                """, code, code);
        usage.recordPanelAction("maker", code, code, "审批通过", List.of("D1"), "", "拒绝");
        usage.recordPanelAction("maker", code, code, "修改记录", List.of("D1"), "", null);
        usage.recordPanelAction("maker", code + "2", code, "修改", List.of("D1"), "", null);
        usage.recordPanelAction("maker", code, code, "修改", List.of("D2"), "", null);
        usage.recordPanelAction("maker", code, code, "撤回删除申请", List.of("D1"), "", "拒绝");
        usage.recordPanelAction("maker", code, code, "撤回删除申请", List.of("D1"), "", "再次拒绝");
        var first = page(history, def, 1, 5);
        check(first.size() == 2 && first.stream().allMatch(r -> "FAILED".equals(r.get("result")))
                && "再次拒绝".equals(first.getFirst().get("opinion")), "失败请求独立保留");
        var second = page(history, def, 2, 5);
        check("撤回删除申请".equals(second.getFirst().get("action"))
                && "申请删除".equals(second.getLast().get("action"))
                && "requester".equals(second.getLast().get("operator")), "老申请和撤回归入修改区");
        var last = page(history, def, 3, 5);
        check(last.size() == 1 && "[]".equals(last.getFirst().get("changes")), "快照保留");
        check(page(history, def, 4, 5).isEmpty(), "越界页保留总数");
        var fallback = history.approvals(code, code, "D2");
        check(fallback.size() == 1 && "审批通过".equals(fallback.getFirst().get("action"))
                && "reviewer".equals(fallback.getFirst().get("operatorName")), "流程空白时使用日志补显示");
        var approvals = history.approvals(code, code, "D1");
        check(approvals.size() == 2 && "SUBMIT".equals(approvals.getFirst().get("action"))
                && "FAILED".equals(approvals.getLast().get("result")), "审批成功不重复，审批拒绝可查");
        db.update("""
                INSERT INTO yj_usage_log(event_type,panel_code,user_name,real_name,action_name,doc_no,created_at,action_result)
                VALUES ('action',?,'requester','requester',N'申请删除','D1','20260103 00:00:01','SUCCESS'),
                       ('action',?,'requester','requester',N'撤回删除申请','D1','20260103 00:00:02','SUCCESS'),
                       ('action',?,'requester','requester',N'申请删除','D1','20260103 00:00:03','SUCCESS')
                """, code, code, code);
        db.update("""
                UPDATE yj_doc_status SET delete_req_at='20260103 00:00:03' WHERE panel_code=? AND doc_no='D1'
                """, code);
        db.update("""
                INSERT INTO yj_form_approval(panel_code,form_no,action,result,operator,create_time)
                VALUES (?,'D1','DELETE_WITHDRAW','WITHDRAWN','requester','20260103 00:00:02'),
                       (?,'D1','SIGNOFF_HISTORY','APPROVED','oldReviewer','20260104'),
                       (?,'D1','SIGNOFF','PENDING','newReviewer','20260105')
                """, code, code, code);
        check("申请删除".equals(page(history, def, 2, 8).getFirst().get("action"))
                && "申请删除".equals(page(history, def, 3, 8).getFirst().get("action")), "连续申请撤回再申请保留两次");
        var signatures = history.approvals(code, code, "D1").stream().filter(r -> "SIGNOFF".equals(r.get("action"))).toList();
        check(signatures.size() == 2 && "oldReviewer".equals(signatures.getFirst().get("operator"))
                && "newReviewer".equals(signatures.getLast().get("operator")), "保留旧轮会签记录");
    }

    private static void verifyArchive(JdbcTemplate db, String code) {
        var history = new DocumentHistory(db);
        var def = panel(code, "archive");
        for (int i = 0; i < 5; i++) {
            db.update("INSERT INTO yj_archive_change_log(panel_code,user_name,changes) VALUES (?,'editor','[]')", code);
        }
        var last = page(history, def, 3, 5);
        check(last.size() == 1 && "editor".equals(last.getFirst().get("applyBy")), "档案快照超过三条后仍可查");
    }
}
