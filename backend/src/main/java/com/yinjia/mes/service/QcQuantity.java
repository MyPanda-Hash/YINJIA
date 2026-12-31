package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.Map;

/** 仅用于允许填写 kg 的质检纸面数量。数据库 decimal(18,4) 只保存数值。 */
final class QcQuantity {
    private QcQuantity() {}

    static void normalize(Map<String, Object> body, String... fields) {
        // 纸面是文本框。审核前自动保存时先解析，再参与数量校验，防止通用数值转换把非空文本写成 NULL。
        for (String field : fields) {
            Object raw = body.get(field);
            if (raw == null || raw.toString().isBlank()) continue;
            String value = raw.toString().strip().replaceFirst("(?i)kg$", "").strip();
            if (!value.matches("[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)")) {
                throw new IllegalStateException("「" + field + "」格式错误，请填写数字或带 kg 的数量，例如 80kg");
            }
            BigDecimal qty = new BigDecimal(value).stripTrailingZeros();
            if (qty.scale() > 4 || qty.precision() - qty.scale() > 14) {
                throw new IllegalStateException("「" + field + "」最多允许 14 位整数和 4 位小数");
            }
            body.put(field, qty.setScale(Math.max(0, qty.scale())));
        }
    }
}
