package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 同编译。复用本机测试库两类已有草稿，禁止发送消息，事务始终回滚。 */
public class MobileReceiptRollbackTest {
    // 只在本机测试账套指定样本。两个完工报工需来自不同单据。
    private static final String FI = fixture("receipt.fi");
    private static final String OTHER_FI = fixture("receipt.otherFi");
    private static final String ORDER = fixture("receipt.order");
    private static final String ACTOR = fixture("receipt.actor");
    private static final String OTHER_REPORT = fixture("receipt.otherReport");
    private static final String REPORT = fixture("receipt.report");

    private static String fixture(String key) {
        String value = System.getProperty(key);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("请指定本机测试样本 -D" + key);
        return value;
    }

    private static void hidden(MobileReceiptService api, String panel, String no, String reason) {
        check(api.list(panel, no, 1).total() == 0, reason);
        blocked(IllegalStateException.class, () -> api.detail(panel, no), "不能绕过列表查看");
    }

    // 复用同工单同完工日的检验转库历史草稿，在外层回滚事务中模拟不同来源，不提交测试数据。
    private static void prepare(JdbcTemplate db, MobileReceiptService api, String panel, String no,
                                org.springframework.transaction.TransactionStatus status) {
        if ("MATERIAL_RET".equals(panel)) {
            var seen = api.detail(panel, no);
            Object beforeCancel = status.createSavepoint();
            check(db.update("UPDATE wo_pick_return SET asp_cancel='Y' WHERE 退料单号=? AND asp_cancel='N'", no)>0,
                    "原单有生产退料台账");
            hidden(api, panel, no, "仅留退料备注不可见");
            blocked(IllegalStateException.class, () -> api.submit(seen,null), "台账失效后旧页面不能送审");
            status.rollbackToSavepoint(beforeCancel);
            blocked(IllegalStateException.class, () -> api.submit(seen,"CK"), "退料不能改仓库");
            return;
        }
        hidden(api, panel, no, "历史检验转库排除");
        hidden(api, panel, OTHER_FI, "工单转入库排除");
        check(new FinishReportDraft.Trigger(REPORT,"成型").forLastOp("组装")==null, "非末道不登记来源");
        String source = new FinishReportDraft.Trigger(REPORT,"组装").forLastOp("组装");
        db.update("UPDATE bd_finish_in SET 备注=N'由报工自动生成(最后一道工序 组装)' WHERE 单据编号=?", no);
        hidden(api, panel, no, "伪造报工备注无效");
        db.update("UPDATE bd_finish_in SET 备注=N'由报工自动生成(最后一道工序 组装 按完工日分批);多批次见明细行,已提交/已审核的单据不再改动' WHERE 单据编号=?", no);
        check(api.list(panel,no,1).total()==1,"历史自动入库单逐批匹配已审报工");
        db.update("UPDATE bd_finish_in SET 备注=NULL WHERE 单据编号=?", no);
        FinishReportDraft.link(db, no,ORDER,1,ACTOR,source);
        check(api.list(panel,no,1).total()==1,"电脑报工无需手机回执");
        var seen = api.detail(panel,no);
        Object beforeMix = status.createSavepoint();
        WorkReportReceipt.of(ACTOR,java.util.UUID.randomUUID().toString(),Map.of()).recordSuccess(db,REPORT);
        check(db.update("""
                UPDATE b SET gxdm=a.gxdm, gldh=a.gldh, gd_id=a.gd_id, 工单行号=a.工单行号,
                             wgsj=COALESCE(a.wgsj,a.sc_date), wgzt='Y'
                FROM scjl b JOIN scjl a ON a.报工单号=? AND ISNULL(a.asp_cancel,'N')<>'Y'
                WHERE b.报工单号=? AND ISNULL(b.asp_cancel,'N')<>'Y'
                """,REPORT,OTHER_REPORT)>0,"第二笔报工与首次生单报工同工单行、同工序、同批");
        check(api.detail(panel,no).equals(seen),"同批手机和电脑报工可共同确认");
        // 旧样本早于完工流水。按当前审核逻辑补齐流水后再模拟弃审，均随外层事务回滚。
        check(db.update("UPDATE scjl SET jc_no=COALESCE(NULLIF(jc_no,N''),N'TEST-REVERSE')"
                + " WHERE 报工单号=? AND wgzt='Y' AND ISNULL(asp_cancel,'N')<>'Y'",REPORT)>0,"模拟首次审核完工流水");
        check(db.update("UPDATE scjl SET wgzt=NULL,wgsj=NULL WHERE 报工单号=? AND NULLIF(jc_no,N'') IS NOT NULL",
                REPORT)>0,"首笔弃审后保留完工流水");
        check(api.list(panel,no,1).total()==1 && api.detail(panel,no).equals(seen),
                "首次触发报工弃审，后续有效报工仍可收货");
        Object afterReverse = status.createSavepoint();
        db.update("UPDATE scjl SET wgzt=NULL,wgsj=NULL WHERE 报工单号=?",OTHER_REPORT);
        hidden(api,panel,no,"只剩历史完工流水不能收货");
        status.rollbackToSavepoint(afterReverse);
        Object beforeMissing = status.createSavepoint();
        db.update("UPDATE form_flow_link SET source_detail_key='BG-MISSING' WHERE target_panel_code='FINISH_IN' AND target_form_no=?",no);
        hidden(api,panel,no,"同批有效报工不能替代不存在的生单来源");
        status.rollbackToSavepoint(beforeMissing);
        db.update("UPDATE bl_finish_in SET 批号='20990101' WHERE 单据编号=?",no);
        hidden(api,panel,no,"无对应完工报工的批次不显示");
        status.rollbackToSavepoint(beforeMix);
        // 预期失败的送审会将外层事务标为只回滚，因此放在最后一个保存点之后。
        blocked(IllegalStateException.class, () -> api.submit(seen,"CK"), "已有仓库不可覆盖");
        db.update("UPDATE bd_finish_in SET 仓库=NULL WHERE 单据编号=?",no);
        db.update("UPDATE bl_finish_in SET 仓库=N'' WHERE 单据编号=?",no);
        var blank = api.detail(panel,no);
        blocked(IllegalArgumentException.class, () -> api.submit(blank,null), "缺仓库必须先选");
        blocked(IllegalArgumentException.class, () -> api.submit(blank,"__missing__"), "无效仓库拒绝");
        check(api.detail(panel,no).equals(blank),"拒绝时不写仓库");
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("仅允许 --rollback-test-db");
        DataSourceRouter.use(DataSourceRouter.TEST);
        System.setProperty("kingdee.push.warmup", "false");
        try (var ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(MoldInspectionRollbackTest.class);
            ctx.registerBean(BCryptPasswordEncoder.class, () -> new BCryptPasswordEncoder());
            ctx.registerBean("silentReceiptMessages", MessageService.class, () ->
                    new MessageService(ctx.getBean(JdbcTemplate.class), ctx.getBean(PanelRegistry.class)) {
                        @Override public int send(List<String> receivers, String code, String panel, String no,
                                                  Map<String,Object> params, String actor) { return 0; }
                    }, bean -> bean.setPrimary(true));
            ctx.refresh();
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅测试库");
            var api = ctx.getBean(MobileReceiptService.class);
            actor("no-mobile-receipt-access");
            blocked(AccessDeniedException.class, () -> api.list("FINISH_IN","",1), "未授权不可查询");
            var users = db.queryForList("""
                    SELECT u.username FROM yj_user u JOIN yj_role r ON u.role_id=r.id
                    WHERE r.role_code IN ('ckgl','cksh') AND u.is_admin<>'Y' AND u.enabled=1 ORDER BY u.id
                    """, String.class);
            check(!users.isEmpty(), "使用现有非管理员仓管账号");
            actor(users.getFirst());
            blocked(IllegalArgumentException.class, () -> api.list("OTHER_IN","",1), "仅限两个面板");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            for (var panel : List.of("MATERIAL_RET", "FINISH_IN")) {
                boolean finish = "FINISH_IN".equals(panel);
                var page = api.list(panel, "", 1);
                String no = finish ? FI : page.list().getFirst().no();
                var count = "SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=? AND form_no=?";
                int before = db.queryForObject(count, Integer.class, panel, no);
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    prepare(db, api, panel, no, status);
                    check(api.list(panel, no, 1).total() == 1, "精确检索来源单号");
                    var wh = db.queryForMap("""
                            SELECT TOP 1 仓库编码,仓库名称 FROM bs_wh WHERE 停用=0
                            AND 状态=N'启用' AND ISNULL(asp_cancel,'N')<>'Y' AND 仓库名称<>N'C仓' ORDER BY id
                            """);
                    String code = finish ? wh.get("仓库编码").toString() : null;
                    var original = api.detail(panel, no);
                    var json = ctx.getBean(ObjectMapper.class);
                    var request = json.convertValue(original, MobileReceiptService.Receipt.class);
                    check(original.equals(request), "收货核对数据序列化往返");
                    actor("no-mobile-receipt-access");
                    blocked(AccessDeniedException.class, () -> api.submit(request,code), "未授权不可送审");
                    actor(users.getFirst());
                    var lines = new java.util.ArrayList<>(original.lines());
                    var row = lines.getFirst();
                    lines.set(0, new MobileReceiptService.Line(row.id(), row.code(), row.name(), row.spec(),
                            row.unit(), row.batch(), row.warehouse(), row.qty() + "1"));
                    var stale = new MobileReceiptService.Receipt(panel, original.head(), lines);
                    blocked(IllegalStateException.class, () -> api.submit(stale,code), "仅数量不一致也拦截");
                    if (finish) {
                        db.update("UPDATE bs_wh SET 停用=1 WHERE 仓库编码=?",code);
                        blocked(IllegalArgumentException.class, () -> api.submit(request,code), "刚停用的仓库拒绝");
                        db.update("UPDATE bs_wh SET 停用=0 WHERE 仓库编码=?",code);
                        db.update("UPDATE bd_finish_in SET 仓库=N'C仓' WHERE 单据编号=?",no);
                        blocked(IllegalStateException.class, () -> api.submit(request,code), "并发补仓不覆盖");
                        db.update("UPDATE bd_finish_in SET 仓库=NULL WHERE 单据编号=?",no);
                    }
                    var result = api.submit(request,code);
                    if (finish) check(db.queryForObject("""
                            SELECT COUNT(*) FROM bd_finish_in h JOIN bl_finish_in i ON h.单据编号=i.单据编号
                            WHERE h.单据编号=? AND h.仓库=? AND i.仓库=h.仓库 AND h.asp_user2=i.asp_user2
                            """,Integer.class,no,wh.get("仓库名称"))==1,"仓库编码按启用档案解析并写回单头及明细");
                    check("审批中".equals(result.get("单据状态")), panel + " 只提交审批");
                    check(db.queryForObject(count, Integer.class, panel, no) == before + 1, "新增一条审批留痕");
                    check(api.list(panel, no, 1).total() == 0, "已送审移出待确认列表");
                    blocked(IllegalStateException.class, () -> api.submit(original,code), "拦截重复送审");
                });
                check(page.equals(api.list(panel,"",1))
                        && db.queryForObject(count,Integer.class,panel,no)==before, panel + " 回滚后原列表和审批留痕不变");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }
}
