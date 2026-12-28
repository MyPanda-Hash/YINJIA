import com.yinjia.mes.service.BatchService;
import com.yinjia.mes.service.PuLabelService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 纯内存验证材料码作废入口，使用编译后的后端 classes 和依赖，不连接账套。 */
public class PuLabelVoidTest {
    private static final String DOC = "MQ-DEMO";
    private final List<String> actions = new ArrayList<>();
    private boolean linked, canceled, queryFailed, generatedWhileWaiting, canceledWhileWaiting;

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private final JdbcTemplate jdbc = new JdbcTemplate() {
        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            if (sql.contains("FROM bd_pu_label")) {
                check(sql.contains("ISNULL(asp_cancel,'N') <> 'Y'") && DOC.equals(args[0]), "须查有效打印单头");
                if (args.length == 2) check(sql.contains("[采购订单号] = ?") && "DEMO".equals(args[1]), "复核订单归属");
                actions.add(args.length == 2 ? "复查" : "查头");
                return canceled ? List.of() : List.of(Map.of("orderNo", "DEMO", "batchNo", "B1"));
            }
            if (sql.contains("FROM bd_pu_order")) {
                check(sql.contains("WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?") && "DEMO".equals(args[0]), "与生单共用订单锁");
                actions.add("锁单");
                if (generatedWhileWaiting) linked = true;
                if (canceledWhileWaiting) canceled = true;
                return List.of(Map.of("单据编号", "DEMO"));
            }
            if (sql.contains("form_flow_link")) {
                check(sql.contains("f.source_panel_code = 'PU_ORDER'") && sql.contains("f.link_status = 'ACTIVE'")
                        && sql.contains("CONCAT(f.source_form_no, N'#', l.[采购订单行id], N'@', l.id)")
                        && !sql.contains("f.batch_no"), "须精确匹配有效打印明细");
                check(sql.contains("l.[单据编号] = ?") && sql.contains("f.source_form_no = ?")
                        && DOC.equals(args[0]) && "DEMO".equals(args[1]), "应查整张材料码的下游");
                actions.add("查占用");
                if (queryFailed) throw new IllegalStateException("读取失败");
                return linked ? List.of(Map.of("targetNo", "SL-DEMO")) : List.of();
            }
            if (sql.contains("SELECT TOP 1 [物料编码]")) return List.of(Map.of("物料编码", "PART"));
            throw new AssertionError(sql);
        }

        @Override public int update(String sql, Object... args) {
            check(sql.contains("asp_cancel='Y'") && DOC.equals(args[1]), "只应作废当前打印单");
            if (sql.startsWith("UPDATE bl_pu_label")) {
                actions.add("作废行");
                return 2;
            }
            check(sql.startsWith("UPDATE bd_pu_label"), sql);
            actions.add("作废头");
            canceled = true;
            return 1;
        }
    };
    private final PuLabelService labels = new PuLabelService(jdbc, null, new BatchService(null, null) {
        @Override public boolean reclaimBatchNo(String itemCode, String batchNo) {
            check("PART".equals(itemCode) && "B1".equals(batchNo), "回收物料或批次错误");
            actions.add("回收");
            return true;
        }
    }, null);

    private void reject(String expected, String... steps) {
        actions.clear();
        try {
            labels.voidDoc(DOC, "test");
            throw new AssertionError("应当拒绝作废");
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains(expected), ex.getMessage());
            check(actions.equals(List.of(steps)), actions.toString());
        }
    }

    private void run() throws Exception {
        check(PuLabelService.class.getMethod("voidDoc", String.class, String.class)
                .isAnnotationPresent(Transactional.class), "检查占用和作废必须在同一事务");
        generatedWhileWaiting = true;
        reject("SL-DEMO", "查头", "锁单", "复查", "查占用");
        generatedWhileWaiting = false;
        canceledWhileWaiting = true;
        reject("已作废", "查头", "锁单", "复查");
        canceledWhileWaiting = canceled = false;
        queryFailed = true;
        reject("读取失败", "查头", "锁单", "复查", "查占用");
        queryFailed = false;
        linked = false; // 下游已 RELEASED，ACTIVE 查询不再返回该行。
        actions.clear();
        var result = labels.voidDoc(DOC, "test");
        check(actions.equals(List.of("查头", "锁单", "复查", "查占用", "作废行", "作废头", "回收")), actions.toString());
        check(Integer.valueOf(2).equals(result.get("作废行数")) && Boolean.TRUE.equals(result.get("号已回收")), "整单作废");
        reject("已作废", "查头");
    }

    public static void main(String[] args) throws Exception {
        new PuLabelVoidTest().run();
        System.out.println("[PASS] 材料码作废校验、已释放放行、查占用异常及重复请求");
    }
}
