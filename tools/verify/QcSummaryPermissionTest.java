import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.QcMaterialSummary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Map;

/** 不连库。两个明细面板在同一模块，互相可作参照，汇总只允许查看各自授权的那一类。 */
public class QcSummaryPermissionTest {
    public static void main(String[] args) {
        String incoming = "QC_INSP_REC_DETAIL", self = "QC_SELF_INSP_REC_DETAIL";
        check(incoming, self);
        check(self, incoming);
        System.out.println("PASS 2 allowed, 2 denied before query");
    }

    private static void check(String granted, String denied) {
        var permissions = new PanelPermissionService(null, null) {
            @Override public void requirePanelView(String panel) {
                // 模拟同模块读取放行。
            }

            @Override public boolean hasAnyPerm(String panel, String... actions) {
                return granted.equals(panel) && actions.length == 1 && "view".equals(actions[0]);
            }
        };
        var jdbc = new JdbcTemplate() {
            int queries;

            @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
                queries++;
                return List.of();
            }
        };
        var summary = new QcMaterialSummary(jdbc, permissions);
        summary.list(granted, null, null);
        if (jdbc.queries != 1) throw new AssertionError("未查询已授权汇总：" + granted);
        try {
            summary.list(denied, null, null);
            throw new AssertionError("读取了未授权汇总：" + denied);
        } catch (AccessDeniedException expected) {
            if (jdbc.queries != 1) throw new AssertionError("拒绝授权前已经查询：" + denied);
        }
    }
}
