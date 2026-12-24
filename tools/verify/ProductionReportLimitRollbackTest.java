import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.WorkReportController;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.MobileWorkReports.Withdrawal;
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
            check(residue() == 0, "工单、排产、工序、日计划、报工、首件、框标、碳棒批次和手机回执残留 0");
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
        db.execute("SAVE TRANSACTION beforeFrame");
        frameReports(op, buttons);
        db.execute("ROLLBACK TRANSACTION beforeFrame");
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
        reportHistory(op);
    }

    private String printBatch(int seq) {
        String batch = "20990101-" + seq;
        db.update("""
                INSERT dbo.wo_carb_batch(批次号,灌料日期,流水序号,工单号,工单行号,配料批次号,产品编码,asp_user1,asp_time1)
                VALUES (?,'20990101',?,?,2,?,?,'admin',SYSDATETIME())
                """, batch, seq, wo, "M" + seq, code);
        db.update("""
                INSERT dbo.wo_frame_label(单据编号,框序号,请求号,批次号,混料单号,半成品件id,生产日期,二维码内容,asp_user1,asp_time1)
                SELECT ?,f.n,?,?,?,1,'20990101',?,'admin',SYSDATETIME() FROM (VALUES (1),(2)) f(n)
                """, code + seq, UUID.randomUUID().toString(), batch, code, code + "|" + batch);
        return batch;
    }

    private void frameReports(String op, ButtonService buttons) {
        int seq = db.queryForObject("SELECT ISNULL(MAX(流水序号),0)+10 FROM wo_carb_batch WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE 灌料日期='20990101'", Integer.class);
        String a = printBatch(seq), b = printBatch(seq + 1);
        db.update("UPDATE plang SET lot_no='LOT', 批次号='PLAN' WHERE pl_no=? AND pl_xc=2", wo);
        db.update("UPDATE plang_pc SET 批次号='PLAN' WHERE pl_no=? AND pl_xc=2", wo);
        var context = mobile.frameContext(code + "|" + a).getData();
        var head = (Map<?,?>) context.get("工单");
        check(a.equals(context.get("碳棒批次")) && ("M" + seq).equals(context.get("配料批次号"))
                && wo.equals(head.get("工单号")) && number(head,"工单行号") == 2 && "LOT".equals(head.get("批号")),
                "多框共码唯一定位第二行并带回配料批次，保留原工单批号");
        // 查询后最后一张有效标作废，提交时必须再验，不能静默走普通报工。
        db.execute("SAVE TRANSACTION beforeInvalidFrame");
        db.update("UPDATE wo_frame_label SET asp_cancel='Y' WHERE 批次号=?", a);
        String rejected = UUID.randomUUID().toString();
        requests.add(rejected);
        try {
            mobile.submit(Map.of("woNo", wo, "工单行号", 2, "工序", op, "数量", 1,
                    "frameQr", code + "|" + a, "requestId", rejected));
            throw new AssertionError("已作废的框标不能继续报工");
        } catch (IllegalArgumentException ex) {
            check(ex.getMessage().contains("框标无效") && history(2).isEmpty(), "扫码后框标全部作废，拒绝提交且未报工");
        }
        db.execute("ROLLBACK TRANSACTION beforeInvalidFrame");
        for (String batch : List.of(a, a, b)) {
            String token = UUID.randomUUID().toString();
            requests.add(token);
            var body = Map.<String,Object>of("woNo", wo, "工单行号", 2, "工序", op, "数量", 1, "批次号", "LOT",
                    "frameQr", code + "|" + batch, "requestId", token);
            Object no = mobile.submit(body).getData().get("报工单号");
            check(no.equals(mobile.submit(body).getData().get("报工单号")), "框标重试复用原单 " + no);
        }
        var rows = history(2);
        check(rows.stream().map(r -> r.get("碳棒批次")).toList().equals(List.of(b, a, a)) && history(1).isEmpty()
                && today().stream().filter(r -> a.equals(r.get("碳棒批次"))).count() == 2
                && db.queryForObject("SELECT COUNT(*) FROM scjl WHERE gldh=? AND wgzt='Y' AND 批次号='PLAN' AND lot_no='LOT'",
                        Integer.class, wo) == 3, "连续报工及换批按单保留，排产批次、工单批号各自独立");
        var latest = rows.getFirst();
        String no = latest.get("报工单号").toString();
        mobile.withdraw(new Withdrawal(UUID.fromString(latest.get("requestId").toString()),
                ((Number)latest.get("id")).longValue(), no));
        check(history(2).size() == 2 && b.equals(db.queryForObject(
                "SELECT 碳棒批次 FROM scjl WHERE 报工单号=? AND asp_cancel='Y'", String.class, no)),
                "撤回仅作废本笔，保留原碳棒批次");
        String original = rows.get(1).get("报工单号").toString();
        buttons.callButton("WO_REPORT", "弃审", Map.of("编号",original), Map.of());
        db.execute("SAVE TRANSACTION beforeMove");
        var moved = new LinkedHashMap<String,Object>(Map.of("id", rows.get(1).get("id"), "工单号", wo,
                "工单行号", 1, "工序", op, "报工数量", 1, "报工人", "admin"));
        try {
            buttons.callButton("WO_REPORT", "保存", Map.of("编号", original, "单据日期", LocalDate.now().toString(),
                    "detail", Map.of("items", List.of(moved))), Map.of());
            throw new AssertionError("已绑定框标的明细不能换行");
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains("已绑定灌料框标"), "桌面编辑不能将已有框标报工移到同产品另一工单行");
        }
        db.execute("ROLLBACK TRANSACTION beforeMove");
        buttons.callButton("WO_REPORT", "审核", Map.of("编号",original), Map.of());
        check(a.equals(db.queryForObject("SELECT 碳棒批次 FROM scjl WHERE 报工单号=? AND wgzt='Y'", String.class, original)),
                "电脑弃审及重审保留框标批次");
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> history(int line) {
        return (List<Map<String, Object>>) mobile.context(wo, line).getData().get("报工记录");
    }

    private List<Map<String, Object>> today() {
        return mobile.today().getData().stream().filter(r -> wo.equals(r.get("工单号"))).toList();
    }

    private void reportHistory(String op) {
        try {
            mobile.context(wo, 3);
            throw new AssertionError("无效行号不能自动换到第一行");
        } catch (IllegalArgumentException ex) {
            check(ex.getMessage().contains("工单行"), "无效行号不串到第一行");
        }
        var phone = history(1);
        var desktop = history(2);
        check(phone.size() == 2 && desktop.size() == 2 && today().size() == 4
                && phone.stream().allMatch(r -> number(r, "工单行号") == 1 && r.get("requestId") != null)
                && desktop.stream().allMatch(r -> number(r, "工单行号") == 2 && r.get("requestId") == null)
                && today().stream().allMatch(r -> r.get("碳棒批次") == null)
                && desktop.stream().mapToDouble(r -> number(r, "报工数量")).sum() == 206,
                "今日含手机和电脑单，扫码后分行，仅本人手机单可撤回");
        var peer = phone.getFirst();
        String no = peer.get("报工单号").toString();
        var req = new Withdrawal(UUID.fromString(peer.get("requestId").toString()),
                ((Number) peer.get("id")).longValue(), no);
        db.execute("SAVE TRANSACTION beforePending");
        // 两行的批号都为空，未审核的电脑明细没有排产锚点，只能归入指定行。
        db.update("UPDATE scjl SET gd_id=NULL, wgzt=NULL, [批次号]=NULL WHERE id=?", desktop.getFirst().get("id"));
        check(number(step(1, 3, 103, 0), "待审核") == 0 && number(step(2, 3, 200, 6), "待审核") == 6
                && history(2).size() == 1, "待审数只提示在所属行，未提交电脑明细不公开");
        db.execute("ROLLBACK TRANSACTION beforePending");
        db.execute("SAVE TRANSACTION beforeHistory");
        // 保留相同的报工人显示名，把创建人、回执和审核人一起改为另一个账号。
        db.update("UPDATE wo_report_request SET username='other' WHERE request_id=?", req.requestId().toString());
        db.update("UPDATE scjl SET asp_user1='other' WHERE id=?", req.id());
        db.update("UPDATE yj_doc_status SET shr='other' WHERE panel_code='WO_REPORT' AND doc_no=?", no);
        db.update("UPDATE scjl SET sc_date=? WHERE id=?", LocalDate.now().minusDays(1), phone.getLast().get("id"));
        var rows = history(1);
        var current = today();
        check(rows.size() == 2 && rows.stream().allMatch(r -> wo.equals(r.get("工单号"))
                && op.equals(r.get("工序")) && peer.get("报工人").equals(r.get("报工人"))
                && r.get("requestId") == null)
                && rows.stream().mapToDouble(r -> number(r, "报工数量")).sum() == 103
                && current.size() == 3 && current.stream().anyMatch(r -> no.equals(r.get("报工单号"))
                && r.get("requestId") == null && number(r, "报工数量") == number(peer, "报工数量")),
                "同名他人可见，跨日仅在本行可见，两者都无撤回凭据");
        db.update("UPDATE scjl SET asp_cancel='Y' WHERE id=?", desktop.getFirst().get("id"));
        db.update("UPDATE scjl SET gldh=? WHERE id=?", code, desktop.getLast().get("id"));
        check(history(2).isEmpty() && today().size() == 1, "排除作废和工单号不同的记录");
        try {
            mobile.withdraw(req);
            throw new AssertionError("同名他人报工应拒绝撤回");
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains("状态已变化"), "持原回执也不能撤回同名他人的报工");
        }
        db.execute("ROLLBACK TRANSACTION beforeHistory");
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
                     + (SELECT COUNT(*) FROM wo_carb_batch WHERE 工单号=?)
                     + (SELECT COUNT(*) FROM wo_frame_label WHERE 混料单号=?)
                """, Integer.class, wo, wo, wo, wo, wo, wo, wo, code);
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
