package com.yinjia.mes.panel;

/**
 * 赠品口径的**纯算法**(2026-12-04)。只做数字,不碰库、不碰面板元数据,便于单测与复用。
 *
 * <h3>用户口径(三轮对话原话)</h3>
 * <ul>
 *   <li>「生单上加入赠品数量,批次号,仓位不变。有采购订单号,但是采购订单行号为 0,价格也为 0,
 *       这是和非赠品的区分。销售出库单一样。」</li>
 *   <li>「在送料暂收正常显示,在来料检验单合并显示,到采购入库再区分开来。」</li>
 *   <li>「赠品不算价格,只加入数量就行。」</li>
 *   <li>短装时怎么拆:「正常 800 + 赠品 0(总 800)」—— 即**赠品先被扣**。</li>
 * </ul>
 *
 * <h3>由此定下的三站算术</h3>
 * <ol>
 *   <li><b>送料暂收</b>:一行填了赠品数量 ⇒ 落两行 —— 正常行(数量 N、带价)+ 赠品行(数量 G、单价 0、金额 0、
 *       采购订单行号 0);</li>
 *   <li><b>来料检验</b>:合并一行 —— 数量 = N + G、赠品数量 = G、单价取正常行、金额只算 N × 单价
 *       (用合计×单价会把赠品算成钱);</li>
 *   <li><b>采购入库</b>:再拆两行 —— {@link #pickQty}(合格, 正常, 赠品) → {正常入库, 赠品入库}。</li>
 * </ol>
 *
 * <h3>为什么入库是"赠品先扣"</h3>
 * <p>检验合格数少于到货数时,先扣赠品再扣正常货 —— 用户拍的例子:正常 1000 + 赠品 100、合格 800
 * ⇒ 正常 800 + 赠品 0。等价于「合格数先满足正常货,超出正常货的部分才算赠品入库」,
 * 也就是 {@code 赠品入库 = max(0, 合格 − 正常)},且不超过申报的赠品数量。
 * 好处:单调、无尾差、不会出现"赠品入库比申报还多"。
 */
public final class GiftSplit {

    /** 与 {@code PushGenerateHandler} 其它数量比较同口径。 */
    public static final double EPS = 1e-9;

    private GiftSplit() {}

    /** 两位小数四舍五入(与生单链路其它数量同口径)。 */
    public static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    /** 该行的正常货数量 = 合计数量 − 赠品数量(负数按 0;赠品数不该大于合计)。 */
    public static double normalQty(double totalQty, double giftQty) {
        double g = Math.max(0d, giftQty);
        double n = totalQty - g;
        return n < 0 ? 0d : round2(n);
    }

    /**
     * 采购入库把一"合格数量"拆成 {正常入库, 赠品入库}。
     *
     * @param totalQty 该行到货合计(= 正常 + 赠品;检验单合并行的「数量」)
     * @param giftQty  其中赠品数量(检验单合并行的「赠品数量」)
     * @param passedQty 检验合格数量(入库实收的基数)
     * @return 长度 2 的数组:{正常入库, 赠品入库};两者之和 = min(合格, 到货合计)
     */
    public static double[] pickQty(double totalQty, double giftQty, double passedQty) {
        double total = Math.max(0d, totalQty);
        double gift = Math.min(Math.max(0d, giftQty), total);   // 申报赠品不超过到货合计
        double normal = round2(total - gift);
        double passed = Math.max(0d, passedQty);
        double normalIn = Math.min(passed, normal);
        double giftIn = Math.min(Math.max(0d, passed - normal), gift);
        return new double[]{round2(normalIn), round2(giftIn)};
    }

    /**
     * 检验合并行该填的「金额」= 正常数量 × 单价。
     *
     * <p>为什么不用 合计 × 单价:合计里含赠品,而赠品不计价 —— 用合计会把赠品算成钱,
     * 供应商对账/加权成本都会跟着错(用户口径「赠品不算价格」)。
     *
     * @param totalQty 合并后的合计数量
     * @param giftQty  其中赠品数量
     * @param price    行单价(可空/0)
     * @return 金额;单价为空时返回 {@code null}(不把"没有价格"写成 0,与 PuInSplit 同口径)
     */
    public static Double amountOf(double totalQty, double giftQty, Double price) {
        if (price == null) return null;
        return round2(normalQty(totalQty, giftQty) * price);
    }

    /** 合作者/调用方的友好提示用:数量转成不带多余 0 的字符串。 */
    public static String plain(double v) {
        double r = round2(v);
        if (Math.abs(r - Math.rint(r)) < EPS) return String.valueOf((long) Math.rint(r));
        return String.valueOf(r);
    }
}
