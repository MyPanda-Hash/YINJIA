package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;

/** 随后端 classpath 编译运行，不连接数据库。 */
public class SampleStockCodeTest {
    private static final String NO = "ZL2026122401";
    private static final String EXT = "RD_SAMPLE_EXT", ND = "RD_SAMPLE_ND";

    private static Map<String, String> row(String spec, String carbon) {
        return Map.of("产品整体规格", spec, "炭棒规格", carbon, "样品数量", "3");
    }

    private static void verify(List<Map<String, String>> items, List<String> expected) {
        verify(EXT, items, expected, expected);
    }

    private static void verify(String panel, List<Map<String, String>> items, List<String> expected, List<String> names) {
        for (boolean receipt : List.of(true, false)) {
            var ordered = receipt ? items : items.reversed();
            var products = SampleProducts.plan(panel, NO, ordered);
            var rows = SampleStockHandler.lines(ordered, products, receipt);
            String key = receipt ? "产品编码" : "存货编码";
            var actual = rows.stream().map(row -> row.get(key)).toList();
            if (!expected.equals(receipt ? actual : actual.reversed())) throw new AssertionError(key + actual);
            String name = receipt ? "产品名称" : "存货名称";
            var actualNames = rows.stream().map(row -> row.get(name)).toList();
            if (!names.equals(receipt ? actualNames : actualNames.reversed())) throw new AssertionError(name + actualNames);
        }
    }

    public static void main(String[] args) {
        var a = row(" A ", "");
        var b = row("B", "");
        var fallback = row("", "A");
        verify(List.of(a), List.of(NO));
        var coded = Map.of("产品编码", "P001", "产品名称", "原名称", "样品数量", "2", "炭棒规格", "A");
        var other = Map.of("产品编码", "P002", "产品名称", "另一名称", "样品数量", "1", "炭棒规格", "A");
        verify(List.of(coded, other), List.of(NO, NO));
        verify(ND, List.of(coded, other), List.of(NO, NO), List.of("原名称", "另一名称"));
        verify(ND, List.of(b, coded), List.of(NO + "-02", NO + "-01"), List.of("样品", "原名称"));
        verify(List.of(a, fallback), List.of(NO, NO));
        verify(List.of(b, a, fallback), List.of(NO + "-02", NO + "-01", NO + "-01"));
        if (!"原名称".equals(SampleProducts.plan(ND, NO, List.of(a, coded)).bySpec().get("A").name())
                || !"样品".equals(SampleProducts.plan(ND, NO, List.of(coded, other)).bySpec().get("A").name()))
            throw new AssertionError("非开发样品同规格的名称取值错误");
        String prefix = "长".repeat(200);
        verify(List.of(row(prefix + "1", ""), row(prefix + "2", "")), List.of(NO + "-01", NO + "-02"));
        System.out.println("[PASS] SampleStockCodeTest");
    }
}
