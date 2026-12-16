package com.yinjia.mes.service;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;

/** 无金额送货单的纸面快照。旧客户端不提供地址时留空，不能推断收货地点。 */
record DeliveryHeader(LocalDate date, String address) {
    private static final Set<String> SITES = Set.of(
            "广东省惠州市大亚湾西区龙海二路303号",
            "广东省惠州市同安路6号华北工控科技园二期B栋8楼");

    static DeliveryHeader from(String format, Map<String, Object> body) {
        if (!PuPrintService.FMT_NO_AMOUNT.equals(format.trim())) return new DeliveryHeader(null, null);
        String site = java.util.Objects.toString(body.get("送货地址"), "").trim();
        String day = java.util.Objects.toString(body.get("送货日期"), "").trim();
        if (site.isEmpty() && !body.containsKey("送货地址") && !body.containsKey("送货日期")) {
            return new DeliveryHeader(LocalDate.now(), null);
        }
        if (!SITES.contains(site)) throw new IllegalArgumentException("请选择送货地址");
        try {
            LocalDate date = LocalDate.parse(day);
            if (date.getYear() >= 1 && date.getYear() <= 9999) return new DeliveryHeader(date, site);
        } catch (DateTimeParseException ignored) {
            // 统一给出可操作的校验提示。
        }
        throw new IllegalArgumentException("请填写有效的送货日期");
    }

    void writeTo(Map<String, Object> out) {
        if (date == null) return;
        out.put("送货日期", date.toString());
        out.put("送货地址", address);
    }
}
