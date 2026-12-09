import java.lang.reflect.Method;
import java.time.LocalDate;

/**
 * 校验「配料批次号只有同一天才能沿用」的规则(2026-12-09 补充口径)。
 *
 * <p>用户口径:「当这个投料的物料批次无变化,**且当前日期不变化**,这个批次号就不改变。」
 * 直接反射调用 {@code MixScanService.reusableSameDay(String, LocalDate)} ——
 * 不连数据库、不起 Spring,只验这一条纯规则(跨天 / 历史 PL 号 / 3 位流水)。
 *
 * <p>为什么用反射:后端没有测试工程(backend/src/test 不存在),而这条规则决定
 * "昨天的号会不会被今天沿用",值得留一份可复跑的取证。
 */
public class MixBatchDateCheck {

    public static void main(String[] args) throws Exception {
        Class<?> cls = Class.forName("com.yinjia.mes.service.MixScanService");
        Method m = cls.getDeclaredMethod("reusableSameDay", String.class, LocalDate.class);
        m.setAccessible(true);
        LocalDate today = LocalDate.of(2026, 12, 9);

        check(m, today, "2026120901", true, "今天第 1 锅(2 位流水)");
        check(m, today, "20261209100", true, "今天第 100 锅(3 位流水)");
        check(m, today, "20261209999", true, "今天第 999 锅(3 位流水)");
        check(m, today, "2026120801", false, "昨天的号(物料批次没变也不能沿用)");
        check(m, today, "2026120901234", true, "今天 4 位流水");
        check(m, today, "PL2612090001", false, "历史回填的 PL 号");
        check(m, today, "20261209", false, "只有日期、没有流水");
        check(m, today, "2026120901 ", true, "尾部空格(trim 后)");
        check(m, today, "", false, "空串");
        check(m, today, null, false, "null");

        System.out.println("RESULT: PASS (10/10)");
    }

    private static void check(Method m, LocalDate today, String no, boolean want, String label) throws Exception {
        boolean got = (boolean) m.invoke(null, no, today);
        if (got != want) {
            throw new AssertionError(label + ": got=" + got + " want=" + want + " no=" + no);
        }
        System.out.println("[OK] " + label + " → " + got);
    }
}
