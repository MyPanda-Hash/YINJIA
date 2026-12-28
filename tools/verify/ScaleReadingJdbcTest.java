package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * 仅测试本机 HSDZ_MES_TEST 的实际 JDBC 取秤链路。无 Spring 应用上下文、无网关调用。
 * 复用现有三条测试样本，避免递增流水号。单事务内回滚，再独立查询核对原值。
 * 计时仅含 ScaleReadingService.read()，不含连接、造数、预热和断言。
 */
public final class ScaleReadingJdbcTest {
    private static final String SNAPSHOT = """
            SELECT TOP (3) d.id AS device, d.last_seen_at, p.id AS point,
                   s.id, s.collect_at, s.value_num, s.quality
              FROM dbo.bs_dc_device d JOIN dbo.bs_dc_point p ON p.device_id=d.id
              JOIN dbo.bs_dc_sample s ON s.point_id=p.id AND s.device_id=d.id
             WHERE d.code='DZ-001' AND p.code='W01' AND ISNULL(s.asp_cancel,'N')<>'Y'
             ORDER BY s.collect_at DESC, s.id DESC
            """;

    private static final class TestClock extends Clock {
        private final ZoneId zone = ZoneId.systemDefault();
        // 整秒起步，测试时间在现有样本之后，验证服务器时钟与 JDBC datetime2 的精度转换。
        LocalDateTime at = LocalDateTime.now().plusDays(1).withNano(0);
        public ZoneId getZone() { return zone; }
        public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        public Instant instant() { return at.atZone(zone).toInstant(); }
    }

    private final JdbcTemplate jdbc;
    private final TestClock clock = new TestClock();
    private final ScaleReadingService scale;
    private final List<Map<String,Object>> before;
    private final int device;
    private int cursor;

    private ScaleReadingJdbcTest(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.before = jdbc.queryForList(SNAPSHOT);
        check(before.size() == 3, "测试账套须已有三条有效样本");
        device = ((Number) before.getFirst().get("device")).intValue();
        this.scale = new ScaleReadingService(jdbc, clock);
    }

    private static DriverManagerDataSource localTestDb() {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var props = yaml.getObject();
        String key = "yinjia.test-datasource.";
        String url = props.getProperty(key + "url");
        if (!url.equals("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"
                + "encrypt=false;trustServerCertificate=true;loginTimeout=10;lockTimeout=8000"))
            throw new IllegalStateException("只允许本机测试账套");
        var source = new DriverManagerDataSource(url, props.getProperty(key + "username"), props.getProperty(key + "password"));
        source.setDriverClassName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
        return source;
    }

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private void heartbeat() {
        check(jdbc.update("UPDATE dbo.bs_dc_device SET last_seen_at=? WHERE id=? AND code='DZ-001'",
                Timestamp.valueOf(clock.at), device) == 1, "测试设备匹配");
    }

    private Map<String,Object> expect(String status) {
        var reading = scale.read();
        check(status.equals(reading.get("status")), "期望 " + status + "，实际 " + reading);
        return reading;
    }

    private void sample(String kg, String status) {
        clock.at = clock.at.plusSeconds(1);
        heartbeat();
        var row = before.get(cursor++ % 3);
        var value = new BigDecimal(kg);
        check(jdbc.update("""
                UPDATE dbo.bs_dc_sample SET value_num=?, quality='G', collect_at=?
                 WHERE id=? AND point_id=? AND device_id=?
                """, value, Timestamp.valueOf(clock.at), row.get("id"), row.get("point"), device) == 1,
                "测试样本匹配");
        var reading = expect(status);
        check(row.get("id").toString().equals(reading.get("sampleId")), "按采样时间选择最新样本");
        check(value.compareTo((BigDecimal) reading.get("valueNum")) == 0, "显示真实重量");
    }

    private void run() {
        heartbeat();
        expect("missing");
        sample("78.87", "moving");
        expect("moving"); // 同一个样本连读不可算作第二次采集
        sample("79.34", "moving");
        sample("78.82", "moving");
        sample("78.82", "moving");
        sample("78.82", "stable");
        measure();
        var a = "verify-scale-a";
        var b = "verify-scale-b";
        var prior = scale.choices(b).get("selected");
        scale.choose(a, "DZ-001");
        check("DZ-001".equals(new ScaleReadingService(jdbc).choices(a).get("selected")), "跨会话恢复选秤");
        check(prior.equals(scale.choices(b).get("selected")), "选秤按人员隔离");
        try {
            scale.choose(a, "missing-test");
            throw new AssertionError("拒绝无效设备");
        } catch (IllegalArgumentException expected) { }
        // 事务中复用同一组采样，切换台账编码模拟另一台秤。回滚后编码和两份个人偏好都必须恢复。
        String second = "DZ-VERIFY-02";
        check(jdbc.update("UPDATE dbo.bs_dc_device SET code=? WHERE id=?",second,device)==1,"临时第二秤");
        scale.choose(b, second);
        check(second.equals(scale.choices(b).get("selected")), "第二用户选择第二台秤");
        check("DZ-001".equals(scale.choices(a).get("selected")), "第一用户偏好不变");
        check("stable".equals(scale.read(second).get("status")), "按第二秤编码读数");
        scale.recordZero(second,"W01",clock.at);
        check("zero".equals(scale.read(second).get("status")), "第二秤归零");
        check(jdbc.update("UPDATE dbo.bs_dc_device SET code='DZ-001' WHERE id=?",device)==1,"恢复第一秤");
        expect("stable");
        scale.choose(b, "DZ-001");
        clock.at = clock.at.plusSeconds(3);
        check(Long.valueOf(3000).equals(expect("stable").get("ageMs")), "静置三秒仍稳");
        var body = Map.<String,Object>of("电子秤编码","DZ-001","采样编号",expect("stable").get("sampleId"));
        scale.claim(body,a,new BigDecimal("78820"),"g");
        expect("used");
        try {
            scale.claim(body,b,new BigDecimal("78.82"),"kg");
            throw new AssertionError("同一秤未卸料，其他账号不能重复记入");
        } catch (IllegalStateException expected) { }
        System.out.println("PASS user preference / invalid scale / shared unload guard");
        clock.at = clock.at.plusSeconds(1);
        heartbeat();
        scale.recordZero("DZ-001", "W01", clock.at);
        var zero = expect("zero");
        check(zero.get("sampleId") == null && zero.get("unloadedId") != null
                && ((BigDecimal) zero.get("valueNum")).signum() == 0, "空秤即时清零");
        sample("78.82", "moving");
        sample("78.82", "moving");
        sample("78.82", "stable");
        clock.at = clock.at.plusSeconds(11);
        expect("stale");
        sample("-0.02", "negative");
        sample("201", "alarm");
        clock.at = clock.at.plusDays(1);
        expect("offline");
        System.out.println("PASS fresh / moving / stable / zero / same-weight reload / stale / negative / alarm / offline");
    }

    private void measure() {
        for (int i=0; i<20; i++) expect("stable");
        long[] ns = new long[100];
        for (int i=0; i<ns.length; i++) {
            long start = System.nanoTime();
            var reading = scale.read();
            ns[i] = System.nanoTime() - start;
            check("stable".equals(reading.get("status")), "计时期间状态不变");
        }
        Arrays.sort(ns);
        System.out.printf("HSDZ_MES_TEST local JDBC read n=%d p50=%.3f p95=%.3f p99=%.3f max=%.3f ms%n",
                ns.length, ns[49]/1e6, ns[94]/1e6, ns[98]/1e6, ns[99]/1e6);
    }

    public static void main(String[] args) {
        DataSourceRouter.use(DataSourceRouter.TEST);
        try {
            var source = localTestDb();
            var jdbc = new JdbcTemplate(source);
            var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
            String settings = "SELECT setting_key,setting_value FROM dbo.yj_app_setting WHERE setting_key IN "
                    + "('scale.user.verify-scale-a','scale.user.verify-scale-b','scale.used.DZ-001') ORDER BY setting_key";
            var saved = jdbc.queryForList(settings);
            var before = tx.execute(status -> {
                status.setRollbackOnly();
                check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "仅测试账套");
                var test = new ScaleReadingJdbcTest(jdbc);
                test.run();
                return test.before;
            });
            check(jdbc.queryForList(SNAPSHOT).equals(before), "回滚后心跳与三条样本应完全恢复");
            check(saved.equals(jdbc.queryForList(settings)), "回滚后个人设置和记入标识应完全恢复");
            System.out.println("PASS rollback verified (device + 3 samples + preferences + claim)");
        } finally {
            DataSourceRouter.clear();
        }
    }
}
