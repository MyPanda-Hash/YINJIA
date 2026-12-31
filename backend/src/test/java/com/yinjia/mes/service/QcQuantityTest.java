package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 直接运行 main，覆盖放行单和自制检验共用的保存前转换。 */
public final class QcQuantityTest {
    public static void main(String[] args) {
        String field = "申请放行数量";
        Map<String, Object> body = new HashMap<>();
        QcQuantity.normalize(body, field);
        if (!body.isEmpty()) throw new AssertionError("漏传字段不能覆盖原值");
        for (String value : List.of("123kg", "123", " 123.000 KG ", "123.00kg")) {
            body.put(field, value);
            QcQuantity.normalize(body, field);
            if (!new BigDecimal("123").equals(body.get(field))) throw new AssertionError(value);
        }
        for (String bad : List.of("kg", "123g", "1kg2", "0.00001", "100000000000000")) {
            body.put(field, bad);
            try {
                QcQuantity.normalize(body, field);
                throw new AssertionError(bad);
            } catch (IllegalStateException expected) {
                if (!expected.getMessage().contains(field)) throw expected;
            }
        }
        body.put("送检数量", "0.0123kg");
        body.put("合格数量", "");
        QcQuantity.normalize(body, "送检数量", "合格数量");
        if (!new BigDecimal("0.0123").equals(body.get("送检数量"))
                || !"".equals(body.get("合格数量"))) throw new AssertionError(body);
        System.out.println("QcQuantity PASS");
    }
}
