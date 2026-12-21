import com.yinjia.mes.panel.PushGenerateHandler;
import com.yinjia.mes.service.*;
import java.util.*;

/** 纯内存调用分批预览和生单校验。用编译后的后端 classes 和 BOOT-INF/lib 下的依赖作 classpath。 */
public class PrintedDeliveryAllowanceTest {
    private static final String PO = "DEMO-A";
    private static final String KEY = PO + "#7";
    private final Map<String, Object> item = new HashMap<>(Map.of(
            "id", 7, "行号", "1.0000", "物料编码", "MOCK-PART", "单位", "件", "数量", 1000));
    private final List<Map<String, Object>> labels = new ArrayList<>();
    private final Map<String, Double> sent = new HashMap<>(), returned = new HashMap<>();
    private double ratio = 0.2;

    private final BatchService batches = new BatchService(null, null) {
        @Override public Map<String, Double> sentByLineKey(String panel, String no) { return sent; }
        @Override public Map<String, Double> returnedByOrderLine(String no) { return returned; }
        @Override public double overRatio() { return ratio; }
        @Override public int unitDecimals(String unit) { return UnitPrecision.guess(unit); }
        @Override public String peekBatchNo(String code) { return "NEW-BATCH"; }
        @Override public List<Map<String, Object>> batches(String panel, String no) { return List.of(); }
    };
    private final PanelRegistry registry = new PanelRegistry(null) {
        @Override public PanelDef panel(String panel) {
            var batch = new FieldDef("批次号", "批次号", null, "文本", null, null, null, null,
                    null, "header", 1, false, false, false, null, null, true, null, null);
            return new PanelDef(panel, panel, null, null, "doc", null, null, null, null, null,
                    null, null, null, "items", null, null, List.of(batch));
        }
    };
    private final ButtonService buttons = new ButtonService(
            registry, null, null, null, null, null, null, null, null, null,
            null, batches, null, null, null, null, null, null, null, null,
            null, null, null, null, null, null, null, null, null) {
        @Override public Map<String, Object> docStatus(String panel, String no) {
            return Map.of("status", "已审核");
        }
    };
    private final PanelConfigService config = new PanelConfigService(registry, null, null, null, batches, null) {
        @Override public String pushTarget(String panel, String action) { return "QC_RECV"; }
        @Override public Map<String, Object> flowMaps(String source, String target) {
            return Map.of("headerMap", List.of(), "detailMap", List.of());
        }
    };
    private final PushGenerateHandler handler = new PushGenerateHandler(registry,
            new QueryService(null, null, null) {
                @Override public Map<String, Object> loadOneDoc(PanelRegistry.PanelDef def, String no) {
                    return Map.of("供应商", "虚构供应商", "detail", Map.of("items", List.of(new HashMap<>(item))));
                }
            }, buttons, null, config, batches, null, null,
            new PuLabelService(null, null, batches, null) {
                @Override public List<Map<String, Object>> labelRows(String no) { return labels; }
            }, null);

    private void label(int id, double qty, boolean supplement) {
        labels.add(Map.of("采购订单行id", 7, "行id", id, "打印数量", qty,
                "批次号", "SAMPLE-" + id, "补登", supplement ? "Y" : "N"));
    }

    @SuppressWarnings("unchecked")
    private void expect(String name, double remaining, double... caps) {
        var rows = (List<Map<String, Object>>) handler.batchLines("PU_ORDER", "QC_RECV", PO).get("lines");
        if (rows.size() != caps.length || !rows.getFirst().get("剩余数量").equals(remaining))
            throw new AssertionError(name + " 行数或剩余量不符 " + rows);
        for (int i = 0; i < caps.length; i++) {
            if (!rows.get(i).get("可送上限").equals(caps[i]))
                throw new AssertionError(name + " 上限应为 " + caps[i] + " 实际 " + rows.get(i));
        }
        System.out.println("[PASS] " + name + " " + Arrays.toString(caps));
    }

    // 末行故意超过标签余量。只有首行通过数量校验才会走到末行，且两条路径都在写入前终止。
    private void checkSubmit(boolean merge, Double override, double qty, String expected) {
        var picks = new LinkedHashMap<String, Double>();
        picks.put(KEY, qty);
        picks.put(KEY + "@1", 651d);
        String action = "生成送料暂收单";
        try {
            if (merge) {
                var lines = picks.entrySet().stream().map(e -> Map.of("lineKey", e.getKey(), "qty", e.getValue())).toList();
                handler.generateMerged("PU_ORDER", action, List.of(
                        Map.of("sourceNo", PO, "lines", lines),
                        Map.of("sourceNo", "DEMO-B", "lines", List.of(Map.of("lineKey", "DEMO-B#7", "qty", 1)))),
                        "NEW-BATCH", "demo", override);
            } else {
                handler.generateOne("PU_ORDER", action, PO, "demo", picks, "NEW-BATCH", null, null, override);
            }
            throw new AssertionError("应在数量校验阶段停止");
        } catch (IllegalStateException e) {
            if (!e.getMessage().contains(expected)) throw new AssertionError(e);
            System.out.println("[PASS] " + (merge ? "合单" : "逐单") + " 比例 " + override + " 数量 " + qty);
        }
    }

    private void run() {
        expect("未打印", 1000, 1200);
        label(1, 650, false);
        label(2, 300, false);
        expect("拆成两批仍合计 1200", 50, 250, 650, 300);
        ratio = 0.5;
        expect("原订单量乘以 1.5 后扣除两批打印量", 50, 550, 650, 300);
        ratio = 0.2;
        for (boolean merge : List.of(false, true)) {
            checkSubmit(merge, null, 251, "超出允许上限 250");
            checkSubmit(merge, 0d, 51, "超出允许上限 50");
            checkSubmit(merge, 0.5, 550, merge ? "超出允许上限 650" : "超出该批次号的未生单量 650");
            checkSubmit(merge, 0.5, 551, "超出允许上限 550");
            checkSubmit(merge, 0.8, 551, "超出允许上限 550");
        }
        sent.put(KEY + "@1", 150d);
        expect("按标签送出只扣该批一次", 50, 250, 500, 300);
        sent.put(KEY, 30d);
        returned.put("1", 10d);
        label(3, 30, true);
        expect("原行已送和退回，补登不占额", 30, 230, 500, 300);
        ratio = 0;
        expect("禁止超送", 30, 30, 500, 300);
        labels.clear();
        sent.clear();
        returned.clear();
        ratio = 0.2;
        label(4, 1000, false);
        expect("全部打码仍保留超送量", 0, 200, 1000);
        label(5, 125, false);
        expect("打印量超出原量要占用超送额度", 0, 75, 1000, 125);
        label(6, 75, false);
        expect("额度用满", 0, 0, 1000, 125, 75);
        item.put("金蝶未入库数量", 0);
        expect("已完成不能再送", 0, 0, 0, 0, 0);
        item.remove("金蝶未入库数量");
        labels.clear();
        item.put("数量", 37);
        label(7, 18, false);
        expect("计件超送量按原量向下取整", 19, 26, 18);
    }

    public static void main(String[] args) {
        new PrintedDeliveryAllowanceTest().run();
    }
}
