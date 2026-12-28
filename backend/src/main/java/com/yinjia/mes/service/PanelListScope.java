package com.yinjia.mes.service;

import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 单据列表的直接查看与参照选取。未获来源面板查看权时，只提供已授权面板需要的候选列，
 * 不返回审批版本、附件、整张纸面或无关的明细。已有行级过滤仍由 QueryService 执行。
 */
public final class PanelListScope {
    static final PanelListScope DIRECT = new PanelListScope();

    private record Binding(PanelRegistry.PanelDef source, PanelRegistry.FieldDef field) {}
    private final List<Binding> bindings = new ArrayList<>();
    private final Set<String> fields = new HashSet<>(Set.of("单据编号", "编号", "单据日期", "单据状态"));
    private final Set<String> detail = new HashSet<>();
    private static final String ARCHIVED_REFERENCE = "_archivedReference";

    private PanelListScope() {}

    // 现役专用选取控件未经过字段参照入口。继续受原可读范围限制，不为这些用途放开同模块其它档案或报表。
    private static final Set<String> CATALOG_PICKERS = Set.of("INV", "WH", "WHLOC", "PROD_MOLD", "SAMPLE_REG",
            "QC_INSP_REQ", "QC_INSP_REQ_SERIES", "STOCK_PICK", "STOCK_STATUS");

    static boolean isCatalogLookup(PanelRegistry registry, Set<String> visible, String code, boolean reference) {
        if (CATALOG_PICKERS.contains(code)) return true;
        if (!reference) return false;
        for (String source : visible) {
            var panel = registry.find(source);
            if (panel != null && panel.fields().stream().anyMatch(f -> f.isRef() && code.equals(f.refPanel()))) return true;
        }
        return false;
    }

    /** 调用前已经核对原有跨面板读取范围，此处只收窄，不额外授权。 */
    static PanelListScope reference(PanelRegistry registry, PanelRegistry.PanelDef target,
                                    Set<String> visible, Map<String, Object> condition) {
        String code = target.code();
        String devPanel = condition == null ? "" : String.valueOf(condition.getOrDefault("_devFilePanel", ""));
        var scope = new PanelListScope();
        for (String panel : visible) {
            var source = registry.find(panel);
            if (source == null) continue;
            if ("RD_PROD_INFO".equals(code)) {
                // 下发给研发文件的候选必须带所属面板，继续走 DevProductFilter 的本人分配过滤。
                if (!devPanel.isBlank() && (!panel.equals(devPanel) || !DevTaskService.isDevFilePanel(panel))) continue;
                if (devPanel.isBlank() && DevTaskService.isDevFilePanel(panel)) continue;
            }
            for (var f : source.fields()) {
                if (f.isRef() && code.equals(f.refPanel())) scope.bindings.add(new Binding(source, f));
            }
        }

        // 纸面组件里两种没有 yj_field.ref_panel 的候选，仍限定实际使用它的面板。
        if ("RD_DOM_TEST".equals(code) && ButtonService.DATA_REC_AUDITOR_PANELS.stream().anyMatch(visible::contains)) {
            scope.fields.addAll(Set.of("申请单类型", "发起人"));
        } else if ("WLBOM".equals(code) && visible.contains("RD_SPEC_DOC")) {
            scope.fields.addAll(Set.of("物料编码", "物料代码", "物料名称"));
            scope.detail.addAll(Set.of("子件代码", "子件名称", "规格型号", "标准用量", "备注"));
        } else if (scope.bindings.isEmpty()) {
            throw new AccessDeniedException("当前角色无该面板的参照权限：" + code);
        }

        if ("RD_PLAN".equals(code) && visible.contains("RD_PROGRESS")) {
            scope.fields.addAll(Set.of("负责人", "项目定级", "测试内容", "测试产品打样要求", "测试目标", "测试条件", "测试方法", "测试标准"));
            for (var field : target.fields()) {
                if (field.label().matches("阶段[0-9]+(_(计划内容|计划开始|计划完成|实际完成|责任人))?"))
                    scope.fields.add(field.label());
            }
        }
        if ("RD_PROD_INFO".equals(code)) {
            if (!devPanel.isBlank()) scope.fields.addAll(Set.of("整体外径", "整体内径", "整体长度"));
            // 成型工艺参照只需 BOM 编号，不下发用量、价格等其他明细。
            if ("RD_MOLD_PROC".equals(devPanel)) scope.detail.add("物料编号");
            if ("RD_SPEC_DOC".equals(devPanel)) {
                scope.fields.addAll(Set.of("产品功能类别", "产品类别", "客户料号", "客户编码", "客户名称",
                        "客户项目名称", "应用场景", "产品整体尺寸", "主要性能描述"));
                scope.detail.addAll(Set.of("物料编号", "物料名称", "尺寸规格", "数量"));
            }
        }
        return scope;
    }

    public Map<String, Object> condition(Map<String, Object> input) {
        if (this == DIRECT) return input;
        Map<String, Object> out = new LinkedHashMap<>(input == null ? Map.of() : input);
        out.remove("_rdPreview");
        if (archivedOnly()) {
            out.remove("单据状态");
            out.put(ARCHIVED_REFERENCE, true);
        }
        return out;
    }

    private boolean archivedOnly() {
        return !bindings.isEmpty() && bindings.stream().allMatch(b -> "单据状态=已归档".equals(b.field.refFilter()));
    }

    // 单据状态由 QueryService.docStatus 派生，普通字段条件无法过滤。按同一优先级在计数和分页前收窄。
    static void filterArchived(Map<String, Object> condition, String panel, String groupCol,
                               StringBuilder where, List<Object> args) {
        if (condition == null || !Boolean.TRUE.equals(condition.get(ARCHIVED_REFERENCE))) return;
        where.append(" AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=CAST(t.[")
                .append(groupCol).append("] AS nvarchar(100)) AND s.archived='Y'")
                .append(" AND ISNULL(s.stopped,'N')<>'Y' AND ISNULL(s.erp_close_state,'') NOT IN ('H','D','Z')")
                .append(" AND ISNULL(s.deleting,'N')<>'Y' AND ISNULL(s.modify_state,'') NOT IN ('R','Y')")
                .append(" AND ISNULL(s.pending,'N')<>'Y' AND ISNULL(s.effective,'N')<>'Y'");
        args.add(panel);
        if ("RD_PLAN".equals(panel)) where.append(" AND NOT EXISTS (SELECT 1 FROM yj_plan_term p"
                + " WHERE p.panel_code=s.panel_code AND p.doc_no=s.doc_no AND p.state IN ('T','P1','P2'))");
        if ("RD_CHANGE".equals(panel)) where.append(" AND NOT EXISTS (SELECT 1 FROM yj_form_approval a"
                + " WHERE a.panel_code=s.panel_code AND a.form_no=s.doc_no AND a.action='SIGNOFF' AND a.result='PENDING')");
        where.append(")");
    }

    public Map<String, Object> project(Map<String, Object> data, PanelConfigService config) {
        if (this == DIRECT) return data;
        for (var b : bindings) {
            // 与配置服务同一份标签、同名和异名带出映射，禁止客户端自行指定要返回的列。
            fields.add(config.refLabelOf(b.field.refPanel(), b.field.refField()));
            fields.add(config.refLabelOf(b.field.refPanel(), b.field.displayField()));
            for (var item : config.buildRefMap(b.source, b.field)) fields.add(item.get("from"));
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        boolean archived = archivedOnly();
        if (data.get("list") instanceof List<?> list) {
            for (Object value : list) {
                if (!(value instanceof Map<?, ?> doc)) continue;
                // 分页取号后若发生撤档，不能把重新加载的草稿投影给参照方。
                if (archived && !"已归档".equals(doc.get("单据状态"))) continue;
                var row = select(doc, fields);
                if (!detail.isEmpty() && doc.get("detail") instanceof Map<?, ?> tabs) {
                    var result = new LinkedHashMap<String, Object>();
                    for (String key : List.of("items", "children")) {
                        if (tabs.get(key) instanceof List<?> items) {
                            List<Map<String, Object>> lines = new ArrayList<>();
                            for (var item : items) if (item instanceof Map<?, ?> line) lines.add(select(line, detail));
                            result.put(key, lines);
                        }
                    }
                    row.put("detail", result);
                }
                rows.add(row);
            }
        }
        return Map.of("list", rows, "totalSize", data.getOrDefault("totalSize", rows.size()));
    }

    private static Map<String, Object> select(Map<?, ?> row, Set<String> labels) {
        Map<String, Object> out = new LinkedHashMap<>();
        row.forEach((key, value) -> {
            if (key instanceof String label && labels.contains(label)) out.put(label, value);
        });
        return out;
    }
}
