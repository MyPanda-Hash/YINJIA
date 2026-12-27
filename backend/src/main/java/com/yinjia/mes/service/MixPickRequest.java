package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

/** 混料每个工单行只开一张单。按成品数校验整单请领，再由配方服务折成成型根数。 */
public final class MixPickRequest {
    private MixPickRequest() {}

    public static Map<String,Object> preview(Map<String,Object> wo, WoPickDemandService demand, WoPickDocService docs) {
        var result = new LinkedHashMap<>(demand.mixBasis(wo));
        String no = wo.get("工单号").toString();
        int line = ((Number) wo.get("工单行号")).intValue();
        result.put("工单号", no);
        result.put("工单行号", line);
        result.put("排产数量", wo.get("排产数量"));
        result.put("计量单位", wo.getOrDefault("计量单位", ""));
        result.put("已开单", docs.findActive(no, line, WoPickDocService.KIND_MIX) != null);
        return result;
    }

    /** 在工单行锁内重算。老客户端省略数量时只按原排产生成，超产额度不自动转成需求。 */
    public static double quantity(Map<String,Object> wo, Object input, WoPickDemandService demand) {
        var plan = new BigDecimal(wo.get("排产数量").toString());
        if (input == null) return plan.doubleValue();
        var requested = WoPickDemandService.checkedQuantity(input);
        if (requested.compareTo(plan) < 0)
            throw new IllegalArgumentException("混料请领生产数量不能低于排产数量");
        var basis = demand.mixBasis(wo);
        if (requested.compareTo(new BigDecimal(basis.get("请领上限").toString())) > 0)
            throw new IllegalStateException("混料请领生产数量超出当前请领上限，请刷新后重试");
        if (requested.stripTrailingZeros().scale() > ((Number) basis.get("小数位数")).intValue())
            throw new IllegalArgumentException("混料请领生产数量不符合计量单位精度");
        return requested.doubleValue();
    }
}
