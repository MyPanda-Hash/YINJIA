import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 扫码混料「已投 / 剩余应投」**按前面各锅的实投(电子秤)算**的规则级验证(2026-12-10)。
 *
 * <p>用户口径(原话):「这个计算的剩余投料重量是根据当前的最大投料重量来的,但是实际投的重量
 * 会存在些许偏差值,这个剩余应投合计重量需要实现是按照前面实际投的重量计算,而不是填写的理论
 * 当前锅数最大投料重量计算。」
 *
 * <p>分两段验证,都不启动 Spring:
 * <ol>
 *   <li><b>纯算术</b>:反射调用 {@code MixScanService.computePlan(...)} ——
 *       实投扣减、过投夹到 0、kg/g 混合单位、最大混料重量折算、混完收口;</li>
 *   <li><b>取数 SQL</b>:反射取 {@code MixScanService.DONE_QTY_SQL},在 {@code HSDZ_MES_TEST} 上
 *       插 4 行(有实投 / 只有计划量 / 草稿 / 没有单号)跑一遍,证明取的是实投、草稿不算,用完即删。</li>
 * </ol>
 *
 * <p>运行(在仓库根目录,JDK 25,先 {@code mvn -o -DskipTests compile}):
 * <pre>
 * javac -encoding UTF-8 -cp "backend\target\classes;tools\lib\mssql-jdbc.jar" \
 *   -d tools\archive\_mix-actual-remain-20261210\classes \
 *   tools\archive\_mix-actual-remain-20261210\MixActualRemainCheck.java
 * java -cp "backend\target\classes;tools\lib\mssql-jdbc.jar;tools\archive\_mix-actual-remain-20261210\classes" \
 *   MixActualRemainCheck
 * </pre>
 */
public class MixActualRemainCheck {

    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;"
            + "encrypt=false;trustServerCertificate=true;loginTimeout=10";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    static int pass = 0;
    static int fail = 0;

    public static void main(String[] args) throws Exception {
        Class<?> svc = Class.forName("com.yinjia.mes.service.MixScanService");
        Method compute = svc.getDeclaredMethod("computePlan", Map.class, Map.class, Map.class, double.class, int.class);
        compute.setAccessible(true);

        System.out.println("== ① 纯算术:剩余按实投扣(不连库) ==");
        // 用户现场那组数的简化版:整单应投 401.135kg;第 1 锅计划 100kg、实投 110.13kg
        Map<String, Double> required = map("A", 200d, "B", 201.135d);
        Map<String, String> units = mapS("A", "kg", "B", "kg");
        Object planActual = compute.invoke(null, required, units, map("A", 60d, "B", 50.13d), 0d, 1);
        eq("整单应投合计", 401.135, dbl(planActual, "requiredKg"));
        eq("已投合计 = 实投 110.13(不是计划 100)", 110.13, dbl(planActual, "doneKg"));
        eq("剩余应投合计 = 401.135 − 110.13", 291.005, dbl(planActual, "remainKg"));
        assertNot("剩余不再等于按计划量算的 301.135", 301.135, dbl(planActual, "remainKg"));
        eq("本批混料重量(没填最大重量)= 剩余合计", 291.005, dbl(planActual, "batchKg"));

        // 同一组数填入最大混料重量 100 ⇒ 本锅 100,按剩余比例折算
        Object planMax = compute.invoke(null, required, units, map("A", 60d, "B", 50.13d), 100d, 1);
        eq("填了最大混料重量 100 ⇒ 本锅 100", 100.0, dbl(planMax, "batchKg"));
        Map<String, Double> need = mapOf(planMax, "batchNeed");
        double ratio = 100d / 291.005d;
        close("本批应投 A = 剩余140 × 100/291.005", 140d * ratio, need.get("A"));
        close("本批应投 B = 剩余151.005 × 100/291.005", 151.005d * ratio, need.get("B"));
        close("本批应投合计 = 本锅重量", 100d, need.get("A") + need.get("B"));

        // 过投:某料实投超过整单应投 ⇒ 该料剩余夹到 0(投进去的收不回来),别的料照常扣
        Object planOver = compute.invoke(null, map("A", 10d, "B", 10d), mapS("A", "kg", "B", "kg"),
                map("A", 12d, "B", 3d), 0d, 1);
        eq("过投料剩余 = 0", 0.0, mapOf(planOver, "remain").get("A"));
        eq("另一料剩余 = 10 − 3", 7.0, mapOf(planOver, "remain").get("B"));
        eq("剩余合计 = 0 + 7", 7.0, dbl(planOver, "remainKg"));
        eq("已投合计 = 12 + 3(实投,可大于整单)", 15.0, dbl(planOver, "doneKg"));

        // 混合单位:g 与 kg 先折 kg 再加总(3000g = 3kg)
        Object planUnit = compute.invoke(null, map("G", 3000d, "K", 2d), mapS("G", "g", "K", "kg"),
                map("G", 500d, "K", 0d), 0d, 0);
        eq("整单应投合计折 kg = 3 + 2", 5.0, dbl(planUnit, "requiredKg"));
        eq("已投合计折 kg = 0.5", 0.5, dbl(planUnit, "doneKg"));
        eq("剩余合计折 kg = 2.5 + 2", 4.5, dbl(planUnit, "remainKg"));

        // 全投完(实投 ≥ 整单应投)⇒ 本锅 0,不再给本批应投
        Object planDone = compute.invoke(null, map("A", 10d), mapS("A", "kg"), map("A", 10.2d), 0d, 2);
        eq("混完:剩余 0", 0.0, dbl(planDone, "remainKg"));
        eq("混完:本锅 0", 0.0, dbl(planDone, "batchKg"));
        eq("混完:本批应投为空", 0d, (double) mapOf(planDone, "batchNeed").size());

        System.out.println("== ② 取数 SQL:实投优先、草稿/无单号不算(HSDZ_MES_TEST) ==");
        Field f = svc.getDeclaredField("DONE_QTY_SQL");
        f.setAccessible(true);
        String sql = (String) f.get(null);
        if (!sql.contains("实际用量")) {
            bad("DONE_QTY_SQL 必须取 实际用量(实投),实际是:" + sql);
        } else {
            ok("DONE_QTY_SQL 取 实际用量,计划用量仅作老数据兜底");
        }
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("  连接:" + c.getCatalog());
            cleanup(c);
            seed(c);
            Map<String, Double> got = new LinkedHashMap<>();
            try (PreparedStatement ps = c.prepareStatement(sql)) {
                ps.setString(1, "__CHK_MIX_ACTUAL__");
                ps.setInt(2, 1);
                ps.setString(3, "Y");
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) got.put(rs.getString("code").trim(), rs.getDouble("q"));
                }
            }
            eq("有实投的行取实投(60,不是计划 50)", 60.0, got.get("CHK-A"));
            eq("没有实投的老行退回计划量(50)", 50.0, got.get("CHK-B"));
            assertNull("草稿行(标记 N)不算已投", got.get("CHK-C"));
            assertNull("没有单据编号的行不算已投", got.get("CHK-D"));
            cleanup(c);
            System.out.println("  已清理验证行(3 行 + 1 行兜底)");
        }

        System.out.println();
        System.out.println(fail == 0 ? "RESULT: PASS " + pass + "/" + (pass + fail)
                : "RESULT: FAIL " + fail + " 项(通过 " + pass + ")");
        if (fail > 0) System.exit(1);
    }

    // ─────────────────────────── 造数 / 清理 ───────────────────────────

    static void seed(Connection c) throws Exception {
        String ins = "INSERT INTO dbo.wo_mixing_list (工单号, 工单行号, 物料编号, 计划用量, 实际用量, 标记, 单据编号, asp_cancel)"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, 'N')";
        try (PreparedStatement ps = c.prepareStatement(ins)) {
            row(ps, "CHK-A", 50d, 60d, "Y", "__CHK__");            // 实投 60(计划 50)⇒ 必须取 60
            row(ps, "CHK-B", 50d, 0d, "Y", "__CHK__");             // 老数据没实投 ⇒ 退回计划 50
            row(ps, "CHK-C", 0d, 999d, "N", null);                 // 本锅草稿 ⇒ 不算已投
            row(ps, "CHK-D", 33d, 44d, "Y", null);                 // 已提交但没单号(异常数据)⇒ 不算
        }
    }

    static void row(PreparedStatement ps, String code, double plan, double actual, String mark, String doc)
            throws Exception {
        ps.setString(1, "__CHK_MIX_ACTUAL__");
        ps.setInt(2, 1);
        ps.setString(3, code);
        ps.setDouble(4, plan);
        ps.setDouble(5, actual);
        ps.setString(6, mark);
        ps.setString(7, doc);
        ps.executeUpdate();
    }

    static void cleanup(Connection c) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "DELETE FROM dbo.wo_mixing_list WHERE 工单号 = ?")) {
            ps.setString(1, "__CHK_MIX_ACTUAL__");
            int n = ps.executeUpdate();
            if (n > 0) System.out.println("  清理历史残留验证行 " + n + " 行");
        }
    }

    // ─────────────────────────── 断言 / 取值 ───────────────────────────

    static double dbl(Object plan, String accessor) throws Exception {
        Method m = plan.getClass().getDeclaredMethod(accessor);
        m.setAccessible(true);
        return ((Number) m.invoke(plan)).doubleValue();
    }

    @SuppressWarnings("unchecked")
    static Map<String, Double> mapOf(Object plan, String accessor) throws Exception {
        Method m = plan.getClass().getDeclaredMethod(accessor);
        m.setAccessible(true);
        return (Map<String, Double>) m.invoke(plan);
    }

    static Map<String, Double> map(Object... kv) {
        Map<String, Double> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], ((Number) kv[i + 1]).doubleValue());
        return m;
    }

    static Map<String, String> mapS(String... kv) {
        Map<String, String> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
        return m;
    }

    static void close(String what, double expect, Double got) {
        if (got == null) {
            bad(what + ":期望 " + expect + ",实际 null");
            return;
        }
        if (Math.abs(expect - got) > 1e-4) bad(what + ":期望 " + expect + ",实际 " + got);
        else ok(what + " = " + got);
    }

    static void eq(String what, double expect, Double got) {
        close(what, expect, got);
    }

    static void assertNot(String what, double notExpected, double got) {
        if (Math.abs(got - notExpected) < 1e-4) bad(what + "(仍然等于 " + got + ")");
        else ok(what + ",实际 " + got);
    }

    static void assertNull(String what, Object got) {
        if (got != null) bad(what + ":实际 " + got);
        else ok(what);
    }

    static void ok(String what) {
        pass++;
        System.out.println("  [PASS] " + what);
    }

    static void bad(String what) {
        fail++;
        System.out.println("  [FAIL] " + what);
    }
}
