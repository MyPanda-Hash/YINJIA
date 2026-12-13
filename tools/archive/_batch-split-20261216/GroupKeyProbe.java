import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * GroupKeyProbe —— 生单「批号分账 / 分组键」的只读探针(不连库、不生单、不改任何数据)。
 *
 * <p>覆盖 2026-12-16 用户口径(最终版):
 * <blockquote>
 *   「同物料不同批次号是已打印生单的情况下**不能带上未打印的**,**都是已打印是可以生单的**。
 *   如勾选三个已打印的同物料不同批次号可以生单,分 3 个明细。但是在这个基础上加上未打印的就不行。
 *   如果只是一个物料和一个批次号,就可以未打印取已打印的批次号合并到一个明细里面取」
 * </blockquote>
 *
 * <p>编译/运行(仓库根目录;类路径 = 已编译的 target/classes + 依赖 jar,
 * 依赖 jar 可从任一已打包 fat jar 的 {@code BOOT-INF/lib/*.jar} 取):
 * <pre>
 *   javac -encoding UTF-8 -parameters -d target/_probe -cp "backend/target/classes;..." GroupKeyProbe.java
 *   java -Dstdout.encoding=UTF-8 -cp "target/_probe;backend/target/classes;..." GroupKeyProbe
 * </pre>
 */
public class GroupKeyProbe {

    static Method groupKeyOf;
    static Method applyGroups;
    static int fail = 0;

    public static void main(String[] args) throws Exception {
        Class<?> c = Class.forName("com.yinjia.mes.panel.PushGenerateHandler");
        groupKeyOf = c.getDeclaredMethod("groupKeyOf", Map.class, boolean.class);
        groupKeyOf.setAccessible(true);
        applyGroups = c.getDeclaredMethod("applyMaterialBatchGroups", List.class);
        applyGroups.setAccessible(true);

        // ── 一、分组键:批号在明细行 —— 同一订单行勾了几批已打印就各占一行 ──
        String k1 = key("YJ-1#2@901", "20261213-01", "YJ-AJ-009");
        String k2 = key("YJ-1#2@902", "20261213-02", "YJ-AJ-009");
        String k3 = key("YJ-1#2@903", "20261213-03", "YJ-AJ-009");
        check("三个已打印号各成一组(可分 3 个明细)",
                !k1.equals(k2) && !k2.equals(k3) && !k1.equals(k3));
        check("未打印量单号合并后与已打印同组",
                key("YJ-1#2", "20261213-01", "YJ-AJ-009").equals(k1));
        check("暂收→检验按「物料 + 批号」合并",
                key("SL-1#7", "", "YJ-AJ-009", true, "20261213-01")
                        .equals(key("SL-1#8", "", "YJ-AJ-009", true, "20261213-01")));
        check("暂收→检验不同批号不合并",
                !key("SL-1#7", "", "YJ-AJ-009", true, "20261213-01")
                        .equals(key("SL-1#9", "", "YJ-AJ-009", true, "20261213-02")));
        check("检验→入库组键不变(无隔离行)", key("IJ-1#3", "", "YJ-AJ-009").equals("IJ-1#3"));

        // ── 二、批号分账 ──
        // ① 纯三个已打印号(同物料)⇒ 放行
        List<Map<String, Object>> onlyPrinted = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2@902", "YJ-AJ-009", "20261213-02"),
                pick("YJ-1#2@903", "YJ-AJ-009", "20261213-03")));
        check("同物料三个已打印号(无未打印)⇒ 放行,各取自己的号",
                !throwsOn(onlyPrinted)
                        && "20261213-01".equals(onlyPrinted.get(0).get("resvBatch"))
                        && "20261213-03".equals(onlyPrinted.get(2).get("resvBatch")));

        // ② 同物料三个已打印号 + 未打印量 ⇒ 拒
        List<Map<String, Object>> mixed = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2@902", "YJ-AJ-009", "20261213-02"),
                pick("YJ-1#2@903", "YJ-AJ-009", "20261213-03"),
                pick("YJ-1#2", "YJ-AJ-009", "")));
        check("同物料三个已打印号 + 未打印量 ⇒ 直接拒", throwsOn(mixed));

        // ③ 同物料一个已打印号 + 未打印量 ⇒ 合并(号取已打印号)
        List<Map<String, Object>> one = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2", "YJ-AJ-009", "")));
        applyGroups.invoke(null, one);
        check("单号 + 未打印量:沿用标签号并落进同一组",
                "20261213-01".equals(one.get(1).get("resvBatch"))
                        && groupOf(one.get(1)).equals(groupOf(one.get(0))));

        // ④ 没有已打印行 ⇒ 未打印量保持无号(现取/人工号)
        List<Map<String, Object>> none = new ArrayList<>(List.of(pick("YJ-1#2", "YJ-AJ-009", "")));
        applyGroups.invoke(null, none);
        check("该物料没有已打印行:未打印量保持无号", String.valueOf(none.get(0).get("resvBatch")).isEmpty());

        // ⑤ 两个物料各一个号 + 各自未打印 ⇒ 各取自己物料的号
        List<Map<String, Object>> multi = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2", "YJ-AJ-009", ""),
                pick("YJ-1#3@906", "YJ-KBL-002", "20261213-06"),
                pick("YJ-1#3", "YJ-KBL-002", "")));
        applyGroups.invoke(null, multi);
        check("不同物料各一个号:未打印量各取自己物料的号",
                "20261213-01".equals(multi.get(1).get("resvBatch"))
                        && "20261213-06".equals(multi.get(3).get("resvBatch")));

        System.out.println(fail == 0 ? "[PASS] groupKeyOf / applyMaterialBatchGroups 口径全部符合预期"
                : "[FAIL] " + fail + " 项不符");
        if (fail != 0) System.exit(1);
    }

    /** 调一次 applyMaterialBatchGroups,看是否抛异常 */
    static boolean throwsOn(List<Map<String, Object>> picked) throws Exception {
        try {
            applyGroups.invoke(null, picked);
            return false;
        } catch (java.lang.reflect.InvocationTargetException e) {
            return e.getCause() instanceof IllegalStateException;
        }
    }

    static String key(String lineKey, String resvBatch, String material) throws Exception {
        return key(lineKey, resvBatch, material, false, null);
    }

    static String key(String lineKey, String resvBatch, String material, boolean mergeByMaterial,
                      String itemBatch) throws Exception {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("物料编码", material);
        if (itemBatch != null) item.put("批次号", itemBatch);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("lineKey", lineKey);
        p.put("resvBatch", resvBatch);
        p.put("item", item);
        return String.valueOf(groupKeyOf.invoke(null, p, mergeByMaterial));
    }

    static Map<String, Object> pick(String lineKey, String material, String resvBatch) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("物料编码", material);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("lineKey", lineKey);
        p.put("resvBatch", resvBatch);
        p.put("item", item);
        return p;
    }

    static String groupOf(Map<String, Object> picked) throws Exception {
        return String.valueOf(groupKeyOf.invoke(null, picked, false));
    }

    static void check(String what, boolean ok) {
        System.out.println((ok ? "  [OK]   " : "  [FAIL] ") + what);
        if (!ok) fail++;
    }
}
