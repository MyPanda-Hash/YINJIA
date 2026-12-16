package com.yinjia.mes.service;

import java.util.HashMap;
import java.util.Map;

/** 规格书明细的纸面顺序独立于可手填的序号、合并单元格的组号和行主键。 */
final class SpecDetailOrder {
    // 每次保存整单时重新计算，保留原有行的 id。历史单据此列为空，仍按 id 排列。
    private final Map<String, Integer> positions = new HashMap<>();

    void assign(Map<String, Object> columns) {
        Object area = columns.get("表区");
        String key = area == null ? "" : area.toString().trim();
        columns.put("表区行序", positions.merge(key, 1, Integer::sum));
    }

    /** 以下 SQL 仅拼接服务端给定的常量表别名。 */
    static String orderBy(String panelCode, String prefix) {
        if (!"RD_SPEC_DOC".equals(panelCode)) return prefix + "id";
        return prefix + "[表区], ISNULL(" + prefix + "[表区行序], 2147483647), " + prefix + "id";
    }

    static final String ACTIVE_AREA_ORDER =
            " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY " + orderBy("RD_SPEC_DOC", "");
}
