package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 物料清单同步和规格书分发均取本次产品信息表源单的有效行。 */
final class ProductBomRows {
    private ProductBomRows() {}

    static List<Map<String, Object>> read(JdbcTemplate jdbc, PanelRegistry.PanelDef def, String no) {
        String sql = "SELECT " + List.of("物料编号", "物料名称", "尺寸规格", "数量").stream()
                .map(key -> "[" + def.byLabel(key).col() + "] AS [" + key + "]")
                .collect(java.util.stream.Collectors.joining(","))
                + " FROM [" + def.lineTable() + "] WHERE [" + def.groupCol() + "] = ?"
                + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY [" + def.byLabel("序号").col() + "], id";
        return jdbc.queryForList(sql, no);
    }

    static List<Map<String, Object>> specMaterials(List<Map<String, Object>> lines) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (var line : lines) {
            String code = java.util.Objects.toString(line.get("物料编号"), "").strip();
            if (code.isEmpty()) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("表区", "物料清单");
            item.put("序号", String.valueOf(items.size() + 1));
            item.put("物料编码", code);
            item.put("物料名称", line.get("物料名称"));
            item.put("规格参数", line.get("尺寸规格"));
            item.put("数量", line.get("数量"));
            items.add(item);
        }
        return items;
    }
}
