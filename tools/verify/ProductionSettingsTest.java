package com.yinjia.mes.service;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** 用内存账套验证生产设置契约，运行时无需 SQL Server。 */
public class ProductionSettingsTest {
    private static final String FIELD = "允许超产比例";
    private static final String KEY = "production.report_over_percent";

    private static class SettingsDb extends JdbcTemplate {
        String value;
        int writes;

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            check(sql.contains("dbo.yj_app_setting") && KEY.equals(args[0]), sql);
            return value == null ? List.of() : List.of(type.cast(value));
        }

        @Override public int update(String sql, Object... args) {
            check(sql.contains("MERGE dbo.yj_app_setting WITH (HOLDLOCK)"), sql);
            check(KEY.equals(args[0]) && "scheduler".equals(args[2]), "设置键或操作人错误");
            value = (String) args[1];
            writes++;
            return 1;
        }
    }

    private static void check(boolean ok, Object details) {
        if (!ok) throw new AssertionError(details);
    }

    private static void reject(SettingsDb db, Map<String, Object> body) {
        int before = db.writes;
        try {
            ProductionSettingsService.save(db, body, "scheduler");
            throw new AssertionError("未拒绝 " + body);
        } catch (IllegalArgumentException expected) {
            check(before == db.writes, "非法请求写库");
        }
    }

    public static void main(String[] args) {
        SettingsDb db = new SettingsDb();
        check(ProductionSettingsService.read(db).equals(Map.of(FIELD, 3d)) && db.writes == 0, "缺省值");
        for (double percent : new double[]{0, 0.01, 3.25, 100}) {
            var result = ProductionSettingsService.save(db, Map.of(FIELD, percent), "scheduler");
            check(result.equals(Map.of(FIELD, percent)), result);
            check(ProductionSettingsService.overPercent(db) == percent, db.value);
            check(ProductionSettingsService.overPercent(new SettingsDb()) == 3, "跨账套污染");
        }
        reject(db, Map.of());
        reject(db, Collections.singletonMap(FIELD, null));
        reject(db, Map.of(FIELD, 3, "其他", 1));
        for (Object value : List.of(-0.01, 100.01, 1.001, Double.NaN, Double.POSITIVE_INFINITY, "3", "", true)) {
            reject(db, Map.of(FIELD, value));
        }
        System.out.println("[PASS] ProductionSettingsTest");
    }
}
