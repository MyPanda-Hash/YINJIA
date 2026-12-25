package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/** 与 GenerationStatusPage.java 同时 javac -d 到临时目录，用完整类名执行。 */
public class GenerationStatusPageTest {
    public static void main(String[] args) {
        var numbers = IntStream.range(0, 1003).mapToObj(Integer::toString).toList();
        var names = List.of("未生单", "部分生单", "已生单");
        for (int i = 0; i < names.size(); i++) {
            String wanted = names.get(i);
            var page = GenerationStatusPage.select(numbers, wanted, 2, 166, GenerationStatusPageTest::states);
            if (page.total() != (i == 0 ? 335 : 334) || page.numbers().size() != 166
                    || !page.numbers().getFirst().equals(String.valueOf(498 + i))
                    || !page.numbers().getLast().equals(String.valueOf(993 + i)))
                throw new AssertionError(page);
            var count = GenerationStatusPage.select(numbers, wanted, 1, 0, GenerationStatusPageTest::states);
            if (count.total() != page.total() || !count.numbers().isEmpty()) throw new AssertionError(count);
        }
        var empty = GenerationStatusPage.select(numbers, "未生单", 1, 20, batch -> Map.of());
        if (empty.total() != 0) throw new AssertionError(empty);
        System.out.println("[PASS] 生单状态跨批分页、总数、无生单能力");
    }

    private static Map<String, String> states(List<String> batch) {
        if (batch.size() > 500) throw new AssertionError("批量过大");
        return batch.stream().collect(Collectors.toMap(no -> no,
                no -> List.of("未生单", "部分生单", "已生单").get(Integer.parseInt(no) % 3)));
    }
}
