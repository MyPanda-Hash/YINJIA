import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.WorkReportController;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.ProductionSettingsService;
import com.yinjia.mes.service.WoReportService;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 与 FirstInspReportRollbackTest.java 一起编译，复用其本机测试库白名单和 Spring 配置。 */
public class ProductionReportLimitRollbackTest {
    private static final String SETTING = """
            SELECT setting_value, asp_user1, asp_time1, asp_time2 FROM dbo.yj_app_setting
            WHERE setting_key = N'production.report_over_percent'
            """;
    private final String code = "T" + UUID.randomUUID().toString().substring(0, 10);
    private final String wo = "GD-" + code;
    private final List<String> requests = new ArrayList<>();
    private final JdbcTemplate db;
    private final WorkReportController mobile;

    private ProductionReportLimitRollbackTest(AnnotationConfigApplicationContext ctx) {
        db = ctx.getBean(JdbcTemplate.class);
        mobile = ctx.getBean(WorkReportController.class);
    }

    public static void main(String[] args) {
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("admin", null, List.of()));
        try (var ctx = new AnnotationConfigApplicationContext(FirstInspReportRollbackTest.class)) {
            new ProductionReportLimitRollbackTest(ctx).run(ctx);
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private void run(AnnotationConfigApplicationContext ctx) {
        var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
        var before = db.queryForList(SETTING);
        try {
            tx.executeWithoutResult(status -> {
                status.setRollbackOnly();
                check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "测试账套");
                // SQL Server 在首次读取实际表时开启隐式事务。先读设置，再核验事务，最后才允许写入。
                db.queryForList(SETTING);
                check(db.queryForObject("SELECT @@TRANCOUNT", Integer.class) > 0, "事务已开启");
                check(residue() == 0, "随机工单号未占用 " + wo);
                createLines();
                exercise(ctx.getBean(ButtonService.class), ctx.getBean(WoReportService.class));
            });
        } finally {
            check(before.equals(db.queryForList(SETTING)), "回滚后原设置及操作人、时间未变");
            check(residue() == 0, "工单、排产、工序、日计划、报工、首件和手机回执残留 0");
        }
    }

    private void createLines() {
        for (int line : List.of(1, 2)) {
            db.update("""
                    INSERT INTO plang(comm,pl_no,pl_xc,pl_date,dm,mc,pl_sl,scx,工艺路线,asp_cancel)
                    VALUES ('0',?,?,?,?,N'超产回归',?,N'成型1线',N'GY-CB-STD','N')
                    """, wo, line, LocalDate.now(), code, line * 100);
            db.update("""
                    INSERT INTO plang_pc(comm,pl_no,pl_xc,plang_id,dm,scx,asp_cancel)
                    SELECT comm,pl_no,pl_xc,id,dm,scx,'N' FROM plang WHERE pl_no=? AND pl_xc=?
                    """, wo, line);
        }
    }

    private void exercise(ButtonService buttons, WoReportService reports) {
        ProductionSettingsService.save(db, Map.of("允许超产比例", 3), "admin");
        var first = step(1, 3, 0, 103);
        String op = first.get("工序").toString();
        submit(1, op, 100);
        step(1, 3, 100, 3);
        submit(1, op, 3);
        step(1, 3, 103, 0);
        step(2, 3, 0, 206);

        postDesktop(buttons, reports, op, 200);
        step(2, 3, 200, 6);
        rejected(1, op);
        step(2, 3, 200, 6);
        ProductionSettingsService.save(db, Map.of("允许超产比例", 0), "admin");
        step(2, 0, 200, 0);
        rejected(2, op);
        ProductionSettingsService.save(db, Map.of("允许超产比例", 3), "admin");
        postDesktop(buttons, reports, op, 6);
        step(2, 3, 206, 0);
        db.execute("SAVE TRANSACTION beforeDesktopOver");
        try {
            postDesktop(buttons, reports, op, 1);
            throw new AssertionError("电脑端超限未拦截");
        } catch (IllegalStateException ex) {
            if (!ex.getMessage().contains("报工数量超出可报上限")) throw ex;
            db.execute("ROLLBACK TRANSACTION beforeDesktopOver");
        }
        check(db.queryForObject("""
                SELECT COUNT(*) FROM scjl WHERE gldh=? AND wgzt='Y'
                """, Integer.class, wo) == 4, "超界请求未新增已审报工");
    }

    private void postDesktop(ButtonService buttons, WoReportService reports, String op, int quantity) {
        var detail = new LinkedHashMap<String, Object>(Map.of("工单号", wo, "工单行号", 2,
                "工序", op, "报工数量", quantity, "报工人", "admin"));
        var saved = buttons.callButton("WO_REPORT", "保存", Map.of("单据日期", LocalDate.now().toString(),
                "detail", Map.of("items", List.of(detail))), Map.of());
        String no = saved.get("编号").toString();
        reports.validateBeforeSubmit("WO_REPORT", no);
        var posted = buttons.callButton("WO_REPORT", "提交审批", Map.of("编号", no), Map.of());
        check("已审核".equals(posted.get("单据状态")), "电脑提交第二行 " + quantity + " 已审核");
    }

    private Map<?, ?> step(int line, int percent, int done, int left) {
        var ops = (List<?>) mobile.context(wo, line).getData().get("工序台账");
        var first = (Map<?, ?>) ops.getFirst();
        check(number(first, "计划数量") == 100 * line && number(first, "允许超产比例") == percent
                && number(first, "报工上限") == done + left && number(first, "已报工") == done
                && number(first, "剩余可报") == left, "行 " + line + " 首道 " + first);
        return first;
    }

    private static double number(Map<?, ?> row, String key) {
        return ((Number) row.get(key)).doubleValue();
    }

    private void submit(int line, String op, int qty) {
        String token = UUID.randomUUID().toString();
        requests.add(token);
        var result = mobile.submit(Map.of("woNo", wo, "工单行号", line, "工序", op, "数量", qty,
                "requestId", token)).getData();
        check("已审核".equals(result.get("生效方式")), "手机行 " + line + " 报工 " + qty + " 已审核");
    }

    private void rejected(int line, String op) {
        // 失败的嵌套调用可能已建草稿。还原到本次尝试前，外层事务仍强制回滚。
        db.execute("SAVE TRANSACTION beforeOverReport");
        try {
            submit(line, op, 1);
            throw new AssertionError("未拦截超上限报工");
        } catch (IllegalStateException ex) {
            if (!ex.getMessage().contains("报工数量超出可报上限")) throw ex;
            check(db.queryForObject("SELECT XACT_STATE()", Integer.class) == 1, "行 " + line + " 超上限被拒");
            db.execute("ROLLBACK TRANSACTION beforeOverReport");
        }
    }

    private int residue() {
        int rows = db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM plang WHERE pl_no=?)
                     + (SELECT COUNT(*) FROM plang_pc WHERE pl_no=?)
                     + (SELECT COUNT(*) FROM wo_process_line WHERE 工单号=?)
                     + (SELECT COUNT(*) FROM wo_day_plan WHERE 工单号=?)
                     + (SELECT COUNT(*) FROM scjl WHERE gldh=?)
                     + (SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=?)
                """, Integer.class, wo, wo, wo, wo, wo, wo);
        for (String id : requests) {
            rows += db.queryForObject("SELECT COUNT(*) FROM wo_report_request WHERE request_id=?", Integer.class, id);
        }
        return rows;
    }

    private static void check(boolean pass, String message) {
        if (!pass) throw new AssertionError(message);
        System.out.println("PASS " + message);
    }
}
