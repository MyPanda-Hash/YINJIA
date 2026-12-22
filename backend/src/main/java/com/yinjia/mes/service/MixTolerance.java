package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;

/** 单锅单料的称量目标和允许闭区间。对外始终用该行存货单位，原始计划量另存。 */
record MixTolerance(BigDecimal target, BigDecimal low, BigDecimal high, double percent) {
    static MixTolerance of(double need, String unit, double percent) {
        BigDecimal plan = MixData.round4(need);
        BigDecimal factor = BigDecimal.valueOf(MixData.kgOf(1, unit));
        BigDecimal kg = plan.multiply(factor).stripTrailingZeros();
        // 常规目标到 0.01 kg。小量至少保留三位有效数字，严于舍入误差的配方沿用原精度。
        int places = Math.max(2, 3 - kg.precision() + kg.scale());
        BigDecimal target = kg.setScale(places, RoundingMode.HALF_UP)
                .divide(factor, 4, RoundingMode.HALF_UP);
        BigDecimal fraction = BigDecimal.valueOf(percent).movePointLeft(2);
        if (target.subtract(plan).abs().compareTo(plan.multiply(fraction)) > 0) target = plan;
        BigDecimal margin = target.multiply(fraction);
        // 向内取可入账的四位小数，不能把边界之外的读数舍入成合格值。
        return new MixTolerance(target, target.subtract(margin).setScale(4, RoundingMode.CEILING),
                target.add(margin).setScale(4, RoundingMode.FLOOR), percent);
    }

    boolean accepts(Object actual) {
        BigDecimal qty = MixData.round4(actual);
        return qty.signum() > 0 && qty.compareTo(low) >= 0 && qty.compareTo(high) <= 0;
    }

    void putOn(Map<String,Object> row) {
        row.put("称量目标", target);
        row.put("允许误差百分比", percent);
        row.put("允许下限", low);
        row.put("允许上限", high);
        row.put("已确认", accepts(row.get("实投")));
        row.put("待投", target.subtract(MixData.round4(row.get("实投"))));
    }
}
