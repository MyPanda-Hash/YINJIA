package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static com.yinjia.mes.service.MoldStandards.text;

/** 首件与巡线的共同工艺来源。一次查询覆盖当前页，绑定的单号失效时不静默换版。 */
final class MoldInspectionSource {
    private MoldInspectionSource() {}

    record Choice(MoldStandards selected, List<MoldStandards> options) {
        List<Map<String, Object>> alternatives(String productCode) {
            if (options.size() < 2) return List.of();
            return options.stream().map(m -> m.patrol(productCode)).toList();
        }
    }

    private static final MoldStandards EMPTY = new MoldStandards(Map.of());

    // 2026-12-16 按 RD_MOLD_PROC 的 yj_field.col_name 核对。仅取检验数据，不返回研发配方。
    private static final String FIELDS = """
            SELECT h.[单据编号],h.[版本号],h.[产品编号],h.[表单管理人],h.[密级],h.[使用范围],
                   h.[炭棒规格1],h.[炭棒规格2],h.[炭棒规格3],
                   h.[外径mm],h.[外径公差],h.[内径mm],h.[内径公差],
                   h.[最短长度mm],h.[中间值mm],h.[最长长度mm],
                   h.[最低重量g],h.[中间值g],h.[最高重量g],h.[长度要求],h.[重量要求],
                   h.[跌落高度cm],h.[跌落次数],h.[跌落要求],h.[测试间距mm],
                   h.[压头下降速度],h.[强度要求kgf],h.[压降标准kpa],h.[压降是否测试],
                   (SELECT MAX(CASE WHEN st.archived='Y' THEN 2 WHEN ISNULL(st.shr,N'')<>N'' THEN 1 ELSE 0 END)
                    FROM dbo.yj_doc_status st WHERE st.panel_code=N'RD_MOLD_PROC' AND st.doc_no=h.[单据编号]) AS 采用顺序
            """;

    static Map<String, List<MoldStandards>> loadPage(JdbcTemplate jdbc, Collection<String> products) {
        var codes = new LinkedHashSet<String>();
        for (String product : products) codes.addAll(ProcessInspPlanGate.moldCodes(product));
        if (codes.isEmpty()) return Map.of();
        List<Map<String, Object>> rows = jdbc.queryForList(FIELDS
                + ProcessInspPlanGate.liveMoldSource(codes.size()) + " ORDER BY 采用顺序 DESC, h.id DESC", codes.toArray());
        Map<String, List<MoldStandards>> grouped = new LinkedHashMap<>();
        for (var row : rows) {
            var mold = new MoldStandards(row);
            if (!mold.number().isEmpty()) {
                grouped.computeIfAbsent(key(row.get("产品编号")), ignored -> new ArrayList<>()).add(mold);
            }
        }
        return grouped;
    }

    static Choice find(JdbcTemplate jdbc, String product, String pinned) {
        return choose(loadPage(jdbc, List.of(product)), product, pinned);
    }

    /** 顺序与工单配方一致，先归档再已审。保留只有一张未审工艺时的原有建单行为。 */
    static Choice choose(Map<String, List<MoldStandards>> grouped, String product, String pinned) {
        var matches = grouped.getOrDefault(key(product), List.of());
        if (!text(pinned).isEmpty()) {
            var exact = matches.stream().filter(m -> m.number().equalsIgnoreCase(pinned.trim())).findFirst();
            return new Choice(exact.orElse(EMPTY), List.of());
        }
        var usable = matches.stream()
                .filter(m -> m.fields().get("采用顺序") instanceof Number n && n.intValue() > 0).toList();
        if (!usable.isEmpty()) return new Choice(usable.getFirst(), usable);
        // 多份未审稿由品质人员明确选择，不得因最近保存的草稿而改变检验要求。
        return new Choice(matches.size() == 1 ? matches.getFirst() : EMPTY, matches);
    }

    private static String key(Object code) {
        return MoldStandards.baseCode(code).toUpperCase(Locale.ROOT);
    }
}
