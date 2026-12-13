import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * GroupKeyProbe —— 生单「批号分账 / 分组键」的只读探针(不连库、不生单、不改任何数据)。
 *
 * <p>覆盖 2026-12-16 用户口径:
 * <blockquote>
 *   「同一物料多个批次号不能一起生单,但是同一物料单个批次号可以未打印和已打印生单(批次号是取已打印批次号)。
 *   不同物料不同批次号(没有同一物料多批次号的情况)已打印和未打印可以一起生单
 *   (相当于未打印取各自对应的物料的批次号)」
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

        // ── 一、分组键:批号在明细行,同一订单行勾了几批已打印就各占一行 ──
        String k1 = key("YJ-1#2@901", "20261213-01", "YJ-AJ-009", false);
        String k2 = key("YJ-1#2@902", "20261213-02", "YJ-AJ-009", false);
        check("已打印行组键带批号且互不相同",
                k1.endsWith("|20261213-01") && k2.endsWith("|20261213-02") && !k1.equals(k2));
        check("未打印量组键 = 订单行键(未合并前)", key("YJ-1#2", "", "YJ-AJ-009", false).equals("YJ-1#2"));
        check("暂收→检验按「物料 + 批号」合并",
                key("SL-1#7", "", "YJ-AJ-009", true, "20261213-01")
                        .equals(key("SL-1#8", "", "YJ-AJ-009", true, "20261213-01")));
        check("暂收→检验不同批号不合并",
                !key("SL-1#7", "", "YJ-AJ-009", true, "20261213-01")
                        .equals(key("SL-1#9", "", "YJ-AJ-009", true, "20261213-02")));
        check("检验→入库组键不变(无隔离行)", key("IJ-1#3", "", "YJ-AJ-009", false).equals("IJ-1#3"));

        // ── 二、批号分账:同一物料单号 ⇒ 未打印并入该批;同物料多号 ⇒ 拒;不同物料各一号 ⇒ 各用各的号 ──
        List<Map<String, Object>> one = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2", "YJ-AJ-009", "")));
        applyGroups.invoke(null, one);
        check("同一物料单个批号:未打印量沿用标签号", "20261213-01".equals(one.get(1).get("resvBatch")));
        check("同一物料单个批号:与已打印行落进同一组",
                groupOf(one.get(1), "YJ-AJ-009").equals(groupOf(one.get(0), "YJ-AJ-009")));

        List<Map<String, Object>> two = new ArrayList<>(List.of(
                pick("YJ-1#2@901", "YJ-AJ-009", "20261213-01"),
                pick("YJ-1#2@902", "YJ-AJ-009", "20261213-02"),
                pick("YJ-1#2", "YJ-AJ-009", "")));
        check("同一物料多个批号:直接拒(不能一起生单)", throwsOn(two));

        List<Map<String, Object>> none = new ArrayList<>(List.of(pick("YJ-1#2", "YJ-AJ-009", "")));
        applyGroups.invoke(null, none);
        check("该物料没有已打印行:未打印量保持无号(现取/人工号)", String.valueOf(none.get(0).get("resvBatch")).isEmpty());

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

    static String key(String lineKey, String resvBatch, String material, boolean mergeByMaterial) throws Exception {
        return key(lineKey, resvBatch, material, mergeByMaterial, null);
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

    static String groupOf(Map<String, Object> picked, String material) throws Exception {
        return String.valueOf(groupKeyOf.invoke(null, picked, false));
    }

    static void check(String what, boolean ok) {
        System.out.println((ok ? "  [OK]   " : "  [FAIL] ") + what);
        if (!ok) fail++;
    }
}
