package com.yinjia.mes.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 独立回归测试。使用 JDK 25 直接运行 main，无需数据库。 */
public final class RdPreviewPageTest {
    public static void main(String[] args) {
        var identities = RdPreviewPage.identities("admin", "张伟");
        var personal = new RdPreviewPage.Counts("auto", "已归档", identities, 1, 2, false);
        for (String person : List.of("张伟明", "admin2", "张伟明/张伟", "张伟明（admin）")) {
            personal.add("other", person, "已归档");
        }
        personal.add("draft", "admin", "草稿");
        personal.add("one", "张伟", "已归档");
        personal.add("two", "admin(张伟)", "已归档");
        personal.add("three", "张伟（admin）", "已归档");
        personal.add("four", "张伟 ／ 研发", "审批中");
        var first = personal.result();
        eq("mine", first.scope());
        eq(Map.of("全部", 9, "我的", 5), first.scopeCounts());
        eq(Map.of("全部", 5, "草稿", 1, "已归档", 3, "审批中", 1), first.statusCounts());
        eq(3, first.total());
        eq(List.of("one", "two"), first.numbers());

        var second = new RdPreviewPage.Counts("all", "草稿", identities, 2, 200, false);
        for (int i = 1; i <= 402; i++) second.add("no" + i, null, i % 2 == 0 ? "草稿" : "已归档");
        eq(List.of("no402"), second.result().numbers());
        eq(201, second.result().total());
        var countOnly = new RdPreviewPage.Counts("auto", "", identities, 1, 20, true);
        countOnly.add("one", "", "草稿");
        eq("all", countOnly.result().scope());
        eq(List.of(), countOnly.result().numbers());
        eq(1, countOnly.result().total());

        var plans = new RdPreviewPage.Counts("all", "未完成", identities, 2, 1, false);
        for (String state : List.of("草稿", "已归档", "已中止", "已作废", "审批中", "已审核", "已生效", "修改中")) {
            plans.add(state, null, RdPreviewPage.completion(state));
        }
        eq(List.of("审批中"), plans.result().numbers());
        eq(3, plans.result().total());
        eq(Map.of("全部", 8, "已完成", 3, "未完成", 3, "已中止", 1, "已作废", 1), plans.result().statusCounts());

        var date = new PanelRegistry.FieldDef("日期列", "单据日期", null, "日期", null, null, null, null,
                null, "header", 0, false, false, false, null, null, true, null, null);
        var def = new PanelRegistry.PanelDef("RD_INSP_PLAN", null, null, null, "doc", "lines", "heads",
                "单据编号", null, null, null, "日期列", 20, null, null, null, List.of(date));
        var sql = new StringBuilder();
        var values = new ArrayList<>();
        RdPreviewPage.dateRange(def, Map.of("dateField", "单据日期", "dateFrom", "2026-12-01",
                "dateTo", "2026-12-31"), sql, values);
        eq(List.of(java.sql.Date.valueOf("2026-12-01"), java.sql.Date.valueOf("2027-01-01")), values);
        eq(true, sql.toString().contains("t.[日期列]"));
        eq(true, sql.toString().endsWith(" < ?"));
        System.out.println("RdPreviewPageTest PASS");
    }

    private static void eq(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError(expected + " != " + actual);
    }
}
