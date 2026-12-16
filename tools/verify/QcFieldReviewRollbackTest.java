package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 一同编译。沿用只连接本机测试库的 Spring 配置和权限上下文，单据一律回滚。 */
public class QcFieldReviewRollbackTest {
    private static final List<String> SECTIONS = List.of("异常描述","原因分析","改善对策","效果跟踪","品质部意见");

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) throw new IllegalArgumentException("--rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var jdbc = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            var counts = """
                    SELECT (SELECT COUNT(*) FROM qc_bhg) bhg,(SELECT COUNT(*) FROM qc_scy) scy,
                           (SELECT COUNT(*) FROM qc_bhg_detail) bhgRows,(SELECT COUNT(*) FROM qc_scy_detail) scyRows,
                           (SELECT COUNT(*) FROM yj_doc_status) statuses,(SELECT COUNT(*) FROM yj_form_approval) trail,
                           (SELECT COUNT(*) FROM s_allno) numbers
                    """;
            var before = jdbc.queryForMap(counts);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    testOrders(ctx, jdbc);
                    testSummary(ctx, jdbc);
                    var overview = ctx.getBean(PanelConfigService.class).extFieldOverview("QC_INSP_REQ");
                    var pools = (Map<?, ?>) overview.get("tabPools");
                    check(pools.size()==8 && ((Map<?, ?>) pools.get("PP管")).get("from").equals(81)
                        && ((Map<?, ?>) pools.get("T筒")).get("from").equals(141), "第 5、8 页签保留独立扩展段");
                });
            } finally {
                check(before.equals(jdbc.queryForMap(counts)), "回滚后头、行、状态、留痕和号池行数无差异");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    @SuppressWarnings("unchecked")
    static void testOrders(AnnotationConfigApplicationContext ctx, JdbcTemplate db) {
        var orders = ctx.getBean(QcAbnormalOrders.class);
        var buttons = ctx.getBean(ButtonService.class);
        var registry = ctx.getBean(PanelRegistry.class);
        var queries = ctx.getBean(QueryService.class);
        String wo = db.queryForObject("""
                SELECT TOP 1 pl_no FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' AND pl_xc>0
                GROUP BY pl_no HAVING COUNT(DISTINCT pl_xc)>1 ORDER BY MAX(id) DESC
                """, String.class);
        var choices = ((List<Map<String,Object>>) orders.page(wo,1,200).get("list")).stream()
                .filter(r -> wo.equals(r.get("工单号"))).map(r->r.get("工单行号")).distinct().toList();
        check(choices.size()>=2, "同工单多行可选");
        blocked(IllegalArgumentException.class, () -> orders.validate(Map.of("工单号",wo)), "不接收半个工单键");
        blocked(IllegalArgumentException.class, () -> orders.validate(Map.of("工单号",wo,"工单行号",Integer.MAX_VALUE)), "拒绝不存在的行");
        for (String code : List.of("QC_BHG","QC_SCY")) {
            var def = registry.panel(code);
            var no = String.valueOf(buttons.save(def,new LinkedHashMap<>(),false).get("编号"));
            var head = new LinkedHashMap<>(queries.loadOneDoc(def,no));
            var headerDate = head.get("单据日期");
            check(headerDate != null && SECTIONS.stream().allMatch(s -> Objects.toString(head.get(s+"日期"),"").isBlank()
                && Objects.toString(head.get(s+"签名"),"").isBlank()), code + " 新建表头有日期，五段签字日期及签名留空");
            int i=0;
            for (String s : SECTIONS) {
                head.put(s+"日期", "2026-11-" + (10+i));
                head.put(s+"签名", "记录员" + (++i));
            }
            boolean scy = code.equals("QC_SCY");
            for (int idx=0; idx<(scy ? 2 : 1); idx++) {
                if (scy) {
                    head.put("工单号",wo);
                    head.put("工单行号",choices.get(idx));
                    head.put("产品/物料编码","QC-TEST");
                }
                buttons.save(def,head,true);
                var loaded = queries.loadOneDoc(def,no);
                check(headerDate.equals(loaded.get("单据日期")) && SECTIONS.stream().allMatch(s ->
                        head.get(s+"签名").equals(loaded.get(s+"签名")) && head.get(s+"日期").equals(loaded.get(s+"日期"))),
                        code+" 五段保存、重开互不覆盖，表头日期不变");
                if (scy) {
                    check(wo.equals(loaded.get("工单号")) && choices.get(idx).toString().equals(String.valueOf(loaded.get("工单行号")))
                            && "QC-TEST".equals(loaded.get("产品/物料编码")), "重开工单号、行号及产品编码");
                    var rows = (List<Map<String,Object>>)queries.queryFormDataList(code,"",Map.of(
                            "工单号",wo,"工单行号",choices.get(idx)),1,50).get("list");
                    check(rows.stream().anyMatch(row -> no.equals(row.get("编号"))), "按工单和行号可检索异常报告");
                }
            }
            if (scy) {
                head.put("工单号","");
                head.put("工单行号",null);
                buttons.save(def,head,false);
                var cleared = queries.loadOneDoc(def,no);
                check(Objects.toString(cleared.get("工单号"),"").isBlank()
                      && Objects.toString(cleared.get("工单行号"),"").isBlank(), "可以清除关联");
            }
        }
    }

    static void testSummary(AnnotationConfigApplicationContext ctx, JdbcTemplate db) {
        var summary=ctx.getBean(QcMaterialSummary.class);
        blocked(IllegalArgumentException.class, () -> summary.list("QC_SCY",null,null), "拒绝无关面板");
        for (String code : List.of("QC_INSP_REC_DETAIL","QC_SELF_INSP_REC_DETAIL")) {
            var rows=summary.list(code,null,null);
            var total=rows.stream().mapToInt(r -> (Integer)r.get("记录数")).sum();
            var view=code.equals("QC_INSP_REC_DETAIL") ? "v_qc_insp_rec_detail" : "v_qc_self_insp_rec_detail";
            check(total==db.queryForObject("SELECT COUNT(*) FROM "+view+" WHERE ISNULL(asp_cancel,'N')<>'Y'",Integer.class),
                    code+" 汇总合计与未作废明细总数一致");
            check(summary.list(code,LocalDate.of(2100,1,1),LocalDate.of(2100,1,2)).isEmpty(), code+" 日期筛选");
        }
    }
}
