package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;

public final class ProductBomRowsTest {
    public static void main(String[] args) {
        var rows = ProductBomRows.specMaterials(List.of(
                Map.of("物料编号", " A ", "物料名称", "外壳", "尺寸规格", "37.5", "数量", "1.50", "id", 7),
                Map.of("物料编号", "  "), Map.of("物料编号", "B", "数量", 0)));
        if (rows.size() != 2 || !rows.get(0).equals(Map.of("表区", "物料清单", "序号", "1",
                "物料编码", "A", "物料名称", "外壳", "规格参数", "37.5", "数量", "1.50"))
                || !"2".equals(rows.get(1).get("序号")) || !Integer.valueOf(0).equals(rows.get(1).get("数量"))
                || !ProductBomRows.specMaterials(List.of()).isEmpty()) throw new AssertionError(rows);
        System.out.println("ProductBomRows PASS");
    }
}
