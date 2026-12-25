import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.WorkReportController;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.MobileWorkReports.Withdrawal;
import com.yinjia.mes.service.WorkOrderInspDraftService;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 仅限本机测试库。调用真实报工及检验单服务，测试数据和单号均在同一事务内回滚。 */
@Configuration
@EnableTransactionManagement
@ComponentScan(basePackages = {"com.yinjia.mes.service", "com.yinjia.mes.panel"}, lazyInit = true)
@Import(WorkReportController.class)
public class FirstInspReportRollbackTest {
    @Bean DataSource dataSource() {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var props = yaml.getObject();
        String key = "yinjia.test-datasource.";
        String url = props.getProperty(key + "url");
        if (!url.startsWith("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"))
            throw new IllegalStateException("只允许使用本机测试库");
        return new DriverManagerDataSource(url, props.getProperty(key + "username"), props.getProperty(key + "password"));
    }
    @Bean JdbcTemplate jdbc(DataSource source) { return new JdbcTemplate(source); }
    @Bean DataSourceTransactionManager txManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean ObjectMapper json() { return new ObjectMapper(); }

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        System.out.println("PASS " + message);
    }

    public static void main(String[] args) {
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("admin", null, List.of()));
        try (var ctx = new AnnotationConfigApplicationContext(FirstInspReportRollbackTest.class)) {
            var jdbc = ctx.getBean(JdbcTemplate.class);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            String code = "T" + UUID.randomUUID().toString().substring(0, 8);
            String wo = "GD-" + code;
            var requests = List.of(UUID.randomUUID().toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString());
            var counts = """
                    SELECT (SELECT COUNT(*) FROM plang) wo, (SELECT COUNT(*) FROM plang_pc) pc,
                           (SELECT COUNT(*) FROM scjl) reports, (SELECT COUNT(*) FROM rd_mold_proc_head) mold,
                           (SELECT COUNT(*) FROM wo_report_request) receipts, (SELECT COUNT(*) FROM wo_process_line) operations,
                           (SELECT COUNT(*) FROM wo_day_plan) dayPlans,
                           (SELECT COUNT(*) FROM rd_insp_plan_head) plans, (SELECT COUNT(*) FROM rd_insp_plan_detail) items,
                           (SELECT COUNT(*) FROM qc_first_insp_head) firstHead, (SELECT COUNT(*) FROM qc_first_insp_detail) firstRows,
                           (SELECT COUNT(*) FROM qc_proc_insp_head) func, (SELECT COUNT(*) FROM qc_asm_insp_head) appearance,
                           (SELECT COUNT(*) FROM yj_doc_status) statuses, (SELECT COUNT(*) FROM yj_form_approval) approvals,
                           (SELECT COUNT(*) FROM s_allno) numbers, (SELECT COUNT(*) FROM form_flow_link) links
                    """;
            var before = jdbc.queryForMap(counts);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "测试账套");
                    exercise(jdbc, code, requests, ctx.getBean(WorkOrderInspDraftService.class),
                            ctx.getBean(WorkReportController.class), ctx.getBean(ButtonService.class));
                });
            } finally {
                var after = jdbc.queryForMap(counts);
                check(before.equals(after), "回滚后行数与测试前一致 " + after);
                check(0 == jdbc.queryForObject("""
                        SELECT (SELECT COUNT(*) FROM plang WHERE pl_no=?)
                             + (SELECT COUNT(*) FROM plang_pc WHERE pl_no=?)
                             + (SELECT COUNT(*) FROM wo_process_line WHERE 工单号=?)
                             + (SELECT COUNT(*) FROM wo_day_plan WHERE 工单号=?)
                             + (SELECT COUNT(*) FROM scjl WHERE gldh=?)
                             + (SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=?)
                             + (SELECT COUNT(*) FROM wo_report_request WHERE request_id IN (?,?,?))
                        """, Integer.class, wo, wo, wo, wo, wo, wo, requests.get(0), requests.get(1), requests.get(2)),
                        "本次工单、工序、日计划、报工、首件及请求回执残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static void expectRejection(WorkReportController reports, Map<String, Object> input, String phrase) {
        try {
            reports.submit(input);
            throw new AssertionError("应拒绝 " + phrase);
        } catch (IllegalArgumentException | IllegalStateException rejected) {
            check(rejected.getMessage().contains(phrase), "拒绝 " + phrase);
        }
    }

    private static void exercise(JdbcTemplate jdbc, String code, List<String> requests, WorkOrderInspDraftService drafts,
                                 WorkReportController reports, ButtonService buttons) {
        String wo = "GD-" + code;
        String mold = "MP-" + code;
        LocalDate day = LocalDate.now().minusDays(3);
        for (int line : List.of(1, 2, 3)) {
            jdbc.update("""
                    INSERT INTO plang(comm,pl_no,pl_xc,pl_date,dm,mc,pl_sl,scx,工艺路线,asp_cancel)
                    VALUES ('0',?,?,?,?,N'首件回归',100,N'成型1线',N'GY-CB-STD','N')
                    """, wo, line, day, code);
            jdbc.update("""
                    INSERT INTO plang_pc(comm,pl_no,pl_xc,plang_id,dm,scx,asp_cancel)
                    SELECT comm,pl_no,pl_xc,id,dm,scx,'N' FROM plang WHERE pl_no=? AND pl_xc=?
                    """, wo, line);
        }
        String rowId = "SELECT id FROM plang WHERE pl_no=? AND pl_xc=?";
        String firstCount = "SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=?";
        check(drafts.prepare(jdbc.queryForObject(rowId, Long.class, wo, 1)).isEmpty(), "建工单时未维护清单，不出单");
        var input = new LinkedHashMap<String, Object>(Map.of("woNo", wo, "工单行号", 1, "工序", "成型", "数量", 1,
                "报工人", "请求中的伪造姓名"));
        expectRejection(reports, input, "缺少报工请求号");
        input.put("requestId", requests.getFirst());
        var early = reports.submit(input).getData();
        check("已审核".equals(early.get("生效方式")) && jdbc.queryForObject(firstCount, Integer.class, wo) == 0,
                "缺清单不阻断报工，不生成空首件");

        jdbc.update("INSERT INTO rd_mold_proc_head(单据编号,产品编号,长度要求,asp_cancel) VALUES (?,?,N'213mm','N')",
                mold, " " + code + "-tb");
        jdbc.update("INSERT INTO rd_mold_proc_head(单据编号,产品编号,长度要求,asp_cancel) VALUES (?,?,N'作废标准','N')",
                mold + "-X", code);
        jdbc.update("INSERT INTO yj_doc_status(panel_code,doc_no,canceled) VALUES ('RD_MOLD_PROC',?,'Y')", mold + "-X");
        jdbc.update("INSERT INTO rd_insp_plan_head(单据编号,文档编号,产品编号,asp_cancel) VALUES (?,?,?,'N')", code, code, code);
        jdbc.update("INSERT INTO rd_insp_plan_detail(单据编号,控制项目,检测频率,asp_cancel)"
                + " VALUES (?,N'功能',N'1PCS','N'),(?,N'外观',N'1%','N')", code, code);
        input.put("requestId", requests.get(1));
        var reportNo = reports.submit(input).getData().get("报工单号");
        check(!reportNo.equals(early.get("报工单号")), "不同请求号允许同一工序连续报相同数量");
        var retry = reports.submit(new LinkedHashMap<>(input)).getData();
        check(reportNo.equals(retry.get("报工单号")) && "已审核".equals(retry.get("生效方式"))
                && jdbc.queryForObject("SELECT COUNT(*) FROM wo_report_request WHERE username='admin' AND request_id=?"
                + " AND doc_no=? AND LEN(payload_hash)=64", Integer.class, requests.get(1), reportNo) == 1,
                "断网重试命中本账号原单和唯一回执 " + reportNo);
        var altered = new LinkedHashMap<>(input);
        altered.put("数量", 2);
        expectRejection(reports, altered, "报工请求与原回执不一致");
        check(jdbc.queryForObject("SELECT COUNT(*) FROM scjl WHERE gldh=?", Integer.class, wo) == 2
                && jdbc.queryForObject("SELECT SUM(sl) FROM scjl WHERE gldh=? AND wgzt='Y'", Integer.class, wo) == 2
                && jdbc.queryForObject("SELECT COUNT(*) FROM yj_form_approval WHERE panel_code='WO_REPORT'"
                        + " AND form_no=? AND action='SUBMIT' AND result='APPROVED'", Integer.class, reportNo) == 1,
                "两次真实报工合计两件，重试不增加数量和审批留痕");
        // 2026-12-16 核对 WO_REPORT 的 yj_field，报工人对应 scjl.ywman。
        check(jdbc.queryForObject("""
                SELECT COUNT(*) FROM scjl s JOIN yj_user u ON u.username=s.asp_user1
                WHERE s.gldh=? AND s.asp_user1=N'admin' AND s.ywman=COALESCE(NULLIF(u.real_name,N''),u.username)
                """, Integer.class, wo) == 2, "两次报工均使用登录人真实姓名，忽略客户端伪造姓名");
        var head = jdbc.queryForMap("SELECT * FROM qc_first_insp_head WHERE 工单号=? AND 工单行号=1", wo);
        String sj = head.get("单据编号").toString();
        check(mold.equals(head.get("工艺清单单号")) && code.equals(head.get("产品编码"))
                && "成型".equals(head.get("工序")), "清单晚于首次报工，忽略作废版本，按产品匹配 -tb 并补首件 " + sj);
        check(day.toString().equals(head.get("单据日期").toString()) && day.toString().equals(head.get("检验日期").toString())
                && head.get("检验员") == null && head.get("生产日期") == null && head.get("报工单号") == null,
                "沿用工单日期，检验员、未完工的生产日期和报工单号留空");
        var counts = jdbc.queryForList("""
                SELECT 检验列, COUNT(*) AS rowsPerItem,
                       COUNT(DISTINCT CASE WHEN 行类型=N'样品' THEN 样品序号 END) AS samples,
                       SUM(CASE WHEN 行类型=N'标准' THEN 1 ELSE 0 END) AS standards
                FROM qc_first_insp_detail WHERE 单据编号=? GROUP BY 检验列
                """, sj);
        check(counts.size() == 9 && counts.stream().allMatch(row -> Integer.valueOf(9).equals(row.get("rowsPerItem"))
                        && Integer.valueOf(8).equals(row.get("samples")) && Integer.valueOf(1).equals(row.get("standards")))
                && counts.stream().anyMatch(row -> "pressure".equals(row.get("检验列")))
                && counts.stream().noneMatch(row -> "turbidity".equals(row.get("检验列")))
                && jdbc.queryForObject("SELECT COUNT(*) FROM qc_first_insp_detail WHERE 单据编号=? AND 检验列='length' AND 标准 LIKE '%213mm%'",
                        Integer.class, sj) == 1, "首件九项均带一行标准和八个样品，含压降、无浊度，长度取清单");
        check(jdbc.queryForObject("SELECT COUNT(*) FROM form_flow_link WHERE target_panel_code='QC_FIRST_INSP'"
                + " AND target_form_no=?", Integer.class, sj) == 0, "工单行首件不占用报工");
        check(jdbc.queryForObject("SELECT COUNT(*) FROM qc_proc_insp_head WHERE 工单号=?", Integer.class, wo) == 0
                && jdbc.queryForObject("SELECT COUNT(*) FROM qc_asm_insp_head WHERE 工单号=?", Integer.class, wo) == 0,
                "报工不补功能，不提前出表观");
        buttons.callButton("WO_REPORT", "弃审", Map.of("编号", reportNo), Map.of());
        expectRejection(reports, input, "原报工单已撤回");
        buttons.callButton("WO_REPORT", "审核", Map.of("编号", reportNo), Map.of());
        check(jdbc.queryForObject(firstCount, Integer.class, wo) == 1 && jdbc.queryForObject(
                "SELECT COUNT(*) FROM qc_first_insp_head WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Integer.class, sj) == 1, "弃审再审保留原首件，不按报工日期重复建单");

        jdbc.update("UPDATE plang SET 完工状态=N'生产完工',完工时间=?,批次号=N'LOT2' WHERE pl_no=? AND pl_xc=2",
                day.plusDays(1), wo);
        jdbc.update("""
                INSERT INTO scjl(comm,sc_no,gldh,gd_id,gxdm,sl,wgzt,asp_cancel)
                SELECT comm,pl_no,pl_no,id,N'组装',1,'Y','N' FROM plang_pc WHERE pl_no=? AND pl_xc=2
                """, wo);
        long id = jdbc.queryForObject("SELECT id FROM scjl WHERE sc_no=? AND gxdm=N'组装'", Long.class, wo);
        var receipt = buttons.generateInspFromReportRow(id, "system");
        check(((List<?>) receipt.get("已出单")).size() == 2 && jdbc.queryForObject("""
                SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=? AND 工单行号=2 AND 工序=N'成型'
                  AND 生产日期=? AND 批次号=N'LOT2' AND 检验员 IS NULL
                """, Integer.class, wo, day.plusDays(1).toString()) == 1, "手机报工按排产行定位，末道补首件带完工日和批号");
        check(jdbc.queryForObject("SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='ASM_ENTRY'"
                + " AND source_form_no=? AND target_panel_code='QC_ASM_INSP'", Integer.class, wo) == 1, "表观单保留末道追溯");
        check(((List<?>) buttons.generateInspFromReportRow(id, "system").get("已出单")).isEmpty(), "重复吸收不重复生成");

        check(drafts.prepare(jdbc.queryForObject(rowId, Long.class, wo, 3)).size() == 2, "有清单和 1PCS 时建工单仍预建两张");
        jdbc.update("UPDATE qc_first_insp_head SET 检验员=N'品质甲' WHERE 工单号=? AND 工单行号=3", wo);
        reports.submit(Map.of("woNo", wo, "工单行号", 3, "工序", "成型", "数量", 1, "requestId", requests.get(2)));
        check(jdbc.queryForObject(firstCount, Integer.class, wo) == 3 && "品质甲".equals(jdbc.queryForObject(
                "SELECT 检验员 FROM qc_first_insp_head WHERE 工单号=? AND 工单行号=3", String.class, wo)),
                "同行已有首件不重建、不覆盖签名，同单其他行互不影响");
        buttons.callButton("QC_FIRST_INSP", "删除单据", Map.of("编号", sj), Map.of());
        var line = new LinkedHashMap<String, Object>(Map.of("工单号", wo, "工单行号", 1,
                "工序", "成型", "报工数量", 1, "报工人", "admin"));
        var saved = buttons.callButton("WO_REPORT", "保存", Map.of("单据日期", LocalDate.now().toString(),
                "detail", Map.of("items", List.of(line))), Map.of());
        check(jdbc.queryForObject(firstCount, Integer.class, wo) == 3, "电脑草稿保存不提前补首件");
        var posted = buttons.callButton("WO_REPORT", "提交审批", Map.of("编号", saved.get("编号")), Map.of());
        check("已审核".equals(posted.get("单据状态")) && jdbc.queryForObject(firstCount, Integer.class, wo) == 4,
                "首件作废后，电脑提交报工直接生效并补建首件");
        jdbc.update("UPDATE qc_first_insp_head SET asp_cancel='Y' WHERE 工单号=? AND 工单行号=2", wo);
        jdbc.update("UPDATE rd_mold_proc_head SET asp_cancel='Y' WHERE 单据编号=?", mold);
        check(((List<?>) buttons.generateInspFromReportRow(id, "system").get("已出单")).isEmpty(),
                "只有已作废的烧结工艺清单时不生成");
        jdbc.update("UPDATE rd_mold_proc_head SET asp_cancel='N' WHERE 单据编号=?", mold);
        check(((List<?>) buttons.generateInspFromReportRow(id, "system").get("已出单")).size() == 1
                && jdbc.queryForObject(firstCount, Integer.class, wo) == 5, "软删后只补首件");
        withdrawal(jdbc, wo, requests.getFirst(), (String) early.get("报工单号"), reports);
    }

    private static void rejectWithdrawal(WorkReportController reports, Withdrawal req, String reason) {
        try {
            reports.withdraw(req);
            throw new AssertionError("应拒绝撤回 " + reason);
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains(reason), "拒绝撤回 " + reason);
        }
    }

    @SuppressWarnings("unchecked")
    private static void withdrawal(JdbcTemplate db, String wo, String token, String no, WorkReportController api) {
        var mine = api.mine().getData().stream().filter(r -> wo.equals(r.get("工单号"))).toList();
        check(mine.size() == 3, "未扫码时只列本人的手机报工，不混入电脑单");
        var row = mine.stream().filter(r -> no.equals(r.get("报工单号"))).findFirst().orElseThrow();
        var req = new Withdrawal(UUID.fromString((String) row.get("requestId")), ((Number) row.get("id")).longValue(), no);
        var before = api.context(wo, 1).getData();
        var list = (List<Map<String,Object>>) before.get("今日报工");
        check(list.size() == 2 && list.stream().filter(r -> r.get("requestId") != null).count() == 1,
                "扫码只查本人该行的手机单，弃审重审过的手机单无撤回入口");
        String changed = "状态已变化";
        rejectWithdrawal(api, new Withdrawal(req.requestId(), req.id()+1, no), changed);
        db.update("UPDATE wo_report_request SET username='other' WHERE request_id=?", token);
        db.update("UPDATE scjl SET asp_user1='other' WHERE id=?", req.id());
        var peer = api.context(wo, 1).getData();
        var peerList = (List<Map<String,Object>>) peer.get("今日报工");
        check(peerList.size() == 1 && peerList.stream().noneMatch(r -> no.equals(r.get("报工单号")))
                && api.mine().getData().stream().noneMatch(r -> no.equals(r.get("报工单号")))
                && before.get("工序台账").equals(peer.get("工序台账")),
                "即便报工人同名，扫码前后均不返回其他账号的明细，工序累计和可报量不变");
        rejectWithdrawal(api, req, changed);
        db.update("UPDATE wo_report_request SET username='admin' WHERE request_id=?", token);
        db.update("UPDATE scjl SET asp_user1='admin' WHERE id=?", req.id());
        db.update("UPDATE scjl SET sc_date=? WHERE id=?", LocalDate.now().minusDays(1), req.id());
        rejectWithdrawal(api, req, changed);
        db.update("UPDATE scjl SET sc_date=?, post_no='TEST' WHERE id=?", LocalDate.now(), req.id());
        rejectWithdrawal(api, req, "入库");
        db.update("UPDATE scjl SET post_no=NULL WHERE id=?", req.id());
        // 在外层强制回滚的测试事务中隔离一次下游冲突，恢复到尝试撤回前，再走成功路径。
        var steps = (List<Map<String,Object>>) before.get("工序台账");
        var next = steps.get(1);
        db.execute("SAVE TRANSACTION beforeDownstream");
        db.update("""
                INSERT INTO scjl(comm,sc_no,gldh,gd_id,gxdm,sl,wgzt,asp_cancel)
                SELECT comm,pl_no,pl_no,id,?,?,'Y','N' FROM plang_pc WHERE pl_no=? AND pl_xc=1
                """, next.get("工序"), next.get("可加工量"), wo);
        rejectWithdrawal(api, req, "超过可加工量");
        db.execute("ROLLBACK TRANSACTION beforeDownstream");
        check("已作废".equals(api.withdraw(req).getData().get("单据状态")), "本人撤回成功");
        rejectWithdrawal(api, req, changed);
        expectRejection(api, Map.of("woNo", wo, "工单行号", 1, "工序", "成型", "数量", 1,
                "requestId", token), "回执不一致");
        var after = api.context(wo, 1).getData();
        var ops = (List<Map<String,Object>>) after.get("工序台账");
        var op = ops.stream().filter(o -> "成型".equals(o.get("工序"))).findFirst().orElseThrow();
        check(((List<?>) after.get("今日报工")).size() == 1 && ((Number) op.get("已报工")).intValue() == 2
                && ((Number) op.get("待审核")).intValue() == 0
                && ((Number) op.get("剩余可报")).doubleValue() == ((Number) steps.getFirst().get("剩余可报")).doubleValue()+1,
                "仅扣回所选一件，可报量恢复一件，待审量无残留");
        check(db.queryForObject("SELECT COUNT(*) FROM yj_form_approval WHERE panel_code='WO_REPORT' AND form_no=?"
                + " AND action='UNAUDIT' AND operator='admin'", Integer.class, no) == 1, "撤回留痕一次");
        api.submit(Map.of("woNo", wo, "工单行号", 1, "工序", "成型", "数量", 3,
                "requestId", UUID.randomUUID().toString()));
        check(db.queryForObject("SELECT SUM(sl) FROM scjl WHERE gldh=? AND 工单行号=1 AND wgzt='Y'",
                Integer.class, wo) == 5, "可按正确数量重新报工");
    }
}
