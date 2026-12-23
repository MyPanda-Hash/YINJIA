package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** 工单行从成品件数折成切割前的整根炭棒。只有成型工序的缩量换算需要进整。 */
public final class FormingPlan {
    private FormingPlan() {}

    static boolean cut(String op, double rate) {
        return "成型".equals(op) && rate > 0 && rate < 1;
    }

    /**
     * 路线换算率只有四位小数。一切三可能记成 0.3333 或 0.3334，按 1/3 精算，
     * 避免大单把舍入误差放大成整根。非倒数的自定义倍率仍按原配置乘。
     */
    private static long pieces(double rate) {
        long n = Math.round(1 / rate);
        long scaled = Math.round(rate * 10000);
        return n >= 2 && Math.abs(scaled * n - 10000) < n ? n : 0;
    }

    static BigDecimal roots(BigDecimal base, double rate) {
        long n = pieces(rate);
        return n > 0 ? base.divide(BigDecimal.valueOf(n), 0, RoundingMode.CEILING)
                : base.multiply(BigDecimal.valueOf(rate)).setScale(0, RoundingMode.CEILING);
    }

    public static double qty(String op, double base, double rate) {
        // 计算报工上限前保留十进制乘积，避免 100 × 0.29 向下截成 28.9999。
        BigDecimal amount = BigDecimal.valueOf(base);
        return (cut(op, rate) ? roots(amount, rate) : amount.multiply(BigDecimal.valueOf(rate))).doubleValue();
    }

    /** 前序未全部流入时不提前凑整。最后一根放行时才补齐整根的可报量。 */
    static double available(String op, double input, double rate, double planned) {
        if (!cut(op, rate) || input >= planned) return qty(op, input, rate);
        long n = pieces(rate);
        return n > 0 ? input / n : input * rate;
    }

    /** 尾根多出的切段不增加后道需求。真实超产仍保留在工序报工量中。 */
    public static double finished(String op, double done, double rate, double planned) {
        if (!cut(op, rate)) return done / rate;
        long n = pieces(rate);
        double result = n > 0 ? done * n : done / rate;
        return planned > 0 ? Math.min(planned, result) : result;
    }

    /** 工单列表与看板在 SQL 中汇总，先逐行折算。固定别名 p=工单，r=路线。 */
    public static String routeQtySql() {
        return qtySql("r.工序名称", "ISNULL(p.pl_sl,0)", "ISNULL(r.换算率,1)");
    }

    public static String cutSql() {
        return cutSql("r.工序名称", "r.换算率");
    }

    private static String cutSql(String op, String rate) {
        return op + "=N'成型' AND " + rate + ">0 AND " + rate + "<1";
    }

    /** 同上，切单时更新父行台账。仅拼接内部列名，不接受用户输入。 */
    static String qtySql(String op, String base, String rate) {
        String n = "CONVERT(int,ROUND(1.0/NULLIF(" + rate + ",0),0))";
        String raw = base + " * " + rate;
        return "CASE WHEN " + cutSql(op, rate)
                + " THEN CASE WHEN " + n + ">=2 AND ABS(" + rate + "*10000*" + n + "-10000)<" + n
                + " THEN CEILING(CAST(" + base + " AS decimal(22,4))/NULLIF(" + n + ",0))"
                + " ELSE CEILING(" + raw + ") END ELSE " + raw + " END";
    }
}
