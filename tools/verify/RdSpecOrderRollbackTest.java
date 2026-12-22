package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 与 MoldInspectionRollbackTest 一起编译，只对本机测试库的随机临时单执行。 */
public class RdSpecOrderRollbackTest {
    private static final String PANEL = "RD_SPEC_DOC";
    private static final String PERFORMANCE = "复测初始出水并记录流量。".repeat(60);

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) throw new IllegalArgumentException("--rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        String no = "TSD-" + UUID.randomUUID().toString().substring(0, 12);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var counts = """
                    SELECT (SELECT COUNT(*) FROM rd_spec_doc_head) heads, (SELECT COUNT(*) FROM rd_spec_doc_detail) items,
                           (SELECT COUNT(*) FROM yj_doc_status) statuses, (SELECT COUNT(*) FROM yj_form_approval) trail,
                           (SELECT COUNT(*) FROM s_allno) numbers, (SELECT COUNT(*) FROM yj_doc_modify_log) edits,
                           (SELECT COUNT(*) FROM yj_message) messages
                    """;
            var before = db.queryForMap(counts);
            check(remaining(db, no) == 0, "随机临时单号未占用 " + no);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exercise(ctx, db, no);
                });
            } finally {
                check(remaining(db, no) == 0, no + " 回滚后头、行、状态、审批记录、修改记录和站内消息残留 0");
                check(before.equals(db.queryForMap(counts)), "上述六表与号池合计七表行数均不变");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int remaining(JdbcTemplate db, String no) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM rd_spec_doc_head WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM rd_spec_doc_detail WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code='RD_SPEC_DOC' AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code='RD_SPEC_DOC' AND form_no=?)
                     + (SELECT COUNT(*) FROM yj_doc_modify_log WHERE panel_code='RD_SPEC_DOC' AND doc_no=?)
                     + (SELECT COUNT(*) FROM yj_message WHERE 面板编码='RD_SPEC_DOC' AND 单据编号=?)
                """, Integer.class, no, no, no, no, no, no);
    }

    private static Map<String, Object> row(String area, String seq, String key, String value) {
        return new LinkedHashMap<>(Map.of("表区", area, "序号", seq, key, value));
    }

    private static Map<String, Object> subItem(String value) {
        var row = row("检验要求", "2", "检验项目", "黑水及颗粒物测试");
        row.put("检验子项", value);
        return row;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> head, String area) {
        var items = (List<Map<String, Object>>) ((Map<?, ?>) head.get("detail")).get("items");
        return items.stream().filter(r -> area.equals(r.get("表区"))).toList();
    }

    private static void exercise(AnnotationConfigApplicationContext ctx, JdbcTemplate db, String no) {
        var def = ctx.getBean(PanelRegistry.class).panel(PANEL);
        var buttons = ctx.getBean(ButtonService.class);
        var queries = ctx.getBean(QueryService.class);
        var payload = new LinkedHashMap<String, Object>();
        payload.put("编号", no);
        payload.put("产品编号", no);
        payload.put("产品主要性能", PERFORMANCE);
        payload.put("detail", Map.of("items", List.of(row("检验要求", "7", "检验项目", "尺寸"),
                row("修订记录", "5", "更改内容", "修订一"), row("检验要求", "8", "检验项目", "待删除"),
                row("物料清单", "3", "物料名称", "材料甲"), row("检验要求", "9", "检验项目", "炭棒尺寸"))));
        var saved = buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        check(no.equals(saved.get("编号")), "临时规格书首存为草稿");
        check(db.update("UPDATE rd_spec_doc_detail SET 表区行序=NULL WHERE 单据编号=?", no) == 5, "模拟旧单五行无行序");
        var old = queries.loadOneDoc(def, no);
        var tests = rows(old, "检验要求");
        var materials = rows(old, "物料清单");
        var revisions = rows(old, "修订记录");
        check(tests.stream().map(r -> r.get("检验项目")).toList().equals(List.of("尺寸", "待删除", "炭棒尺寸")), "旧单按原 id 顺序");
        payload.put("detail", Map.of("items", List.of(tests.getFirst(), revisions.getFirst(),
                subItem("初始黑水测试"), row("物料清单", "6", "物料名称", "材料乙"),
                subItem("浸泡黑水及颗粒物"), materials.getFirst(), tests.getLast())));
        buttons.callButton(PANEL, "保存为草稿", payload, Map.of());
        var draft = queries.loadOneDoc(def, no);
        verify(draft, tests, "插行后草稿");
        payload.put("detail", draft.get("detail"));
        buttons.callButton(PANEL, "保存", payload, Map.of());
        var result = queries.loadOneDoc(def, no);
        verify(result, tests, "再次保存");
        check("Y".equals(result.get("saved")), "提交保存标记");
        check(db.queryForObject("SELECT COUNT(*) FROM rd_spec_doc_detail WHERE 单据编号=? AND asp_cancel='Y'",
                Integer.class, no) == 1, "只软删缺席的旧行");
        check(db.queryForList("""
                SELECT 表区行序 FROM rd_spec_doc_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                 ORDER BY 表区行序
                """, Integer.class, no).equals(List.of(1, 1, 1, 2, 2, 3, 4)), "三个表区各自从一编号");
        var dev = ctx.getBean(DevTaskService.class);
        check("not_approved".equals(dev.specByProduct(no).get("reason")), "下游不能引用未归档的规格书");
        // 只为本次临时单构造已归档状态。后续提审与站内消息写入均在本地测试库同一回滚事务内。
        check(db.update("""
                UPDATE yj_doc_status SET pending='N', archived='Y'
                WHERE panel_code='RD_SPEC_DOC' AND doc_no=? AND pending='Y'
                """, no) == 1, "构造本次临时单的已归档状态");
        check(values(dev.specByProduct(no), "检验子项").equals(List.of("", "初始黑水测试", "浸泡黑水及颗粒物", "")),
                "下游检验项目保留中间两条子项，不读软删行");
        check(values(dev.specByProduct(no, "物料清单"), "物料名称").equals(List.of("材料乙", "材料甲")),
                "下游关键物料按插入顺序引用");
        resubmit(buttons, queries, no, result);
    }

    @SuppressWarnings("unchecked")
    private static void resubmit(ButtonService buttons, QueryService queries, String no, Map<String, Object> head) {
        buttons.callButton(PANEL, "申请修改", Map.of("编号", no, "修改原因", "调整检验项目顺序"), Map.of());
        buttons.callButton(PANEL, "修改审批通过", Map.of("编号", no), Map.of());
        var tests = rows(head, "检验要求");
        var items = new ArrayList<>(rows(head, "修订记录"));
        items.addAll(rows(head, "物料清单"));
        items.add(tests.getFirst());
        // 标准库勾选生成的是无 id、无手填序号的“组名·子项”，与手填的独立检验子项混排。
        items.add(new LinkedHashMap<>(Map.of("表区", "检验要求", "检验项目", "表观-重量·炭棒干重", "检验要求", "489-523g")));
        items.add(new LinkedHashMap<>(Map.of("表区", "检验要求", "检验项目", "表观-重量·出货重量", "检验要求", "≥450g")));
        items.addAll(tests.subList(1, tests.size()));
        // 与修改中点击「提交审批」后的两次请求、列表刷新一致。
        buttons.callButton(PANEL, "提交", Map.of("编号", no, "产品编号", no, "产品主要性能", PERFORMANCE,
                "detail", Map.of("items", items)), Map.of());
        buttons.callButton(PANEL, "提交审批", Map.of("编号", no), Map.of());
        var page = queries.queryFormDataList(PANEL, "", Map.of("_docNo", no), 1, 10);
        var docs = (List<Map<String, Object>>) page.get("list");
        check(docs.size() == 1 && no.equals(docs.getFirst().get("编号"))
                && "审批中".equals(docs.getFirst().get("单据状态")), "修改中提交审批后列表命中本单");
        var pending = rows(docs.getFirst(), "检验要求");
        check(pending.stream().map(r -> r.get("检验项目")).toList().equals(List.of(
                "尺寸", "表观-重量·炭棒干重", "表观-重量·出货重量", "黑水及颗粒物测试", "黑水及颗粒物测试", "炭棒尺寸")),
                "送审刷新后两条重量项目仍在尺寸和黑水之间");
        check(tests.stream().map(r -> r.get("id")).toList().equals(
                pending.stream().filter(r -> !String.valueOf(r.get("检验项目")).startsWith("表观-重量·"))
                        .map(r -> r.get("id")).toList()), "重新送审保留旧行 id 和相对顺序");
    }

    private static List<String> values(Map<String, Object> doc, String field) {
        return ((List<?>) doc.get("items")).stream().map(r -> String.valueOf(((Map<?, ?>) r).get(field))).toList();
    }

    private static void verify(Map<String, Object> head, List<Map<String, Object>> old, String step) {
        var tests = rows(head, "检验要求");
        check(PERFORMANCE.equals(head.get("产品主要性能")), step + "保留 " + PERFORMANCE.length() + " 字主要性能");
        check(tests.size() == 4 && old.getFirst().get("id").equals(tests.getFirst().get("id"))
                && old.getLast().get("id").equals(tests.getLast().get("id"))
                && "初始黑水测试".equals(tests.get(1).get("检验子项")) && "浸泡黑水及颗粒物".equals(tests.get(2).get("检验子项")),
                step + "重开保持两条新行在中间，首尾原 id 不变");
        check(tests.stream().map(r -> String.valueOf(r.get("序号"))).toList().equals(List.of("7","2","2","9")),
                step + "手填序号和重复组号保留");
        check(rows(head, "物料清单").stream().map(r -> r.get("物料名称")).toList().equals(List.of("材料乙", "材料甲"))
                && rows(head, "修订记录").size() == 1, step + "关键物料首行插入，修订记录独立");
    }
}
