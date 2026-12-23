package com.yinjia.mes.service;

/** 外部程序也会写 ja，数量不足仅认可有生效记录的人工结案或历史例外。 */
public final class PlangClose {

    private PlangClose() {}

    /** 参考库时代的历史单号段:当年真结过的单,即使没有入库也一律按"已结案"对待 */
    private static final String LEGACY_PREFIX = "GD2608";

    /**
     * 「已结案」布尔表达式(可直接放进 WHERE / CASE WHEN)。
     * @param a 表别名(调用处 SQL 里 plang 的别名,通常是 {@code p})
     */
    public static String forced(String a) {
        return "EXISTS (SELECT 1 FROM dbo.wo_force_close fc WHERE fc.工单行id=" + a + ".id AND fc.asp_time2 IS NULL)";
    }

    public static String closed(String a) {
        return "(ISNULL(" + a + ".ja,'N') IN (N'T',N'Y')"
                + " AND (" + forced(a) + " OR (ISNULL(" + a + ".pl_sl,0) > 0"
                // 2026-12-09:入库 + 补产计划量 ≥ 排产 —— 欠产行由补工单承接后,原单也算闭环(见 replenishedQty)
                + "      AND ISNULL(" + a + ".rk_sl,0) + " + replenishedQty(a) + " >= ISNULL(" + a + ".pl_sl,0))"
                + "      OR " + a + ".pl_no LIKE N'" + LEGACY_PREFIX + "%'))";
    }

    /**
     * **补产数量子查询**(2026-12-09,生产工单「补工单」)。
     *
     * <p>口径:该行未作废补工单的排产数量合计。补工单是**独立新工单**(新 GD 号),
     * 不核减原单需求/排产;原单结案时把补产计划量算进闭环 —— 否则欠产单(入库 900 / 排产 919)
     * 永远结不了案(手工结案会拦、自动结案要求入库≥排产、结案自愈还会把 ja=Y 回正)。
     *
     * <p>锚点 = {@code plang.id}(= 补工单.补工单来源行id),不按单号/批次猜;
     * 补工单行数极少,走过滤索引 {@code ix_plang_replenish_src}。
     */
    public static String replenishedQty(String a) {
        return "(SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc"
                + " WHERE ISNULL(rc.[是否补工单],N'N') = N'Y'"
                + "   AND rc.[补工单来源行id] = " + a + ".id"
                + "   AND ISNULL(rc.asp_cancel,'N') <> 'Y')";
    }

    /** 「未结案」布尔表达式 = NOT {@link #closed} */
    public static String notClosed(String a) {
        return "NOT " + closed(a);
    }

    /** 「已结案」的 Y/N 展示值(给 SELECT 列用) */
    public static String closedFlag(String a) {
        return "CASE WHEN " + closed(a) + " THEN N'Y' ELSE N'N' END";
    }

    /** 无有效依据的外部结案才可回正。 */
    public static String anomaly(String a) {
        return "(ISNULL(" + a + ".ja,'N') IN (N'T',N'Y') AND " + notClosed(a) + ")";
    }

    /** 「结案异常」的 Y/N 展示值(给 SELECT 列用) */
    public static String anomalyFlag(String a) {
        return "CASE WHEN " + anomaly(a) + " THEN N'Y' ELSE N'N' END";
    }

    /**
     * Java 侧同一口径 —— 给已经把 {@code ja/pl_sl/rk_sl/pl_no} 取到内存的服务用
     * (转领料单 / 切单 / 撤回切单 / 调拨 / 撤回调拨 / 手机端报工吸收)。
     *
     * <p>⚠ 这些守卫此前都是**裸读 ja**,外部把 ja 写成 Y 就报「已结案,不能…」——
     * 2026-10-19 正式库那 38 行假结案把这些动作全挡住了。
     *
     * @param ja   行上的 ja 原值(T/Y/N/NULL)
     * @param plSl 排产数量 pl_sl
     * @param rkSl 入库数量 rk_sl
     * @param plNo 工单号(参考库时代号段 GD2608* 一律算"真结案")
     */
    public static boolean isClosed(String ja, double plSl, double rkSl, String plNo) {
        return isClosed(ja, plSl, rkSl, plNo, 0d);
    }

    /**
     * 同上,但把**补产计划量**算进闭环(2026-12-09 补工单):
     * 欠产行建了补工单之后,原单「入库 + 补产 ≥ 排产」即算结案。
     *
     * @param replenishQty 该行未作废补工单的排产数量合计(没有补工单传 0)
     */
    public static boolean isClosed(String ja, double plSl, double rkSl, String plNo, double replenishQty) {
        String v = ja == null ? "" : ja.trim();
        boolean closed = "T".equals(v) || "Y".equals(v);
        if (!closed) return false;
        if (plNo != null && plNo.trim().startsWith(LEGACY_PREFIX)) return true;
        return plSl > 0 && rkSl + replenishQty + 0.0001 >= plSl;
    }

    /** Java 侧「结案异常」= 写着结案但按口径没结案(与 SQL {@link #anomaly} 同义) */
    public static boolean isAnomaly(String ja, double plSl, double rkSl, String plNo) {
        return isAnomaly(ja, plSl, rkSl, plNo, 0d);
    }

    /** 同上,补产计划量参与闭环(2026-12-09 补工单) */
    public static boolean isAnomaly(String ja, double plSl, double rkSl, String plNo, double replenishQty) {
        String v = ja == null ? "" : ja.trim();
        boolean closed = "T".equals(v) || "Y".equals(v);
        return closed && !isClosed(ja, plSl, rkSl, plNo, replenishQty);
    }
}
