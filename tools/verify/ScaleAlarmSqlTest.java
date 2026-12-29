package com.yinjia.mes.service;

import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Set;

/** 只连本机测试账套。仅 SELECT 系统目录，不查业务数据。生产写入语句只在无数据源的内存桩里校验。 */
public final class ScaleAlarmSqlTest {
    private static final String RULE = "重量(W01) 超出限值 [0.0000, 30.0000]";
    private static final LocalDateTime START = LocalDateTime.of(2026, 12, 30, 1, 2, 3, 123_000_000);

    private static DriverManagerDataSource localTestDb() {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var props = yaml.getObject();
        String key = "yinjia.test-datasource.";
        String url = props.getProperty(key + "url");
        if (!("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"
                + "encrypt=false;trustServerCertificate=true;loginTimeout=10;lockTimeout=8000").equals(url))
            throw new IllegalStateException("只允许本机测试账套");
        var source = new DriverManagerDataSource(url, props.getProperty(key + "username"), props.getProperty(key + "password"));
        source.setDriverClassName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
        return source;
    }

    /** 没有数据源。只核对被测代码生成的语句，回传模拟结果，不将 SQL 发送到数据库。 */
    private static final class ShapeOnly extends JdbcTemplate {
        private static final String INSERT = "INSERT INTO bs_dc_alarm (device_id, point_id, level, message, "
                + "value_text, occur_at, state, asp_user1, asp_time1) OUTPUT INSERTED.id "
                + "VALUES (?,?,N'预警',?,?,?,N'未处理', N'ingest', SYSDATETIME())";
        private static final String UPDATE = "UPDATE bs_dc_alarm SET message=?, value_text=?, asp_user2=N'ingest', "
                + "asp_time2=SYSDATETIME() WHERE id=? AND device_id=? AND point_id=? AND state=N'未处理' "
                + "AND ISNULL(asp_cancel,'N')<>'Y' AND message=?";
        private long id;
        private boolean handled;

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(INSERT.equals(sql.strip().replaceAll("\\s+", " ")) && args.length == 5, "新增语句不符");
            return type.cast(++id);
        }

        @Override public int update(String sql, Object... args) {
            check(UPDATE.equals(sql.strip().replaceAll("\\s+", " ")) && args.length == 6, "续报语句不符");
            return handled ? 0 : 1;
        }
    }

    private static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    private static ScaleAlarm report(ShapeOnly target, String value, int second, ScaleAlarm previous) {
        return ScaleAlarm.write(target, 11, 22, RULE, new BigDecimal(value), START.plusSeconds(second), previous);
    }

    private static void offline() {
        var target = new ShapeOnly();
        var first = report(target, "-0.02", 0, null);
        var next = report(target, "-0.03", 1, first);
        check(first.id() == next.id() && next.count() == 2, "主键续报");
        check(next.message().contains("2 次，最小 -0.03，最大 -0.02")
                && next.message().contains("01:02:04.123"), "次数、极值和最新读数");
        target.handled = true;
        var reissued = report(target, "-0.01", 2, next);
        check(reissued.id() != first.id() && reissued.count() == 1, "已处理后再报必须新建");
        System.out.println("[PASS] offline only: INSERT OUTPUT / guarded UPDATE / summary / handled");
    }

    private static final String METADATA = """
            SELECT DB_NAME() AS db_name, c.name AS col, ty.name AS kind, c.max_length, c.is_identity,
                   HAS_PERMS_BY_NAME(N'dbo.bs_dc_alarm', N'OBJECT', N'VIEW DEFINITION') AS can_verify,
                   (SELECT COUNT(*) FROM sys.triggers t
                     WHERE t.parent_id = c.object_id AND t.is_disabled = 0) AS enabled_triggers,
                   (SELECT COUNT(*) FROM sys.triggers t
                     WHERE t.parent_id = c.object_id AND t.is_disabled = 0
                       AND OBJECTPROPERTY(t.object_id, 'ExecIsInsertTrigger') = 1) AS insert_triggers
              FROM sys.columns c JOIN sys.types ty ON ty.user_type_id = c.user_type_id
             WHERE c.object_id = OBJECT_ID(N'dbo.bs_dc_alarm', N'U')
            """;

    public static void main(String[] args) throws Exception {
        offline();
        if (args.length == 1 && "--offline".equals(args[0])) return;
        check(args.length == 0, "只支持默认只读元数据检查或 --offline");
        var columns = new HashMap<String,String>();
        boolean identity = false;
        int enabled = -1, inserts = -1;
        try (var con = localTestDb().getConnection();
             var st = con.createStatement();
             var rows = st.executeQuery(METADATA)) {
            while (rows.next()) {
                check("HSDZ_MES_TEST".equals(rows.getString("db_name")), "库名不匹配");
                check(rows.getInt("can_verify") == 1, "权限不足，无法完整检查触发器");
                String col = rows.getString("col");
                String type = rows.getString("kind");
                if ("id".equals(col)) identity = rows.getBoolean("is_identity");
                if ("nvarchar".equals(type)) type += "(" + rows.getInt("max_length") / 2 + ")";
                columns.put(col, type);
                enabled = rows.getInt("enabled_triggers");
                inserts = rows.getInt("insert_triggers");
            }
        }
        System.out.printf("HSDZ_MES_TEST.dbo.bs_dc_alarm columns=%d id=%s identity=%s message=%s "
                        + "value_text=%s enabledTriggers=%d insertTriggers=%d%n", columns.size(), columns.get("id"),
                identity, columns.get("message"), columns.get("value_text"), enabled, inserts);
        check(columns.keySet().containsAll(Set.of("device_id", "point_id", "level", "message", "value_text",
                "occur_at", "state", "asp_user1", "asp_time1", "asp_user2", "asp_time2", "asp_cancel")), "缺少依赖列");
        check(identity && "bigint".equals(columns.get("id")), "自增主键类型不符");
        check("nvarchar(500)".equals(columns.get("message")) && "nvarchar(200)".equals(columns.get("value_text")),
                "摘要、读数列容量不符");
        check(inserts == 0, "存在已启用的 INSERT 触发器，需复核 OUTPUT 兼容性");
        System.out.println("[PASS] SQL Server read-only metadata, no DML executed");
    }
}
