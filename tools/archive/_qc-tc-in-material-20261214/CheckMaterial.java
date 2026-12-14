import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.PanelRegistry;
import org.springframework.jdbc.core.JdbcTemplate;
import java.lang.reflect.InvocationTargetException;
import java.util.List;
import java.util.Map;

/** 用检验报告样例调用实际生单方法，在 save 入口核对字段。无数据源，不写业务单。 */
class CheckMaterial {
    static class Captured extends RuntimeException {}

    public static void main(String[] args) throws Exception {
        var jdbc = new JdbcTemplate() {
            @Override public List<Map<String, Object>> queryForList(String sql, Object... params) {
                if (!sql.contains("FROM qc_insp_rec ")) throw new AssertionError(sql);
                return List.of(Map.of("检验结论", "不合格", "物料名称", "端盖",
                        "物料编码", "YJ-SX-035", "规格型号", "蓝色大咖（超棉+丝印）"));
            }
            @Override public <T> T queryForObject(String sql, Class<T> type, Object... params) {
                if (!sql.contains("form_flow_link")) throw new AssertionError(sql);
                return type.cast(0);
            }
        };
        var registry = new PanelRegistry(jdbc) {
            @Override public PanelDef panel(String code) {
                if (!"QC_TC_IN".equals(code)) throw new AssertionError(code);
                return null;
            }
        };
        var service = new ButtonService(registry, null, null, jdbc,
                null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null) {
            @Override public Map<String, Object> save(PanelRegistry.PanelDef def, Map<String, Object> head, boolean saved) {
                if (!"YJ-SX-035".equals(head.get("物料编码")) || !"端盖".equals(head.get("产品名称"))
                        || !"蓝色大咖（超棉+丝印）".equals(head.get("规格型号"))
                        || !"JYSJ-TEST".equals(head.get("检验数据记录单号"))) throw new AssertionError(head);
                throw new Captured();
            }
        };
        var generate = ButtonService.class.getDeclaredMethod("inspRecNgGenerate", String.class, String.class, String.class);
        generate.setAccessible(true);
        try {
            generate.invoke(service, "QC_INSP_REC", "JYSJ-TEST", "test");
            throw new AssertionError("未生成处理单");
        } catch (InvocationTargetException e) {
            if (!(e.getCause() instanceof Captured)) throw e;
            System.out.println("PASS QC_INSP_REC -> QC_TC_IN: YJ-SX-035");
        }
    }
}
