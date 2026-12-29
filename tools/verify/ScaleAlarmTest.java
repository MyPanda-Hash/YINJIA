package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionOperations;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

/** 数采离线回归，只用内存桩，不读写任何数据库。 */
public final class ScaleAlarmTest {
    private static final String KEY = "test";
    private static final String DEVICE = "DZ-001";
    private static final LocalDateTime START = LocalDateTime.of(2026, 1, 1, 1, 0);

    private static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    private static void reject(Runnable action) {
        try {
            action.run();
        } catch (IllegalArgumentException expected) {
            return;
        }
        throw new AssertionError("应拒绝此操作");
    }

    private static final class Fake extends JdbcTemplate implements TransactionOperations {
        final ScaleReadingService scale = new ScaleReadingService(this);
        final DcService dc = new DcService(this, this, scale);
        final Map<Long, String> alarms = new HashMap<>();
        String type = "电子秤", unit = "kg", enabled = "Y";
        BigDecimal low = BigDecimal.ZERO, last;
        boolean failCommit;
        int samples, normal, seen, transactions;
        long seq;

        @Override public <T> T execute(TransactionCallback<T> work) {
            transactions++;
            int before = samples;
            var snapshot = new HashMap<>(alarms);
            T result = work.doInTransaction(null);
            if (failCommit) {
                samples = before;
                alarms.clear();
                alarms.putAll(snapshot);
                throw new IllegalStateException("模拟提交失败");
            }
            return result;
        }

        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            if (sql.contains(" AS api_key")) {
                String dev = args[0].toString();
                return List.of(Map.of("id", DEVICE.equals(dev) ? 1 : 2, "code", dev, "gateway_id", 1,
                        "enabled", enabled, "device_type", type, "api_key", KEY, "gw_enabled", "Y"));
            }
            if (sql.contains("FROM bs_dc_point")) {
                String code = args[1] instanceof String s ? s : "W01";
                return List.of(Map.of("id", "W01".equals(code) ? 3 : 4, "code", code, "unit", unit,
                        "enabled", "Y", "name", "重量", "low_limit", low, "high_limit", 30));
            }
            if (sql.contains(" AS status")) return List.of(Map.of("status", "online"));
            if (sql.contains(" AS claimed")) {
                var now = LocalDateTime.now();
                return List.of(Map.of("point_id", 3, "unit", "kg", "last_seen_at", now.minusSeconds(1),
                        "quality", "G", "value_num", BigDecimal.ONE, "id", 4L, "collect_at", now.minusSeconds(2)));
            }
            throw new AssertionError(sql);
        }

        @Override public int update(String sql, Object... args) {
            if (sql.contains("INSERT INTO bs_dc_sample")) {
                samples++;
                last = (BigDecimal) args[2];
            } else if (sql.contains("UPDATE bs_dc_alarm")) {
                check(sql.contains("state=N'未处理'") && sql.contains("device_id=? AND point_id=?")
                        && sql.contains("asp_cancel") && sql.contains("message=?") && !sql.contains("occur_at"), sql);
                return alarms.replace((Long) args[2], (String) args[5], (String) args[0]) ? 1 : 0;
            } else if (sql.contains("INSERT INTO bs_dc_alarm")) normal++;
            else if (sql.contains("UPDATE bs_dc_device")) seen++;
            else if (!sql.contains("UPDATE bs_dc_gateway")) throw new AssertionError(sql);
            return 1;
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("INSERT INTO bs_dc_alarm") && sql.contains("OUTPUT INSERTED.id"), sql);
            alarms.put(++seq, (String) args[2]);
            return type.cast(seq);
        }

        void json(int second, String value) {
            dc.ingest(Map.of("deviceCode", DEVICE, "pointCode", "W01",
                    "value", value, "at", START.plusSeconds(second)), KEY);
        }

        Map<String, Object> text(String raw) {
            return dc.ingestText(DEVICE, "W01", raw, KEY, scale);
        }
    }

    private static void events() {
        Fake f = new Fake();
        for (int i = 0; i < 600; i++) f.json(i, i % 2 == 0 ? "-0.03" : "-0.02");
        check(f.samples == 600 && f.transactions == 600 && f.seen == 600 && f.seq == 1 && f.normal == 0,
                "600 次入库保留全部样本及心跳，只产生 1 条报警");
        String msg = f.alarms.get(1L);
        check(msg.contains("600 次") && msg.contains("最小 -0.03") && msg.contains("最大 -0.02")
                && msg.contains("01:09:59.000") && msg.contains("读数 -0.02"), msg);
        f.alarms.remove(1L);  // 人工已处理，条件 UPDATE 返回 0
        f.json(600, "-0.02");
        f.json(601, "0.02");
        f.json(602, "-0.02");
        f.json(603, "-0.04");
        f.json(604, "-1");
        f.json(605, "-0.01");
        f.json(606, "0");
        f.json(607, "-0.01");
        f.json(613, "-0.01");
        f.json(612, "-0.01");
        f.low = new BigDecimal("-0.005");
        f.json(614, "-0.01");
        check(f.seq == 8 && f.normal == 2, "处置、恢复、严重负偏、归零、断流、乱序、阈值改变均切断事件");
        f.failCommit = true;
        try {
            f.json(615, "-0.01");
            throw new AssertionError("提交失败必须传递");
        } catch (IllegalStateException expected) {
            check(f.alarms.get(8L).contains("1 次"), "未提交的续报不得覆盖");
        }
        f.failCommit = false;
        f.json(616, "-0.01");
        check(f.seq == 9, "失败后不得引用旧事件");
    }

    private static void isolation() {
        Fake f = new Fake();
        f.json(0, "-0.03");
        try {
            DataSourceRouter.use(DataSourceRouter.TEST);
            f.json(1, "-0.03");
        } finally {
            DataSourceRouter.clear();
        }
        f.dc.ingest(Map.of("deviceCode", "DZ-002", "pointCode", "W01", "value", "-0.03"), KEY);
        f.dc.ingest(Map.of("deviceCode", DEVICE, "pointId", 3, "value", "-0.03", "at", START.plusSeconds(2)), KEY);
        check(f.seq == 3 && f.alarms.get(1L).contains("2 次"), "账套和设备隔离，点编号和点代码共用事件");
        f.dc.ingest(Map.of("deviceCode", DEVICE, "pointCode", "W02", "value", "-0.03"), KEY);
        f.dc.ingest(Map.of("deviceCode", DEVICE, "pointCode", "W01", "value", "-0.03", "quality", "B"), KEY);
        f.unit = "g";
        f.json(3, "-0.03");
        f.unit = "kg";
        f.type = "温度";
        f.json(4, "-0.03");
        f.type = "电子秤";
        f.enabled = "N";
        f.json(5, "-0.03");
        f.enabled = "Y";
        f.low = new BigDecimal("-0.03");
        f.json(6, "-0.03");
        f.json(7, "31");
        check(f.normal == 6 && f.seq == 3, "其他点、质量、单位、设备、停用、阈值内及上限仍走原规则");
    }

    private static void frames() {
        Fake f = new Fake();
        f.text("+000.02000.00kg\r\n+000.02000.00kg\r\n");
        check(f.samples == 1 && f.last.compareTo(new BigDecimal("0.02")) == 0, "双字段正 0.02");
        f.text("0.03kg");
        check(f.samples == 1 && "alarm".equals(f.scale.read().get("status"))
                && f.scale.read().get("unloadedId") == null, "限频期间重量变化须废弃旧值，不得误判卸秤");
        f.text("-000.03000.00kg");
        check(f.samples == 2 && f.seq == 1, "限频窗口内立即保留首条负值");
        f.text("-000.03000.00kg");
        check(f.samples == 2, "同类重复帧限频");
        f.text("-0.04kg");
        f.text("-1kg");
        check(f.normal == 2, "越限升级不被限频");
        f.text("-0.02kg");
        reject(() -> f.dc.ingestText(DEVICE, "W01", "0kg", "bad", f.scale));
        check(f.scale.read().get("unloadedId") == null, "无权归零及负值均不能解锁");
        int saved = f.samples;
        f.text("0.005kg");
        check(f.samples == saved && f.scale.read().get("unloadedId") != null, "空秤心跳不存流水");
        f.text("-0.02kg");
        check(f.seq == 3, "空秤切断连续事件");
        f.text("ST,GS,+ 0.009kg");
        check(f.last.compareTo(new BigDecimal("0.009")) == 0, "不得截断为零");
        reject(() -> f.text("DZ-001"));
        check("alarm".equals(f.scale.read().get("status")), "坏帧阻止继续取值");
        check(ScaleFrames.parse("wn+20g").getFirst().compareTo(new BigDecimal("0.02")) == 0, "克转千克");
        reject(() -> ScaleFrames.parse("-0.00001kg"));
        reject(() -> ScaleFrames.parse("1lb"));
        reject(() -> ScaleFrames.parse("0kg\r\nERROR"));
    }

    public static void main(String[] args) throws Exception {
        if ("false".equalsIgnoreCase(System.getProperty("mes.scale.mergeNegative"))) {
            Fake fallback = new Fake();
            fallback.json(0, "-0.03");
            fallback.json(1, "-0.02");
            fallback.json(2, "0.02");
            check(fallback.samples == 3 && fallback.seq == 0 && fallback.normal == 2, "恢复逐条报警");
            System.out.println("[PASS] ScaleAlarmTest merge disabled");
            return;
        }
        events();
        isolation();
        frames();
        Fake f = new Fake();
        try (var pool = Executors.newFixedThreadPool(8)) {
            var jobs = IntStream.range(0, 100).mapToObj(i -> pool.submit(() -> f.json(0, "-0.03"))).toList();
            for (var job : jobs) job.get();
        }
        check(f.seq == 1 && f.samples == 100 && f.alarms.get(1L).contains("100 次"), "并发计数");
        System.out.println("[PASS] ScaleAlarmTest 600 samples / 1 alarm, boundaries, rollback, isolation, W111, concurrent x100");
    }
}
