package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 纯离线。模拟独立采样、同重续称、过期及双账套，不需要 SQL 连接或真实电子秤。 */
public class ScaleReadingTest {
    private static final class Time extends Clock {
        private Instant now = Instant.parse("2026-12-25T08:24:00Z");
        public ZoneId getZone() { return ZoneId.of("Asia/Shanghai"); }
        public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        public Instant instant() { return now; }
        LocalDateTime ago(long ms) { return LocalDateTime.ofInstant(now.minusMillis(ms), getZone()); }
        void advance(long ms) { now = now.plusMillis(ms); }
    }

    private static final class Db extends JdbcTemplate {
        final List<Map<String,Object>> rows = new ArrayList<>();
        final Time time = new Time();
        int queries;

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (!sql.contains("TOP (3)") || !sql.contains("x.point_id = p.id")
                    || !sql.contains("ORDER BY x.collect_at DESC, x.id DESC")
                    || sql.contains("bs_dc_alarm") || !List.of(args).equals(List.of("W01", "DZ-001"))) {
                throw new AssertionError(sql);
            }
            queries++;
            return rows;
        }

        Map<String,Object> frame(long id, long age, String value) {
            var row = new HashMap<String,Object>();
            row.put("point_id", 1);
            row.put("unit", "kg");
            row.put("last_seen_at", Timestamp.valueOf(time.ago(0)));
            row.put("heartbeat_seconds", 60);
            row.put("low_limit", BigDecimal.ZERO);
            row.put("high_limit", new BigDecimal("200.00"));
            if (id > 0) {
                row.put("id", id);
                row.put("collect_at", Timestamp.valueOf(time.ago(age)));
                row.put("value_num", new BigDecimal(value));
                row.put("quality", "G");
            }
            rows.add(row);
            return row;
        }

        void load(String kg) {
            rows.clear();
            frame(3, 500, kg);
            frame(2, 2050, kg);
            frame(1, 3200, kg);
        }
    }

    private static final Db db = new Db();
    private static final Time clock = db.time;
    private static final ScaleReadingService scale = new ScaleReadingService(db, clock);
    private static int checks;

    private static void check(boolean value, Object context) {
        if (!value) throw new AssertionError(context);
        checks++;
    }

    private static Map<String,Object> expect(String expected) {
        int before = db.queries;
        var actual = scale.read();
        check(db.queries == before + 1, "只允许一次取数");
        check(expected.equals(actual.get("status")), expected + " " + actual);
        check("DZ-001".equals(actual.get("deviceCode")) && "W01".equals(actual.get("pointCode")), actual);
        return actual;
    }

    public static void main(String[] args) {
        try {
            expect("missing");
            db.frame(0, 0, "0");
            expect("missing");
            db.load("1");
            check(expect("missing").get("valueNum") == null, "重启后不可使用遗留值");
            clock.advance(2000);
            db.load("1");
            expect("moving"); // 两条是开机前样本
            clock.advance(20000);
            db.load("1.0000");
            db.rows.get(1).put("value_num", BigDecimal.ONE);
            var ok = expect("stable");
            check("3".equals(ok.get("sampleId")) && Long.valueOf(500).equals(ok.get("ageMs")), ok);
            check(((BigDecimal)ok.get("valueNum")).equals(new BigDecimal("1.0000")), ok);
            clock.advance(9499);
            expect("stable");
            clock.advance(1);
            expect("stale");
            db.load("1");
            db.rows.getFirst().put("last_seen_at", clock.ago(181000));
            expect("offline");
            db.rows.getFirst().put("last_seen_at", null);
            expect("offline");

            db.rows.clear();
            db.frame(9, 100, "78.82");
            db.frame(8, 1100, "79.34");
            db.frame(7, 4100, "78.87");
            expect("moving");
            db.load("1");
            db.rows.get(2).put("value_num", new BigDecimal("1.01"));
            expect("moving");
            db.load("1");
            db.rows.get(2).put("id", 3L);
            expect("moving");
            db.load("1");
            db.rows.get(1).put("collect_at", clock.ago(500));
            expect("moving");
            db.rows.get(1).put("collect_at", clock.ago(600));
            expect("moving");
            db.load("1");
            db.rows.get(2).put("collect_at", clock.ago(9050));
            expect("moving");
            db.load("1");
            db.rows.get(1).put("quality", "B");
            expect("moving");
            db.rows.get(0).put("quality", "B");
            expect("alarm");
            db.load("1");
            db.rows.get(0).put("value_num", null);
            expect("alarm");
            db.load("1");
            db.rows.get(0).put("collect_at", clock.ago(-500));
            expect("stale");
            db.load("1");
            db.rows.get(0).put("unit", "g");
            expect("missing");
            db.load("1");
            db.rows.get(1).put("point_id", 2);
            expect("missing");
            db.load("201");
            expect("alarm");
            db.load("-0.02");
            check(expect("negative").get("unloadedId") == null, "负值不能当卸秤");

            db.load("2");
            scale.recordZero("DZ-002", "W01", clock.ago(50));
            scale.recordZero("DZ-001", "W02", clock.ago(50));
            check(expect("stable").get("unloadedId") == null, "其他秤不能污染本秤");
            LocalDateTime empty = clock.ago(150);
            scale.recordZero("DZ-001", "W01", empty);
            scale.recordZero("DZ-001", "W01", clock.ago(800));
            var zero = expect("zero");
            check(BigDecimal.ZERO.equals(zero.get("valueNum")) && zero.get("sampleId") == null, zero);
            check(Long.valueOf(150).equals(zero.get("ageMs")), zero);
            check(empty.toString().equals(zero.get("unloadedId")), zero);
            DataSourceRouter.use(DataSourceRouter.TEST);
            check(expect("stable").get("unloadedId") == null, "卸秤标识不得串账套");
            DataSourceRouter.clear();
            clock.advance(2300);
            db.load("2");
            expect("moving");
            clock.advance(1500);
            db.load("2");
            check(empty.toString().equals(expect("stable").get("unloadedId")), "同重续称保留卸秤标识");
            db.load("0");
            check(!empty.toString().equals(expect("zero").get("unloadedId")), "支持已入库的 JSON 零重");
            clock.advance(10000);
            expect("stale");
            System.out.println("[PASS] ScaleReadingTest checks=" + checks + " reads=" + db.queries);
        } finally {
            DataSourceRouter.clear();
        }
    }
}
