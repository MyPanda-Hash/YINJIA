package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.List;
import java.util.Set;

/** 可选本机双账套回归。仅查询，输出汇总，不打印人员或单据。 */
public final class PortalInboxReadOnlyTest {
    public static void main(String[] args) {
        String user = System.getenv("YINJIA_SQL_USER");
        String password = System.getenv("YINJIA_SQL_PASS");
        if (user == null || password == null) throw new IllegalArgumentException("缺少本机数据库环境变量");
        for (String ledger : List.of("HSDZ_MES", "HSDZ_MES_TEST")) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;loginTimeout=5;databaseName=" + ledger;
            try (var ds = new SingleConnectionDataSource(url, user, password, true)) {
                var jdbc = new JdbcTemplate(ds);
                var registry = new PanelRegistry(jdbc);
                var access = new PanelPermissionService(jdbc, registry);
                var mail = new MessageService(jdbc, registry);
                var portal = new PortalNotificationService(jdbc, registry, new DevTaskService(jdbc, registry), mail, access);
                var users = jdbc.queryForList("SELECT username FROM yj_user WHERE ISNULL(enabled,1)=1"
                        + " AND ISNULL(asp_cancel,'N')<>'Y'", String.class);
                if (users.isEmpty()) throw new AssertionError("没有可验证的本机账号");
                var voided = Set.copyOf(jdbc.queryForList("SELECT 单据编号 FROM rd_approval WHERE asp_cancel='Y'", String.class));
                int total = 0;
                for (String name : users) {
                    var badge = portal.badge(name);
                    for (String type : List.of("todo", "alarm", "dev")) {
                        var rows = portal.list(name, type);
                        if (badge.get(type) != rows.size()) throw new AssertionError(type + " 角标与明细不一致");
                        for (var row : rows) {
                            String panel = (String) row.get("panelCode");
                            if ("RD_APPROVAL".equals(panel) && voided.contains(row.get("formNo")))
                                throw new AssertionError("已作废的立项申请进入待办");
                            if ("alarm".equals(type)) {
                                var grants = access.permsOf(name).getOrDefault("STOCK_STATUS", Set.of());
                                if (!grants.containsAll(Set.of("view", "warn"))
                                        || ((Number) row.get("threshold")).doubleValue() <= 0)
                                    throw new AssertionError("无预警配置或职责却产生提示");
                            }
                            if ("dev".equals(type)) {
                                Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM rd_dev_task WHERE 目标面板=?"
                                        + " AND 产品编号=? AND 负责人=? AND ISNULL(asp_cancel,'N')<>'Y'",
                                        Integer.class, panel, row.get("productCode"), name);
                                if (count == null || count == 0) throw new AssertionError("非本人的开发任务");
                            }
                        }
                        total += rows.size();
                    }
                    var messages = mail.list(name, false, 500);
                    long alerts = messages.stream().filter(r -> Integer.valueOf(1).equals(r.get("提醒"))).count();
                    if (messages.size() < 500 && alerts != badge.get("msg")) throw new AssertionError("消息角标与明细不一致");
                    if (portal.list(name, "message").stream().anyMatch(r -> !Boolean.TRUE.equals(r.get("read"))))
                        throw new AssertionError("历史日志被标为未读");
                }
                System.out.println("PortalInboxReadOnlyTest PASS " + ledger + " accounts=" + users.size() + " tasks=" + total);
            }
        }
    }
}
