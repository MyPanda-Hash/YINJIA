import com.yinjia.mes.panel.PushGenerateHandler;
import com.yinjia.mes.service.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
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
    private List<Double> savedQty;
    private final List<Double> linkedQty = new ArrayList<>();
    private final List<String> locks = new ArrayList<>();
    private double batchQty;

    private final JdbcTemplate db = new JdbcTemplate() {
        @Override public void query(String sql, RowCallbackHandler callback, Object... args) {
            if (!sql.contains("FROM bl_purchase_in") && !sql.contains("FROM sl_recv_detail")) throw new AssertionError(sql);
        }
        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("FROM bd_pu_order WITH (UPDLOCK,HOLDLOCK)")) {
                locks.add(String.valueOf(args[0]));
                return List.of(Map.of("单据编号", args[0]));
            }
            if (!sql.contains("FROM bl_pu_label")) throw new AssertionError(sql);
            return labels.stream().map(row -> {
                Map<String,Object> label = new HashMap<>(row);
                label.put("已生单量",sent.getOrDefault(KEY+"@"+row.get("行id"),0d));
                return label;
            }).toList();
        }
        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            if (!sql.startsWith("SELECT id FROM ")) throw new AssertionError(sql);
            return List.of(type.cast(101),type.cast(102));
        }
        @Override public int update(String sql,Object... args) {
            if (!sql.startsWith("UPDATE form_flow_link SET batch_no")) throw new AssertionError(sql);
            return 0;
        }
    };
    private final VoucherFlowService links = new VoucherFlowService(null,null,null,null,null) {
        @Override public void linkBatch(String source,String no,String target,String targetNo,
                                        String batch,Integer id,List<BatchLine> lines) {
            for (BatchLine line : lines) linkedQty.add(line.qty());
        }
    };

    private final BatchService batches = new BatchService(null, null) {
        @Override public Map<String, Double> sentByLineKey(String panel, String no) { return sent; }
        @Override public Map<String, Double> returnedByOrderLine(String no) { return returned; }
        @Override public double overRatio() { return ratio; }
        @Override public int unitDecimals(String unit) { return UnitPrecision.guess(unit); }
        @Override public String peekBatchNo(String code) { return "NEW-BATCH"; }
        @Override public String priorBatchDoc(String code, String batch) { return ""; }
        @Override public int createBatch(String source, String no, String target, String batch, String user) { return 42; }
        @Override public void bind(int id, String target, String no, double qty) { batchQty=qty; }
        @Override public List<Map<String, Object>> batches(String panel, String no) { return List.of(); }
    };
    private final PuLabelService printing = new PuLabelService(db,null,batches,null);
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
        @Override @SuppressWarnings("unchecked")
        public Map<String,Object> save(PanelRegistry.PanelDef def,Map<String,Object> form,boolean markSaved) {
            var rows = (List<Map<String,Object>>)((Map<?,?>)form.get("detail")).get("items");
            savedQty=rows.stream().map(row->((Number)row.get("数量")).doubleValue()).toList();
            return Map.of("编号","DEMO-RECV");
        }
    };
    private final PanelConfigService config = new PanelConfigService(registry, null, null, null, batches, null) {
        @Override public String pushTarget(String panel, String action) { return "QC_RECV"; }
        @Override public Map<String, Object> flowMaps(String source, String target) {
            return Map.of("headerMap", List.of(), "detailMap", List.of());
        }
    };
    private final PushGenerateHandler handler = new PushGenerateHandler(registry,
            new QueryService(null, null, null, null) {
                @Override public Map<String, Object> loadOneDoc(PanelRegistry.PanelDef def, String no) {
                    return Map.of("供应商", "虚构供应商", "detail", Map.of("items", List.of(new HashMap<>(item))));
                }
            }, buttons, links, config, batches, db, null, printing, new StockOnHandService(db));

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
        locks.clear();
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
            if (!locks.equals(merge ? List.of(PO, "DEMO-B") : List.of(PO)))
                throw new AssertionError("生单未与材料码作废共用订单锁 " + locks);
            System.out.println("[PASS] " + (merge ? "合单" : "逐单") + " 比例 " + override + " 数量 " + qty);
        }
    }

    private void checkDecimals() {
        labels.clear();
        item.put("单位","kg");
        item.put("数量",3.125);
        label(9,3.125,false);
        expect("千克全打后保留原量的 20% 超送额度",0,0.625,3.125);
        sent.put(KEY+"@9",0.124);
        expect("标签部分生单不丢第三位",0,0.625,3.001);
        sent.clear();
        linkedQty.clear();
        String action = "生成送料暂收单";
        var lines = List.of(Map.of("lineKey", KEY, "qty", 0.625));
        try {
            handler.generateMerged("PU_ORDER",action,List.of(
                    Map.of("sourceNo",PO,"lines",lines),
                    Map.of("sourceNo","demo-a","lines",lines)), "NEW-BATCH","demo",null);
            throw new AssertionError("重复订单不能重复占用超送额度");
        } catch (IllegalStateException ex) {
            if (!ex.getMessage().contains("来源单号重复")) throw ex;
            System.out.println("[PASS] 合单拒绝大小写不同的重复来源单号");
        }
        for (boolean merge : List.of(false, true)) {
            try {
                if (merge) {
                    handler.generateMerged("PU_ORDER",action,List.of(
                            Map.of("sourceNo",PO,"lines",lines),
                            Map.of("sourceNo","DEMO-B","lines",List.of(Map.of("lineKey","DEMO-B#7","qty",0.5001)))),
                            "NEW-BATCH","demo",null);
                } else {
                    handler.generateOne("PU_ORDER",action,PO,"demo",Map.of(KEY+"@9",3.1246),
                            "NEW-BATCH",null,null,null);
                }
                throw new AssertionError("超出单位精度的送料数量应拒绝");
            } catch (IllegalArgumentException ex) {
                if (!ex.getMessage().contains("精度")) throw ex;
                System.out.println("[PASS] " + (merge ? "合单" : "逐单") + "拒绝千克超过三位小数");
            }
        }
        if (!linkedQty.isEmpty()) throw new AssertionError("无效提交不可占用数量");
        var result = handler.generateOne("PU_ORDER",action,PO,"demo",Map.of(KEY+"@9",3.125),
                "NEW-BATCH",null,null,null);
        checkSaved(result, List.of(3.125),3.125);
        linkedQty.clear();
        result = handler.generateMerged("PU_ORDER",action,List.of(
                Map.of("sourceNo",PO,"lines",List.of(Map.of("lineKey",KEY,"qty",0.625))),
                Map.of("sourceNo","DEMO-B","lines",List.of(Map.of("lineKey","DEMO-B#7","qty",0.5)))),
                "NEW-BATCH","demo",null);
        checkSaved(result,List.of(0.625,0.5),1.125);
    }

    private void checkSaved(Map<String,Object> result,List<Double> expected,double total) {
        if (!expected.equals(savedQty) || !expected.equals(linkedQty)
                || batchQty!=total || !result.get("本次送料合计").equals(total))
            throw new AssertionError("送料、占用和台账不符 "+savedQty+" "+linkedQty+" "+batchQty+" "+result);
        System.out.println("[PASS] 送料、占用和台账 "+expected+" 合计 "+total);
    }

    @SuppressWarnings("unchecked")
    private void checkVoidedLabels() {
        item.put("数量", 500);
        item.put("金蝶未入库数量", 7);
        ratio = 0.5;
        sent.put(KEY + "@145", 260d);   // 历史打印行已作废，已生成的暂收单仍有效
        sent.put(KEY + "@258", 233d);
        sent.put(PO + "#70@145", 999d);
        label(258, 233, false);
        expect("废码已送260，活码已送233不重复扣", 7, 257, 0);
        var rows = (List<Map<String, Object>>) handler.batchLines("PU_ORDER", "QC_RECV", PO).get("lines");
        if (!rows.getFirst().get("已送数量").equals(260d) || !rows.getLast().get("已送数量").equals(233d)
                || !rows.getLast().get("lineKey").equals(KEY + "@258") || !locks.isEmpty())
            throw new AssertionError("预览不得锁单或恢复作废码 " + rows);
        for (boolean merge : List.of(false, true)) {
            checkSubmit(merge, 0d, 8, "超出允许上限 7");
            checkSubmit(merge, null, 267, "超出允许上限 257");
        }
        String action = "生成送料暂收单";
        try {
            handler.generateOne("PU_ORDER", action, PO, "demo", Map.of(KEY + "@145", 1d),
                    "NEW-BATCH", null, null, null);
            throw new AssertionError("不可使用作废前已打开的打印行");
        } catch (IllegalStateException e) {
            if (!e.getMessage().contains("已失效")) throw e;
        }
        if (!linkedQty.isEmpty()) throw new AssertionError("无效提交写入占用");
        var saved = handler.generateOne("PU_ORDER", action, PO, "demo", null, "NEW-BATCH", null, null, null);
        checkSaved(saved, List.of(7d), 7d);
        item.remove("金蝶未入库数量");
        ratio = 0;
        sent.put(KEY + "@258", 100d);
        expect("活码剩余133仍归原码", 7, 7, 133);
        returned.put("1", 20d);
        expect("退回只冲一次", 27, 27, 133);
        returned.put("1", 800d);
        expect("退回最多冲抵实际已送360", 367, 367, 133);
        returned.clear();
        sent.remove(KEY + "@145");
        expect("废码关联已释放", 267, 267, 133);
        sent.put(KEY + "@258", 240d);
        expect("暂收量超过打印量的部分不漏扣", 260, 260, 0);
        sent.clear();
        labels.clear();
        item.put("数量", 1050);
        item.put("金蝶未入库数量", 0);
        sent.put(KEY, 1001d);
        sent.put(KEY + "@78", 49d);
        expect("原行1001加废码49已收满", 0, 0);
        item.remove("金蝶未入库数量");
        item.put("单位", "kg");
        item.put("数量", 10000);
        sent.clear();
        sent.put(KEY + "@289", 9.5d);
        expect("废码已送9.5千克", 9990.5, 9990.5);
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
        checkDecimals();
    }

    public static void main(String[] args) {
        new PrintedDeliveryAllowanceTest().checkVoidedLabels();
        new PrintedDeliveryAllowanceTest().run();
    }
}
