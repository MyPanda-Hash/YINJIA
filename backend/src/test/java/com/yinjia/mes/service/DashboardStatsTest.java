package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.BadSqlGrammarException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;

/** 直接运行 main。检查统计批次、时间区间、账套隔离、异常重试及待办实时性。 */
public final class DashboardStatsTest {
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    static PanelRegistry.PanelDef panel(String code) {
        return new PanelRegistry.PanelDef(code, code, null, null, "doc", null, "rd_" + code, "单据编号",
                null, null, null, null, null, null, null, null, List.of());
    }

    static final class Db extends JdbcTemplate {
        int batches;
        int latest;
        int orderCounts;

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            if (sql.contains(" FROM plang ")) orderCounts++;
            return type.cast(1);
        }
        @Override public List<Map<String, Object>> queryForList(String sql) { return List.of(); }
        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            if (sql.startsWith("SELECT TOP 6 doc_no")) latest++;
            if (!sql.contains(" AS idx")) return List.of();
            batches++;
            check(sql.contains("ISNULL(s.canceled,'N')<>'Y'") && sql.contains("s.shr IS NOT NULL"));
            check(sql.contains("ISNULL(h.asp_cancel,'N')<>'Y'") && sql.contains("h.[单据编号]"));
            check(sql.chars().filter(c -> c == '?').count() == args.length && args.length <= 12);
            if (sql.contains("[rd_MISSING]")) throw new BadSqlGrammarException("test", sql, new SQLException());
            return IntStream.range(0, args.length).mapToObj(i ->
                    Map.<String, Object>of("idx", i, "docs", 4, "audited", 3)).toList();
        }
    }

    private static void stats() {
        var db = new Db();
        var registry = new PanelRegistry(db) {
            @Override public List<PanelDef> all() {
                return IntStream.range(0, 35).mapToObj(i -> DashboardStatsTest.panel("P" + i)).toList();
            }
            @Override public PanelDef find(String code) { return DashboardStatsTest.panel(code); }
        };
        var messages = new MessageService(db, registry) {
            @Override List<ApprovalInbox.Task> approvalTasks(String user) {
                return "one".equals(user)
                        ? List.of(new ApprovalInbox.Task("P1", "A", "L2", "待二级审批", "me", null))
                        : List.of();
            }
        };
        var service = new DashboardStatsService(db, registry, messages);
        var context = SecurityContextHolder.getContext();
        context.setAuthentication(new UsernamePasswordAuthenticationToken("one", null));
        var first = service.stats("2026-12-01", "2026-12-29");
        context.setAuthentication(new UsernamePasswordAuthenticationToken("two", null));
        var next = service.stats("2026-12-29", "2026-12-01");
        check(db.batches == 3 && db.latest == 2 && db.orderCounts == 2);
        check(((List<?>) first.get("todos")).size() == 1 && ((List<?>) next.get("todos")).isEmpty());
        check(((Map<?, ?>) first.get("kpis")).get("approvePending").equals(1));
        check(((Map<?, ?>) next.get("kpis")).get("approvePending").equals(0));
        check(((Map<?, ?>) first.get("kpis")).get("auditTotal").equals(105));
        check(((Map<?, ?>) first.get("kpis")).get("draftTotal").equals(35));
        service.stats("2026-11-01", "2026-12-29");
        DataSourceRouter.use(DataSourceRouter.TEST);
        service.stats("2026-12-01", "2026-12-29");
        check(db.batches == 9 && db.latest == 4);
        check(!DashboardDocCounts.valid(panel("A];DROP")));
        var rows = new ArrayList<Map<String, Object>>();
        DashboardDocCounts.append(db, List.of(panel("ONE"), panel("MISSING"), panel("TWO")), rows);
        check(rows.stream().map(m -> m.get("count")).toList().equals(List.of(4, 0, 4)));
    }

    private static void cache() throws Exception {
        var time = new AtomicLong();
        var cache = new DashboardChartCache(time::get);
        var loads = new AtomicInteger();
        var range = DashboardStatsService.Range.of("2026-12-01", "2026-12-05");
        var snapshot = new DashboardChartCache.Snapshot(Map.of(), Map.of());
        try (var pool = Executors.newFixedThreadPool(8)) {
            var work = IntStream.range(0, 30).mapToObj(i -> pool.submit(() -> cache.load(range, () -> {
                loads.incrementAndGet();
                return snapshot;
            }))).toList();
            for (var task : work) check(task.get() == snapshot);
        }
        check(loads.get() == 1);
        var uncommitted = new DashboardChartCache.Snapshot(Map.of("private", 1), Map.of());
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            check(cache.load(range, () -> uncommitted) == uncommitted);
        } finally {
            TransactionSynchronizationManager.clear();
        }
        check(cache.load(range, () -> uncommitted) == snapshot);
        time.set(10_000_000_000L);
        cache.load(range, () -> {
            loads.incrementAndGet();
            DashboardChartCache.failed();
            return snapshot;
        });
        cache.load(range, () -> {
            loads.incrementAndGet();
            return snapshot;
        });
        check(loads.get() == 3);
    }

    public static void main(String[] args) throws Exception {
        try {
            stats();
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
        cache();
        System.out.println("DashboardStatsTest PASS");
    }
}
