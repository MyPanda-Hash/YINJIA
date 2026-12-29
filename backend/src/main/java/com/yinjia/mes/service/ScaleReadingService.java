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
            SELECT used.setting_value AS claimed, d.last_seen_at, d.heartbeat_seconds, p.id AS point_id, p.unit, p.low_limit, p.high_limit,
                   s.id, s.collect_at, s.value_num, s.quality
              FROM dbo.bs_dc_device d
              JOIN dbo.bs_dc_gateway g ON g.id = d.gateway_id
              JOIN dbo.bs_dc_point p ON p.device_id = d.id AND p.code = ?
              LEFT JOIN dbo.yj_app_setting used ON used.setting_key=CONCAT(N'scale.used.',d.code)
             OUTER APPLY (
                   SELECT TOP (3) x.id, x.collect_at, x.value_num, x.quality
                     FROM dbo.bs_dc_sample x
                    WHERE x.point_id = p.id AND x.device_id = d.id AND ISNULL(x.asp_cancel,'N') <> 'Y'
                    ORDER BY x.collect_at DESC, x.id DESC
             ) s
             WHERE d.code = ? AND d.device_type=N'电子秤' AND d.enabled = 'Y' AND p.enabled = 'Y' AND g.enabled = 'Y'
               AND ISNULL(d.asp_cancel,'N') <> 'Y' AND ISNULL(p.asp_cancel,'N') <> 'Y'
               AND ISNULL(g.asp_cancel,'N') <> 'Y'
             ORDER BY p.id, s.collect_at DESC, s.id DESC
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final LocalDateTime started;
    private final Map<String, LocalDateTime> zeroAt = new ConcurrentHashMap<>();
    private final Map<String, LocalDateTime> invalidAt = new ConcurrentHashMap<>();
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
        mark(zeroAt, deviceCode, pointCode, at);
    }

    /** 异常帧只切断判稳和历史采样引用，不能当做卸秤，更不能解除已记入保护。 */
    void recordInvalid(String deviceCode, String pointCode, LocalDateTime at) {
        mark(invalidAt, deviceCode, pointCode, at);
    }

    private void mark(Map<String, LocalDateTime> times, String deviceCode, String pointCode, LocalDateTime at) {
        if (deviceCode != null && !deviceCode.isBlank() && POINT.equalsIgnoreCase(pointCode)
                && at != null && !at.isBefore(started) && !at.isAfter(LocalDateTime.now(clock))) {
            times.merge(scope(deviceCode), at, (old, next) -> old.isAfter(next) ? old : next);
        }
    }

    private static boolean covers(LocalDateTime boundary, LocalDateTime at) {
        return boundary != null && (at == null || !boundary.isBefore(at));
    }

    public Map<String, Object> read() {
        return read(DEVICE);
    }

    private static String scope(String device) {
        return DataSourceRouter.current() + ":" + device.trim().toUpperCase(java.util.Locale.ROOT);
    }

    private List<Map<String,Object>> devices() {
        var devices = jdbc.queryForList("""
                SELECT d.code,d.name,d.last_seen_at,d.heartbeat_seconds,s.collect_at,s.quality,s.value_num
                FROM dbo.bs_dc_device d JOIN dbo.bs_dc_gateway g ON g.id=d.gateway_id
                JOIN dbo.bs_dc_point p ON p.device_id=d.id AND p.code='W01' AND p.unit='kg'
                OUTER APPLY (SELECT TOP (1) x.collect_at,x.quality,x.value_num FROM dbo.bs_dc_sample x
                    WHERE x.point_id=p.id AND x.device_id=d.id AND ISNULL(x.asp_cancel,'N')<>'Y'
                    ORDER BY x.collect_at DESC,x.id DESC) s
                WHERE d.device_type=N'电子秤' AND d.enabled='Y' AND p.enabled='Y' AND g.enabled='Y'
                  AND ISNULL(d.asp_cancel,'N')<>'Y' AND ISNULL(p.asp_cancel,'N')<>'Y'
                  AND ISNULL(g.asp_cancel,'N')<>'Y'
                ORDER BY d.code
                """);
        var now = LocalDateTime.now(clock);
        for (var row : devices) {
            var at = time(row.get("collect_at"));
            String source = scope(row.get("code").toString());
            var zero = zeroAt.get(source);
            var invalid = invalidAt.get(source);
            row.put("online", online(row, now));
            if (covers(invalid, zero) && covers(invalid, at)) {
                row.remove("kg");
            } else if (covers(zero, at)) {
                if (zero.isAfter(now.minus(FRESH))) row.put("kg", BigDecimal.ZERO);
            } else if (at != null && at.isAfter(now.minus(FRESH)) && !at.isAfter(now) && "G".equals(row.get("quality"))) {
                row.put("kg", row.get("value_num"));
            }
            row.keySet().retainAll(List.of("name","code","online","kg"));
        }
        return devices;
    }

    private String setting(String key, boolean lock) {
        var values = jdbc.queryForList("SELECT setting_value FROM dbo.yj_app_setting "
                + (lock ? "WITH (UPDLOCK,HOLDLOCK) " : "") + "WHERE setting_key=?", String.class, key);
        return values.isEmpty() ? "" : values.getFirst();
    }

    private void put(String key, String value, String user, String remark) {
        if (jdbc.update("UPDATE dbo.yj_app_setting WITH (UPDLOCK,HOLDLOCK) SET setting_value=?,"
                + " asp_user1=?,asp_time2=SYSDATETIME() WHERE setting_key=?", value,user,key) == 0) {
            jdbc.update("INSERT dbo.yj_app_setting(setting_key,setting_value,remark,asp_user1,asp_time1)"
                    + " VALUES(?,?,?,?,SYSDATETIME())",key,value,remark,user);
        }
    }

    public Map<String,Object> choices(String user) {
        return Map.of("devices", devices(), "selected", setting("scale.user." + user, false));
    }

    @org.springframework.transaction.annotation.Transactional
    public void choose(String user, String code) {
        if (devices().stream().filter(d -> code.equals(d.get("code"))).count() != 1)
            throw new IllegalArgumentException("电子秤不可用，请重新选择");
        put("scale.user." + user, code, user, "个人默认电子秤");
    }

    public Map<String,Object> read(String device) {
        if (device == null || device.isBlank() || device.length() > 60)
            throw new IllegalArgumentException("请选择电子秤");
        String factory = DataSourceRouter.current();
        var rows = jdbc.queryForList(SQL, POINT, device);
        boolean configured = !rows.isEmpty() && rows.stream().allMatch(row ->
                row.get("point_id").equals(rows.getFirst().get("point_id"))
                        && "kg".equalsIgnoreCase(String.valueOf(row.get("unit")).trim()));
        var samples = configured ? rows.stream().filter(row -> row.get("id") != null)
                .map(Sample::from).toList() : List.<Sample>of();
        // 同时兼容普通 JSON 入口已写入的零重。坏帧及负值不视为已卸秤。
        for (Sample sample : samples) {
            if (sample.valid() && sample.value().signum() == 0) {
                recordZero(device, POINT, sample.at());
                break;
            }
        }
        LocalDateTime zero = zeroAt.get(scope(device));
        LocalDateTime invalid = invalidAt.get(scope(device));
        LocalDateTime now = LocalDateTime.now(clock);
        Sample current = samples.isEmpty() ? null : samples.getFirst();
        if (current != null && current.at().isBefore(started)) current = null;
        if (configured && zero != null && (current == null || !zero.isBefore(current.at()))) {
            current = new Sample(null, zero, BigDecimal.ZERO, true);
        }
        if (configured && covers(invalid, current == null ? null : current.at())
                && (current == null || current.value() == null || current.value().signum() >= 0)) {
            current = new Sample(null, invalid, null, false);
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
        else if (rows.getFirst().get("claimed") instanceof String claimed
                && (zero == null || !zero.isAfter(LocalDateTime.parse(claimed)))) status = "used";
        else status = stable(samples, covers(invalid, zero) ? invalid : zero) ? "stable" : "moving";
        var out = new LinkedHashMap<String, Object>();
        out.put("deviceCode", device);
        out.put("pointCode", POINT);
        out.put("status", status);
        out.put("valueNum", current == null ? null : current.value());
        out.put("sampleId", current == null ? null : current.id());
        out.put("at", current == null ? null : current.at().toString());
        out.put("ageMs", age == null ? null : Math.max(0, age.toMillis()));
        out.put("unloadedId", zero == null ? null : zero.toString());
        if (!rows.isEmpty() && !status.equals(lastStatus.put(scope(device), status))) {
            log.info("电子秤状态 factory={} device={} point={} status={} sample={} ageMs={}",
                    factory, device, POINT, status, out.get("sampleId"), out.get("ageMs"));
        }
        return out;
    }

    /** 同一业务事务内，先按请求号重放，再按设备锁住最后一次记入。归零前换人、换页也不能再记。 */
    void claim(Map<String,Object> body, String user, BigDecimal quantity, String unit) {
        // 旧版单秤客户端未上送采样标识，保留升级兼容。
        if (!body.containsKey("电子秤编码") && !body.containsKey("采样编号")) return;
        String code = String.valueOf(body.get("电子秤编码"));
        if (!code.equals(setting("scale.user." + user, true)))
            throw new IllegalStateException("选用的电子秤已变更，请重新选择");
        String key = "scale.used." + code;
        setting(key, true);
        var current = read(code);
        if (!"stable".equals(current.get("status"))
                || !java.util.Objects.equals(current.get("unloadedId"), body.get("归零标识")))
            throw new IllegalStateException("秤已记入或读数已变更，请重新核对");
        var kg = (BigDecimal) current.get("valueNum");
        int shift = switch (unit.trim().toLowerCase(java.util.Locale.ROOT)) {
            case "mg","毫克" -> 6;
            case "g","克" -> 3;
            case "t","吨" -> -3;
            default -> 0;
        };
        long sampleId;
        try {
            sampleId = Long.parseLong(String.valueOf(body.get("采样编号")));
        } catch (NumberFormatException invalid) {
            throw new IllegalArgumentException("采样编号无效");
        }
        var samples = jdbc.queryForList("""
                SELECT s.collect_at FROM dbo.bs_dc_sample s
                  JOIN dbo.bs_dc_device d ON d.id=s.device_id
                  JOIN dbo.bs_dc_point p ON p.id=s.point_id AND p.device_id=d.id
                 WHERE d.code=? AND p.code=? AND s.id=?
                   AND s.quality='G' AND s.value_num=? AND ISNULL(s.asp_cancel,'N')<>'Y'
                """,code,POINT,sampleId,kg);
        var at = samples.size()==1 ? time(samples.getFirst().get("collect_at")) : null;
        var zero = zeroAt.get(scope(code));
        if (at == null || at.isBefore(started) || !at.isAfter(LocalDateTime.now(clock).minus(FRESH))
                || covers(zero, at) || covers(invalidAt.get(scope(code)), at)
                || kg.movePointRight(shift).setScale(4,java.math.RoundingMode.HALF_UP).compareTo(quantity)!=0)
            throw new IllegalStateException("秤读数已变更，请重新核对");
        put(key, current.get("at").toString(), user, "电子秤最后记入的采样时间");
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
