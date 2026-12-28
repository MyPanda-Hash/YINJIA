package com.yinjia.mes.service;

import com.yinjia.mes.service.ProcessInspPlanGate.Needs;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/** 默认仅测状态。--test-ledger 复用项目测试数据源，只读本机测试账套，不造单。 */
public final class ShippingInspectionTest {
    private static void check(boolean ok, String why) {
        if (!ok) throw new AssertionError(why);
    }

    private static Map<String, Object> doc(String type, String state, String result) {
        return Map.of("检验类型", type, "检验工序", "出货检验表观".equals(type) ? "组装" : "成型",
                "单据状态", state, "总结论", result, "检验数量", 20);
    }

    private static void verify(Needs needs, List<Map<String,Object>> docs, String state, String conclusion,
                               List<String> waiting) {
        verifyRoute(needs, docs, state, conclusion, waiting, List.of("投料", "成型", "装箱"), null);
    }

    private static void verifyRoute(Needs needs, List<Map<String,Object>> docs, String state, String conclusion,
                                    List<String> waiting, List<String> route, String lastOp) {
        var row = new LinkedHashMap<String,Object>();
        List<Map<String,Object>> steps = new ArrayList<>();
        for (String op : route)
            steps.add(new LinkedHashMap<>(Map.of("工序", op, "完工量", 20)));
        new WorkOrderInspectionService(null).attach(row, steps, docs, needs, lastOp);
        check(state.equals(row.get("质检状态")), "错误状态 " + row);
        check(waiting.equals(row.get("待检验工序")), "提示错误 " + row);
        check(conclusion.equals(((Map<?,?>) row.get("质检汇总")).get("结论")), "汇总错误 " + row);
        if (state.equals("无需检验"))
            check(steps.stream().noneMatch(s -> s.containsKey("检验")), "免检不应有工序检验提示");
    }

    public static void main(String[] args) {
        var none = new Needs(false, false, false);
        var func = doc("制程检验", "已审核", "合格");
        verify(none, List.of(), "无需检验", "无需检验", List.of());
        verify(none, List.of(doc("出货检验表观", "草稿", "")), "无需检验", "无需检验", List.of());
        verify(none, List.of(doc("制程检验", "已作废", "不合格")), "无需检验", "无需检验", List.of());
        verify(none, List.of(doc("制程检验", "已审核", "不合格")), "不合格", "存在不合格", List.of());
        verify(new Needs(false, true, false), List.of(func), "合格", "全部合格", List.of());
        verify(new Needs(true, true, false), List.of(func), "待检验", "缺检", List.of("成型"));
        verify(new Needs(false, false, true), List.of(), "待检验", "未检验", List.of("装箱"));
        verify(new Needs(false, false, true), List.of(doc("出货检验表观", "审批中", "")),
                "检验中", "未检验", List.of("装箱"));
        verify(new Needs(false, false, true), List.of(doc("出货检验表观", "已审核", "合格")),
                "合格", "全部合格", List.of());
        var look = new Needs(false, false, true);
        var ng = doc("出货检验表观", "已审核", "不合格");
        var route = List.of("成型", "组装", "切炭");
        verifyRoute(look, List.of(), "待检验", "未检验", List.of("组装"), route, "组装");
        verifyRoute(look, List.of(ng), "不合格", "存在不合格", List.of(), route, "组装");
        verifyRoute(none, List.of(ng), "不合格", "存在不合格", List.of(), List.of(), null);
        verifyRoute(new Needs(false, true, false), List.of(func, ng), "不合格", "存在不合格",
                List.of(), route, "切炭");
        verifyRoute(look, List.of(), "待检验", "未检验", List.of("组装装箱"), List.of("组装装箱"), "已移除");
        System.out.println("[PASS] 出货检验工序提示、质检汇总和免检");
        if (List.of(args).contains("--test-ledger")) readTestLedger();
    }

    /** CTE 模拟同单两行，删除仅记状态表。检查真实选单子句，不向任何表插入工单。 */
    private static void deletedDraft(JdbcTemplate db, String panel) {
        String column = ProductionInspection.selectedNoColumn(panel)
                .replace("dbo.qc_asm_insp_head", "heads").replace("dbo.qc_proc_insp_head", "heads")
                .replace("dbo.plang", "orders").replace("dbo.yj_doc_status", "states");
        String sql = """
                WITH orders(id,pl_no,pl_xc,批次号,asp_cancel) AS (
                    SELECT * FROM (VALUES(1,N'GD',1,N'A',N'N'),(2,N'GD',2,N'B',N'N')) o(i,w,l,b,c)
                ), heads(id,单据编号,工单号,工单行号,批次号,asp_cancel) AS (
                    SELECT * FROM (VALUES(1,N'old',N'GD',1,N'A',N'N'),(2,N'sibling',N'GD',2,N'B',N'N'),
                                         (3,N'new',N'GD',1,N'A',?)) h(i,n,w,l,b,c)
                ), states(panel_code,doc_no,canceled) AS (
                    SELECT CAST(? AS nvarchar(40)),N'old',N'Y'
                )
                SELECT
                """ + column + " FROM orders p ORDER BY p.id";
        check(db.queryForList(sql, String.class, "Y", panel).equals(List.of("", "sibling")),
                "已删除草稿不能占用工单，不能借用相邻行");
        check(db.queryForList(sql, String.class, "N", panel).equals(List.of("new", "sibling")),
                "重选应定位新建单据");
    }

    private static void readTestLedger() {
        JdbcTemplate db = new JdbcTemplate(new MoldInspectionRollbackTest().dataSource());
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅允许本机测试库");
        var codes = IntStream.rangeClosed(1, 501).mapToObj(i -> "QC-READONLY-" + i).toList();
        check(ProcessInspPlanGate.byProduct(db, codes).size() == codes.size(), "批量分组不能漏算");
        var products = new ArrayList<>(List.of("A-48-02", "B-47-19", "C-78-07"));
        products.addAll(db.queryForList("SELECT DISTINCT TOP 5 产品编号 FROM dbo.rd_insp_plan_head"
                + " WHERE NULLIF(LTRIM(RTRIM(产品编号)),N'') IS NOT NULL", String.class));
        var needs = ProcessInspPlanGate.byProduct(db, products);
        for (var product : products) {
            var n = ProcessInspPlanGate.of(db, product);
            check(n.equals(needs.get(product.trim())), "批量与单个产品须一致");
            check(n.look() == !AsmInspItems.load(db, product).rows().isEmpty(), "表观带入和出单不一致");
            check(n.func() == !AsmInspItems.load(db, product, "1PCS").rows().isEmpty(), "功能带入和出单不一致");
        }
        var registry = new PanelRegistry(db);
        registry.reload();
        for (String panel : List.of("QC_ASM_INSP", "QC_PROC_INSP")) {
            deletedDraft(db, panel);
            var def = registry.panel(panel);
            var where = new StringBuilder();
            var args = new ArrayList<Object>();
            ProcessInspPlanGate.excludeExemptShells(def, where, args);
            check(args.size() == 2, "待办未绑定产品模板");
            db.queryForObject("SELECT COUNT(*) FROM " + def.headTable() + " t WHERE 1=1" + where,
                    Integer.class, args.toArray());
            db.queryForList("SELECT TOP 1 " + ProductionInspection.selectedNoColumn(panel) + " FROM dbo.plang p");
            check(ProductionInspection.selectedNo(db, panel, -1).isEmpty(), "无效行不应定位单据");
        }
        check("qc.self_insp_verdict".equals(registry.panel("QC_SELF_INSP_REC").byLabel("检验结论").dictSql()),
                "自制报告结论标准库错误");
        check("qc.insp_verdict".equals(registry.panel("QC_INSP_REC").byLabel("检验结论").dictSql()),
                "外部报告结论标准库错误");
        var board = new WorkOrderProgressService(db, new ProcessTaskService(db, null), new WorkOrderInspectionService(db));
        var result = (List<?>) board.board(Map.of("状态", "全部", "limit", 10)).get("行");
        if (!result.isEmpty()) {
            var row = (Map<?,?>) result.getFirst();
            Object no = row.get("工单号");
            var exact = (List<?>) board.board(Map.of("状态", "全部", "工单号", no)).get("行");
            check(!exact.isEmpty() && exact.stream().allMatch(r -> no.equals(((Map<?,?>) r).get("工单号"))),
                    "看板未精确定位工单");
            long id = ((Number) row.get("行id")).longValue();
            var trace = new ScheduleBoardService(db).trace(no.toString(), id);
            var summary = (Map<?,?>) trace.get("质检汇总");
            check(summary.get("应检工序").equals(List.copyOf(WorkOrderInspectionService.tracePlan(db, no.toString(), id).keySet())),
                    "追溯与实际应检工序不一致");
        }
        System.out.println("[PASS] 本机测试账套批量判定、计划明细、待办、选工单、标准库和看板，抽样行数 " + result.size());
    }
}
