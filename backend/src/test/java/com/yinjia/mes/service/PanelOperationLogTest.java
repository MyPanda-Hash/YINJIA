package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ParameterizedPreparedStatementSetter;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Proxy;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/** 离线回归：真实执行 SQL 参数绑定，不连接账套。 */
public final class PanelOperationLogTest {
    private static final String PANEL = "RD_PROD_INFO";
    private static final Map<String, Object> FORM = Map.of("编号", "PI-1");

    private static final class Db extends JdbcTemplate {
        final List<String[]> rows = new ArrayList<>();
        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            return List.of(type.cast("操作员"));
        }
        @Override public <T> int[][] batchUpdate(String sql, Collection<T> items, int size,
                                                ParameterizedPreparedStatementSetter<T> setter) {
            check(sql.contains("yj_usage_log") && sql.chars().filter(c -> c == '?').count() == 9);
            for (var item : items) {
                String[] row = new String[10];
                var stmt = (PreparedStatement) Proxy.newProxyInstance(getClass().getClassLoader(),
                        new Class<?>[]{PreparedStatement.class}, (proxy, method, args) -> {
                            check(method.getName().equals("setString"));
                            row[(int) args[0]] = (String) args[1];
                            return null;
                        });
                try { setter.setValues(stmt, item); }
                catch (SQLException e) { throw new AssertionError(e); }
                check("writer".equals(row[1]) && "操作员".equals(row[2]) && PANEL.equals(row[3]));
                rows.add(row);
            }
            return new int[0][];
        }
    }

    public static void main(String[] args) throws Exception {
        var db = new Db();
        var registry = new PanelRegistry(db) {
            @Override public PanelDef panel(String code) { return null; }
        };
        var audit = new PanelOperationLog(registry, new UsageLogService(db));
        var write = UsageLogService.class.getMethod("recordPanelAction", String.class, String.class,
                String.class, String.class, List.class, String.class, String.class);
        check(write.getAnnotation(Transactional.class).propagation() == Propagation.REQUIRES_NEW);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("writer", null));
        try {
            for (var view : List.of("修改记录", "审批情况", "刷新")) {
                audit.call(PANEL, view, FORM, "", Map::of);
            }
            check(db.rows.isEmpty());
            var denied = new AccessDeniedException("内部权限细节");
            try {
                audit.call(PANEL, "撤回删除申请", FORM, "", () -> { throw denied; });
                throw new AssertionError();
            } catch (AccessDeniedException e) { check(e == denied); }
            var first = db.rows.getFirst();
            check("撤回删除申请".equals(first[5]) && "PI-1".equals(first[6]));
            check("FAILED".equals(first[8]) && "没有操作权限".equals(first[9]));
            check(!PanelOperationLog.isApproval(first[5]) && PanelOperationLog.isApproval("删除审批通过"));
            audit.call(PANEL, "删除", FORM, "", () -> Map.of("单据状态", "删除申请中"));
            check("申请删除".equals(db.rows.getLast()[5]) && "SUCCESS".equals(db.rows.getLast()[8]));
            audit.call(PANEL, "提交", Map.of(), "", () -> Map.of("编号", "PI-2"));
            check("保存".equals(db.rows.getLast()[5]) && "PI-2".equals(db.rows.getLast()[6]));
            var conflict = new IllegalStateException("单据状态已变化");
            try {
                audit.delete(PANEL, List.of("PI-1", "PI-2", "PI-1"), "", () -> { throw conflict; });
                throw new AssertionError();
            } catch (IllegalStateException e) { check(e == conflict); }
            check(db.rows.size() == 5 && "PI-1".equals(db.rows.get(3)[6]) && "PI-2".equals(db.rows.get(4)[6]));
            check("单据状态已变化".equals(db.rows.getLast()[9]));
            check("业务校验未通过".equals(PanelOperationLog.reason(new IllegalStateException("查询失败 SELECT *"))));
            check("服务异常".equals(PanelOperationLog.reason(new RuntimeException("内部错误详情"))));
            audit.approval(PANEL, "规格与BOM审批", "PI-2", "", () -> "OK");
            check(db.rows.size() == 5);
            try {
                audit.approval(PANEL, "规格与BOM弃审", " PI-2 ", "", () -> { throw denied; });
                throw new AssertionError();
            } catch (AccessDeniedException e) { check(e == denied); }
            var last = db.rows.getLast();
            check("PI-2".equals(last[6]) && "FAILED".equals(last[8]) && PanelOperationLog.isApproval(last[5]));
        } finally {
            SecurityContextHolder.clearContext();
        }
        System.out.println("[PASS] PanelOperationLogTest");
    }

    private static void check(boolean ok) { if (!ok) throw new AssertionError(); }
}
