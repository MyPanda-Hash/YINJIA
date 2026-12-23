package com.yinjia.mes.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** 按查询原顺序统计命中数，仅保留当前页单号和同一次计算的状态。pageSize=0 只计数。 */
record GenerationStatusPage(int total, Map<String, String> statuses) {
    private static final int BATCH = 500;

    List<String> numbers() {
        return List.copyOf(statuses.keySet());
    }

    static GenerationStatusPage select(List<String> candidates, String wanted, int pageNo, int pageSize,
            Function<List<String>, Map<String, String>> lookup) {
        long offset = (Math.max(1, pageNo) - 1L) * pageSize;
        int total = 0;
        var page = new LinkedHashMap<String, String>();
        for (int i = 0; i < candidates.size(); i += BATCH) {
            var batch = candidates.subList(i, Math.min(i + BATCH, candidates.size()));
            var states = lookup.apply(batch);
            for (String no : batch) {
                if (no == null || !wanted.equals(states.get(no))) continue;
                if (total >= offset && page.size() < pageSize) page.put(no, wanted);
                total++;
            }
        }
        return new GenerationStatusPage(total, page);
    }
}
