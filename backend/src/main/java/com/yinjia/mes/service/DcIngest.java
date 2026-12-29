package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiFunction;
import java.util.stream.IntStream;

import static com.yinjia.mes.service.DcService.*;

/** JSON / W111 共用采集、在线和越限处理。按账套、设备串行，提交后才发布续写位置。 */
final class DcIngest {
    private static final BigDecimal EMPTY_KG = new BigDecimal("0.005");
    // 若现场要求越限逐条留痕，可独立恢复逐条报警，判稳、取重和防重校验不受影响。
    private static final boolean MERGE_NEGATIVE = !"false".equalsIgnoreCase(System.getProperty("mes.scale.mergeNegative"));
    private final JdbcTemplate jdbc;
    private final TransactionOperations tx;
    private final ScaleReadingService scales;
    private final Object[] locks = IntStream.range(0, 64).mapToObj(i -> new Object()).toArray();
    private final Map<Source, Previous> latest = new ConcurrentHashMap<>();

    DcIngest(JdbcTemplate jdbc, TransactionOperations tx, ScaleReadingService scales) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.scales = scales;
    }

    private record Source(String ledger, String code, String point) {
        static Source of(String dev, String point) {
            return new Source(DataSourceRouter.current(), dev.trim().toUpperCase(Locale.ROOT),
                    point.trim().toUpperCase(Locale.ROOT));
        }
    }

    private Object lock(String dev) {
        return locks[Math.floorMod(Source.of(dev, "").hashCode(), locks.length)];
    }

    private record Channel(Map<String, Object> device, Map<String, Object> point) {}
    private record Setup(int device, int point, int gateway, String rule, boolean scale) {}
    private record Previous(Setup setup, LocalDateTime at, BigDecimal value, boolean over, ScaleAlarm alarm) {
        // 只限同类重复帧。正负切换、恢复或越限升级必须立即通过，不能让上个正值继续可取。
        boolean skip(BigDecimal kg, LocalDateTime time, boolean alarmNow, boolean small) {
            if (value == null || time.isBefore(at) || !time.isBefore(at.plusSeconds(1))) return false;
            return value.compareTo(kg) == 0 || (alarm != null && small)
                    || (!over && !alarmNow && value.signum() > 0 && kg.signum() > 0);
        }
    }

    Map<String, Object> text(String dev, String point, String raw, String key, ScaleReadingService scale,
                             BiFunction<Map<String, Object>, String, Map<String, Object>> heartbeat) {
        synchronized (lock(dev)) {
            Source source = Source.of(dev, point);
            List<BigDecimal> frames;
            try {
                frames = ScaleFrames.parse(raw);
            } catch (IllegalArgumentException bad) {
                requireGatewayKey(dev, key);
                latest.remove(source);
                scale.recordInvalid(dev, point, LocalDateTime.now());
                throw bad;
            }
            Map<String, Object> out = new LinkedHashMap<>();
            Channel channel = null;
            for (BigDecimal kg : frames) {
                out.clear();
                out.put("deviceCode", dev);
                out.put("raw", raw.length() > 120 ? raw.substring(0, 120) : raw);
                out.put("weight", kg);
                if (kg.abs().compareTo(EMPTY_KG) <= 0) {
                    LocalDateTime received = LocalDateTime.now();
                    heartbeat.apply(Map.of("deviceCode", dev), key);
                    latest.remove(source);
                    scale.recordZero(dev, point, received);
                    out.put("skipped", "空重量(≤0.005kg)不记流水");
                } else {
                    if (channel == null) channel = resolve(dev, key, point, null);
                    var result = collect(channel, Map.of("value", kg), true, scale);
                    if (result == null) out.put("skipped", "距上次写入不足 1000ms,丢弃该帧");
                    else out.put("result", result);
                }
            }
            return out;
        }
    }

    Map<String, Object> ingest(Map<String, Object> body, String key) {
        String dev = str(body.get("deviceCode"));
        synchronized (lock(dev)) {
            var channel = resolve(dev, key, str(body.get("pointCode")), intOrNull(body.get("pointId")));
            return collect(channel, body, false, scales);
        }
    }

    private Channel resolve(String dev, String key, String pointCode, Integer pointId) {
        Map<String, Object> device = requireGatewayKey(dev, key);
        int deviceId = num(device.get("id"));
        Map<String, Object> point;
        if (pointId != null) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT id, code, name, unit, enabled, low_limit, high_limit FROM bs_dc_point WHERE id = ? AND device_id = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    pointId, deviceId);
            if (rows.isEmpty()) throw new IllegalArgumentException("采集点不属于该设备：" + pointId);
            point = rows.get(0);
        } else if (!pointCode.isEmpty()) {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT id, code, name, unit, enabled, low_limit, high_limit FROM bs_dc_point
                     WHERE device_id = ? AND code = ? AND ISNULL(asp_cancel,'N') <> 'Y'
                    """, deviceId, pointCode);
            if (rows.isEmpty()) throw new IllegalArgumentException("采集点不存在：" + pointCode);
            point = rows.get(0);
        } else {
            throw new IllegalArgumentException("缺少采集点(pointCode 或 pointId)");
        }
        return new Channel(device, point);
    }

    private Map<String, Object> collect(Channel channel, Map<String, Object> body, boolean text, ScaleReadingService scale) {
        var device = channel.device;
        var point = channel.point;
        int deviceId = num(device.get("id"));
        BigDecimal valueNum = decOrNull(body.get("value"));
        String valueText = blank(body.get("text")) ? null : str(body.get("text"));
        if (valueNum == null && valueText == null) throw new IllegalArgumentException("缺少采集值(value 或 text)");
        LocalDateTime at = blank(body.get("at")) ? LocalDateTime.now() : LocalDateTime.parse(str(body.get("at")));
        String quality = blank(body.get("quality")) ? "G" : str(body.get("quality")).substring(0, 1).toUpperCase();
        String dev = str(device.get("code"));
        String code = str(point.get("code"));
        Source source = Source.of(dev, code);
        boolean weight = "电子秤".equals(str(device.get("device_type"))) && "W01".equalsIgnoreCase(code)
                && "kg".equalsIgnoreCase(str(point.get("unit"))) && "Y".equalsIgnoreCase(str(device.get("enabled")))
                && "Y".equalsIgnoreCase(str(point.get("enabled")));
        boolean over = isOver(point.get("low_limit"), point.get("high_limit"), valueNum);
        BigDecimal low = decOrNull(point.get("low_limit"));
        boolean small = MERGE_NEGATIVE && weight && "G".equals(quality) && ScaleAlarm.small(valueNum)
                && low != null && valueNum.compareTo(low) < 0;
        String rule = String.format("%s(%s) 超出限值 [%s, %s]", point.get("name"), code,
                low == null ? "-" : low, point.get("high_limit") == null ? "-" : point.get("high_limit"));
        Setup setup = new Setup(deviceId, num(point.get("id")), num(device.get("gateway_id")), rule, weight);
        Previous previous = latest.get(source);
        if (previous != null && !previous.setup.equals(setup)) previous = null;
        if (text && previous != null && previous.skip(valueNum, at, over, small)) {
            // 一秒内不多写正值样本，但重量已经改变时不能继续使用上一份稳定值。
            if (weight && valueNum.signum() > 0 && previous.value.compareTo(valueNum) != 0)
                scale.recordInvalid(dev, code, at);
            return null;
        }

        // 删除后才开始写。回滚、断线或上层事务尚未提交，都不能让下一帧误用旧事件。
        latest.remove(source);
        if (weight && (over || !"G".equals(quality) || valueNum == null || valueNum.signum() < 0)) {
            scale.recordInvalid(dev, code, at);
        }
        ScaleAlarm prior = previous == null ? null : previous.alarm;
        boolean outer = TransactionSynchronizationManager.isActualTransactionActive();
        ScaleAlarm alarm;
        if (weight) {
            alarm = tx.execute(status -> save(point, setup, valueNum, valueText, quality, at, over, small, prior));
        } else {
            alarm = save(point, setup, valueNum, valueText, quality, at, over, false, null);
        }
        if (!outer && (text || (weight && "G".equals(quality)))) {
            latest.put(source, new Previous(setup, at, valueNum, over, alarm));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("deviceId", deviceId);
        out.put("pointId", point.get("id"));
        out.put("collectAt", at.toString());
        out.put("overLimit", over);
        return out;
    }

    private ScaleAlarm save(Map<String, Object> point, Setup setup, BigDecimal valueNum, String valueText,
                            String quality, LocalDateTime at, boolean over, boolean small, ScaleAlarm prior) {
        int deviceId = setup.device;
        jdbc.update("""
                INSERT INTO bs_dc_sample (device_id, point_id, value_num, value_text, quality, collect_at, asp_user1, asp_time1)
                VALUES (?,?,?,?,?,?, N'ingest', SYSDATETIME())
                """, deviceId, point.get("id"), valueNum, valueText, quality, java.sql.Timestamp.valueOf(at));

        touchOnline(deviceId, at, "采集上报");
        if (small) return ScaleAlarm.write(jdbc, deviceId, setup.point, setup.rule, valueNum, at, prior);
        if (over) {
            String msg = String.format("%s(%s) 采集值 %s 超出限值 [%s, %s]",
                    point.get("name"), point.get("code"), valueNum == null ? valueText : valueNum.toPlainString(),
                    point.get("low_limit") == null ? "-" : point.get("low_limit"),
                    point.get("high_limit") == null ? "-" : point.get("high_limit"));
            jdbc.update("""
                    INSERT INTO bs_dc_alarm (device_id, point_id, level, message, value_text, occur_at, state, asp_user1, asp_time1)
                    VALUES (?,?,?,?,?,?,N'未处理', N'ingest', SYSDATETIME())
                    """, deviceId, point.get("id"), "预警", msg,
                    valueNum == null ? valueText : valueNum.toPlainString(), java.sql.Timestamp.valueOf(at));
        }
        return null;
    }

    /** 硬件心跳:body = {deviceCode};刷新在线状态(在线/离线切换会写 bs_dc_status_log)。 */
    public Map<String, Object> heartbeat(Map<String, Object> body, String key) {
        Map<String, Object> device = requireGatewayKey(str(body.get("deviceCode")), key);
        int deviceId = num(device.get("id"));
        LocalDateTime at = LocalDateTime.now();
        touchOnline(deviceId, at, "心跳");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("deviceId", deviceId);
        out.put("status", "online");
        out.put("at", at.withNano(0).toString());
        return out;
    }

    /**
     * 硬件侧鉴权:设备必须已绑定网关,且请求头 X-DC-Key = 该网关 api_key(非空)。
     * 这些请求没有登录态(SecurityConfig 对这两条路径 permitAll),所以密钥是唯一凭据。
     */
    private Map<String, Object> requireGatewayKey(String deviceCode, String key) {
        if (deviceCode.isEmpty()) throw new IllegalArgumentException("缺少 deviceCode");
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT d.id, d.code, d.device_type, d.enabled, d.gateway_id, ISNULL(g.api_key, N'') AS api_key, ISNULL(g.enabled,'N') AS gw_enabled,
                       ISNULL(g.asp_cancel,'N') AS gw_cancel
                  FROM bs_dc_device d
                  LEFT JOIN bs_dc_gateway g ON g.id = d.gateway_id
                 WHERE d.code = ? AND ISNULL(d.asp_cancel,'N') <> 'Y'
                """, deviceCode);
        if (rows.isEmpty()) throw new IllegalArgumentException("设备不存在：" + deviceCode);
        Map<String, Object> r = rows.get(0);
        String expect = str(r.get("api_key"));
        if (expect.isEmpty()) throw new IllegalArgumentException("设备未绑定网关或网关未配置接入密钥：" + deviceCode);
        if (!"Y".equalsIgnoreCase(str(r.get("gw_enabled"))) || "Y".equalsIgnoreCase(str(r.get("gw_cancel")))) {
            throw new IllegalArgumentException("设备所绑网关已停用：" + deviceCode);
        }
        if (blank(key) || !expect.equals(str(key))) throw new IllegalArgumentException("接入密钥不正确");
        return r;
    }

    /** 刷新设备在线状态;状态变化写日志(在线率的历史依据)。 */
    private void touchOnline(int deviceId, LocalDateTime at, String reason) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(status,'offline') AS status FROM bs_dc_device WHERE id = ?", deviceId);
        String prev = rows.isEmpty() ? "offline" : str(rows.get(0).get("status"));
        jdbc.update("""
                UPDATE bs_dc_device SET status = N'online', last_seen_at = ?, last_debug_at = ?,
                       asp_user2 = N'ingest', asp_time2 = SYSDATETIME()
                 WHERE id = ?
                """, java.sql.Timestamp.valueOf(at), java.sql.Timestamp.valueOf(at), deviceId);
        if (!"online".equalsIgnoreCase(prev)) logStatus(deviceId, "online", at, reason);
        // 网关随设备上报刷新(2026-10-18):原先只有设备在线、网关永远显示「离线 / 最近上报 -」,
        // 设备卡片与网关表自相矛盾。上报经过网关才到得了 MES,故同一时刻把网关也标在线。
        jdbc.update("""
                UPDATE bs_dc_gateway SET status = N'online', last_seen_at = ?,
                       asp_user2 = N'ingest', asp_time2 = SYSDATETIME()
                 WHERE id = (SELECT gateway_id FROM bs_dc_device WHERE id = ?) AND ISNULL(asp_cancel,'N') <> 'Y'
                """, java.sql.Timestamp.valueOf(at), deviceId);
    }

    private void logStatus(int deviceId, String status, LocalDateTime at, String reason) {
        jdbc.update("""
                INSERT INTO bs_dc_status_log (device_id, status, changed_at, reason, asp_user1, asp_time1)
                VALUES (?,?,?,?, N'ingest', SYSDATETIME())
                """, deviceId, status, java.sql.Timestamp.valueOf(at), reason);
    }
}
