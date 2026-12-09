import java.lang.reflect.Method;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 校验「同一物料一锅只能一个物料批次」的两道闸门(2026-12-09 口径)。
 *
 * <p>用户口径:「多个批次同一物料也要分……批次号发生改变了,混料批次号就要改变。」
 * 一张混料单只有一个配料批次号 ⇒ 同一物料在本锅再扫到第二个批次时直接拦,要求先提交本锅、
 * 再为另一个批次开新锅。直接反射调用:
 * <ul>
 *   <li>{@code MixScanService.batchConflict(String, List<Map>, String)} —— 扫码时的拦截;</li>
 *   <li>{@code MixScanService.multiBatchMaterial(List<Map>)} —— 提交前的兜底。</li>
 * </ul>
 * 不连库、不起 Spring。
 */
public class MixBatchSplitCheck {

    public static void main(String[] args) throws Exception {
        Class<?> cls = Class.forName("com.yinjia.mes.service.MixScanService");
        Method batchConflict = cls.getDeclaredMethod("batchConflict", String.class, List.class, String.class);
        batchConflict.setAccessible(true);
        Method multiBatch = cls.getDeclaredMethod("multiBatchMaterial", List.class);
        multiBatch.setAccessible(true);

        // ── 扫码拦截:同一物料本锅已有一行 ──
        checkConflict(batchConflict, "本锅还没投过", "A", List.of(), "B1", false);
        checkConflict(batchConflict, "同批次再确认(覆盖)", "A", List.of(row("A", "B1")), "B1", false);
        checkConflict(batchConflict, "换批次(要分锅)", "A", List.of(row("A", "B1")), "B2", true);
        checkConflict(batchConflict, "本次码里没带批号(保留原批次)", "A", List.of(row("A", "B1")), "", false);
        checkConflict(batchConflict, "原来没批号、本次带上了(补批号)", "A", List.of(row("A", "")), "B1", false);

        // ── 扫码拦截:旧草稿里同一物料已有多行 ──
        checkConflict(batchConflict, "已有多条批次记录", "A",
                List.of(row("A", "B1"), row("A", "B2")), "B1", true);

        // ── 提交兜底 ──
        checkMulti(multiBatch, "一料一批次(正常)", draft(row("A", "B1"), row("B", "C1")), "");
        checkMulti(multiBatch, "同一物料两批次(拦)", draft(row("A", "B1"), row("A", "B2")), "A");
        checkMulti(multiBatch, "同一物料一批次一空批(拦)", draft(row("A", "B1"), row("A", "")), "A");
        checkMulti(multiBatch, "单行正常", draft(row("A", "B1")), "");

        System.out.println("RESULT: PASS (10/10)");
    }

    private static void checkConflict(Method m, String label, String code,
                                      List<Map<String, Object>> rows, String newBatch,
                                      boolean wantConflict) throws Exception {
        Object out = m.invoke(null, code, rows, newBatch);
        String got = out == null ? "" : String.valueOf(out);
        boolean conflict = !got.isEmpty();
        if (conflict != wantConflict) {
            throw new AssertionError(label + ": got=" + got + " wantConflict=" + wantConflict);
        }
        System.out.println("[OK] " + label + " → " + (conflict ? "拦:" + got : "放行"));
    }

    private static void checkMulti(Method m, String label, List<Map<String, Object>> draft,
                                   String wantCode) throws Exception {
        Object out = m.invoke(null, draft);
        String got = out == null ? "" : String.valueOf(out);
        if (!wantCode.equals(got)) {
            throw new AssertionError(label + ": got=" + got + " want=" + wantCode);
        }
        System.out.println("[OK] " + label + " → " + (got.isEmpty() ? "放行" : "拦:" + got));
    }

    @SafeVarargs
    private static List<Map<String, Object>> draft(Map<String, Object>... rows) {
        return List.of(rows);
    }

    private static Map<String, Object> row(String code, String batch) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("物料编号", code);
        m.put("物料批次", batch);
        return m;
    }
}
