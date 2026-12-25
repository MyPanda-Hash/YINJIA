import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.MobilePatrolSaveService;
import com.yinjia.mes.service.MobilePatrolSaveService.Request;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import javax.sql.DataSource;
import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** JDK 25 + backend/target/classes + 运行时依赖。只注册本机测试数据源，不启动 Web、预热或定时作业。 */
@Configuration(proxyBeanMethods = false)
@EnableTransactionManagement
@ComponentScan(basePackages = {"com.yinjia.mes.service", "com.yinjia.mes.panel"}, lazyInit = true)
public class MobilePatrolCheck {
    @Bean DataSource dataSource(Environment env) {
        String prefix = "yinjia.test-datasource.";
        String url = env.getRequiredProperty(prefix + "url");
        if (!url.startsWith("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"))
            throw new IllegalStateException("仅允许本机 HSDZ_MES_TEST");
        return new DriverManagerDataSource(url, env.getRequiredProperty(prefix + "username"),
                env.getRequiredProperty(prefix + "password"));
    }
    @Bean JdbcTemplate jdbc(DataSource source) { return new JdbcTemplate(source); }
    @Bean DataSourceTransactionManager txManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean ObjectMapper json() { return new ObjectMapper(); }

    private static void check(boolean ok, String detail) {
        if (!ok) throw new AssertionError(detail);
        System.out.println("[PASS] " + detail);
    }

    // 让 PanelPermissionService 走手机入口对应的路径和权限校验，无需启动 HTTP 或引入 spring-test。
    private static void mobileContext() {
        mobileContext("/api/qc/mold/firstPatrolSave");
    }

    private static void mobileContext(String path) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("admin", null, List.of()));
        var request = (HttpServletRequest) Proxy.newProxyInstance(MobilePatrolCheck.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "getHeader" -> "X-Mobile-Page".equalsIgnoreCase((String) args[0]) ? "MOBILE_LINE_PATROL" : null;
                    case "getServletPath", "getRequestURI" -> path;
                    case "getMethod" -> "POST";
                    case "hashCode" -> System.identityHashCode(proxy);
                    case "equals" -> proxy == args[0];
                    default -> null;
                });
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    public static void main(String[] args) {
        DataSourceRouter.use(DataSourceRouter.TEST);
        String code = "Q" + UUID.randomUUID().toString().substring(0, 8);
        try (var context = new SpringApplicationBuilder(MobilePatrolCheck.class)
                .web(WebApplicationType.NONE).run("--kingdee.push.warmup=false")) {
            var db = context.getBean(JdbcTemplate.class);
            var tx = new TransactionTemplate(context.getBean(DataSourceTransactionManager.class));
            String[] document = {null};
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)),
                            "事务绑定测试账套");
                    mobileContext("/api/px/callButton");
                    for (String action : List.of("保存","提交审批")) {
                        try {
                            context.getBean(PanelPermissionService.class).requireButton("QC_LINE_PATROL",action);
                            throw new AssertionError("手机仍允许整单" + action);
                        } catch (org.springframework.security.access.AccessDeniedException expected) {
                            check(expected.getMessage().contains("不支持"),"手机禁止整单" + action);
                        }
                    }
                    mobileContext();
                    exercise(db, context.getBean(MobilePatrolSaveService.class), context.getBean(ButtonService.class), code, document);
                });
            } finally {
                check(db.queryForObject("""
                        SELECT (SELECT COUNT(*) FROM dbo.plang WHERE pl_no=?)
                             + (SELECT COUNT(*) FROM dbo.rd_mold_proc_head WHERE 单据编号=?)
                             + (SELECT COUNT(*) FROM dbo.qc_line_patrol_head WHERE 单据编号 IN (?,?))
                             + (SELECT COUNT(*) FROM dbo.yj_form_approval WHERE panel_code='QC_LINE_PATROL' AND form_no=?)
                             + (SELECT COUNT(*) FROM dbo.qc_line_patrol_detail WHERE 编号1=? OR 单据编号=?)
                             + (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='QC_LINE_PATROL' AND doc_no=?)
                        """, Integer.class, "GD-" + code, code, document[0], code, document[0], code + "-TB", document[0], document[0]) == 0,
                        "回滚后工单、工艺、巡线头行及状态残留 0");
            }
        } finally {
            RequestContextHolder.resetRequestAttributes();
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static Request request(String code, LocalDate day, String id, String value) {
        var item = Map.of("行号", 1, "巡线时间", day + " 10:00", "巡线人员", "admin",
                "编号1", code + "-TB", "长度实测1", value, "结果判定", "合格");
        return new Request(id, Map.of("单据日期", day.toString(), "detail", Map.of("items", List.of(item))),
                Map.of("工单号", "GD-" + code, "工单行号", 1, "工艺清单单号", code));
    }

    private static void rejected(MobilePatrolSaveService service, Request request, String reason) {
        try {
            service.save(request);
            throw new AssertionError("未拒绝 " + reason);
        } catch (IllegalArgumentException | IllegalStateException expected) {
            System.out.println("[PASS] 拒绝" + reason + " / " + expected.getMessage());
        }
    }

    private static Map<String,Object> desktop(ButtonService buttons, String action, Map<String,Object> form) {
        RequestContextHolder.resetRequestAttributes();
        try { return buttons.callButton("QC_LINE_PATROL", action, form, Map.of()); }
        finally { mobileContext(); }
    }

    private static void blocked(Runnable operation, String expected) {
        try {
            operation.run();
            throw new AssertionError("未拦截 " + expected);
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains(expected),ex.getMessage());
        }
    }

    private static void exercise(JdbcTemplate db, MobilePatrolSaveService service, ButtonService buttons, String code, String[] document) {
        LocalDate day = LocalDate.now();
        while (db.queryForObject("SELECT COUNT(*) FROM dbo.qc_line_patrol_head WHERE 单据日期=?",
                Integer.class, day) != 0) day = day.minusDays(1);
        db.update("""
                INSERT INTO dbo.plang(comm,pl_no,pl_xc,pl_date,dm,mc,gg,pl_sl,scx,当前工序,st_date,cp_date,成型配方单号,asp_cancel)
                VALUES ('0',?,1,?,?,N'巡线回滚',N'成品',100,N'成型1线',N'成型',?,?,?,'N')
                """, "GD-" + code, day, code, day, day, code);
        db.update("""
                INSERT INTO dbo.rd_mold_proc_head(单据编号,产品编号,炭棒规格1,炭棒规格2,炭棒规格3,
                    最短长度mm,中间值mm,最长长度mm,asp_cancel)
                VALUES (?,?,35,10,124,123,124,125,'N')
                """, code, code + "-TB");

        var first = request(code, day, UUID.randomUUID().toString(), "123.5");
        var second = request(code, day, UUID.randomUUID().toString(), "124.5");
        var a = service.save(first);
        String no = document[0] = (String) a.get("编号");
        check(no != null && !no.isBlank() && Boolean.FALSE.equals(a.get("已存在"))
                && "1".equals(String.valueOf(a.get("行号"))), "首次建单第 1 行");
        Map<String,Object> dateOnly = day.equals(LocalDate.now()) ? Map.of() : Map.of("单据日期",day.toString());
        var opened = desktop(buttons,"保存",dateOnly);
        check(no.equals(opened.get("编号")) && Boolean.TRUE.equals(opened.get("已存在")), "电脑新增复用已有日单");
        String date=day.toString();
        blocked(() -> desktop(buttons,"保存",first.formData()),"该日期已有巡线单");
        db.update("INSERT INTO dbo.qc_line_patrol_head(单据编号,单据日期,asp_cancel) VALUES(?,NULL,'N')",code);
        blocked(() -> desktop(buttons,"保存",Map.of("编号",code,"单据日期",date)),"该日期已有巡线单");
        db.update("UPDATE dbo.qc_line_patrol_head SET 单据日期=? WHERE 单据编号=?",day,code);
        db.update("UPDATE dbo.qc_line_patrol_detail SET mobile_request_id=NULL WHERE 单据编号=?",no);
        check(Boolean.TRUE.equals(service.save(first).get("已存在")), "多张历史单时仍可命中旧表头回执");
        blocked(() -> service.save(second),"当天已有多张");
        db.update("UPDATE dbo.qc_line_patrol_detail SET mobile_request_id=CONVERT(uniqueidentifier,?) WHERE 单据编号=?",first.requestId(),no);
        db.update("UPDATE dbo.qc_line_patrol_head SET 单据日期=NULL WHERE 单据编号=?",code);
        var firstRow=db.queryForList("SELECT id,行号,编号1,长度实测1 FROM dbo.qc_line_patrol_detail WHERE 单据编号=?",no);
        var saved=desktop(buttons,"保存",Map.of("编号",no,"单据日期",date,"detail",Map.of("items",firstRow)));
        check(saved.get("巡线版本") instanceof String token && token.length()==64,"电脑保存取得巡线版本");
        var b = service.save(second);
        check(no.equals(b.get("编号")) && Boolean.FALSE.equals(b.get("已存在"))
                && "2".equals(String.valueOf(b.get("行号"))), "第二个请求追加到同一单第 2 行");
        for (var item : List.of(first, second)) {
            var replay = service.save(item);
            check(no.equals(replay.get("编号")) && Boolean.TRUE.equals(replay.get("已存在"))
                    && (item == first ? a : b).get("行号").toString().equals(String.valueOf(replay.get("行号"))),
                    "断网重试返回原单原行 " + replay.get("行号"));
        }
        rejected(service, request(code, day, first.requestId(), "123.7"), "同一请求号更改实测");
        check(Boolean.TRUE.equals(desktop(buttons,"删除",Map.of("编号",no,"仅撤空白草稿",true)).get("已保留")),
                "不保存离开时保留已有手机记录");
        blocked(() -> desktop(buttons,"提交审批",Map.of("编号",no)),"巡线单已更新");
        blocked(() -> desktop(buttons,"提交审批",saved),"巡线单已更新");
        blocked(() -> desktop(buttons,"审核",saved),"巡线单已更新");
        db.update("UPDATE dbo.qc_line_patrol_detail SET 巡线人员=N'巡线乙' WHERE 单据编号=? AND 行号=2", no);
        var latest=desktop(buttons,"保存",dateOnly);
        check("审批中".equals(desktop(buttons,"提交审批",latest).get("单据状态")),"核对两行后可提交");
        check("审批中".equals(desktop(buttons,"保存",dateOnly).get("单据状态")),"已送审单只打开不重复建单");
        check("草稿".equals(desktop(buttons,"审批驳回",Map.of("编号",no,"审批意见","回滚测试")).get("单据状态")),"驳回返回草稿");
        db.update("UPDATE dbo.qc_line_patrol_detail SET 表面状态=N'正常' WHERE 单据编号=? AND 行号=1",no);
        blocked(() -> desktop(buttons,"提交审批",latest),"巡线单已更新");
        check("审批中".equals(desktop(buttons,"提交审批",desktop(buttons,"保存",dateOnly)).get("单据状态")),"驳回修改后可重提");
        check("巡线乙".equals(db.queryForObject("SELECT 巡线人员 FROM dbo.qc_line_patrol_detail WHERE 单据编号=? AND 行号=2",
                String.class, no)), "送审、驳回和重提均保留实际巡线人员");
        for (boolean pending : new boolean[]{true, false}) {
            db.update("""
                    MERGE dbo.yj_doc_status AS t
                    USING (SELECT 'QC_LINE_PATROL' AS panel_code, ? AS doc_no) AS s
                    ON t.panel_code=s.panel_code AND t.doc_no=s.doc_no
                    WHEN MATCHED THEN UPDATE SET pending=?,archived=?
                    WHEN NOT MATCHED THEN INSERT(panel_code,doc_no,pending,archived,update_at)
                        VALUES(s.panel_code,s.doc_no,?,?,GETDATE());
                    """, no, pending ? "Y" : "N", pending ? "N" : "Y", pending ? "Y" : "N", pending ? "N" : "Y");
            rejected(service, request(code, day, UUID.randomUUID().toString(), "124"),
                    pending ? "送审后追加" : "归档后追加");
        }
        check(db.queryForObject("SELECT COUNT(*) FROM dbo.qc_line_patrol_head WHERE 单据日期=?",
                Integer.class, day) == 1, "当天仅一张巡线单");
        var rows = db.queryForList("""
                SELECT 行号,编号1,长度实测1,长度标准1 FROM dbo.qc_line_patrol_detail
                WHERE 单据编号=? ORDER BY 行号
                """, no);
        check(rows.size() == 2 && "123.5".equals(rows.get(0).get("长度实测1"))
                && "124.5".equals(rows.get(1).get("长度实测1"))
                && rows.stream().allMatch(r -> (code + "-TB").equals(r.get("编号1"))
                    && "123～125 mm（中间值 124）".equals(r.get("长度标准1"))),
                "两行保留各自实测和相同工艺范围，重试及拒绝均未多写");
    }
}
