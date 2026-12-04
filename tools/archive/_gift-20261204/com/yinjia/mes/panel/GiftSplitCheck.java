package com.yinjia.mes.panel;

/**
 * {@link GiftSplit} 的口径守卫(2026-12-04)。一次性探针,随任务归档,不进运行时代码。
 *
 * <p>跑法(仓库根目录):
 * <pre>
 *   cd backend &amp;&amp; mvn -q -o -DskipTests compile
 *   java -cp target/classes ../tools/archive/_gift-20261204/GiftSplitCheck.java
 * </pre>
 *
 * <p>钉住的都是**用户拍过板**的数字:短装时「赠品先被扣」(正常 800 + 赠品 0);
 * 赠品不计价(金额只算正常那份);赠品入库不超过申报数量。
 */
public class GiftSplitCheck {

    static int failed = 0;

    static void eq(String what, double actual, double expect) {
        boolean ok = Math.abs(actual - expect) < 1e-9;
        if (!ok) {
            failed++;
            System.out.println("[FAIL] " + what + " 实际=" + actual + " 期望=" + expect);
        } else {
            System.out.println("[ok] " + what + " = " + actual);
        }
    }

    static void eq2(String what, double[] actual, double a, double b) {
        eq(what + ".正常入库", actual[0], a);
        eq(what + ".赠品入库", actual[1], b);
    }

    public static void main(String[] args) {
        // 用户原例:正常 1000 + 赠品 100,检验只合格 800 ⇒ 正常 800 + 赠品 0(总 800)
        eq2("合格800/正常1000/赠100", GiftSplit.pickQty(1100, 100, 800), 800, 0);
        // 合格 1050 ⇒ 正常吃满 1000,多出的 50 才算赠品
        eq2("合格1050/正常1000/赠100", GiftSplit.pickQty(1100, 100, 1050), 1000, 50);
        // 合格 1100(全合格)⇒ 1000 + 100
        eq2("合格1100/正常1000/赠100", GiftSplit.pickQty(1100, 100, 1100), 1000, 100);
        // 超收(合格 1200)> 到货合计 ⇒ 赠品不超过申报的 100,合计 = 申报 1100
        eq2("合格1200(超收)", GiftSplit.pickQty(1100, 100, 1200), 1000, 100);
        // 赠品数为 0(老数据)⇒ 行为不变:全部算正常
        eq2("无赠品", GiftSplit.pickQty(500, 0, 400), 400, 0);
        // 全到货都是赠品(正常 0)⇒ 合格多少进多少赠品
        eq2("全赠品", GiftSplit.pickQty(100, 100, 60), 0, 60);

        // 正常货数量 = 合计 − 赠品
        eq("normalQty(1100,100)", GiftSplit.normalQty(1100, 100), 1000);
        eq("normalQty(赠品>合计 按0)", GiftSplit.normalQty(50, 80), 0);

        // 金额只算正常那份:1100 里 100 是赠品、单价 10 ⇒ 1000×10 = 10000(不是 11000)
        eq("amountOf(1100,100,10)", GiftSplit.amountOf(1100, 100, 10d), 10000);
        if (GiftSplit.amountOf(1100, 100, null) != null) {
            failed++;
            System.out.println("[FAIL] 单价为空时金额应为 null(不把没有价格写成 0)");
        } else {
            System.out.println("[ok] 单价为空 → 金额 null");
        }

        System.out.println(failed == 0 ? "=== GiftSplitCheck: PASS(11 项) ===" : "=== GiftSplitCheck: FAIL " + failed + " 项 ===");
        System.exit(failed == 0 ? 0 : 1);
    }
}
