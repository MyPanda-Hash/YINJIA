package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 退料分摊回归验证。只测内存数据，无需数据库。用后端编译 classpath 编译并执行本类的 main。 */
public class WoPickReturnTest {
    private static int checks;

    public static void main(String[] args) {
        var first = issued("LL1", "10", "A", "B1", 30);
        var second = issued("LL2", "11", "A", "B1", 20);
        var sameDoc = issued("LL2", "12", "A", "B1", 7);
        var otherWh = issued("LL3", "13", "C", "B1", 8);
        var otherLot = issued("LL4", "14", "A", "B2", 9);
        var blank = issued("LL5", "15", "A", "", 10);
        var issues = List.of(first, second, sameDoc, otherWh, otherLot, blank);
        var legacy = returned(second, 5, false);
        var exact = returned(sameDoc, 6, true);

        // 同一仓库、批号出两轮，退 5 后是 30 + 15，不能每一轮都减 5。
        var rows = WoPickReturnService.balances(List.of(first, second), List.of(legacy));
        expect(rows, 30, 15);
        expect(WoPickReturnService.balances(issues, List.of(legacy, exact)), 30, 15, 1, 8, 9, 10);
        // 旧台账没有行 ID，同张单跨行消耗。来源单缺失才按同一仓库和批号分摊。
        expect(WoPickReturnService.balances(issues, List.of(returned(second, 24, false))), 30, 0, 3, 8, 9, 10);
        var unknown = returned(second, 32, false);
        unknown.put("领料单号", "OLD");
        expect(WoPickReturnService.balances(issues, List.of(unknown, exact)), 0, 18, 1, 8, 9, 10);
        // 作废后台账过滤掉对应行，草稿占用释放。
        expect(WoPickReturnService.balances(issues, List.of()), 30, 20, 7, 8, 9, 10);

        var request = item(second, 14);
        var lines = WoPickReturnService.allocate(rows, List.of(request));
        expect(rows, 30, 1);
        if (!"LL2".equals(lines.getFirst().get("来源领料单号"))
                || !"11".equals(lines.getFirst().get("来源行id"))
                || !second.get("单价").equals(lines.getFirst().get("单价"))) {
            throw new AssertionError("来源或单价错误");
        }
        checks++;
        reject(issues, List.of(item(second, 19), item(second, 2)));
        reject(issues, List.of(item(second, "20.0001")));
        reject(issues, List.of(item(second, "0.00001")));
        reject(issues, List.of(item(second, 0)));
        reject(issues, List.of(Map.of("code", "M", "qty", 1)));
        for (String key : List.of("code", "仓库", "仓库编码", "批号", "来源领料单号", "来源行id")) {
            var changed = item(second, 1);
            changed.put(key, "错误");
            reject(issues, List.of(changed));
        }
        // 只传物料和数量的旧请求在唯一仓库、批号下仍可跨多轮退料。
        var simple = WoPickReturnService.balances(List.of(first, second), List.of(legacy));
        WoPickReturnService.allocate(simple, List.of(Map.of("code", "M", "qty", "44.9999")));
        expect(simple, 0, 0.0001);
        var noBatch = WoPickReturnService.balances(issues, List.of());
        WoPickReturnService.allocate(noBatch, List.of(item(blank, 8)));
        expect(noBatch, 30, 20, 7, 8, 9, 2);
        var c = new LinkedHashMap<>(second);
        var d = new LinkedHashMap<>(sameDoc);
        c.put("原物料编号","C");
        d.put("原物料编号","D");
        reject(List.of(c,d), List.of(Map.of("code", "M", "qty", 1)));
        var substitutes = WoPickReturnService.balances(List.of(c,d),List.of());
        WoPickReturnService.allocate(substitutes, List.of(item(d, 2)));
        expect(substitutes, 20, 5);
        System.out.println("[PASS] WoPickReturnTest " + checks);
    }

    private static Map<String, Object> issued(String doc, String id, String warehouse, String lot, int qty) {
        return Map.of("领料单号", doc, "来源行id", id, "仓库", warehouse, "仓库编码", warehouse + "01",
                "编码", "M", "批号", lot, "数量", qty, "单价", Integer.parseInt(id));
    }

    private static Map<String, Object> returned(Map<String, Object> src, int qty, boolean exact) {
        var row = new LinkedHashMap<>(src);
        row.put("退料数量", qty);
        row.put("备注", "退自领料单 " + src.get("领料单号") + (exact ? "，出库行ID=" + src.get("来源行id") : ""));
        return row;
    }

    private static Map<String, Object> item(Map<String, Object> src, Object qty) {
        var input = new LinkedHashMap<String, Object>();
        input.put("code", src.get("编码"));
        input.put("qty", qty);
        input.put("来源领料单号", src.get("领料单号"));
        for (String key : List.of("仓库", "仓库编码", "批号", "来源行id")) input.put(key, src.get(key));
        return input;
    }

    private static void expect(List<Map<String, Object>> rows, double... expected) {
        if (rows.size() != expected.length) throw new AssertionError("出库行数错误");
        for (int i = 0; i < expected.length; i++) {
            var row = rows.get(i);
            var free = (BigDecimal) row.get("可退数量");
            var total = free.add((BigDecimal) row.get("已退数量"));
            if (free.compareTo(BigDecimal.valueOf(expected[i])) != 0
                    || total.compareTo(new BigDecimal(row.get("数量").toString())) != 0) {
                throw new AssertionError("可退数量或累计数量错误 " + row);
            }
        }
        checks++;
    }

    private static void reject(List<Map<String, Object>> issues, List<Map<String, Object>> items) {
        try {
            WoPickReturnService.allocate(WoPickReturnService.balances(issues, List.of()), items);
            throw new AssertionError("应拒绝错误退料 " + items);
        } catch (IllegalArgumentException | IllegalStateException expected) {
            checks++;
        }
    }
}
