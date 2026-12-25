package com.yinjia.mes.service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

/** 离线验证实际发号逻辑。以 JDBC 测试替身提供人员、号池及单头，不访问真实账套。 */
public class SampleDocNoTest {
    public static void main(String[] args) throws Exception {
        Map.of("张莉", "ZL", "赵琳", "ZL", "系统管理员", "XTGLY", "曾娟", "ZJ",
               "单良", "SL", "欧阳明", "OYM", "尉迟恭", "YCG", "长孙明", "CSM",
               "Éric Liu", "EL", "李 Mary-Jane", "LMJ")
                .forEach((name, expected) -> equal(expected, SampleNameInitials.of(name)));

        Store store = new Store();
        var numbers = new FormNoService(store, new PanelRegistry(store) {
            @Override public List<PanelDef> all() {
                return List.of(new PanelDef("RD_SAMPLE_EXT", "", "", "", "doc",
                        "rd_sample_ext_detail", "rd_sample_ext_head", "单据编号", "id", null,
                        "SPW", null, null, null, null, null, List.of()));
            }
        });
        String day = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
        String base = "ZL" + day;
        store.docs.add("lily" + day + "21");
        equal(base + "01", numbers.previewUserDay("SPW", "lily", false));
        equal(0, store.pool.size());
        equal(base + "01", numbers.nextUserDay("SPW", "lily", false));
        equal("lily", store.pool.get(base + "01"));
        equal(base + "02", numbers.nextUserDay("SPW", "other", false));
        equal("XTGLY" + day + "01", numbers.previewUserDay("SPW", "admin", false));
        for (String account : List.of("missing", "blank")) {
            try {
                numbers.nextUserDay("SPW", account, false);
                throw new AssertionError("缺少姓名时不能把账号当姓名发号");
            } catch (IllegalArgumentException expected) {
                equal("请先维护用户真实姓名，再生成样品单号", expected.getMessage());
            }
        }
        equal(2, store.pool.size());
        equal(base + "F01", numbers.previewUserDay("SPN132", "lily", true));
        equal(base + "F01", numbers.nextUserDay("SPN132", "lily", true));
        equal(base + "F02", numbers.nextUserDay("SPN132", "other", true));
        equal(base + "03", numbers.previewUserDay("SPW", "other", false));
        store.pool.put("ZL-" + LocalDate.now() + "-09", "legacy");
        equal(base + "10", numbers.previewUserDay("SPW", "other", false));
        store.docs.add(base + "99");
        equal(base + "100", numbers.nextUserDay("SPW", "other", false));
        try (var workers = Executors.newFixedThreadPool(4)) {
            List<Future<String>> issued = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                String account = i % 2 == 0 ? "lily" : "other";
                issued.add(workers.submit(() -> numbers.nextUserDay("SPW", account, false)));
            }
            Set<String> unique = new HashSet<>();
            for (var future : issued) unique.add(future.get());
            for (int i = 101; i <= 108; i++) equal(true, unique.contains(base + i));
        }
        System.out.println("[PASS] 姓名首字母、预览、同首字母共享流水、历史续号、并发和缺少真实姓名");
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError(expected + " != " + actual);
    }

    private static class Store extends JdbcTemplate {
        final Map<String, String> users = Map.of("lily", "张莉", "other", "赵琳", "admin", "系统管理员", "blank", " ");
        final Map<String, String> pool = new HashMap<>();
        final Set<String> docs = new HashSet<>();

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            if (!sql.contains("real_name FROM yj_user")) throw new AssertionError(sql);
            String value = users.get(args[0]);
            return value == null ? List.of() : List.of(type.cast(value));
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            String base = args[0].toString();
            equal(base + "%", args[1]);
            Set<String> source = sql.contains("FROM s_allno") ? pool.keySet() : docs;
            return type.cast(source.stream().filter(no -> no.startsWith(base) && no.substring(base.length()).matches("[0-9]+"))
                    .mapToInt(no -> Integer.parseInt(no.substring(base.length()))).max().orElse(0));
        }

        @Override public <T> List<T> query(String sql, RowMapper<T> mapper, Object... args) {
            if (pool.containsKey(args[0]) || docs.contains(args[0])) return Collections.singletonList(null);
            return List.of();
        }

        @Override public int update(String sql, Object... args) {
            if (!sql.startsWith("INSERT INTO s_allno")) throw new AssertionError(sql);
            equal(args[1].toString().contains("F") ? "SPN132" : "SPW", args[2]);
            equal(LocalDate.now().toString(), args[3]);
            equal(null, pool.putIfAbsent(args[1].toString(), args[4].toString()));
            return 1;
        }
    }
}
