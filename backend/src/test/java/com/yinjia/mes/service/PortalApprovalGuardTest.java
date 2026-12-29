package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;

/** 离线模拟等锁后权限变化、二级点名和同一单据重新提交。 */
public final class PortalApprovalGuardTest {
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    private static final class State extends JdbcTemplate {
        boolean enabled = true;
        int node = 1;
        int assignments;
        int batches;

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("ISNULL(enabled,1)=1") && sql.contains("asp_cancel") && "reader".equals(args[0]));
            return type.cast(enabled ? 1 : 0);
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("FROM rd_dev_task")) {
                check("reader".equals(args[1]));
                assignments++;
                return IntStream.range(0, 420).mapToObj(i -> Map.<String,Object>of("产品编号", "P" + i)).toList();
            }
            if (sql.contains("WITH ranked AS")) {
                check(args.length <= 1201 && sql.contains("asp_cancel") && sql.contains("s.canceled"));
                batches++;
                // 第一批均已建单，下一批仍待开发。
                return IntStream.range(0, batches == 1 ? 200 : 0).mapToObj(i -> Map.<String,Object>of(
                        "idx", i, "docNo", "D", "lvl", 1, "id", i)).toList();
            }
            check(sql.contains("UPDLOCK") && sql.contains("HOLDLOCK"));
            return List.of(Map.of("pending","Y", "pending_by","writer", "approve_node",node,
                    "pending_at", Timestamp.valueOf("2026-12-30 09:00:00.123")));
        }
    }

    private static final class Access extends PanelPermissionService {
        boolean assigned;
        boolean allowed;
        Access(JdbcTemplate jdbc) { super(jdbc, null); }
        @Override public boolean isL2ApproverOf(String panel, String target, String action, Map<String,Object> form) {
            return assigned && ("审批通过".equals(action) || "审批驳回".equals(action));
        }
        @Override public void requireButton(String panel, String action) {
            if (!allowed) throw new AccessDeniedException("denied");
        }
    }

    private static void denied(Runnable action) {
        try { action.run(); throw new AssertionError("expected denial"); }
        catch (AccessDeniedException expected) { }
    }

    public static void main(String[] args) {
        var state = new State();
        var access = new Access(state);
        var form = Map.<String,Object>of("编号","D","审批版本","2026-12-30T09:00:00.123/1");
        var first = PendingApproval.lock(state,"RD_SAMPLE_EXT","D",form);
        for (var action : List.of("审批通过","审批驳回","撤回审批")) {
            access.allowed = true;
            first.checkActor(state,access,"reader",action,form);
            access.allowed = false;
            denied(() -> first.checkActor(state,access,"reader",action,form));
        }
        state.node = 2;
        try {
            PendingApproval.lock(state,"RD_SAMPLE_EXT","D",form);
            throw new AssertionError("旧节点不应通过");
        } catch (IllegalStateException e) { check(PendingApproval.CHANGED.equals(e.getMessage())); }
        var second = PendingApproval.lock(state,"RD_SAMPLE_EXT","D",Map.of("编号","D"));
        for (var action : List.of("审批通过","审批驳回")) {
            access.assigned = true;
            second.checkActor(state,access,"reader",action,form);
            state.enabled = false;
            denied(() -> second.checkActor(state,access,"reader",action,form));
            state.enabled = true;
            access.assigned = false;
            denied(() -> second.checkActor(state,access,"reader",action,form));
        }
        var dev = new DevTaskService(state, null);
        check(dev.pendingFor("reader",Set.of(),100).isEmpty());
        var result = dev.pendingFor("reader",Set.of("RD_SPEC_DOC"),100);
        check(result.size() == 100 && "P200".equals(result.getFirst().get("产品编号")));
        check(state.assignments == 1 && state.batches == 2);
        System.out.println("PortalApprovalGuardTest PASS");
    }
}
