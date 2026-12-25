import com.yinjia.mes.controller.WorkReportController;
import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.*;
import java.sql.Connection;
import java.util.*;
import javax.sql.DataSource;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import static org.mockito.Mockito.*;

/**
 * 手机及桌面报工离线回归。真实权限判断和 Spring 事务代理，JDBC、保存和过账协作者均模拟，不连接数据库。
 * JDK 25 复跑（项目根目录，PowerShell，先编译 backend 并将依赖 jar 放入 backend/target/dependency）。
 * $repo = "$HOME/.m2/repository"
 * $mock = "$repo/org/mockito/mockito-core/5.17.0/mockito-core-5.17.0.jar"
 * $cp = "backend/target/classes;backend/target/dependency/*;$mock;$repo/net/bytebuddy/byte-buddy/1.17.7/*;$repo/net/bytebuddy/byte-buddy-agent/1.17.7/*;$repo/org/objenesis/objenesis/3.3/*"
 * javac -encoding UTF-8 -parameters -cp $cp -d backend/target/test-classes tools/verify/WorkshopReportRegression.java
 * java "-javaagent:$mock" -cp "backend/target/test-classes;$cp" WorkshopReportRegression
 */
public class WorkshopReportRegression {
    private static final String PANEL = "WO_REPORT";
    private static final String MOBILE = "MOBILE_REPORT";
    private static final String ACTOR = "worker";
    private static final String NO = "BG1";
    private static final String INSERT = "INSERT dbo.wo_report_request";
    private static final String FETCH = "SELECT doc_no,payload_hash,asp_cancel FROM dbo.wo_report_request WITH (UPDLOCK,HOLDLOCK)";
    private static final String UPDATE = "UPDATE yj_doc_status SET shr=";
    private static final String TOKEN = UUID.randomUUID().toString();
    private static int checks;

    private final Map<Class<?>,Object> deps = new HashMap<>();
    private final JdbcTemplate db;
    private final WoReportService reports;
    private final ProcessTaskService tasks;
    private final PanelPermissionService rules;
    private final ButtonService target;
    private final ButtonService service;
    private final WorkReportController api;
    private final Connection connection = mock(Connection.class);
    private final Map<String,Object> receipt = new HashMap<>();
    private Map<String,Object> status = Map.of();
    private int updated = 1;
    private int inserted = 1;
    private int existing = 1;

    private static void check(boolean pass, String name) {
        if (!pass) throw new AssertionError(name);
        checks++;
    }
    private static void reject(Class<? extends RuntimeException> type, String message, Runnable action) {
        try {
            action.run();
            throw new AssertionError("应拒绝 " + type.getSimpleName() + " " + message);
        } catch (RuntimeException e) {
            if (!type.isInstance(e) || !String.valueOf(e.getMessage()).contains(message)) throw e;
            checks++;
        }
    }
    private void grant(String panel, String word) {
        doReturn(Map.of(panel, Set.of(word))).when(rules).permsOf(ACTOR);
    }
    private static Map<String,Object> form() {
        var line = new LinkedHashMap<String,Object>();
        line.put("工单号","GD1");
        line.put("工单行号",2);
        line.put("工序","组装");
        line.put("报工数量",3d);
        line.put("批次号","B1");
        line.put("生产线","L1");
        line.put("报工人","other");
        return line;
    }

    WorkshopReportRegression() throws Exception {
        var constructor = ButtonService.class.getConstructors()[0];
        for (Class<?> type : constructor.getParameterTypes()) deps.put(type, mock(type));
        var registry = (PanelRegistry)deps.get(PanelRegistry.class);
        rules = spy(new PanelPermissionService(mock(JdbcTemplate.class),registry));
        deps.put(PanelPermissionService.class, rules);
        target = spy((ButtonService) constructor.newInstance(Arrays.stream(constructor.getParameterTypes()).map(deps::get).toArray()));
        db = (JdbcTemplate)deps.get(JdbcTemplate.class);
        reports = (WoReportService)deps.get(WoReportService.class);
        tasks = (ProcessTaskService) deps.get(ProcessTaskService.class);
        var panel = mock(PanelRegistry.PanelDef.class);
        when(panel.code()).thenReturn(PANEL);
        when(panel.lineTable()).thenReturn("report_lines");
        when(panel.groupCol()).thenReturn("doc_no");
        when(registry.panel(PANEL)).thenReturn(panel);

        // 用真实事务拦截器检查 @Transactional 生效，失败必须向模拟连接发出 rollback。
        var dataSource = mock(DataSource.class);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.getAutoCommit()).thenReturn(true);
        var tx = new TransactionInterceptor();
        tx.setTransactionManager(new DataSourceTransactionManager(dataSource));
        tx.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
        var factory = new ProxyFactory(target);
        factory.setProxyTargetClass(true);
        factory.addAdvice(tx);
        service = (ButtonService) factory.getProxy();
        api = new WorkReportController(db, service, null, rules);

        doAnswer(invocation -> {
            check(TransactionSynchronizationManager.isActualTransactionActive(), "保存时未开启事务");
            return Map.of("编号", NO);
        }).when(target).callButton(eq(PANEL),eq("保存"),anyMap(),anyMap());
        when(db.queryForObject(startsWith("SELECT COUNT(*) FROM report_lines"),eq(Integer.class),eq(NO)))
                .thenAnswer(invocation -> existing);
        when(db.queryForList(startsWith("SELECT real_name FROM yj_user"),eq(String.class),eq(ACTOR))).thenReturn(List.of("操作员甲"));
        when(db.queryForList(startsWith("SELECT shr, canceled,"),eq(PANEL),eq(NO)))
                .thenAnswer(invocation -> status.isEmpty() ? List.of() : List.of(status));
        when(db.update(startsWith(UPDATE),eq(ACTOR),eq(NO))).thenAnswer(invocation -> updated);
        when(db.queryForList(startsWith(FETCH),eq(ACTOR),eq(TOKEN)))
                .thenAnswer(invocation -> receipt.isEmpty() ? List.of() : List.of(receipt));
        when(db.update(startsWith(INSERT),eq(ACTOR),anyString(),eq(NO),anyString(),eq(ACTOR),eq(ACTOR)))
                .thenAnswer(invocation -> {
                    if (TOKEN.equals(invocation.getArgument(2)) && inserted == 1) {
                        receipt.put("doc_no",NO);
                        receipt.put("payload_hash",invocation.getArgument(4));
                        receipt.put("asp_cancel","N");
                    }
                    return inserted;
                });
    }

    private void permissionsAndInput() {
        grant(MOBILE,"view");
        var withdrawal = new MobileWorkReports.Withdrawal(UUID.fromString(TOKEN), 1, NO);
        reject(AccessDeniedException.class,"报工",()->api.withdraw(withdrawal));
        reject(AccessDeniedException.class,"报工",api::mine);
        reject(AccessDeniedException.class,"报工",api::today);
        reject(AccessDeniedException.class,"报工",()->api.frameContext("001|20261224-01"));
        reject(AccessDeniedException.class,"报工",()->service.saveMobileWorkReport(form(),TOKEN));
        grant(PANEL,"add");
        reject(AccessDeniedException.class,"报工",()->service.saveMobileWorkReport(form(),TOKEN));
        grant(MOBILE,"report");
        reject(AccessDeniedException.class,"",this::desktop);
        reject(IllegalArgumentException.class,"工单号",()->api.submit(Map.of()));
        reject(IllegalArgumentException.class,"工序",()->api.submit(Map.of("woNo","GD1")));
        for (Object qty : List.of(0, -1, "NaN", "Infinity", "-Infinity", "1e500"))
            reject(IllegalArgumentException.class,"数量",()->api.submit(Map.of("woNo","GD1","工序","组装","数量",qty)));
        reject(IllegalArgumentException.class,"请求号",()->api.submit(Map.of("woNo","GD1","工序","组装","数量",3)));
        for (String id : Arrays.asList(null,"","   ","1-2-3-4-5","bad"))
            reject(IllegalArgumentException.class,"",()->service.saveMobileWorkReport(form(),id));
        verifyNoInteractions(db, reports, tasks);
        verify(target, never()).callButton(eq(PANEL),eq("保存"),anyMap(),anyMap());
    }

    private void postAndReplay() throws Exception {
        clearInvocations(connection);
        var line = form();
        var result = service.saveMobileWorkReport(line,TOKEN);
        check("已审核".equals(result.get("单据状态")) && NO.equals(result.get("编号")), "手机报工提交结果");
        check("操作员甲".equals(line.get("报工人")), "必须以登录人实名覆盖伪造的报工人");
        check(String.valueOf(receipt.get("payload_hash")).matches("[0-9a-f]{64}"), "回执缺少 SHA-256");
        var order = inOrder(db,reports,tasks,connection);
        order.verify(db).queryForList(startsWith(FETCH),eq(ACTOR),eq(TOKEN));
        order.verify(db).queryForList(startsWith("SELECT doc_no FROM yj_doc_status WITH (UPDLOCK,HOLDLOCK)"),
                eq(String.class),eq(NO));
        order.verify(reports).validateBeforeSubmit(PANEL,NO);
        order.verify(db).update(startsWith(UPDATE),eq(ACTOR),eq(NO));
        order.verify(reports).stampSubmitDate(PANEL,NO);
        order.verify(reports).post(PANEL,NO,ACTOR);
        order.verify(tasks).onReport(PANEL,NO,ACTOR);
        order.verify(db).update(startsWith(INSERT),eq(ACTOR),eq(TOKEN),eq(NO),eq(receipt.get("payload_hash")),eq(ACTOR),eq(ACTOR));
        order.verify(connection).commit();

        status = Map.of("shr",ACTOR);
        var retry = api.submit(Map.of("woNo","GD1","工单行号",2,"工序","组装","数量",3,"批次号","B1","生产线","L1",
                "报工人","其他人","requestId",TOKEN)).getData();
        check(NO.equals(retry.get("报工单号")) && "已审核".equals(retry.get("生效方式")), "同一请求应复用原单");

        for (String key : List.of("工单号","工单行号","工序","报工数量","批次号","生产线")) {
            var conflict = form();
            conflict.put(key, "不同值");
            reject(IllegalStateException.class,"回执不一致",()->service.saveMobileWorkReport(conflict,TOKEN));
        }
        receipt.put("asp_cancel","Y");
        reject(IllegalStateException.class,"回执不一致",()->service.saveMobileWorkReport(form(),TOKEN));
        receipt.put("asp_cancel","N");
        status = Map.of("canceled","Y");
        reject(IllegalStateException.class,"原报工单",()->service.saveMobileWorkReport(form(),TOKEN));
        status = Map.of();
        reject(IllegalStateException.class,"原报工单",()->service.saveMobileWorkReport(form(),TOKEN));
        existing = 0;
        reject(IllegalArgumentException.class,"表单数据不存在",()->service.saveMobileWorkReport(form(),TOKEN));
        existing = 1;
        grant(MOBILE,"view");
        reject(AccessDeniedException.class,"报工",()->service.saveMobileWorkReport(form(),TOKEN));
        verify(target,times(1)).callButton(eq(PANEL),eq("保存"),anyMap(),anyMap());
        verify(db,times(1)).update(startsWith(INSERT),any(Object[].class));
        verify(reports,times(1)).post(PANEL,NO,ACTOR);
        verify(tasks,times(1)).onReport(PANEL,NO,ACTOR);
    }

    private void frameBinding() {
        grant(MOBILE,"report");
        String qr = "001|20261224-01";
        var body = new HashMap<String,Object>(Map.of("woNo","GD1","工单行号",2,"工序","组装",
                "数量",3,"批次号","B1","碳棒批次","伪造值","requestId",TOKEN));
        for (String invalid : List.of("", "001|20261224-01|3", "001|20261224-02")) {
            body.put("frameQr",invalid);
            reject(IllegalArgumentException.class,"灌料框标",()->api.submit(body));
        }
        var row = Map.<String,Object>of("工单号","GD1","工单行号",2,"产品编码","001","现产品","001",
                "批次号","20261224-01","配料批次号","A","行ID",22L);
        when(db.queryForList(contains("FROM dbo.wo_carb_batch"),eq("20261224-01"),eq(qr)))
                .thenReturn(List.of(row));
        // 仅有手机报工权限的现场账号可扫框标。上下文必须命中框标行，不能回退到工单第一行。
        var reader = spy(api);
        var ctx = new HashMap<String,Object>();
        ctx.put("工单",Map.of("id",22L,"物料编码","001","工单号","GD1","工单行号",2));
        doReturn(ApiResult.ok(ctx)).when(reader).context("GD1",2);
        var data = reader.frameContext(qr).getData();
        check(qr.equals(data.get("框标码")) && "20261224-01".equals(data.get("碳棒批次"))
                && "A".equals(data.get("配料批次号")), "框标工单行与批次");
        ctx.put("工单",Map.of("id",21L,"物料编码","001","工单号","GD1","工单行号",1));
        reject(IllegalArgumentException.class,"工单行已变更",()->reader.frameContext(qr));
        body.put("frameQr",qr);
        body.put("工单行号",1);
        reject(IllegalArgumentException.class,"工单行不符",()->api.submit(body));
        body.put("工单行号",2);
        body.put("woNo","GD2");
        reject(IllegalArgumentException.class,"工单行不符",()->api.submit(body));
        verify(target,never()).callButton(eq(PANEL),eq("保存"),anyMap(),anyMap());

        body.put("woNo","GD1");
        String write = "UPDATE dbo.scjl SET 碳棒批次=";
        when(db.update(startsWith(write),eq("20261224-01"),eq(NO),eq("GD1"),eq(2),eq("001"))).thenReturn(1);
        check(NO.equals(api.submit(body).getData().get("报工单号")), "框标报工");
        status = Map.of("shr",ACTOR);
        check(NO.equals(api.submit(body).getData().get("报工单号")), "同码重试返回原单");
        body.put("frameQr","001|20261224-02");
        reject(IllegalStateException.class,"回执不一致",()->api.submit(body));
        body.remove("frameQr");
        reject(IllegalStateException.class,"回执不一致",()->api.submit(body));
        verify(db,times(1)).update(startsWith(write),any(Object[].class));
        verify(target,times(1)).callButton(eq(PANEL),eq("保存"),anyMap(),anyMap());
    }

    // 同一 requestId 在不同账号下互不影响，已有另一张有效回执时只能返回登录人自己的单。
    private void accountIsolation() {
        String second = "worker2";
        String secondNo = "BG2";
        doReturn(Map.of(MOBILE,Set.of("report"))).when(rules).permsOf(second);
        when(db.queryForList(startsWith(FETCH),eq(second),eq(TOKEN)))
                .thenReturn(List.of(Map.of("doc_no",secondNo, "payload_hash",receipt.get("payload_hash"), "asp_cancel","N")));
        when(db.queryForObject(startsWith("SELECT COUNT(*) FROM report_lines"),eq(Integer.class),eq(secondNo))).thenReturn(1);
        when(db.queryForList(startsWith("SELECT shr, canceled,"),eq(PANEL),eq(secondNo)))
                .thenReturn(List.of(Map.of("shr",second)));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(second,null));
        try {
            var data = service.saveMobileWorkReport(form(),TOKEN);
            check(secondNo.equals(data.get("编号")), "相同请求号跨账号串单");
            verify(db).queryForList(startsWith(FETCH),eq(second),eq(TOKEN));
            verify(reports,never()).post(eq(PANEL),eq(secondNo),anyString());
        } finally {
            SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(ACTOR,null));
        }
    }

    private void desktop() {
        service.callButton(PANEL,"提交审批",Map.of("编号",NO),Map.of());
    }

    private void desktopAndFailures() throws Exception {
        grant(PANEL,"add");
        desktop();
        status = Map.of("shr", ACTOR);
        reject(IllegalStateException.class,"仅草稿",this::desktop);
        verify(reports,times(2)).post(PANEL,NO,ACTOR);
        verify(tasks,times(2)).onReport(PANEL,NO,ACTOR);

        grant(MOBILE,"report");
        status = Map.of();
        clearInvocations(connection,db,reports,tasks);
        doThrow(new IllegalStateException("超量")).when(reports).validateBeforeSubmit(PANEL,NO);
        reject(IllegalStateException.class,"超量",()->service.saveMobileWorkReport(form(),UUID.randomUUID().toString()));
        verify(connection).rollback();
        verify(connection,never()).commit();
        verify(db,never()).update(startsWith(UPDATE),any(Object[].class));
        verify(reports,never()).post(anyString(),anyString(),anyString());
        verifyNoInteractions(tasks);

        doNothing().when(reports).validateBeforeSubmit(PANEL,NO);
        updated = 0;
        reject(IllegalStateException.class,"状态已变化",()->service.saveMobileWorkReport(form(),UUID.randomUUID().toString()));
        verify(connection,times(2)).rollback();
        verify(reports,never()).post(anyString(),anyString(),anyString());
        verify(db,never()).update(startsWith(INSERT),any(Object[].class));

        updated = 1;
        inserted = 0;
        reject(IllegalStateException.class,"回执保存失败",()->service.saveMobileWorkReport(form(),UUID.randomUUID().toString()));
        verify(reports).post(PANEL,NO,ACTOR);
        verify(connection,times(3)).rollback();
        verify(connection,never()).commit();
    }

    public static void main(String[] args) throws Exception {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(ACTOR,null));
        try {
            var fixture = new WorkshopReportRegression();
            fixture.permissionsAndInput();
            fixture.postAndReplay();
            fixture.accountIsolation();
            fixture.desktopAndFailures();
            new WorkshopReportRegression().frameBinding();
            System.out.println("[PASS] WorkshopReportRegression " + checks + " checks + Mockito verification");
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
