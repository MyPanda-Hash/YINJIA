import com.yinjia.mes.service.InvCostService;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

/** 无数据源，模拟成本表与流水不一致。覆盖 Spring 默认值、只读启动和手动重算。 */
public class InvCostStartupTest {
    static class Stub extends JdbcTemplate {
        boolean checkedStock;

        @Override public Map<String, Object> queryForMap(String sql) {
            return Map.of("mv_cnt", 1, "c_cnt", 1, "mv_sum", 2, "c_sum", 1);
        }

        @Override public List<Map<String,Object>> queryForList(String sql) {
            if (sql.contains("dbo.kucun")) checkedStock = true;
            return List.of();
        }
    }

    static class Probe extends InvCostService {
        int writes;
        Probe(Stub db) { super(db); }
        @Override public int recalcAll() { return ++writes; }
    }

    public static void main(String[] args) {
        for (boolean readOnly : List.of(true, false)) {
            try (var context = new AnnotationConfigApplicationContext()) {
                if (readOnly) context.getEnvironment().getPropertySources().addFirst(
                        new MapPropertySource("test", Map.of("yinjia.inventory.recalculate-on-startup", "false")));
                var db = new Stub();
                context.registerBean(Probe.class, () -> new Probe(db));
                context.refresh();
                var service = context.getBean(Probe.class);
                service.reconcileOnStartup();
                int expected = readOnly ? 0 : 1;
                if (service.writes != expected || !db.checkedStock || service.recalcAll() != expected + 1)
                    throw new AssertionError("启动重算次数、库存对账或手动重算异常");
                System.out.println("PASS readOnly=" + readOnly + ", startupWrites=" + expected);
            }
        }
    }
}
