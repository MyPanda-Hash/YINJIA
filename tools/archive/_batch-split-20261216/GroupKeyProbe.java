import java.lang.reflect.Method;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * GroupKeyProbe —— 2026-12-16「同一订单行的多个已打印批号各出一条明细行」的只读探针。
 *
 * <p>只反射调用 {@code PushGenerateHandler.groupKeyOf} 这个纯函数,不连库、不生单、不改任何数据。
 *
 * <p>编译/运行(在仓库根目录,类路径 = 已编译的 target/classes + 依赖 jar):
 * <pre>
 *   javac -encoding UTF-8 -d target/_probe -cp "backend/target/classes;..." tools/archive/_batch-split-20261216/GroupKeyProbe.java
 *   java  -cp "target/_probe;backend/target/classes;..." GroupKeyProbe
 * </pre>
 * 依赖 jar 可从任一已打包的 fat jar 里取:{@code BOOT-INF/lib/*.jar}(见 AGENTS §3「jar uf」那段同口径)。
 */
public class GroupKeyProbe {

    static Method groupKeyOf;
    static Method applyMerge;
    static int fail = 0;

    public static void main(String[] args) throws Exception {
        Class<?> c = Class.forName("com.yinjia.mes.panel.PushGenerateHandler");
        groupKeyOf = c.getDeclaredMethod("groupKeyOf", Map.class, boolean.class);
        groupKeyOf.setAccessible(true);
        applyMerge = c.getDeclaredMethod("applyUnprintedMerge", java.util.List.class, java.util.Collection.class);
        applyMerge.setAccessible(true);

        // ① 同一采购订单行(行 id 12)的三批已打印:各出一条明细行 ⇒ 三个不同的组键
        String k1 = key("PO#YJ-20261120-08#12@901", "20261211-01", "YJ-CYCX-008", false);
        String k2 = key("PO#YJ-20261120-08#12@902", "20261211-02", "YJ-CYCX-008", false);
        String k3 = key("PO#YJ-20261120-08#12@903", "20261211-03", "YJ-CYCX-008", false);
        check("三批已打印组键互不相同", !k1.equals(k2) && !k2.equals(k3) && !k1.equals(k3));
        check("已打印组键带批号", k1.endsWith("|20261211-01") && k3.endsWith("|20261211-03"));

        // ② 未打印量与已打印量不再并成一行(未打印量要去取新号,与标签上的号是两批货)
        String kFree = key("PO#YJ-20261120-08#12", "", "YJ-CYCX-008", false);
        check("未打印量不与已打印同组", !kFree.equals(k1));
        check("未打印量组键 = 订单行键", kFree.equals("PO#YJ-20261120-08#12"));

        // ③ 同一行重复(理论上不会出现)仍同组 —— 未打印量之间照旧合并
        String kFree2 = key("PO#YJ-20261120-08#12", "", "YJ-CYCX-008", false);
        check("未打印量之间仍合并", kFree.equals(kFree2));

        // ④ 暂收→检验:同物料同批(正常行 + 赠品行)合并;不同批号必须分开
        String a1 = key("SL-1#7", "", "YJ-CYCX-008", true, "20261211-01");
        String a2 = key("SL-1#8", "", "YJ-CYCX-008", true, "20261211-01");
        String b1 = key("SL-1#9", "", "YJ-CYCX-008", true, "20261211-02");
        check("暂收→检验:同物料同批合并(赠品行并回正常行)", a1.equals(a2));
        check("暂收→检验:不同批号不合并", !a1.equals(b1));
        check("暂收→检验:组键 = 物料+批号", a1.equals("M|YJ-CYCX-008|20261211-01"));
        // 老暂收单没有批号时退回"按物料合并"(与 2026-12-04 行为一致)
        check("暂收→检验:无批号退回按物料合并",
                key("SL-1#7", "", "YJ-CYCX-008", true, "").equals("M|YJ-CYCX-008"));

        // ⑤ 普通链路(检验→入库)没有已打印隔离行,组键仍是行键 —— 行为不变
        check("检验→入库组键不变", key("IJ-1#3", "", "YJ-CYCX-008", false).equals("IJ-1#3"));

        // ⑥ 未打印量「合并 / 另取新号」(2026-12-16 用户口径「询问合并还是重新取号」)
        //    选了合并、且该订单行只勾到一批已打印 ⇒ 未打印行的 resvBatch 挂上那个号 ⇒ 与已打印同组
        java.util.List<Map<String, Object>> picked = java.util.List.of(
                pick("YJ-1#2@901", "20261211-01"),
                pick("YJ-1#2", ""),
                pick("YJ-1#3@905", "20261211-07"),
                pick("YJ-1#3", ""));
        applyMerge.invoke(null, picked, java.util.List.of("YJ-1#2"));
        check("合并:未打印行挂上该订单行唯一的已打印号", "20261211-01".equals(picked.get(1).get("resvBatch")));
        check("合并:选中的行与已打印行落进同一组",
                key("YJ-1#2", "20261211-01", "M", false).equals(groupOf(picked.get(1))));
        check("合并:没选的行保持另取新号", String.valueOf(picked.get(3).get("resvBatch")).isEmpty());
        check("合并:已打印行自己的号一字不改",
                "20261211-01".equals(picked.get(0).get("resvBatch"))
                        && "20261211-07".equals(picked.get(2).get("resvBatch")));

        // ⑦ 该订单行勾了**多个**已打印号 ⇒ 无从合并,保持"另取新号"
        java.util.List<Map<String, Object>> two = java.util.List.of(
                pick("YJ-1#2@901", "20261211-01"),
                pick("YJ-1#2@902", "20261211-02"),
                pick("YJ-1#2", ""));
        applyMerge.invoke(null, two, java.util.List.of("YJ-1#2"));
        check("多号:拒绝合并(未打印行仍无号)", String.valueOf(two.get(2).get("resvBatch")).isEmpty());

        // ⑧ 该订单行压根没勾已打印行 ⇒ 选合并也不生效(没有可沿用的号)
        java.util.List<Map<String, Object>> none = java.util.List.of(pick("YJ-1#2", ""));
        applyMerge.invoke(null, none, java.util.List.of("YJ-1#2"));
        check("无已打印行:不生效", String.valueOf(none.get(0).get("resvBatch")).isEmpty());

        System.out.println(fail == 0 ? "[PASS] groupKeyOf / applyUnprintedMerge 口径全部符合预期"
                : "[FAIL] " + fail + " 项不符");
        if (fail != 0) System.exit(1);
    }

    static Map<String, Object> pick(String lineKey, String resvBatch) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("lineKey", lineKey);
        p.put("resvBatch", resvBatch);
        return p;
    }

    static String groupOf(Map<String, Object> p) throws Exception {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("物料编码", "M");
        p.put("item", item);
        return String.valueOf(groupKeyOf.invoke(null, p, false));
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

    static void check(String what, boolean ok) {
        System.out.println((ok ? "  [OK]   " : "  [FAIL] ") + what);
        if (!ok) fail++;
    }
}
