package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 同编译，显式传 --rollback-test-db。只读已有授权，发送端使用空实现。 */
public class SampleApprovalRollbackTest {
    private static final String PANEL = "RD_SAMPLE_EXT";
    private static final String ND = "RD_SAMPLE_ND";
    @org.springframework.transaction.annotation.EnableTransactionManagement(proxyTargetClass = true)
    static class ClassProxies {}

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("仅允许 --rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        try (var ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(ClassProxies.class, MoldInspectionRollbackTest.class);
            ctx.registerBean(BCryptPasswordEncoder.class, () -> new BCryptPasswordEncoder());
            ctx.registerBean("silentSampleMessages", MessageService.class, () ->
                    new MessageService(ctx.getBean(JdbcTemplate.class), ctx.getBean(PanelRegistry.class)) {
                        @Override public int send(List<String> receivers, String code, String panel, String no,
                                                  Map<String,Object> params, String actor) { return 0; }
                    }, bean -> bean.setPrimary(true));
            ctx.refresh();
            check(ctx.getBean(MessageService.class) == ctx.getBean("silentSampleMessages"), "禁用消息发送");
            verify(ctx, false);
            verify(ctx, true);
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private record StockDoc(String panel, String no, String sample) {}

    // 直审与提交审批分别建单并整笔回滚，避免两条路径共用已审核的单据和库存。
    private static void verify(AnnotationConfigApplicationContext ctx, boolean submit) {
        var db = ctx.getBean(JdbcTemplate.class);
        var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
        var issued = new LinkedHashMap<String, String>();
        var stock = new ArrayList<StockDoc>();
        try {
            tx.executeWithoutResult(status -> {
                status.setRollbackOnly();
                check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅本机测试账套");
                stock.addAll(exercise(ctx, db, issued));
                stock.addAll(nonDev(ctx, db, issued, false));
                stock.addAll(nonDev(ctx, db, issued, true));
                stock.forEach(doc -> prepare(ctx, doc, submit));
                stock.forEach(doc -> audit(ctx, db, doc, submit));
            });
        } finally {
            issued.forEach((no, panel) -> check(remaining(db, panel, no) == 0,
                    "回滚 " + no + " 后样品、审批、号池、消息、商品、出入库、关联、流水及库存残留 0"));
            stock.forEach(doc -> check(db.queryForObject("""
                    SELECT (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)
                         + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?)
                         + (SELECT COUNT(*) FROM s_allno WHERE dh=?)
                         + (SELECT COUNT(*) FROM yj_message WHERE 面板编码=? AND 单据编号=?)
                    """, Integer.class, doc.panel(), doc.no(), doc.panel(), doc.no(), doc.no(), doc.panel(), doc.no()) == 0,
                    "回滚 " + doc.no() + " 后单据状态、审批留痕、号池及消息残留 0"));
        }
    }

    private static int remaining(JdbcTemplate db, String panel, String no) {
        String table = ND.equals(panel) ? "rd_sample_nondev" : "rd_sample_ext";
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM %s_head WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM %s_detail WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=? AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?)
                     + (SELECT COUNT(*) FROM s_allno WHERE dh=?)
                     + (SELECT COUNT(*) FROM yj_message WHERE 面板编码=? AND 单据编号=?)
                     + (SELECT COUNT(*) FROM bd_finish_in WHERE 匹配来源单号=?)
                     + (SELECT COUNT(*) FROM bl_finish_in WHERE 产品编码=?)
                     + (SELECT COUNT(*) FROM bd_sale_out WHERE 匹配来源单号=?)
                     + (SELECT COUNT(*) FROM bl_sale_out WHERE 存货编码=?)
                     + (SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code=? AND source_form_no=?)
                     + (SELECT COUNT(*) FROM inh WHERE 物料编码=?)
                     + (SELECT COUNT(*) FROM outh WHERE 物料编码=?)
                     + (SELECT COUNT(*) FROM kucun WHERE wzdm=?)
                """.formatted(table, table), Integer.class, no, no, panel, no, panel, no, no, panel, no,
                no, no, no, no, panel, no, no, no, no) + products(db, no);
    }

    private static int products(JdbcTemplate db, String no) {
        return db.queryForObject("SELECT COUNT(*) FROM bs_inv WHERE 存货编码=? OR 存货编码 LIKE ?",
                Integer.class, no, no + "-%");
    }

    private record User(String account, String name) {
        String signature() { return name + "/" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy.M.d")); }
    }

    private static User user(JdbcTemplate db, boolean approve) {
        var candidates = db.query("""
                SELECT u.username,u.real_name FROM yj_user u LEFT JOIN yj_role_panel r
                    ON r.role_id=u.role_id AND r.panel_code=?
                CROSS APPLY (SELECT CONCAT(',',REPLACE(r.perms,' ',''),',') AS words) p
                WHERE ISNULL(u.enabled,'1')='1' AND NULLIF(LTRIM(RTRIM(u.real_name)),'') IS NOT NULL AND
                """ + (approve ? """
                    (u.is_admin='Y' OR (r.can_approve='Y' AND p.words LIKE '%,audit,%'
                      AND p.words LIKE '%,view,%' AND p.words LIKE '%,view_all,%'))
                    ORDER BY CASE WHEN u.real_name=N'刘磊' THEN 0 WHEN u.is_admin='Y' THEN 2 ELSE 1 END,u.username
                    """ : """
                    ISNULL(u.is_admin,'N')<>'Y' AND ISNULL(r.can_approve,'N')<>'Y' AND p.words LIKE '%,view,%'
                    AND (p.words LIKE '%,add,%' OR p.words LIKE '%,modify,%')
                    AND p.words NOT LIKE '%,audit,%' AND p.words NOT LIKE '%,selfaudit,%'
                    ORDER BY CASE WHEN u.real_name=N'张莉' THEN 0 ELSE 1 END,u.username
                    """), (rs, i) -> new User(rs.getString(1), rs.getString(2)), PANEL);
        if (candidates.isEmpty()) throw new AssertionError(approve ? "测试库缺少审批人" : "测试库缺少有建单权且无审批权的申请人");
        return candidates.getFirst();
    }

    private static List<StockDoc> exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, Map<String, String> issued) {
        var permissions = ctx.getBean(PanelPermissionService.class);
        var buttons = ctx.getBean(ButtonService.class);
        var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
        User creator = user(db, false), reviewer = user(db, true);
        actor(creator.account());
        permissions.requireButton(PANEL, "保存");
        String no = buttons.previewDocNo(def);
        check(no.matches(SampleNameInitials.of(creator.name()) + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE)
                + "[0-9]{2,}") && remaining(db, PANEL, no) == 0, "姓名缩写预览未占号 " + no);
        issued.put(no, PANEL);
        var line = new LinkedHashMap<String, Object>(Map.of("产品整体规格", "88x22", "炭棒规格", "17*9*58",
                "样品数量", 3, "组装要求", "原组装", "性能要求", "原性能", "配方及工艺要求", "原配方"));
        var saved = buttons.callButton(PANEL, "保存", Map.of("客户名称", "样品回滚验证", "单据日期", LocalDate.now().toString(),
                "detail", Map.of(def.tabKey(), List.of(line))), Map.of());
        check(no.equals(saved.get("编号")) && "草稿".equals(saved.get("单据状态")), "建单与预览一致");
        check(products(db, no) == 0, "草稿不建商品");
        var target = Map.<String, Object>of("编号", no);
        actor(reviewer.account());
        blocked(IllegalStateException.class, () -> buttons.callButton(PANEL, "审核", target, Map.of()), "直审不能绕过回填");
        check(products(db, no) == 0, "直审被拒不建商品");
        actor(creator.account());
        permissions.requireButton(PANEL, "提交审批");
        var submitted = buttons.callButton(PANEL, "提交审批", target, Map.of());
        var pending = status(db, PANEL, no);
        String version = PendingApproval.version(pending);
        check("审批中".equals(submitted.get("单据状态")) && version.endsWith("/1")
                && creator.account().equals(pending.get("pending_by")), "提交后进入一级审批");
        check(products(db, no) == 0, "审批中不建商品");
        var detail = db.queryForMap("SELECT * FROM rd_sample_ext_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
        var patch = Map.of("id", detail.get("id"), "组装要求", "新组装", "性能要求", "新性能",
                "配方及工艺要求", "新配方", "样品数量", 99);
        var decision = Map.<String, Object>of("编号", no, "审批版本", version, "明细回填", List.of(patch));
        blocked(AccessDeniedException.class, () -> permissions.requireButton(PANEL, "审批通过"), "无审批权不能操作按钮");
        blocked(AccessDeniedException.class, () -> buttons.callButton(PANEL, "审批通过", decision, Map.of()),
                "无审批权不能直接调用服务回填");
        check("原配方".equals(db.queryForObject("SELECT 配方及工艺要求 FROM rd_sample_ext_detail WHERE id=?",
                String.class, detail.get("id"))), "越权操作未改变配方");
        check(products(db, no) == 0, "越权审批不建商品");
        actor(reviewer.account());
        permissions.requireButton(PANEL, "审批通过");
        var approved = buttons.callButton(PANEL, "审批通过", decision, Map.of());
        var end = status(db, PANEL, no);
        check("已审核".equals(approved.get("单据状态")) && "N".equals(end.get("pending"))
                && reviewer.account().equals(end.get("shr")) && end.get("l2_approver") == null
                && PendingApproval.nodeOf(end) != 2, "一次审批完成，无二级待办");
        var head = db.queryForMap("SELECT 申请,审核,确认 FROM rd_sample_ext_head WHERE 单据编号=?", no);
        check(creator.signature().equals(head.get("申请")) && reviewer.signature().equals(head.get("审核"))
                && head.get("确认") == null, "申请和审核落款正确，确认格空白");
        var row = db.queryForMap("SELECT * FROM rd_sample_ext_detail WHERE id=?", detail.get("id"));
        check("新组装".equals(row.get("组装要求")) && "新性能".equals(row.get("性能要求"))
                && "新配方".equals(row.get("配方及工艺要求")) && detail.get("样品数量").equals(row.get("样品数量")),
                "回填三项且不采纳额外的样品数量");
        blocked(IllegalStateException.class, () -> buttons.callButton(PANEL, "审批通过", decision, Map.of()),
                "旧版本不能重复审批");
        var trail = db.queryForList("SELECT action FROM yj_form_approval WHERE panel_code=? AND form_no=? ORDER BY id",
                String.class, PANEL, no);
        check(trail.equals(List.of("SUBMIT", "L1_BACKFILL", "APPROVE")), "仅有提交、回填、审批三条留痕");
        return verifyStock(ctx, db, PANEL, no, reviewer.account(), (String) line.get("产品整体规格"), no);
    }

    private static List<StockDoc> nonDev(AnnotationConfigApplicationContext ctx, JdbcTemplate db,
                                         Map<String, String> issued, boolean direct) {
        actor("admin");
        var buttons = ctx.getBean(ButtonService.class);
        var def = ctx.getBean(PanelRegistry.class).panel(ND);
        String no = buttons.previewDocNo(def);
        check(no.matches(".+" + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE) + "F[0-9]{2,}")
                && remaining(db, ND, no) == 0, "非开发样品独立 F 流水 " + no);
        issued.put(no, ND);
        String spec = "17*9*58";
        var line = new LinkedHashMap<String,Object>(Map.of("产品编码", direct ? "P001" : "",
                "产品名称", direct ? "非开发样品测试名称" : "", "炭棒规格", spec, "样品数量", 3));
        var saved = buttons.callButton(ND, "保存", Map.of("客户名称", "样品回滚验证", "单据日期", LocalDate.now().toString(),
                "detail", Map.of(def.tabKey(), List.of(line))), Map.of());
        check(no.equals(saved.get("编号")) && "草稿".equals(saved.get("单据状态")) && products(db, no) == 0,
                "非开发样品草稿不建商品");
        var target = new LinkedHashMap<String, Object>(Map.of("编号", no));
        if (!direct) {
            var submitted = buttons.callButton(ND, "提交审批", target, Map.of());
            check("审批中".equals(submitted.get("单据状态")) && products(db, no) == 0, "非开发样品审批中不建商品");
            target.put("审批版本", PendingApproval.version(status(db, ND, no)));
        }
        String action = direct ? "审核" : "审批通过";
        var approved = buttons.callButton(ND, action, target, Map.of());
        check("已审核".equals(approved.get("单据状态")), "非开发样品完成" + action);
        if (direct) check(db.queryForObject("""
                SELECT COUNT(*) FROM rd_sample_nondev_detail d JOIN bs_inv i ON i.存货编码=d.单据编号
                WHERE d.单据编号=? AND d.产品编码='P001' AND d.产品名称=N'非开发样品测试名称' AND i.存货名称=d.产品名称
                """, Integer.class, no) == 1, "保留源单产品编码，样品商品沿用原产品名称");
        return verifyStock(ctx, db, ND, no, "admin", spec, direct ? "非开发样品测试名称" : "样品");
    }

    private static List<StockDoc> verifyStock(AnnotationConfigApplicationContext ctx, JdbcTemplate db,
                                              String panel, String no, String reviewer, String spec, String name) {
        check(db.queryForObject("SELECT COUNT(*) FROM bd_finish_in WHERE 匹配来源单号=?", Integer.class, no) == 0
                && products(db, no) == 1, "终审通过即建唯一商品，尚未生成入库单");
        var product = db.queryForMap("SELECT 存货编码,存货名称,所属类别,规格型号,asp_user1,备注 FROM bs_inv WHERE 存货编码=?", no);
        check(name.equals(product.get("存货名称")), "审批建档名称与样品类型和申请名称一致");
        check(no.equals(product.get("存货编码")) && "样品".equals(product.get("所属类别"))
                && spec.equals(product.get("规格型号")) && reviewer.equals(product.get("asp_user1")),
                "审批人按样品单号、类别和源规格建档");
        if (ND.equals(panel)) check(String.valueOf(product.get("备注")).contains("非开发样品")
                && String.valueOf(product.get("备注")).contains(no), "备注指明非开发样品来源和单号");
        actor("admin");
        var runtime = ctx.getBean(PxRuntimeService.class);
        var result = runtime.queryFormDataList("INV", "", Map.of("存货编码", no), 1, 10);
        var archive = (Map<?, ?>) ((List<?>) result.get("list")).getFirst();
        var inv = (List<?>) ((Map<?, ?>) archive.get("detail")).get("inv");
        check(inv.size() == 1 && inv.getFirst() instanceof Map<?, ?> item
                && no.equals(item.get("存货编码")) && "样品".equals(item.get("所属类别")), "商品面板可按单号查到样品");
        var receipt = runtime.callButton(panel, "生成产成品入库单", Map.of("编号", no), Map.of());
        check("草稿".equals(receipt.get("单据状态")) && products(db, no) == 1 && db.queryForObject("""
                SELECT COUNT(*) FROM bl_finish_in l JOIN bs_inv i ON i.存货编码=l.产品编码
                WHERE l.单据编号=? AND l.产品编码=? AND l.规格型号=i.规格型号 AND i.asp_user1=? AND l.实收数量=3
                  AND l.产品名称=?
                """, Integer.class, receipt.get("编号"), no, reviewer, name) == 1,
                "入库草稿 " + receipt.get("编号") + " 直接使用审批时建立的商品 " + no);
        // 只修改本事务内建的商品，模拟入库后老档案名与已审申请不同。
        db.update("UPDATE bs_inv SET 存货名称=N'旧档案名' WHERE 存货编码=?", no);
        var shipment = runtime.callButton(panel, "生成销售出库单", Map.of("编号", no), Map.of());
        check("草稿".equals(shipment.get("单据状态")) && db.queryForObject("""
                SELECT COUNT(*) FROM bl_sale_out l JOIN bs_inv i ON i.存货编码=l.存货编码
                WHERE l.单据编号=? AND l.存货编码=? AND l.存货名称=? AND l.规格型号=? AND l.数量=3
                  AND i.存货名称=N'旧档案名'
                """, Integer.class, shipment.get("编号"), no, name, spec) == 1,
                "出库草稿 " + shipment.get("编号") + " 带入同一编码和名称，且不改写已有档案");
        db.update("UPDATE bs_inv SET 存货名称=? WHERE 存货编码=?", name, no);
        check(db.queryForObject("SELECT COUNT(*) FROM yj_message WHERE 面板编码=? AND 单据编号=?",
                Integer.class, panel, no) == 0, "测试单无消息发送");
        return List.of(new StockDoc("FINISH_IN", (String) receipt.get("编号"), no),
                new StockDoc("SALE_OUT", (String) shipment.get("编号"), no));
    }

    private static void missing(PxRuntimeService runtime, String panel, String no, String action, String field) {
        try {
            runtime.callButton(panel, action, Map.of("编号", no), Map.of());
            throw new AssertionError(no + " 缺少" + field + "却能" + action);
        } catch (IllegalStateException ex) {
            if (!ex.getMessage().contains(field)) throw ex;
            check(true, no + " " + action + "被拦截：" + ex.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    private static void prepare(AnnotationConfigApplicationContext ctx, StockDoc stock, boolean submit) {
        String panel = stock.panel(), no = stock.no();
        var runtime = ctx.getBean(PxRuntimeService.class);
        var def = ctx.getBean(PanelRegistry.class).panel(panel);
        var permissions = ctx.getBean(PanelPermissionService.class);
        String action = submit ? "提交审批" : "审核";
        permissions.requireButton(panel, action);
        missing(runtime, panel, no, action, "仓库");
        var doc = ctx.getBean(QueryService.class).loadOneDoc(def, no);
        var line = ((Map<String, List<Map<String, Object>>>) doc.get("detail")).get(def.tabKey()).getFirst();
        doc.put("仓库", "成品B仓");
        line.put("仓库", "成品B仓");
        permissions.requireButton(panel, "保存为草稿");
        runtime.callButton(panel, "保存为草稿", doc, Map.of());
        missing(runtime, panel, no, action, "计量单位");
        check("草稿".equals(ctx.getBean(ButtonService.class).docStatus(panel, no).get("status")), no + " 拦截后仍为草稿");
        line.put("计量单位", "支");
        permissions.requireButton(panel, "保存");
        runtime.callButton(panel, "保存", doc, Map.of());
    }

    private static void audit(AnnotationConfigApplicationContext ctx, JdbcTemplate db, StockDoc stock, boolean submit) {
        String panel = stock.panel(), no = stock.no(), sample = stock.sample();
        boolean receipt = panel.equals("FINISH_IN");
        var runtime = ctx.getBean(PxRuntimeService.class);
        var permissions = ctx.getBean(PanelPermissionService.class);
        var target = new LinkedHashMap<String, Object>(Map.of("编号", no));
        if (submit) {
            permissions.requireButton(panel, "提交审批");
            var pending = runtime.callButton(panel, "提交审批", target, Map.of());
            check("审批中".equals(pending.get("单据状态")), no + " 提交审批");
            target.put("审批版本", PendingApproval.version(status(db, panel, no)));
        }
        String action = submit ? "审批通过" : "审核";
        permissions.requireButton(panel, action);
        var result = runtime.callButton(panel, action, target, Map.of());
        check("已审核".equals(result.get("单据状态")) && "已审核".equals(ctx.getBean(ButtonService.class)
                .docStatus(panel, no).get("status")) && db.queryForObject("""
                SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=? AND action=? AND result='APPROVED'
                """, Integer.class, panel, no, submit ? "APPROVE" : "AUDIT") == 1, no + " " + action + "后已审核且留痕");
        int expected = receipt ? 3 : 0;
        BigDecimal balance = db.queryForObject("SELECT SUM(yl) FROM kucun WHERE wzdm=? AND ckdm='CP-02'",
                BigDecimal.class, sample);
        check(db.queryForObject("SELECT COUNT(*) FROM " + (receipt ? "inh" : "outh") +
                        " WHERE 单据编号=? AND 物料编码=? AND 仓库编码='CP-02' AND 数量=3 AND 计量单位=N'支'",
                Integer.class, no, sample) == 1 && balance != null && balance.compareTo(BigDecimal.valueOf(expected)) == 0,
                no + " " + sample + " 过账 3 支，仓库结余 " + balance + "，预期 " + expected);
    }

    private static Map<String, Object> status(JdbcTemplate db, String panel, String no) {
        return db.queryForMap("SELECT * FROM yj_doc_status WHERE panel_code=? AND doc_no=?", panel, no);
    }
}
