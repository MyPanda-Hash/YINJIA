package com.yinjia.mes.service;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;

/** SQL Server 参数上限 2100。按原键分组，避免逐单往返及大小写不同导致漏行。 */
final class BomBatch {
    private BomBatch() {}

    static Map<String,List<Map<String,Object>>> query(JdbcTemplate jdbc, Collection<String> keys,
            Function<String,List<String>> fields, String tuple, String sql) {
        var result = new LinkedHashMap<String,List<Map<String,Object>>>();
        var distinct = keys.stream().filter(k -> k != null && !k.isBlank()).distinct().toList();
        for (int start = 0; start < distinct.size(); start += 400) {
            var chunk = distinct.subList(start, Math.min(start + 400, distinct.size()));
            var rows = chunk.stream().map(fields).toList();
            var values = rows.stream().map(r -> tuple).collect(Collectors.joining(","));
            var args = rows.stream().flatMap(Collection::stream).toArray();
            for (var line : jdbc.queryForList(sql.replace("{keys}", values), args)) {
                String key = line.remove("requestKey").toString().trim();
                result.computeIfAbsent(key, ignored -> new ArrayList<>()).add(line);
            }
        }
        return result;
    }
}
