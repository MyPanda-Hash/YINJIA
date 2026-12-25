package com.yinjia.mes.service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 暂收转检验与草稿补行共用。正常品逐条保留，只有采购订单行号为零的赠品可归入正常品。 */
public final class ReceiptGiftGroups {
    private ReceiptGiftGroups() {}

    private record Lot(String order, String material, String batch) {
        boolean complete() {
            return !order.isEmpty() && !material.isEmpty() && !batch.isEmpty();
        }
    }

    private static String field(Map<?, ?> row, String name) {
        return Objects.toString(row.get(name), "").trim();
    }

    private static Lot lot(Map<?, ?> row) {
        return new Lot(field(row, "采购单号"), field(row, "物料编码"), field(row, "批次号"));
    }

    public static boolean isGift(Map<?, ?> item) {
        return "0".equals(BatchService.normLineNo(field(item, "采购订单行号")));
    }

    /** 以整张暂收单判断，避免仅选中一条正常行时把其他行的赠品误并进来。 */
    public static Map<String, String> owners(List<Map<String, Object>> source) {
        Map<Lot, String> unique = new HashMap<>();
        for (var item : source) {
            if (isGift(item)) continue;
            Lot lot = lot(item);
            if (!lot.complete()) continue;
            String id = field(item, "采购订单行号").isEmpty() ? "" : field(item, "id");
            unique.merge(lot, id, (a, b) -> "");
        }
        Map<String, String> result = new HashMap<>();
        for (var item : source) {
            if (!isGift(item)) continue;
            String owner = unique.get(lot(item));
            String id = field(item, "id");
            if (owner != null && !owner.isEmpty() && !id.isEmpty()) result.put(id, owner);
        }
        return result;
    }
}
