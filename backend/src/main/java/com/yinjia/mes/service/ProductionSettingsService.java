package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** 当前账套的生产设置。数据库和接口都用百分数，3 表示 3%。 */
public final class ProductionSettingsService {
    public static final double DEFAULT_PERCENT = 3;
    private static final String KEY = "production.report_over_percent";
    private static final String FIELD = "允许超产比例";
    private static final String INVALID = "允许超产比例必须是 0 到 100 之间的数字，最多两位小数";

    private ProductionSettingsService() {}

    /** 每次从当前账套取值。只有未配置时用默认值，数据库异常直接上抛。 */
    public static double overPercent(JdbcTemplate jdbc) {
        var values = jdbc.queryForList("SELECT setting_value FROM dbo.yj_app_setting WHERE setting_key = ?",
                String.class, KEY);
        return values.isEmpty() ? DEFAULT_PERCENT : percent(values.getFirst()).doubleValue();
    }

    public static Map<String, Double> read(JdbcTemplate jdbc) {
        return Map.of(FIELD, overPercent(jdbc));
    }

    public static Map<String, Double> save(JdbcTemplate jdbc, Map<String, Object> body, String user) {
        if (body == null || body.size() != 1 || !(body.get(FIELD) instanceof Number value)) {
            throw new IllegalArgumentException(INVALID);
        }
        BigDecimal percent = percent(value.toString());
        // HOLDLOCK 保护首次写入时尚不存在的键。两账套均用 asp_user1 记录最后操作人。
        jdbc.update("""
                MERGE dbo.yj_app_setting WITH (HOLDLOCK) AS t
                USING (VALUES (?, ?, ?)) AS s (setting_key, setting_value, username)
                ON t.setting_key = s.setting_key
                WHEN MATCHED THEN UPDATE SET setting_value = s.setting_value,
                    asp_user1 = s.username, asp_time2 = SYSDATETIME()
                WHEN NOT MATCHED THEN INSERT (setting_key, setting_value, remark, asp_user1, asp_time1)
                    VALUES (s.setting_key, s.setting_value, N'工序报工允许超产比例（%）', s.username, SYSDATETIME());
                """, KEY, percent.toPlainString(), user);
        return Map.of(FIELD, percent.doubleValue());
    }

    private static BigDecimal percent(String raw) {
        if (raw == null) throw new IllegalArgumentException(INVALID);
        try {
            BigDecimal value = new BigDecimal(raw);
            if (value.scale() <= 2 && value.signum() >= 0 && value.compareTo(BigDecimal.valueOf(100)) <= 0) {
                return value.stripTrailingZeros();
            }
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException(INVALID, ex);
        }
        throw new IllegalArgumentException(INVALID);
    }
}
