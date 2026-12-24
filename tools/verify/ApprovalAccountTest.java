package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

/** 只在内存模拟最后一条审批留痕，不连接数据库。 */
public class ApprovalAccountTest {
    static JdbcTemplate trail(String operator, int node) {
        return new JdbcTemplate() {
            @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
                return List.of(Map.of("action", "SUBMIT", "result", "PENDING",
                        "operator", operator, "node_no", node));
            }
        };
    }

    public static void main(String[] args) {
        var pending = new PendingApproval("RD_PROD_INFO", "PI-test", "Writer", 1);
        pending.requireOwner("WRITER");
        pending.requireSubmission(trail("writer", 1), true);
        for (String other : List.of("", "writer2", "writ", "WRİTER")) {
            try {
                pending.requireOwner(other);
                throw new AssertionError("误认其他账号");
            } catch (AccessDeniedException expected) {}
        }
        for (var invalid : List.of(trail("other", 1), trail("Writer", 2))) {
            try {
                pending.requireSubmission(invalid, true);
                throw new AssertionError("错误放行留痕或节点不符的撤回");
            } catch (IllegalStateException expected) {}
        }
        System.out.println("PASS ApprovalAccountTest");
    }
}
