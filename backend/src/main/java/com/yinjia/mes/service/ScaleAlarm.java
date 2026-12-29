package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * 仅合并电子秤 W01 的连续小负偏。每次入库的样本同步更新次数，保留首报时间和人工处置。
 * 只按已知主键续写本实例创建的报警，重启或断流后保守新建，不猜测历史报警是否连续。
 */
record ScaleAlarm(long id, long count, BigDecimal min, BigDecimal max, LocalDateTime last,
                  String limits, String message) {
    private static final BigDecimal MIN = new BigDecimal("-0.03");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS");
    private static final String MATCH = """
             WHERE id=? AND device_id=? AND point_id=? AND state=N'未处理'
               AND ISNULL(asp_cancel,'N')<>'Y' AND message=?
            """;
    private static final String INSERT = """
            INSERT INTO bs_dc_alarm (device_id, point_id, level, message, value_text, occur_at, state, asp_user1, asp_time1)
            OUTPUT INSERTED.id
            VALUES (?,?,N'预警',?,?,?,N'未处理', N'ingest', SYSDATETIME())
            """;

    static boolean small(BigDecimal value) {
        return value != null && value.signum() < 0 && value.compareTo(MIN) >= 0;
    }

    boolean continuous(LocalDateTime at, String rule) {
        return limits.equals(rule) && !at.isBefore(last) && Duration.between(last, at).compareTo(Duration.ofSeconds(5)) <= 0;
    }

    static ScaleAlarm write(JdbcTemplate jdbc, int device, int point, String rule,
                            BigDecimal value, LocalDateTime at, ScaleAlarm prior) {
        String latest = value.toPlainString();
        if (prior != null && prior.continuous(at, rule)) {
            long n = prior.count + 1;
            BigDecimal lo = prior.min.min(value);
            BigDecimal hi = prior.max.max(value);
            String summary = summary(rule, n, lo, hi, at, latest);
            // 人工已处理、已删除或外部修改，保留原记录，当前采样立即另开。
            int updated = jdbc.update("""
                    UPDATE bs_dc_alarm SET message=?, value_text=?, asp_user2=N'ingest', asp_time2=SYSDATETIME()
                    """ + MATCH, summary, latest, prior.id, device, point, prior.message);
            if (updated == 1) return new ScaleAlarm(prior.id, n, lo, hi, at, rule, summary);
        }
        String summary = summary(rule, 1, value, value, at, latest);
        Long id = jdbc.queryForObject(INSERT, Long.class, device, point, summary, latest, Timestamp.valueOf(at));
        if (id == null) throw new IllegalStateException("电子秤报警未返回编号");
        return new ScaleAlarm(id, 1, value, value, at, rule, summary);
    }

    private static String summary(String rule, long count, BigDecimal min, BigDecimal max,
                                  LocalDateTime at, String latest) {
        return rule + "，连续负偏 " + count + " 次，最小 " + min.toPlainString() + "，最大 "
                + max.toPlainString() + "，最近 " + TIME.format(at) + " 读数 " + latest + " kg";
    }
}
