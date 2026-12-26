package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;

/** 随后端 classpath 编译运行，不连接数据库。 */
public class SampleStockCodeTest {
    private static final String NO = "ZL2026122401";

    private static Map<String, String> row(String spec, String carbon) {
        return Map.of("产品整体规格", spec, "炭棒规格", carbon, "样品数量", "3");
    }

    private static void verify(List<Map<String, String>> items, List<String> expected) {
        for (boolean receipt : List.of(true, false)) {
            var source = Map.<String, Object>of("detail", Map.of("items", receipt ? items : items.reversed()));
            var rows = SampleStockHandler.lines(NO, source, receipt);
            String key = receipt ? "产品编码" : "存货编码";
            var actual = rows.stream().map(row -> row.get(key)).toList();
            if (!expected.equals(receipt ? actual : actual.reversed())) throw new AssertionError(key + actual);
        }
    }

    public static void main(String[] args) {
        var a = row(" A ", "");
        var b = row("B", "");
        var fallback = row("", "A");
        verify(List.of(a), List.of(NO));
        verify(List.of(Map.of("产品编码", "P001", "样品数量", "2", "炭棒规格", "A"),
                Map.of("产品编码", "P002", "样品数量", "1", "炭棒规格", "A")), List.of("P001", "P002"));
        verify(List.of(a, fallback), List.of(NO, NO));
        verify(List.of(b, a, fallback), List.of(NO + "-02", NO + "-01", NO + "-01"));
        String prefix = "长".repeat(200);
        verify(List.of(row(prefix + "1", ""), row(prefix + "2", "")), List.of(NO + "-01", NO + "-02"));
        System.out.println("[PASS] SampleStockCodeTest");
    }
}
