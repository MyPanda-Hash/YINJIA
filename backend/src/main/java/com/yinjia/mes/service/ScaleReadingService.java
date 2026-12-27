package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** 手机混料和半成品复称共用。只读取指定秤，避免在轮询路径统计、排序报警流水。 */
@Service
public class ScaleReadingService {
    private static final Logger log = LoggerFactory.getLogger(ScaleReadingService.class);
    private static final String DEVICE = "DZ-001";
    private static final String POINT = "W01";
    private static final Duration FRESH = Duration.ofSeconds(10);
    // W111 文本入口每秒最多入库一次。排除同一时刻的重复帧及停传后跨间隔拼出的三条。
    private static final Duration MIN_GAP = Duration.ofMillis(500);
    private static final Duration MAX_GAP = Duration.ofSeconds(5);

    // IX_bs_dc_sample_point_at(point_id, collect_at DESC)。保留坏帧，不能跳过坏帧凑足三条。
    private static final String SQL = """
            SELECT d.last_seen_at, d.heartbeat_seconds, p.id AS point_id, p.unit, p.low_limit, p.high_limit,
                   s.id, s.collect_at, s.value_num, s.quality
              FROM dbo.bs_dc_device d
              JOIN dbo.bs_dc_gateway g ON g.id = d.gateway_id
              JOIN dbo.bs_dc_point p ON p.device_id = d.id AND p.code = ?
             OUTER APPLY (
                   SELECT TOP (3) x.id, x.collect_at, x.value_num, x.quality
                     FROM dbo.bs_dc_sample x
                    WHERE x.point_id = p.id AND x.device_id = d.id AND ISNULL(x.asp_cancel,'N') <> 'Y'
                    ORDER BY x.collect_at DESC, x.id DESC
             ) s
             WHERE d.code = ? AND d.enabled = 'Y' AND p.enabled = 'Y' AND g.enabled = 'Y'
               AND ISNULL(d.asp_cancel,'N') <> 'Y' AND ISNULL(p.asp_cancel,'N') <> 'Y'
               AND ISNULL(g.asp_cancel,'N') <> 'Y'
             ORDER BY p.id, s.collect_at DESC, s.id DESC
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final LocalDateTime started;
    private final Map<String, LocalDateTime> zeroAt = new ConcurrentHashMap<>();
    private final Map<String, String> lastStatus = new ConcurrentHashMap<>();

    @Autowired
    public ScaleReadingService(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemDefaultZone());
    }

    ScaleReadingService(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.started = LocalDateTime.now(clock);
    }

    /** 仅在空秤帧已通过网关鉴权并刷新心跳后调用。零值不写历史，迟到的旧请求不得倒退卸秤时间。 */
    public void recordZero(String deviceCode, String pointCode, LocalDateTime at) {
        if (DEVICE.equalsIgnoreCase(deviceCode) && POINT.equalsIgnoreCase(pointCode)
                && at != null && !at.isBefore(started) && !at.isAfter(LocalDateTime.now(clock))) {
            zeroAt.merge(DataSourceRouter.current(), at, (old, next) -> old.isAfter(next) ? old : next);
        }
    }

    public Map<String, Object> read() {
        String factory = DataSourceRouter.current();
        var rows = jdbc.queryForList(SQL, POINT, DEVICE);
        boolean configured = !rows.isEmpty() && rows.stream().allMatch(row ->
                row.get("point_id").equals(rows.getFirst().get("point_id"))
                        && "kg".equalsIgnoreCase(String.valueOf(row.get("unit")).trim()));
        var samples = configured ? rows.stream().filter(row -> row.get("id") != null)
                .map(Sample::from).toList() : List.<Sample>of();
        // 同时兼容普通 JSON 入口已写入的零重。坏帧及负值不视为已卸秤。
        for (Sample sample : samples) {
            if (sample.valid() && sample.value().signum() == 0) {
                recordZero(DEVICE, POINT, sample.at());
                break;
            }
        }
        LocalDateTime zero = zeroAt.get(factory);
        LocalDateTime now = LocalDateTime.now(clock);
        Sample current = samples.isEmpty() ? null : samples.getFirst();
        if (current != null && current.at().isBefore(started)) current = null;
        if (configured && zero != null && (current == null || !zero.isBefore(current.at()))) {
            current = new Sample(null, zero, BigDecimal.ZERO, true);
        }
        Duration age = current == null ? null : Duration.between(current.at(), now);
        String status;
        if (!configured) status = "missing";
        else if (!online(rows.getFirst(), now)) status = "offline";
        else if (current == null) status = "missing";
        else if (age.isNegative() || age.compareTo(FRESH) >= 0) status = "stale";
        else if (current.value() != null && current.value().signum() < 0) status = "negative";
        else if (!current.valid()) status = "alarm";
        else if (current.value().signum() == 0) status = "zero";
        else status = stable(samples, zero) ? "stable" : "moving";
        var out = new LinkedHashMap<String, Object>();
        out.put("deviceCode", DEVICE);
        out.put("pointCode", POINT);
        out.put("status", status);
        out.put("valueNum", current == null ? null : current.value());
        out.put("sampleId", current == null ? null : current.id());
        out.put("at", current == null ? null : current.at().toString());
        out.put("ageMs", age == null ? null : Math.max(0, age.toMillis()));
        out.put("unloadedId", zero == null ? null : zero.toString());
        if (!status.equals(lastStatus.put(factory, status))) {
            log.info("电子秤状态 factory={} device={} point={} status={} sample={} ageMs={}",
                    factory, DEVICE, POINT, status, out.get("sampleId"), out.get("ageMs"));
        }
        return out;
    }

    private boolean stable(List<Sample> samples, LocalDateTime zero) {
        if (samples.size() != 3 || samples.stream().map(Sample::id).distinct().count() != 3) return false;
        Sample oldest = samples.getLast();
        // 服务重启会丢失内存中的零帧。不能用重启前的正值，也不能跨卸秤判稳。
        if (oldest.at().isBefore(started) || (zero != null && !oldest.at().isAfter(zero))) return false;
        for (int i = 1; i < samples.size(); i++) {
            Sample newer = samples.get(i - 1);
            Sample prior = samples.get(i);
            Duration gap = Duration.between(prior.at(), newer.at());
            if (!prior.valid() || prior.value().compareTo(newer.value()) != 0
                    || gap.compareTo(MIN_GAP) < 0 || gap.compareTo(MAX_GAP) > 0) return false;
        }
        return true;
    }

    private static boolean online(Map<String, Object> row, LocalDateTime now) {
        LocalDateTime seen = time(row.get("last_seen_at"));
        long seconds = row.get("heartbeat_seconds") instanceof Number n ? n.longValue() : 60;
        return seen != null && !seen.isAfter(now) && !seen.isBefore(now.minusSeconds(Math.max(180, seconds * 3)));
    }

    private static LocalDateTime time(Object value) {
        return value instanceof Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }

    private record Sample(String id, LocalDateTime at, BigDecimal value, boolean valid) {
        static Sample from(Map<String, Object> row) {
            var kg = (BigDecimal) row.get("value_num");
            var low = (BigDecimal) row.get("low_limit");
            var high = (BigDecimal) row.get("high_limit");
            boolean valid = "G".equals(row.get("quality")) && kg != null
                    && (low == null || kg.compareTo(low) >= 0) && (high == null || kg.compareTo(high) <= 0);
            return new Sample(row.get("id").toString(), time(row.get("collect_at")), kg, valid);
        }
    }
}
