import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.SelfmadeRowController;
import com.yinjia.mes.service.*;
import com.yinjia.mes.service.SelfmadeRowService.Target;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

/** 复用 WoPickRollbackTest 的本机测试库连接和懒加载服务配置。所有造数和操作均在回滚事务内。 */
public class SelfmadeRowRollbackTest {
    static final String key = "SM-" + UUID.randomUUID();
    static final String a = key + "-A", b = key + "-B";
    static final String batch = "261210";

    static void check(boolean value, String reason) {
        if (!value) throw new AssertionError(reason);
    }

    static Target target(Map<String,Object> r, boolean whole) {
        return new Target((String) r.get("单据编号"), Integer.parseInt((String) r.get("明细id")),
                key, batch, (String) r.get("子批次"), (int) r.get("单据行数"), whole);
    }

    static int leftovers(JdbcTemplate jdbc) {
        return jdbc.queryForObject("""
            SELECT (SELECT COUNT(*) FROM rd_selfmade_head WHERE 单据编号 IN (?,?))
                 + (SELECT COUNT(*) FROM rd_selfmade_detail WHERE 单据编号 IN (?,?))
                 + (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no IN (?,?))
                 + (SELECT COUNT(*) FROM yj_form_approval WHERE form_no IN (?,?))
            """, Integer.class, a,b,a,b,a,b,a,b);
    }

    public static void main(String[] args) {
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        var admin = UsernamePasswordAuthenticationToken.authenticated("admin", null, List.of());
        SecurityContextHolder.getContext().setAuthentication(admin);
        try (var ctx = new AnnotationConfigApplicationContext(WoPickRollbackTest.class, SelfmadeRowController.class)) {
            var query = ctx.getBean(QueryService.class);
            var controller = ctx.getBean(SelfmadeRowController.class);
            var mobile = ctx.getBean(SelfmadePhotoService.class);
            var jdbc = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "仅允许本机测试库");
            check(leftovers(jdbc) == 0, "单号冲突");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    for (String no : List.of(a,b)) {
                        jdbc.update("INSERT INTO rd_selfmade_head(单据编号,材料名,主批次) VALUES(?,?,?)", no,key,batch);
                        for (int i=1; i<=3; i++) {
                            jdbc.update("INSERT INTO rd_selfmade_detail(单据编号,序号,子批次,数量) VALUES(?,?,?,?)",
                                    no, String.valueOf(i), batch + "-" + i, i);
                        }
                    }
                    var filtered = query.selfmadeRows(key,null,null,"子批次",batch + "-2");
                    check(filtered.size() == 2, "两单同名同批次");
                    var t = target(filtered.get(0),false);
                    check(b.equals(t.单据编号()) && t.单据行数() == 3, "整单计数不能受过滤影响");
                    var result = controller.deleteRows(List.of(t),admin).getData();
                    check(result.get("删除行数") == 1 && result.get("作废单数") == 0, "部分删除");
                    var left = query.selfmadeRows(key,null,null,null,null);
                    check(left.size() == 5 && left.get(1).get("子批次").equals(batch + "-3"), "跨单误删或串号");
                    check(((Number) left.get(1).get("总数量")).intValue() == 4, "合计未更新");
                    var all = left.stream().filter(r -> a.equals(r.get("单据编号"))).map(r -> target(r,true)).toList();
                    check(all.size() == 3, "相同批次另一张完整");
                    check(controller.deleteRows(all,admin).getData().get("作废单数") == 1, "整单作废");
                    check(query.selfmadeRows(key,null,null,null,null).size() == 2, "查询仍出现作废单");
                    check(mobile.docs(key).size() == 1, "手机仍出现作废单");
                    try {
                        controller.deleteRows(all, admin);
                        throw new AssertionError("已作废的单据不能再次删除");
                    } catch (IllegalStateException expected) {
                        check(expected.getMessage().contains("草稿"), "非草稿未被拦截");
                    }
                    try {
                        var wrongDoc = new Target(b, all.get(0).明细id(), key, batch, batch + "-1", 2, false);
                        controller.deleteRows(List.of(wrongDoc), admin);
                        throw new AssertionError("同批次其他单据的行不能跨单删除");
                    } catch (IllegalStateException expected) {
                        check(expected.getMessage().contains("已变化"), "明细归属校验失败");
                    }
                    try {
                        controller.deleteRows(List.of(target(left.get(0), false), target(left.get(1), false)),admin);
                        throw new AssertionError("未明确作废整单，不得删空");
                    } catch (IllegalStateException expected) {
                        check(expected.getMessage().contains("已变化"), "错误类型");
                    }
                    System.out.println("PASS filtered, duplicate batch, totals, retained IDs, void, mobile, stale guard");
                });
            } finally {
                int left = leftovers(jdbc);
                System.out.println("ROLLBACK " + key + " head/detail/status/trail remaining=" + left);
                check(left == 0, "回滚未清理");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }
}
