package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.MoldInspectionController;
import com.yinjia.mes.controller.QcFirstInspController;
import com.yinjia.mes.controller.PxController;
import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Proxy;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 使用 JDK 25、backend/target/classes 和运行时依赖编译到临时目录后运行本类。
 * 默认只跑纯函数。传 --rollback-test-db 才连本机测试库，独立工单和单据在一个外层事务内回滚。
 */
@Configuration
@EnableTransactionManagement(proxyTargetClass = true)
@ComponentScan(basePackages = {"com.yinjia.mes.service", "com.yinjia.mes.panel"}, lazyInit = true)
@Import({MoldInspectionController.class, QcFirstInspController.class, PxController.class})
public class MoldInspectionRollbackTest {
    @Bean DataSource dataSource() {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var props = yaml.getObject();
        String key = "yinjia.test-datasource.";
        String url = props.getProperty(key + "url");
        if (!url.startsWith("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"))
            throw new IllegalStateException("只允许本机测试库");
        return new DriverManagerDataSource(url, props.getProperty(key + "username"), props.getProperty(key + "password"));
    }
    @Bean JdbcTemplate jdbc(DataSource source) { return new JdbcTemplate(source); }
    @Bean DataSourceTransactionManager txManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean ObjectMapper json() { return new ObjectMapper(); }
    @Bean PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(); }

    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        System.out.println("PASS " + message);
    }

    static void blocked(Class<? extends RuntimeException> type, Runnable call, String message) {
        try { call.run(); throw new AssertionError(message); }
        catch (RuntimeException ex) {
            if (!type.isInstance(ex)) throw ex;
            check(true, message);
        }
    }

    static void formatting() {
        var fields = new LinkedHashMap<String, Object>(Map.of(
                "单据编号", "M001", "外径mm", "34.5", "外径公差", "±0.5", "内径mm", "9.5", "内径公差", "0.5",
                "炭棒规格1", "35±0.5", "炭棒规格2", "内：10", "炭棒规格3", "121mm", "产品名称", "不可回填"));
        fields.putAll(Map.of("最短长度mm", "121", "中间值mm", "123", "最长长度mm", "125",
                "最低重量g", 66, "中间值g", 67, "最高重量g", 69, "理论灌料中间值g", 1000,
                "长度要求", "旧文本", "重量要求", "旧文本"));
        fields.putAll(Map.of("测试间距mm", "/", "压头下降速度", "／", "强度要求kgf", "/kgf",
                "跌落高度cm", "50", "跌落次数", "3", "跌落要求", "成型强度：高度50cm，垂直跌落3次，炭棒无断裂"));
        var mold = new MoldStandards(fields);
        check("35×10×121".equals(mold.model()) && "P-TB".equals(MoldStandards.rodCode("P-tb-TB")), "型号与后缀");
        check("34.5±0.5".equals(mold.diameter("外径")) && "9.5±0.5".equals(mold.diameter("内径")), "公差简写");
        check("121～125 mm（中间值 123）".equals(mold.length())
                && "66～69 g（中间值 67）".equals(mold.weight()), "优先脱模值，不取灌料重量");
        check(mold.compression().isEmpty() && "高度50cm，垂直跌落3次，炭棒无断裂".equals(mold.drop()),
                "无要求不拼单位，跌落不重复");
        fields.putAll(Map.of("外径公差", "+0.8/-0.2", "跌落要求", "无断裂", "强度要求kgf", "≥50kgf", "测试间距mm", "平板"));
        check("34.5+0.8/-0.2".equals(mold.diameter("外径")) && "高度50cm，跌落3次，无断裂".equals(mold.drop())
                && "测试间距 平板，强度要求 ≥50kgf".equals(mold.compression()), "不对称偏差、分项与已有单位");
        fields.put("压降标准kpa", "测试流速5.5L/min，压降≤80kpa");
        check("测试流速5.5L/min，压降≤80kPa".equals(mold.pressure()), "压降整段要求不重复加单位");
        fields.put("压降标准kpa", 80);
        check("80kPa".equals(mold.pressure()), "纯数值压降补单位");
        fields.put("压降标准kpa", "/kPa");
        check(mold.pressure().isEmpty(), "无压降要求时忽略占位符和单位");
        var legacy = new MoldStandards(Map.of("单据编号", "M002", "重量要求", "75g", "最短长度mm", "99"));
        check(legacy.model().isEmpty() && "75g".equals(legacy.weight()) && "≥99 mm".equals(legacy.length()), "缺项和历史文本");
        var grouped = Map.of("P", List.of(mold, legacy));
        check(MoldInspectionSource.choose(grouped, "P-tb", "").selected().number().isEmpty()
                && MoldInspectionSource.choose(grouped, "P", "M002").selected().equals(legacy)
                && MoldInspectionSource.choose(grouped, "P", "失效").selected().number().isEmpty(), "多草稿须选择，指定来源不漂移");
        fields.put("采用顺序", 2);
        check(MoldInspectionSource.choose(grouped, "P-TB", "").selected().equals(mold), "未指定来源时优先归档版");
        var matrix = QcFirstInspReportSupport.matrix(List.of(), Map.of("产品编码", "P-tb", "产品名称", "甲"));
        check(matrix.headPairs().getFirst().value().equals("P-TB") && matrix.headPairs().get(1).value().isEmpty(),
                "报表不重复加后缀、不回退成品名称");
    }

    public static void main(String[] args) {
        formatting();
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        String code = "Q" + UUID.randomUUID().toString().replace("-", "").substring(0, 9);
        String requestId = UUID.randomUUID().toString();
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var jdbc = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            var counts = """
                    SELECT (SELECT COUNT(*) FROM plang) wo, (SELECT COUNT(*) FROM rd_mold_proc_head) mold,
                           (SELECT COUNT(*) FROM wo_process_line) ops, (SELECT COUNT(*) FROM wo_day_plan) plans,
                           (SELECT COUNT(*) FROM scjl) reports,
                           (SELECT COUNT(*) FROM qc_first_insp_head) firstHead, (SELECT COUNT(*) FROM qc_first_insp_detail) firstRows,
                           (SELECT COUNT(*) FROM qc_line_patrol_head) patrolHead, (SELECT COUNT(*) FROM qc_line_patrol_detail) patrolRows,
                           (SELECT COUNT(*) FROM yj_doc_status) statuses, (SELECT COUNT(*) FROM yj_form_approval) approvals,
                           (SELECT COUNT(*) FROM yj_message) messages, (SELECT COUNT(*) FROM yj_usage_log) usageRows,
                           (SELECT COUNT(*) FROM s_allno) numbers, (SELECT COUNT(*) FROM form_flow_link) links
                    """;
            var before = jdbc.queryForMap(counts);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exercise(jdbc, code, requestId, ctx.getBean(MoldInspectionController.class),
                            ctx.getBean(QcFirstInspController.class), ctx.getBean(FirstInspectionService.class),
                            ctx.getBean(WorkOrderInspDraftService.class), ctx.getBean(ButtonService.class),
                            ctx.getBean(PxController.class));
                });
            } finally {
                check(before.equals(jdbc.queryForMap(counts)), "15 表计数与测试前一致");
                check(0 == jdbc.queryForObject("""
                        SELECT (SELECT COUNT(*) FROM dbo.plang WHERE dm=?)
                             + (SELECT COUNT(*) FROM dbo.rd_mold_proc_head WHERE 单据编号=?)
                             + (SELECT COUNT(*) FROM dbo.qc_first_insp_head WHERE 产品编码=?)
                             + (SELECT COUNT(*) FROM dbo.qc_line_patrol_head WHERE mobile_request_id=CONVERT(uniqueidentifier,?))
                        """, Integer.class, code, code, code, requestId), "本次测试工单、工艺、首件、巡线回执残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    static void actor(String name) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(name, null, List.of()));
    }

    static void exercise(JdbcTemplate db, String code, String id, MoldInspectionController api,
                         QcFirstInspController firstApi, FirstInspectionService first, WorkOrderInspDraftService drafts,
                         ButtonService buttons, PxController px) {
        LocalDate date = LocalDate.now();
        String wo = "GD-" + code;
        for (int i = 1; i <= 3; i++) {
            db.update("""
                    INSERT INTO dbo.plang(comm,pl_no,pl_xc,pl_date,dm,mc,gg,pl_sl,scx,当前工序,st_date,cp_date,成型配方单号,asp_cancel)
                    VALUES ('0',?,?,?,?,N'质检回滚',N'成品型号禁止回填',100,N'成型1线',N'成型',?,?,?,'N')
                    """, wo, i, date.minusDays(2), code, i == 3 ? date.plusDays(1) : date.minusDays(1),
                    i == 2 ? date.minusDays(1) : date.plusDays(2), code);
        }
        db.update("""
                INSERT INTO dbo.rd_mold_proc_head(单据编号,产品编号,表单管理人,密级,使用范围,
                      炭棒规格1,炭棒规格2,炭棒规格3,最短长度mm,中间值mm,最长长度mm,最低重量g,中间值g,最高重量g,
                      外径mm,外径公差,内径mm,内径公差,asp_cancel)
                VALUES (?,?,N'示例管理人',N'保密',N'银嘉内部',35,10,121,123,124,125,77,78,79,34.5,N'±0.5',9.5,0.5,'N')
                """, code, code + "-tb");
        db.update("INSERT INTO dbo.rd_mold_proc_head(单据编号,产品编号,重量要求,asp_cancel) VALUES(?,?,N'不应切换','N')",
                code + "-V2", code);
        var pulled = firstApi.fromMoldProc(code, code).getData();
        check(code.equals(pulled.get("moldProcNo")) && ((List<?>) pulled.get("rows")).size() == 81
                && !pulled.get("rows").toString().contains("浊度"),
                "取指定版本的 9 列和 8 组样品，不再铺浊度");
        var unbound = firstApi.fromMoldProc(code, null).getData();
        check(unbound.get("moldProcNo") == null && ((List<?>) unbound.get("可选工艺")).size() == 2,
                "存在多草稿时不按最新 ID 套错");
        var patrol = api.woLines("QC_LINE_PATROL", code + "-TB", date, "", "", 1, 20).getData();
        check(Integer.valueOf(2).equals(patrol.get("totalSize")), "按炭棒编码查当天在产，含前日续做和逾期成型，排除未来行");
        check(Integer.valueOf(0).equals(api.woLines("QC_LINE_PATROL", code, date.minusDays(2), "", "", 1, 20)
                .getData().get("totalSize")), "巡线按生产日期筛选，排除仅当日建单的后续计划");
        check(Integer.valueOf(0).equals(api.woLines("QC_LINE_PATROL", code, date, "测试车间" + code, "", 1, 20)
                .getData().get("totalSize")), "巡线车间过滤");
        var option = (Map<?, ?>) ((List<?>) patrol.get("list")).getFirst();
        check("35×10×121".equals(option.get("型号1")) && "77～79 g（中间值 78）".equals(option.get("重量标准1"))
                && "9.5±0.5".equals(option.get("内径标准1")), "巡线按工单锁定版本带入标准");
        Long rowId = db.queryForObject("SELECT id FROM dbo.plang WHERE pl_no=? AND pl_xc=1", Long.class, wo);
        drafts.prepare(rowId);
        var auto = db.queryForMap("SELECT * FROM dbo.qc_first_insp_head WHERE 工单号=? AND 工单行号=1", wo);
        check("示例管理人".equals(auto.get("表单管理人")) && "35×10×121".equals(auto.get("规格型号"))
                && "保密".equals(auto.get("密级")) && "银嘉内部".equals(auto.get("使用范围"))
                && code.equals(auto.get("产品编码")), "自动首件保留关联编码，按工艺带入表头");
        var result = first.fromLine(wo, 2, code, "");
        String no = (String) result.get("编号");
        check(no.equals(first.fromLine(wo, 2, code, null).get("编号")), "旧客户端仍打开当天已有首件");
        var std = db.queryForObject("SELECT 标准 FROM dbo.qc_first_insp_detail WHERE 单据编号=? AND 行类型=N'标准' AND 检验列='weight'",
                String.class, no);
        check(std.equals(option.get("重量标准1")), "手工首件与巡线脱模重量一致");
        check(Integer.valueOf(3).equals(firstApi.woLines(code, 1, 20).getData().get("totalSize")), "桌面保留当天已开首件的工单行");
        var phone = api.woLines("QC_FIRST_INSP", code, null, "", "", 1, 20).getData();
        var lines = (List<?>) phone.get("list");
        check(lines.size() == 3 && no.equals(((Map<?, ?>) lines.get(1)).get("已有单号"))
                && auto.get("单据编号").equals(((Map<?, ?>) lines.getFirst()).get("历史单号")), "手机可打开今天和历史记录");
        String second = (String) first.fromLine(wo, 2, code, no).get("编号");
        check(!no.equals(second) && !second.isBlank(), "同一天同一工单行可以另开独立首件");
        blocked(IllegalStateException.class, () -> first.fromLine(wo, 2, code, no), "重复另开请求不产生第三张首件");
        check(second.equals(first.fromLine(wo, 2, code, null).get("编号"))
                && db.queryForObject("SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=? AND 工单行号=2 AND 单据编号 IN (?,?)",
                Integer.class, wo, no, second) == 2, "两张首件均保留，选择器指向最新单号");
        var form = new LinkedHashMap<String, Object>();
        form.put("单据日期", date.toString());
        form.put("detail", Map.of("items", List.of(Map.of("编号1", option.get("编号1"), "长度实测1", "124", "两液密度", "0.58"))));
        var source = Map.<String, Object>of("工单号", wo, "工单行号", 1, "工艺清单单号", code);
        var request = new MobilePatrolSaveService.Request(id, form, source);
        // 只允许送审本次新建的单。锁定空日，不能把测试库中原有的日单送审。
        check(PatrolDay.lockDay(db, date).isEmpty(), "巡线测试日没有已有单据");
        Map<String, Object> saved;
        try {
            mobileRequest("/api/qc/mold/firstPatrolSave");
            saved = api.firstPatrolSave(request).getData();
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
        String patrolNo = (String) saved.get("编号");
        var retry = api.firstPatrolSave(request).getData();
        check(Boolean.TRUE.equals(retry.get("已存在")) && patrolNo.equals(retry.get("编号")), "手机巡线断网重试取回原单");
        var stored = db.queryForMap("""
                SELECT i.id,h.asp_user1,h.mobile_payload_hash,i.长度实测1,i.两液密度,i.重量标准1
                FROM qc_line_patrol_head h JOIN qc_line_patrol_detail i ON i.单据编号=h.单据编号
                WHERE h.mobile_request_id=CONVERT(uniqueidentifier,?)
                """, id);
        check("admin".equals(stored.get("asp_user1")) && stored.get("mobile_payload_hash").toString().length()==64
                && "124".equals(stored.get("长度实测1")) && "0.58".equals(stored.get("两液密度"))
                && std.equals(stored.get("重量标准1")), "巡线首存账号、回执、实测和标准落库");
        String reviewed = patrolVersion(px, patrolNo);
        var update = new LinkedHashMap<>(form);
        update.put("编号", patrolNo);
        update.put("detail", Map.of("items", List.of(Map.of("id",stored.get("id"), "编号1", option.get("编号1"), "长度实测1", "124.2"))));
        buttons.callButton("QC_LINE_PATROL", "保存", update, Map.of());
        check(patrolNo.equals(api.firstPatrolSave(request).getData().get("编号"))
                && "124.2".equals(db.queryForObject("SELECT 长度实测1 FROM dbo.qc_line_patrol_detail"
                + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", String.class, patrolNo)), "后续面板编辑后重试不覆盖新值");
        submitPatrol(db, px, patrolNo, reviewed, code);
        patrolWorkshops(db, api, code, date, form);
        var altered = new LinkedHashMap<>(form);
        altered.put("单据日期", date.minusDays(1).toString());
        blocked(IllegalStateException.class, () -> api.firstPatrolSave(new MobilePatrolSaveService.Request(id, altered, source)),
                "同请求改内容拒绝");
        blocked(IllegalArgumentException.class, () -> api.firstPatrolSave(new MobilePatrolSaveService.Request(
                UUID.randomUUID().toString(), form, Map.of("工单号", wo, "工单行号", 3, "工艺清单单号", code))),
                "不能绕过当天候选范围");
        blocked(IllegalArgumentException.class, () -> api.firstPatrolSave(new MobilePatrolSaveService.Request(
                UUID.randomUUID().toString(), form, Map.of("工单号", wo, "工单行号", 1, "工艺清单单号", code+"-V2"))),
                "不能绕过工单绑定工艺版本");
        db.update("UPDATE dbo.qc_line_patrol_head SET asp_cancel='Y' WHERE 单据编号=? AND mobile_request_id=CONVERT(uniqueidentifier,?)",
                patrolNo, id);
        blocked(IllegalStateException.class, () -> api.firstPatrolSave(request), "已作废巡线不重复建单");
        actor(code);
        blocked(AccessDeniedException.class, () -> api.firstPatrolSave(request), "无权限账号不能取回他人回执");
        blocked(AccessDeniedException.class, () -> api.woLines("QC_FIRST_INSP", code, null, "", "", 1, 20),
                "无权限账号不能查看首件候选");
        blocked(AccessDeniedException.class, () -> first.fromLine(wo, 2, code, null), "无权限账号不能通过建单接口取回已有首件");
        blocked(AccessDeniedException.class, () -> firstApi.fromMoldProc(code, code), "无权限账号不能直接取工艺标准");
        actor("admin");
    }

    // 使用真实的控制器和权限服务，仅模拟手机请求上下文。全程复用外层回滚事务。
    static HttpServletRequest mobileRequest(String path) {
        var request = (HttpServletRequest) Proxy.newProxyInstance(MoldInspectionRollbackTest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "getHeader" -> "X-Mobile-Page".equalsIgnoreCase((String) args[0]) ? "MOBILE_LINE_PATROL" : null;
                    case "getServletPath", "getRequestURI" -> path;
                    case "getMethod" -> path.endsWith("getFormDescriptor") ? "GET" : "POST";
                    case "getRemoteAddr" -> "127.0.0.1";
                    case "hashCode" -> System.identityHashCode(proxy);
                    case "equals" -> proxy == args[0];
                    default -> null;
                });
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        return request;
    }

    static String patrolVersion(PxController px, String no) {
        try {
            mobileRequest("/api/px/getFormDescriptor");
            var doc = px.getFormDescriptor("QC_LINE_PATROL", no).getData();
            var head = (Map<?, ?>) doc.get("data");
            String version = (String) head.get("巡线版本");
            check(no.equals(head.get("单据编号")) && "草稿".equals(head.get("单据状态"))
                    && version != null && version.length() == 64, "手机读取巡线草稿及其版本");
            return version;
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
    }

    static void submitPatrol(JdbcTemplate db, PxController px, String no, String reviewed, String deniedUser) {
        String current = patrolVersion(px, no);
        check(!current.equals(reviewed), "电脑修改后巡线版本更新");
        var request = mobileRequest("/api/px/callButton");
        try {
            var form = new LinkedHashMap<String, Object>(Map.of("编号", no, "巡线版本", current));
            var body = Map.<String, Object>of("panelCode", "QC_LINE_PATROL", "buttonName", "提交审批", "formData", form);
            actor(deniedUser);
            blocked(AccessDeniedException.class, () -> px.callButton(body, request), "手机无权限账号不能送审");
            actor("admin");
            form.put("巡线版本", reviewed);
            blocked(IllegalStateException.class, () -> px.callButton(body, request), "手机不能用已过期版本送审");
            form.put("巡线版本", current);
            var result = px.callButton(body, request).getData();
            check("审批中".equals(result.get("单据状态")) && db.queryForObject("""
                    SELECT COUNT(*) FROM yj_doc_status
                    WHERE panel_code='QC_LINE_PATROL' AND doc_no=? AND pending='Y' AND pending_by='admin'
                    """, Integer.class, no) == 1, "手机首存账号用核对后的版本送审，原单进入审批中");
            blocked(IllegalStateException.class, () -> px.callButton(body, request), "重复提交不再次送审");
            check(db.queryForObject("""
                    SELECT COUNT(*) FROM yj_form_approval
                    WHERE panel_code='QC_LINE_PATROL' AND form_no=? AND action='SUBMIT' AND result='PENDING'
                    """, Integer.class, no) == 1 && db.queryForObject("""
                    SELECT COUNT(*) FROM qc_line_patrol_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                    """, Integer.class, no) == 1, "同一巡线单仅一条送审留痕，实测行未重复追加");
        } finally {
            actor("admin");
            RequestContextHolder.resetRequestAttributes();
        }
    }

    static void patrolWorkshops(JdbcTemplate db, MoldInspectionController api, String code, LocalDate day,
                                Map<String, Object> form) {
        String wo = "GD-" + code + "-P";
        var line = db.queryForMap("""
                SELECT MIN(CASE WHEN 生产车间=N'组装' THEN 生产线 END) AS 组装,
                       MIN(CASE WHEN 生产车间=N'成型' THEN 生产线 END) AS 成型,
                       MIN(CASE WHEN 生产车间=N'切炭' THEN 生产线 END) AS 切炭
                FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y'
                """);
        check(!line.containsValue(null), "测试库具备组装、成型、切炭生产线");
        for (int i = 1; i <= 9; i++) {
            Object assigned = switch (i) {
                case 4 -> line.get("成型");
                case 5 -> code;
                case 9 -> line.get("切炭");
                default -> line.get("组装");
            };
            String current = switch (i) {
                case 2, 6, 7, 8 -> "组装";
                case 3 -> "成型";
                default -> "";
            };
            db.update("""
                    INSERT INTO dbo.plang(comm,pl_no,pl_xc,pl_date,dm,mc,批次号,pl_sl,scx,当前工序,st_date,cp_date,成型配方单号,asp_cancel)
                    VALUES ('0',?,?,?,?,N'巡线车间验证',?,100,?,?,?,?,?,'N')
                    """, wo, i, day, code, String.valueOf(i), assigned, current, day, day, code);
        }
        // 同一天成型后已转组装的多工序单，巡线必须取成型安排或成型报工当时的线。
        db.update("""
                INSERT INTO dbo.wo_day_plan(工单行id,工单号,工序,计划日期,计划数量,生产线,asp_cancel)
                SELECT id,pl_no,N'成型',?,100,?,'N' FROM dbo.plang WHERE pl_no=? AND pl_xc=6
                """, day, line.get("成型"), wo);
        db.update("""
                INSERT INTO dbo.scjl(comm,sc_no,gldh,批次号,gxdm,sc_date,scx,wgzt,asp_cancel)
                VALUES ('0',?,?,N'7',N'成型',?,?,'Y','N')
                """, code, wo, day, line.get("成型"));
        db.update("""
                INSERT INTO dbo.wo_process_line(工单行id,工单号,工序,计划开工日期,计划完工日期,计划生产线,asp_cancel)
                SELECT id,pl_no,N'成型',?,?,?,'N' FROM dbo.plang WHERE pl_no=? AND pl_xc=8
                """, day, day, line.get("成型"), wo);
        var data = api.woLines("QC_LINE_PATROL", wo, day, "", "", 1, 20).getData();
        var rows = ((List<?>) data.get("list")).stream().map(Map.class::cast).toList();
        check(Integer.valueOf(4).equals(data.get("totalSize")) && rows.stream()
                .map(r -> r.get("工单行号").toString()).toList().equals(List.of("4", "6", "7", "8")),
                "巡线排除组装、切炭、无依据的空工序和错配产线，保留成型线、手排、报工和工序计划");
        check(rows.stream().allMatch(r -> "成型".equals(r.get("生产车间")) && line.get("成型").equals(r.get("生产线"))),
                "转组装后仍按成型工序的生产线显示");
        check(Integer.valueOf(9).equals(api.woLines("QC_FIRST_INSP", wo, day, "", "", 1, 20).getData().get("totalSize")),
                "首件候选不套用巡线的车间过滤");
        blocked(IllegalArgumentException.class, () -> api.firstPatrolSave(new MobilePatrolSaveService.Request(
                UUID.randomUUID().toString(), form, Map.of("工单号", wo, "工单行号", 1, "工艺清单单号", code))),
                "手机不能绕过候选范围向空工序的组装线追加巡线记录");
    }
}
