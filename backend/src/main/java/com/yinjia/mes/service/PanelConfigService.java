package com.yinjia.mes.service;

import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 面板配置生成器:以 yj_panel/yj_field 元数据生成 light-mes 面板配置 JSON。
 * 生成的结构完全对齐 light-mes 前端契约(metadata/panelPageDto/dataSchema/detail)。
 *
 * 多语言(ADR-0001):dataName/panelState/buttonName 等数据键保持中文不变;
 * 显示名(displayName/columnAliases/panelName/页签名)按请求 locale(Accept-Language,
 * 经 Spring LocaleContextHolder 解析)选择 label_en/panel_name_en,缺省回退中文。
 */
@Service
public class PanelConfigService {

    /** 诊断日志(行标题/指标列保存链路的可见性:配置坏了宁可在日志里说清楚,也别静默不生效) */
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(PanelConfigService.class);

    private final PanelRegistry registry;
    private final JdbcTemplate jdbc;
    private final TranslationService translations;
    private final CalcRuleService calcRules;
    /**
     * 单位精度快照(2026-11-09):随面板配置下发 `unitDecimals`(单位名/编码小写 → 小数位数),
     * 前端数量输入/显示按它走 —— 个/卷=0、kg/米=3,与后端保存/过账的取整口径同源。
     */
    private final BatchService batchService;
    /**
     * 角色字段视图(2026-11-13):同一面板按角色叠加"显示/隐藏"。
     * 只在这里取一次覆盖 {@link PanelFieldViewService#applyTo},下游(fieldSpec/buildGridColumns/
     * fieldsAt)全部照旧 —— 所以界面、查询、导出自动一致,前端渲染代码零改动。
     */
    private final PanelFieldViewService fieldView;

    public PanelConfigService(PanelRegistry registry, JdbcTemplate jdbc, TranslationService translations,
                              CalcRuleService calcRules, BatchService batchService,
                              PanelFieldViewService fieldView) {
        this.registry = registry;
        this.jdbc = jdbc;
        this.translations = translations;
        this.calcRules = calcRules;
        this.batchService = batchService;
        this.fieldView = fieldView;
    }

    /** 当前请求的目标语言键(en/ja/ko/...;zh 系=zh)。 */
    private static String localeKey() {
        return TranslationService.localeKey(LocaleContextHolder.getLocale());
    }

    /** 当前请求是否要求非中文界面。 */
    private static boolean isForeign() {
        String key = localeKey();
        return !"zh".equals(key);
    }

    /** 字段标签译名(中文原文→当前语言)。 */
    private Map<String, String> fieldDict() {
        return isForeign() ? translations.scope(localeKey(), "field") : Map.of();
    }

    /** 面板名译名。 */
    private Map<String, String> panelDict() {
        return isForeign() ? translations.scope(localeKey(), "panel") : Map.of();
    }

    // ---------- 配置生成 ----------

    public Map<String, Object> getPanelConfig(String panelCode) {
        return buildConfig(registry.panel(panelCode));
    }

    /**
     * {@code roleView=false} = 按「系统整体」出配置(界面设置里"字段视图=系统整体"时用)。
     * 默认 true:叠上本角色的显示/隐藏覆盖(无覆盖时 {@link PanelFieldViewService#applyTo}
     * 原样返回同一个对象,零开销)。
     */
    public Map<String, Object> getPanelConfig(String panelCode, boolean roleView) {
        return buildConfig(registry.panel(panelCode), roleView);
    }

    public Map<String, Object> buildConfig(PanelRegistry.PanelDef def) {
        return buildConfig(def, true);
    }

    public Map<String, Object> buildConfig(PanelRegistry.PanelDef def, boolean roleView) {
        // 角色字段视图:只换字段清单的 hidden/visible,其余一律原样(2026-11-13)
        PanelRegistry.PanelDef view = roleView ? fieldView.applyTo(def) : def;
        Map<String, Object> out = "archive".equals(view.mode()) ? buildArchiveConfig(view) : buildDocConfig(view);
        // 单位精度快照(2026-11-09):所有面板一份,前端数量输入/显示按单位小数位走。
        // 放顶层而不是 metadata:metadata 在档案/单据两条构建路径里各有一份,这里一次挂全。
        try {
            out.put("unitDecimals", batchService.unitDecimalsSnapshot());
        } catch (RuntimeException e) {
            // 精度表取不到不阻断面板加载:前端按缺省 2 位显示
            out.put("unitDecimals", Map.of());
        }
        return out;
    }

    /**
     * 基础档案:严格 light-mes「单单据面板」结构(docs/frontend/前端面板设计.md §八,基准 DEPT):
     * queryFields=[],dataSchema 仅"备注",全部业务字段在 detail.tabs 单页签,
     * gridTabs=面板名+"明细" / rowSource=rows,panelState=状态(启用/已作废)。
     */
    private Map<String, Object> buildArchiveConfig(PanelRegistry.PanelDef def) {
        boolean foreign = isForeign();
        String panelDisplay = foreign ? panelDict().getOrDefault(def.name(), def.name()) : def.name();
        // 明细页签标题(2026-11-19,数据驱动):yj_panel.config 声明了 "detailTabLabel" 就用它
        // (现役唯一消费者:SAMPLE_REG ⇒「内部检测目录」),否则沿用「面板名 + 明细」。
        // 列表 gridTabs 与 detail.tabs 共用这一个变量 —— 一处声明、两处同源,前端不会出现两个标题。
        String declaredTabLabel = def.detailTabLabel();
        String tabLabel = declaredTabLabel != null
                ? declaredTabLabel
                : panelDisplay + ("ja".equals(localeKey()) ? " 明細" : foreign ? " Details" : "明细");
        String tabKey = def.tabKey();

        List<Map<String, Object>> detailFields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fields()) {
            Map<String, Object> spec = fieldSpec(def, f);
            spec.put("isRequired", f.required());
            detailFields.add(spec);
        }
        if (MaterialSubstituteService.PANEL.equals(def.code())) SubstituteCatalog.load(jdbc).applyTo(detailFields);
        Map<String, Object> gridInfo = buildGridColumns(def.fields());

        List<Map<String, Object>> buttonGroups = new ArrayList<>();
        buttonGroups.add(group("新增", List.of("新增")));
        buttonGroups.add(group("修改", List.of("修改")));
        // 保存组:「保存」= 落库并按面板语义流转(归档面板:管理员保存即归档 / 普通用户自动提交审批);
        // 「保存为草稿」= 只落库不流转(markSaved=false,见 ButtonService)。
        // 用户口径(2026-09-20):侧边栏要同时给「保存(草稿)」与「保存(提交)」两条路,
        // 否则文书面板存一半就必须送审(DOC_ARCHIVE_PANELS 上「保存」会自动归档/送审)。
        // 动作在组里的位置决定侧边栏主按钮与下拉:第一个 = 主按钮,其余进 ▼ 菜单
        // ⇒ 主按钮保持「保存」(即提交),草稿落在下拉,不改变既有主路径的点击习惯。
        buttonGroups.add(group("保存", List.of("保存", "保存新增", "保存为草稿")));
        buttonGroups.add(group("删除", List.of("删除", "删除单据")));
        buttonGroups.add(group("查找", List.of("查找", "刷新")));
        buttonGroups.add(group("打印", List.of("打印", "预览")));
        // 档案二维码标签入口(勾选即打):工具栏「打印」之后(远端已决策档案面板不提供导入,导入组移除后即紧跟打印),
        // 前端按 qrLabelKey 列勾行(跨页保留)→ 前端 print-formats 本地生成 75×100mm 标识卡。
        // INV(2026-09-24 改版,用户拍板):80×80 旧版式(物料编码/名称/规格+QR=存货编码)改为
        // 75×100 七字段版式(订单编号/供应商名称/物料编码/物料规格/数量/批次/生产日期,后四类手填),
        // 二维码=公司代码@物料编码[@批号];printProductCards 本地生成,原 /report/qr-label 暂留可回滚。
        // WHLOC 仓位(2026-09-28;2026-10-08 库位→仓位术语统一):与商品同款勾选即打形态,
        // 卡面=仓位字段(仓库/仓位地址/仓位编码,不含商品字段),
        // 二维码=仓库编码@仓位编码(2026-10-18 去地址段,printLocationCards);行键=仓库+仓位编码 复合(同码多仓不串选)。
        boolean qrLabel = "INV".equals(def.code()) || "WHLOC".equals(def.code());
        if (qrLabel) buttonGroups.add(group("二维码标签", List.of("二维码标签")));
        // 导入仅限单据面板(档案面板不提供导入)
        // buttonGroups.add(group("导入", List.of("下载模板", "导入")));
        buttonGroups.add(group("更多", List.of("复制", "表格调整", "导出", "退出")));
        // 分类管理入口(金蝶同款交互):客户/供应商/商品 档案从工具栏进分类维护,分类面板不占左侧导航
        String classifyPanel = switch (def.code()) {
            case "KHDA" -> "CUSGRP"; case "GFDA" -> "SUPGRP"; case "INV" -> "MATGRP"; default -> null;
        };
        String classifyTitle = null;
        if (classifyPanel != null) {
            try { classifyTitle = registry.panel(classifyPanel).name(); } catch (Exception ignored) { }
            if (classifyTitle != null) buttonGroups.add(group("分类管理", List.of("分类管理")));
        }
        // 字段管理(动态字段/备用列池,规格 §10):紧跟表格调整之后;入口全员下发、前端对非 admin 隐藏,
        // 写操作的服务端真闸门是 requireAdmin(G5)。archive 面板与 doc 面板各自注入(buildDocConfig 同款)。
        for (Map<String, Object> g : buttonGroups) {
            @SuppressWarnings("unchecked")
            List<String> gActions = (List<String>) g.get("actions");
            int anchor = gActions.indexOf("表格调整");
            if (anchor >= 0 && !gActions.contains("字段管理")) {
                List<String> merged = new ArrayList<>(gActions);
                merged.add(anchor + 1, "字段管理");
                g.put("actions", merged);
            }
        }

        List<Map<String, Object>> panelButtons = new ArrayList<>();
        for (String b : List.of("新增流程", "删除", "刷新", "保存", "放弃")) {
            panelButtons.add(Map.of("buttonName", b));
        }

        Map<String, Object> gridTab = new LinkedHashMap<>();
        gridTab.put("label", tabLabel);
        gridTab.put("rowSource", "rows");
        gridTab.put("columns", gridInfo.get("columns"));
        if (!((Map<?, ?>) gridInfo.get("columnAliases")).isEmpty()) {
            gridTab.put("columnAliases", gridInfo.get("columnAliases"));
            gridTab.put("displayToKey", gridInfo.get("displayToKey"));
        }
        if (gridInfo.get("columnGroups") != null) gridTab.put("columnGroups", gridInfo.get("columnGroups"));

        Map<String, Object> tablePage = new LinkedHashMap<>();
        tablePage.put("tableName", panelDisplay + (foreign ? " List" : "列表"));
        // 与 buildDocConfig 同款:下发 yj_panel.page_size(2026-09-28 补)。此前档案分支漏了这个键,
        // 导致 page_size 对档案面板在配置层"不存在"——前端 archPageSize 只能硬编码 50,元数据旋钮失效。
        if (def.pageSize() != null) tablePage.put("pageSize", def.pageSize());
        // 查询字段(2026-09-20):档案/单单据面板是"一张虚拟单据 + 全量明细行",表头只剩「备注」,
        // 原来这里硬编码空列表 → 「查询」弹窗没有任何可用条件;改为取元数据里登记了 query 位的常规字段
        // (migrate-basedata-query-fields.sql 给每个基础资料面板挑了 ≤6 个:编码/名称/规格/分类/停用…)
        List<Map<String, Object>> singleQueryFields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("query")) singleQueryFields.add(fieldSpec(def, f));
        tablePage.put("queryFields", singleQueryFields);
        tablePage.put("gridTabs", List.of(gridTab));
        tablePage.put("topBarBtn", List.of(
                Map.of("buttonName", "新增流程"), Map.of("buttonName", "删除"), Map.of("buttonName", "刷新")));
        tablePage.put("rowOperationBarBtn", List.of());
        tablePage.put("events", List.of());

        Map<String, Object> formPage = new LinkedHashMap<>();
        formPage.put("formName", panelDisplay);
        formPage.put("fieldNames", "备注");
        formPage.put("bottomOperationBarBtn", List.of(
                Map.of("buttonName", "保存"), Map.of("buttonName", "删除"), Map.of("buttonName", "放弃")));
        formPage.put("events", List.of());

        Map<String, Object> pageDto = new LinkedHashMap<>();
        pageDto.put("formPages", List.of(formPage));
        pageDto.put("tablePages", List.of(tablePage));

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("panelCode", def.code());
        metadata.put("panelName", panelDisplay);
        metadata.put("panelCategory", def.category());
        metadata.put("singleDoc", true);
        if (def.config() != null && (def.config().contains("\"showRowNumber\"") || def.config().contains("\"detailRefs\"")
                || def.config().contains("\"archiveHint\"") || def.config().contains("\"gridOnly\""))) {
            try {
                var config = JSON.readTree(def.config());
                if (config.path("showRowNumber").asBoolean()) metadata.put("showRowNumber", true);
                if (config.path("gridOnly").asBoolean()) metadata.put("gridOnly", true);
                if (config.hasNonNull("archiveHint")) metadata.put("archiveHint", config.path("archiveHint").asText());
                // 同一档案多次引用同一参照时，只带回声明的名称列，防止串写另一格或备注。
                var targets = new java.util.HashSet<String>();
                for (var spec : detailFields) {
                    if (!spec.containsKey("refField")) continue;
                    var option = config.path("detailRefs").path(String.valueOf(spec.get("dataName")));
                    if (option.isObject() && config.path("refColumns").isArray())
                        spec.put("refColumns", config.path("refColumns"));
                    String target = option.path("carryTo").asText("");
                    if (option.path("joinCodes").asBoolean()) {
                        spec.put("joinCodes", true);
                        spec.remove("refMap");
                    } else if (def.byLabel(target) != null && spec.get("displayField") != null) {
                        spec.put("singleRef", true);
                        spec.put("refMap", List.of(Map.of("from", spec.get("displayField"), "to", target)));
                        targets.add(target);
                    }
                }
                for (var spec : detailFields)
                    if (targets.contains(spec.get("dataName")) && Boolean.TRUE.equals(spec.get("readonly")))
                        spec.put("computed", true);
            } catch (com.fasterxml.jackson.core.JsonProcessingException ex) {
                LOG.warn("档案 {} 列配置无效", def.code(), ex);
            }
        }
        metadata.put("panelState", Map.of(
                "dataName", "状态",
                "dataType", "STRING",
                "defaultOptions", List.of("启用", "已作废")));
        metadata.put("panelButtons", panelButtons);
        metadata.put("buttonGroups", buttonGroups);
        // 唯一键声明(2026-10-16):yj_panel.config 里写了 "uniqueKeys" 才下发。
        // 前端(PanelxList)据此在保存前对**已载入的全量行**即时查重;后端 ButtonService.saveArchive
        // 用同一份声明做落库前预检 —— 一处声明,两端同源(契约见 docs/frontend/前端面板设计.md)。
        java.util.List<java.util.List<String>> uniqueKeys = def.uniqueKeys();
        if (!uniqueKeys.isEmpty()) metadata.put("uniqueKeys", uniqueKeys);
        if (classifyPanel != null && classifyTitle != null) {
            metadata.put("classifyPanel", classifyPanel);   // 前端「分类管理」跳转目标面板码
            metadata.put("classifyTitle", classifyTitle);   // 页签标题
        }
        if (qrLabel) {
            // 前端二维码标签勾选列的行键(编码列)
            // 2026-10-08:WHLOC 的编码列随库位→仓位术语统一改名(库位编码→仓位编码),此处数据键同步;
            //   面板码 WHLOC 不变(菜单/权限/URL 都按 panel_code 走),故判断条件无需改。
            metadata.put("qrLabelKey", "INV".equals(def.code()) ? "存货编码" : "仓位编码");
            if ("WHLOC".equals(def.code())) {
                // 仓位标签勾选行键=仓库+仓位编码 复合(仓位编码按仓内唯一,同码多仓不串选)
                metadata.put("qrLabelScopeKey", "仓库");
                // 前端分发:whloc → printLocationCards(仓位标识卡,二维码=仓库编码@仓位编码)
                metadata.put("qrLabelKind", "whloc");
            }
        }
        metadata.put("panelPageDto", pageDto);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("metadata", metadata);
        // dataSchema 仅"备注"(单单据规范:业务数据全部位于明细页签)
        out.put("dataSchema", Map.of("fields", List.of(remarkField())));
        Map<String, Object> detail = new LinkedHashMap<>();
        Map<String, Object> tab = new LinkedHashMap<>();
        tab.put("key", tabKey);
        tab.put("label", tabLabel);
        tab.put("fields", detailFields);
        tab.put("isRequired", false);
        detail.put("tabs", List.of(tab));
        out.put("detail", detail);
        return out;
    }

    private Map<String, Object> remarkField() {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("dataName", "备注");
        f.put("dataType", "文本");
        return f;
    }

    /** 单据/平表面板配置(与 light-mes 单据结构一致) */
    private Map<String, Object> buildDocConfig(PanelRegistry.PanelDef def) {
        boolean doc = def.isDoc();
        boolean flat = "flat".equals(def.mode());
        boolean foreign = isForeign();
        String panelDisplay = foreign ? panelDict().getOrDefault(def.name(), def.name()) : def.name();
        Map<String, String> fixed = foreign ? translations.translate(localeKey(), List.of("明细", "列表", "汇总")) : Map.of();
        String detailLabel = foreign ? fixed.getOrDefault("明细", "Details") : "明细";
        String listSuffix = foreign ? " " + fixed.getOrDefault("列表", "List") : "列表";
        String summaryLabel = foreign ? fixed.getOrDefault("汇总", "Summary") : "汇总";

        // 查询字段
        List<Map<String, Object>> queryFields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("query")) {
            queryFields.add(fieldSpec(def, f));
        }
        // 表头字段(dataSchema)
        List<Map<String, Object>> headerFields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
            Map<String, Object> spec = fieldSpec(def, f);
            spec.put("isRequired", f.required());
            headerFields.add(spec);
        }
        // 明细字段(detail.tabs + gridTabs)
        List<Map<String, Object>> detailFields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) {
            Map<String, Object> spec = fieldSpec(def, f);
            spec.put("isRequired", f.required());
            detailFields.add(spec);
        }
        // 平表模式:全部字段直接作为网格列
        List<Map<String, Object>> gridFields = flat
                ? def.fields().stream().map(f -> fieldSpec(def, f)).toList() : detailFields;

        // 工具栏按钮组:PANDA 一比一(单据=PANDA_BUTTONS 按面板复刻;报表=查询/打印/更多)。
        // - 查询组动作(查询/查找)由前端 toolbarGroups 剥除并与独立「查询」按钮去重——查询方案保留;
        // - 「更多」组保留 表格调整(列自定义);
        // - 审核+审批 双组经前端 normalizeApprovalGroups 归一为一个审批组(动作并集);
        // - 无 PANDA 基准的面板(旧单据/派工等)维持原 light-mes 组。
        List<String> flatButtons = flat ? List.<String>of()
                : doc ? List.of("新增流程", "删除", "刷新")
                : List.of("新增", "保存", "删除", "刷新");
        List<Map<String, Object>> buttonGroups = new ArrayList<>();
        List<String[]> panda = PANDA_BUTTONS.get(def.code());
        // 灰色占位动作(选单无流转来源 / 生单无已实现链路)——前端 isDisabled 据此恒置灰
        List<String> disabledActions = new ArrayList<>();
        if (flat) {
            // 报表(明细/统计表)统一:查询|查询,刷新 + 打印|打印,预览,导出 + 更多|发送邮件,表格调整,退出
            buttonGroups.add(group("查询", List.of("查询", "刷新")));
            // 库存明细的月结按钮(2026-10-15 用户口径「放出来,不要在更多里面」):
            // **一个动作一个组** —— 前端按组渲染,单动作组就是一颗可见按钮;塞进「更多」会变成下拉项。
            if (java.util.Set.of("FINISH_PICK_LOG","FINISH_MOVE_LOG").contains(def.code()))
                buttonGroups.add(group("撤销作业", List.of("撤销作业")));
            if (MONTH_CLOSE_PANELS.contains(def.code())) {
                buttonGroups.add(group("批次仓位", List.of("批次仓位")));
                buttonGroups.add(group("上月月结", List.of("上月月结")));
                buttonGroups.add(group("取消月结", List.of("取消月结")));
                // 「统一预警」(用户 2026-10-15 当日改口径:「统一预警是对所有数据的,要放在按钮栏那里,
                // 点击给弹窗」):**单动作组**放进按钮栏(不是「更多」下拉),位置 = 取消月结之后、打印之前。
                // 点击走前端弹窗 ⇒ POST /api/stock/warn/setAllData(不按物料过滤:勾了仓库刷该仓库,否则全量)。
                buttonGroups.add(group("统一预警", List.of("统一预警")));
            }
            buttonGroups.add(group("打印", List.of("打印", "预览", "导出")));
            // 条码三面板:打印标签(2026-10-18)——前端本地出纸(二维码+卡面),服务端只记留痕。
            // 单动作单组:前端按组渲染成一颗可见按钮(塞进「更多」会变下拉,用户找不到)。
            if (BARCODE_PANELS.contains(def.code())) {
                // 组名=动作名:工具栏单动作组把**组名**渲染成按钮文字("标签"会让人以为是筛选,
                // 实测 2026-10-18 用户看不到"打印标签"),故组名直接叫「打印标签」。
                buttonGroups.add(group("打印标签", List.of("打印标签")));
            }
            // 库存三报表的金额列读 inv_cost_ledger(移动加权成本),口径=物化值,需可手工重算:
            // 审核钩子覆盖走 ButtonService 的审核,但金蝶同步等旁路写入不经过审核动作。
            // 插在 表格调整 之前——其后的「表头调整」是按 表格调整 的位置注入的,不能打乱。
            buttonGroups.add(group("更多", flatMoreActions(def.code())));
        } else if (doc && panda != null) {
            for (String[] g : panda) {
                // 出厂检验报告入口(2026-11-01):用户口径「同时当前实现方式不改变,让当前勾选对应的
                // 销售出库单时候能转跳到当前这个出厂检验报告来进行操作这种实现我感觉会好一点。」
                // ⇒ 2026-10-30 的后端生成逻辑(OqcReportService / OqcReportController,一份报告=一个产品)
                //   **一字不动**,只给销售出库单的工具栏补一颗入口:
                //   点击 → 勾选出库明细行 → /api/oqc/generate 建报告草稿 → 前端跳到 QC_OQC_REPORT
                //   并打开第一张新单继续填/审批/打印。
                // ⚠ 2026-11-01 09:46 用户口径(截图圈住独立的「生成出厂检验报告」)：「把销售出库单里这个
                //   改到当前的打印按钮里面」⇒ 不再单独成组,改为**放进「打印」组的下拉**
                //   (主按钮仍是「打印」;下拉 = 预览 / 导出 / 生成出厂检验报告)。
                //   动作名=按钮名(中文数据键,ADR-0001 永不翻译);def.code() 判定保证其它面板下发面 0 变化。
                if ("SALE_OUT".equals(def.code()) && "打印".equals(g[0])) {
                    // ⚠ panda 数组口径 = {组名, 动作1, 动作2, ...} ⇒ actions 取 subList(1) 再追加
                    // (动作1 与组名同名「打印」,主按钮仍是「打印」;
                    //  下拉 = 预览 / 导出 / 出货单 / 生成出厂检验报告)
                    // 2026-11-28 加「出货单」(用户口径「销售出库要打印报表,需求是分批次号的明细,
                    //   根据同一物料成一行来打印」):前端 PanelxList 按动作名本地出纸,
                    //   版式与合并规则在 frontend/src/business/shipNote.js;后端只负责下发这颗按钮。
                    List<String> acts = new ArrayList<>(List.of(g).subList(1, g.length));
                    acts.add("出货单");
                    acts.add("生成出厂检验报告");
                    buttonGroups.add(group(g[0], acts));
                    continue;
                }
                buttonGroups.add(group(g[0], List.of(g).subList(1, g.length)));
                if ("选单".equals(g[0]) && !SELECT_FLOWS.containsKey(def.code())) {
                    disabledActions.addAll(List.of(g).subList(1, g.length));
                }
                if ("生单".equals(g[0])) {
                    for (int i = 1; i < g.length; i++) {
                        if (pushTarget(def.code(), g[i]) == null) disabledActions.add(g[i]);
                    }
                }
            }
        } else {
            // 无 PANDA 基准(旧单据/派工等):同样遵守 选单在新增后 / 生单在审核后 的固定位置
            buttonGroups.add(group("新增", List.of("新增")));
            // 复制单据(2026-11-23 用户口径,只有 4 张单据)——
            //   用户原话:「给立项申请表、产品信息表、外部开发、非开发样品申请单,这 4 个单据都需要一个
            //   单据复制功能,就是复制单据内容为一个新的草稿……自动生成的单据编号还是按新的单据规则生成」。
            //   位置:紧挨「新增」之后(单动作组 ⇒ 侧栏渲染成一颗独立按钮,不用展开下拉);
            //   动作名用「复制单据」而不是列表页通用的「复制」—— 后者是 PANDA 工具栏的整单复制,
            //   前端 APPROVAL_SIDE_EXCLUDE 也把「复制」排除了,沿用会让文书侧栏永远看不到它。
            //   判据 = 后端白名单 ButtonService.COPY_DOC_PANELS(两处必须同源,单测钉住)。
            if (ButtonService.COPY_DOC_PANELS.contains(def.code())) {
                buttonGroups.add(group("复制单据", List.of("复制单据")));
            }
            if (SELECT_FLOWS.containsKey(def.code())) {
                buttonGroups.add(group("选单", List.of("选单")));
            } else {
                buttonGroups.add(group("选单", List.of("选单")));
                disabledActions.add("选单");
            }
            // 保存组:「保存」= 落库并按面板语义流转(归档面板:管理员保存即归档 / 普通用户自动提交审批);
            // 「保存为草稿」= 只落库不流转(markSaved=false,见 ButtonService)。
            // 用户口径(2026-09-20):侧边栏要同时给「保存(草稿)」与「保存(提交)」两条路 ——
            //   没这条动作时,文书面板存一半就必须送审(DOC_ARCHIVE_PANELS 上「保存」会自动归档/送审)。
            // 位置:第一个动作 = 侧边栏主按钮,其余进 ▼ 下拉 ⇒ 主按钮仍是「保存」(即提交),
            //   草稿落在下拉,不改变既有主路径的点击习惯(与 PANDA_BUTTONS 各单据的写法一致)。
            buttonGroups.add(group("保存", List.of("保存", "保存为草稿")));
            // 删除组:「删除」= 进入明细行勾选删除模式(删行);「删除单据」= 删整张单据
            // (前端 engine.deleteForms → ButtonService.delete:doc 面板草稿直接作废,
            //  已审核抛「仅草稿状态可删除(已审核请先弃审)」,不会误删已审核单)。
            // 额外下发「删除单据」的面板见 DELETE_DOC_PANELS:
            //   · 三张工序检验单(2026-10-14 用户口径「为当前的检验单增加删除中的删除单据的按钮」;
            //     当时四张,2026-10-16 成型/切炭下架后剩组装/制程/首件);
            //   · 工艺路线 ROUTE(2026-10-29 用户口径「给这个工艺路线下发删除单据」)。
            // 其余无 PANDA 基准的面板维持原样(不扩大改动面)。
            buttonGroups.add(group("删除", DELETE_DOC_PANELS.contains(def.code())
                    ? List.of("删除", "删除单据")
                    : List.of("删除")));
            // 2026-10-21 用户口径(物料清单):「把物料清单的审批换成修改」——
            //   它是自助维护型基础数据,保存即归档、没有审批流,工具栏不该出现审批组。
            //   「修改」**不在工具栏加按钮**:文书面板的修改闭环由 metadata.docArchive 驱动
            //   (前端 PanelxList 的「申请修改 / 修改记录」组,见 PanelxList.vue 修改组注释),
            //   而工具栏本身会过滤掉 修改 这个动作(PanelxList.vue:3159,自 2026-10-07 单据卡片下线起)。
            //   WLBOM 已登记进 ButtonService.DOC_ARCHIVE_PANELS ⇒ docArchive=true ⇒ 侧栏自动出现修改入口。
            // WLBOM(物料清单)2026-10-29:**保存即归档(要归档)+ 单独一个「修改」按钮退回草稿**。
            //   用户口径:「肯定是要能保存归档的,但是加上一个修改按钮,点击之后就退回草稿状态,
            //   然后就可以继续修改了,修改完再保存就行了」。
            //   ⇒ 审批组仍然不出(它没有审批流),但**多一个「修改」组**放在「删除」之后。
            if (!com.yinjia.mes.service.ButtonService.SELF_MAINTAINED_PANELS.contains(def.code())) {
                buttonGroups.add(group("审批", List.of("审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审")));
            }
            // 自助维护型面板(物料清单):归档后靠它退回草稿 —— 后端 ButtonService.selfModify。
            if (com.yinjia.mes.service.ButtonService.SELF_MAINTAINED_PANELS.contains(def.code())) {
                buttonGroups.add(group("修改", List.of("修改")));
            }
            buttonGroups.add(group("生单", List.of("生单")));
            disabledActions.add("生单");
            // ⚠ 出厂检验报告(QC_OQC_REPORT)不在这里补「打印」组:2026-11-01 第三轮该面板已改为
            // approval-layout 纸面(前端 QcOqcSheet.vue,与首件检验单同形态)—— 工具栏整条不渲染,
            // 打印走侧栏「打印」(printApprovalSheet,打的就是屏幕上那张受控表单纸),
            // 导出 PDF/Excel 走「导出」弹窗 → 服务端受控表单报表(reports/qc_oqc.jrxml)。
            // 上一轮加的那组「打印|预览」因此是死配置(按钮永远不渲染),已删,别再补回来。
            buttonGroups.add(group("刷新", List.of("刷新")));
            // 物料清单(WLBOM)的 Excel 批量导入(2026-10-21):扫码领料要按 BOM 展开「该领哪些料」,
            // 而金蝶侧 BOM 接口实测 count=0(3878 个商品一个 BOM 都没建)、MES 自建 bs_bom 已下架、
            // mate 只剩 T382 一个产品 ⇒ 唯一可行路径是**在本面板批量录入**。导入组插在「更多」之前,
            // 与其它单据面板(采购订单/采购入库等)的「导入」位置一致;按钮动作走前端 ImportDialog,
            // 识别明细字段(子件代码/子件名称/标准用量…)后追加到当前单明细。
            if (IMPORTABLE_PANELS.contains(def.code())) {
                buttonGroups.add(group("导入", List.of("导入")));
            }
            // 2026-11-23：这 4 张单据改用服务端「复制单据」（整单另存为新草稿，见
            //   ButtonService.copyDocToDraft），把旧的「更多 → 复制」从工具栏撤掉 ——
            //   旧路径是前端 getFormDescriptor + 删字段再调「保存」，对文书面板会直接走
            //   「保存=提交/归档」，用户很容易点错并以为"复制过来内容不全"。
            buttonGroups.add(group("更多", COPY_DOC_PANELS.contains(def.code())
                    ? List.of("表格调整", "导出", "退出")
                    : List.of("复制", "表格调整", "导出", "退出")));
        }

        // 「审核」(直接审核:草稿 → 已审核,一步到位)是**每张单据面板都要有**的按钮 ——
        // 2026-11-13 用户口径「单据的按钮界面都需要加上这个按钮」;前端 PanelxList 会把它从审批组里
        // **提出来**单独成一颗工具栏按钮(hoistDirectAudit,紧挨在「审批 ▼」左边)。
        // 但 T+/出入库那一代面板的审批组写的是 {"审核","提交审批","审批通过",…}:**组名**叫「审核」,
        // 组内却没有「审核」这个动作;而前端 engine.normalizeApprovalGroups 只把"工作流固定动作之外的
        // extras"留下来 ⇒ 这些单的工具栏永远少一颗「审核」,自填自审的角色只能"展开审批 ▼ → 审批通过"。
        // 2026-11-17 用户报障「采购入库单没有审核按钮,还有检查别的面板是否都有」时实测:
        //   79 张 doc 面板里 67 张有, **10 张没有** —— 采购入库/产成品入库/销售出库/销售退货/材料出库/
        //   生产退料/其他入库/其他出库/调拨/盘点(= 全部 T+ 式出入库单);另外 2 张
        //   (SUPPLIER_PU_ORDER 只有查询+打印、WLBOM 自助维护无审批流)本就没有审批组,不补。
        // 故在**组装完按钮组之后**统一补一道,而不是逐面改 PANDA_BUTTONS 里那 10 处字面量 ——
        // 逐面改的做法每新增一张 T+ 单就会再漏一次(这次漏的就是整批)。真闸门仍在服务端
        // ButtonService.audit():审批权(∪本人自审)、已提交审批不可直审、两级审批面板拒绝直审。
        if (!flat && doc) ensureDirectAuditAction(buttonGroups);

        List<Map<String, Object>> panelButtons = new ArrayList<>();
        for (String b : flatButtons) panelButtons.add(Map.of("buttonName", b));

        // gridTabs:明细列(按 visible 过滤 + alias 别名)
        List<PanelRegistry.FieldDef> gridFieldDefs = flat ? def.fields() : def.fieldsAt("detail");
        Map<String, Object> gridInfo = buildGridColumns(gridFieldDefs);
        List<Map<String, Object>> gridTabs = new ArrayList<>();
        Map<String, Object> main = new LinkedHashMap<>();
        main.put("label", flat ? panelDisplay : detailLabel);
        main.put("rowSource", "items");
        main.put("columns", gridInfo.get("columns"));
        if (!((Map<?, ?>) gridInfo.get("columnAliases")).isEmpty()) {
            main.put("columnAliases", gridInfo.get("columnAliases"));
            main.put("displayToKey", gridInfo.get("displayToKey"));
        }
        if (gridInfo.get("columnGroups") != null) main.put("columnGroups", gridInfo.get("columnGroups"));
        gridTabs.add(main);

        // 汇总页签(对齐 PANDA 双层契约之一:gridTabs 第二项 summary=true)。
        // 列表页出现 明细|汇总 页签切换:前端按 存货/产品/材料 分组,数量金额列合计,尾行总计。
        List<PanelRegistry.FieldDef> measureFields = doc ? measuresOf(gridFieldDefs) : List.of();
        if (!measureFields.isEmpty()) {
            Map<String, Object> sum = new LinkedHashMap<>();
            sum.put("label", summaryLabel);
            sum.put("rowSource", "items");
            sum.put("summary", true);
            sum.put("columns", summaryColumns(gridFieldDefs));
            gridTabs.add(sum);
        }

        Map<String, Object> tablePage = new LinkedHashMap<>();
        tablePage.put("tableName", panelDisplay + listSuffix);
        if (def.pageSize() != null) tablePage.put("pageSize", def.pageSize());
        tablePage.put("queryFields", queryFields);
        tablePage.put("gridTabs", gridTabs);
        tablePage.put("topBarBtn", panelButtons);
        tablePage.put("rowOperationBarBtn", List.of());
        tablePage.put("events", List.of());

        Map<String, Object> pageDto = new LinkedHashMap<>();
        pageDto.put("tablePages", List.of(tablePage));

        Map<String, Object> formPage = new LinkedHashMap<>();
        formPage.put("formName", panelDisplay);
        formPage.put("fieldNames", String.join(",", headerFields.stream().map(f -> String.valueOf(f.get("dataName"))).toList()));
        // 表单底部:PANDA bottomOperationBarBtn 一比一(保存,删除,审核,弃审,+中止类,+放弃);
        // 无 PANDA 基准的沿用 panelButtons+放弃
        List<Map<String, Object>> formButtons;
        if (flat) {
            formButtons = new ArrayList<>();
        } else if (doc && PANDA_BUTTONS.containsKey(def.code())) {
            formButtons = new ArrayList<>();
            for (String b : FORM_BOTTOM.getOrDefault(def.code(), FORM_BOTTOM_DEFAULT)) {
                formButtons.add(Map.of("buttonName", b));
            }
        } else {
            formButtons = new ArrayList<>(panelButtons);
            formButtons.add(Map.of("buttonName", "放弃"));
        }
        formPage.put("bottomOperationBarBtn", formButtons);
        formPage.put("events", List.of());

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("panelCode", def.code());
        metadata.put("panelName", panelDisplay);
        metadata.put("panelCategory", def.category());
        // 报表查询弹窗入口(T+ 同款):进入面板先弹查询条件(日期段必填),关闭弹窗即退出页面;前端 PanelxList 消费
        if (List.of("STOCK_SUMMARY", "STOCK_LEDGER").contains(def.code())) metadata.put("reportQueryDialog", true);
        // 查询区参照字段「输入即查」开关(yj_panel.config 的 queryInputRef,2026-11-13):
        // 用户口径「报工记录中上方的查询不能只是选择查询的,而是可以输入后就查询的形式」⇒ 前端据此把
        // 查询区里只读+放大镜的参照字段改成可输入联想;自由输入时带控制键 `_fuzzy`,后端 appendDirectFilters
        // 对这些字段做 RTRIM(列) LIKE '%值%'(精确选择仍等值)。真源 = yj_panel.config,不加代码。
        // 只下发 true、不下发 false:缺省键 ⇒ 前端按现行为(只可精确选择),所有面板 metadata 形状不变。
        if (def.queryInputRef()) metadata.put("queryInputRef", true);
        metadata.put("singleDoc", panelSingleDoc(def.code()));   // 见 yj_panel.config 的 singleDoc
        metadata.put("autoCodeField", doc ? autoCodeLabel(def) : null);
        // 保存即归档文书面板(真源 ButtonService.DOC_ARCHIVE_PANELS):前端据此放出
        // 「申请修改/修改审批/修改记录」闭环按钮(2026-09-11 起从产品文件 7 面板放开到全部文书归档面板)
        metadata.put("docArchive", ButtonService.DOC_ARCHIVE_PANELS.contains(def.code()));
        // 自助维护型面板(物料清单 WLBOM):保存即归档,归档后侧栏给「修改」按钮直接退回草稿。
        // 前端据 metadata.selfMaintained 出那个按钮(见 PanelxList 的 isSelfMaintainedPanel)。
        metadata.put("selfMaintained", ButtonService.SELF_MAINTAINED_PANELS.contains(def.code()));
        // 产品变更申请单(2026-09-21):按账号部门的**行级编辑门禁**要下发给前端(界面把非本部门行置灰只读)。
        // 真源 = yj_change_dept(纸面部门 ↔ 系统部门映射),与后端 ButtonService.gateChangeDetail 同一张表;
        // 前端拿到的是"我能填哪几个部门行",管理员另行豁免(前端按登录用户 isAdmin 判)。
        if ("RD_CHANGE".equals(def.code())) {
            metadata.put("changeDepts", changeDeptsOfCurrentUser());
        }
        metadata.put("panelState", Map.of(
                "dataName", "单据状态",
                "dataType", "STRING",
                "defaultOptions", List.of("草稿", "已审核", "已完成", "审批中", "已中止", "已作废")));
        metadata.put("panelButtons", panelButtons);
        // 表头调整(与「表格调整」成对,管理表头字段的排序/栏名/显隐):紧跟表格调整之后插入
        for (Map<String, Object> g : buttonGroups) {
            @SuppressWarnings("unchecked")
            List<String> gActions = (List<String>) g.get("actions");
            int at = gActions.indexOf("表格调整");
            if (at >= 0 && !gActions.contains("表头调整")) {
                List<String> merged = new ArrayList<>(gActions);
                merged.add(at + 1, "表头调整");
                g.put("actions", merged);
            }
        }
        // 字段管理(动态字段/备用列池,规格 §10):紧跟表头调整/表格调整之后(buildDocConfig 只服务 doc 面板,
        // archive 面板在 buildArchiveConfig 里另行注入)。
        for (Map<String, Object> g : buttonGroups) {
            @SuppressWarnings("unchecked")
            List<String> gActions = (List<String>) g.get("actions");
            int anchor = gActions.indexOf("表头调整") >= 0 ? gActions.indexOf("表头调整") : gActions.indexOf("表格调整");
            if (anchor >= 0 && !gActions.contains("字段管理")) {
                List<String> merged = new ArrayList<>(gActions);
                merged.add(anchor + 1, "字段管理");
                g.put("actions", merged);
            }
        }
        // 检验项目/检验方案维护(2026-10-09 用户口径):工序检验单就地维护检验标准(受控文件的
        // 项目/标准/方法/取样/处置),入口下发到 WO_INSP_PANELS(2026-10-16 起 = 组装成品检验单 +
        // 制程检验单 + 首件检验单,成型/切炭两张已下架),
        // 紧跟「字段管理」之后;真正的写操作由 QcInspPlanController 以同一面板集把守。
        // 同日追加「选检验项目」:在单据页把标准里的项目**勾选带入**当前明细(表区=检验项目)——
        // 它排在「检验项目维护」之前(先用、后维护)。
        if (WO_INSP_PANELS.contains(def.code())) {
            for (Map<String, Object> g : buttonGroups) {
                @SuppressWarnings("unchecked")
                List<String> gActions = (List<String>) g.get("actions");
                int anchor = gActions.indexOf("字段管理");
                if (anchor >= 0) {
                    List<String> merged = new ArrayList<>(gActions);
                    // 2026-10-09 **合并口径**(用户拍板):原来两个按钮(选检验项目 / 检验项目维护)收敛成同一个
                    // 入口 —— 弹窗两用:上=方案表、下=该项目表(可勾选),勾选后「带入明细」写入本单;
                    // 表头的新增/编辑/停用就地维护标准本身。基础档案里的 QC_ITEM/QC_PLAN 菜单已摘,维护只此一处。
                    // 2026-10-16 第三轮:**首件检验单不要这个入口**(用户口径「去除当前首件检验单中检验项目/
                    //   检验方案的按钮」)—— 它的检验要求有专用来源《成型工艺清单》RD_MOLD_PROC(取成型工艺清单),
                    //   挂上标准库入口只会让品质点错来源。
                    if (!FIRST_INSP_PANEL.equals(def.code()) && !merged.contains("检验项目/检验方案")) {
                        merged.add(anchor + 1, "检验项目/检验方案");
                    }
                    // 2026-10-13:制程检验单再加一个「取出货检验计划」入口(RD_INSP_PLAN)——
                    // 用户口径「实现对应的产品编码就能获取到对应的检验内容进行填入」。
                    // 2026-10-16 扩到**四张检验单**:用户口径「当前成品检验单实现方式需要修改,要能获取到
                    //   出货检验计划中的内容,当前红框内容都需要是能获取到的」+「检验方法需要实现可一一对应」
                    //   —— 四张单的明细列已统一为 检验项目/检验要求/检验方法/检查频率(yj_field 同名),
                    //   与计划表的 控制项目/控制标准及要求/控制方法/检测频率 一一对应,故入口一并下发。
                    if (!merged.contains("取出货检验计划")) {
                        // 首件检验单不在 SHIP_PLAN_PANELS 内(来源是成型工艺清单,不是出货检验计划)
                        if (SHIP_PLAN_PANELS.contains(def.code())) {
                            int at = merged.indexOf("检验项目/检验方案");   // 排在它之前(按产品取现成计划更常用)
                            merged.add(at < 0 ? anchor + 1 : at, "取出货检验计划");
                        }
                    }
                    // 2026-10-16 注:固定组/固定项(外观·端盖两头/管身两侧、尺寸、出货重量)**不再用按钮带入** ——
                    //   用户口径「不要实现使用按钮的形式进行操作,根据当前的实现方式使用组件形式完成对默认
                    //   情况下增加三个检验 外观/尺寸/出货重量」⇒ 改为**明细区分区渲染**(见 PanelxList 的
                    //   isSectioned/archSections):三区默认铺出,固定项以"预置空行"形式常在,点行即落成真行。
                    //   声明(yj_panel.config 的 fixedItems)仍经 metadata.fixedItems 下发给分区视图使用。
                    // 2026-10-15:首件检验单的检验要求来自《成型工艺清单》RD_MOLD_PROC(用户口径
                    //   「检验方式参考成型工艺清单内的检验要求进行编写」)—— 与「取出货检验计划」同位,
                    //   但只下发到这一张单。
                    if (FIRST_INSP_PANEL.equals(def.code()) && !merged.contains("取成型工艺清单")) {
                        int at = merged.indexOf("检验项目/检验方案");
                        merged.add(at < 0 ? anchor + 1 : at, "取成型工艺清单");
                    }
                    // 2026-10-15:制程检验单再加「选生产工单」(用户口径「选择生产工单加工单行号唯一确定
                    // 当前的生产工单」)—— 排在「取出货检验计划」之前:先按工单行建单,再带检验项目。
                    // 通用「选单」不可用(见 QcProcInspController 类注释:来源须已审核 + 须带量明细行 +
                    // 头行映射只认来源表头),故走专用入口。
                    // 2026-11-12:出货检验表观(QC_ASM_INSP)同口径接入(用户口径「同时增加当前出货表观可选
                    //   生产工单,实现方式和出货功能检验的选择工单一致」),入口=/qc/asmInsp,准入=已进入组装/装箱。
                    if (WO_PICK_PANELS.contains(def.code()) && !merged.contains("选生产工单")) {
                        int at = merged.indexOf("取出货检验计划");
                        merged.add(at < 0 ? anchor + 1 : at, "选生产工单");
                    }
                    // 2026-10-16 第三轮:**首件检验单也要能选生产工单**(用户口径「让当前的首件检验单也可以
                    //   选择到生产工单。当前制程检验单中存在实现方式,可以参照制程检验单的实现方式进行」)
                    //   —— 同一个弹窗(按面板分流到 /qc/firstInsp/woLines + fromWoLine),选中一行即按
                    //   「工单号+工单行号」建一张首件检验单草稿(表头带产品/批次/产线/客户,明细按
                    //   《成型工艺清单》预铺),排在「取成型工艺清单」之前:先按工单行建单,再带检验项目。
                    if (FIRST_INSP_PANEL.equals(def.code()) && !merged.contains("选生产工单")) {
                        int at = merged.indexOf("取成型工艺清单");
                        merged.add(at < 0 ? anchor + 1 : at, "选生产工单");
                    }
                    g.put("actions", merged);
                }
            }
        }
        metadata.put("buttonGroups", buttonGroups);
        // 条码三面板(2026-10-18):勾选列行键 =「码内容」(一批一码 ⇒ 一码一行,跨页保留),
        // 前端据此把勾选行交给 QrLabelDialog 本地出纸;打印留痕走 /px/barcode/print。
        if (BARCODE_PANELS.contains(def.code())) {
            metadata.put("qrLabelKey", "码内容");
            metadata.put("qrLabelKind", "barcode");
        }
        // 固定检验项声明(yj_panel.config 的 "fixedItems")下发给前端 —— **现役唯一消费者是报表**
        // (ReportService.fillQcAsmInsp → QcAsmInspReportSupport:声明过的组永远铺出来);
        // 前端那份 metadata 供**分区视图**铺固定项占位行(PanelxList.ensureFixedRows),而 QC_ASM_INSP
        // 已退出 SECTION_PANELS ⇒ 今天拿到它的面板集为空。原先那句「『带入固定检验项』按钮据此落行」
        // 已作废:按钮动作 2026-10-16 就删了(PanelxList 里那条注释留着),别再照它写新代码。
        // 声明式,和 uniqueKeys 一样"加固定项=改一行 JSON、不加代码"(见 PanelDef.fixedItems)。
        if (!def.fixedItems().isEmpty()) {
            List<Map<String, Object>> fixedList = new ArrayList<>();   // ⚠ 名字别叫 fixed:本方法上面已有同名局部变量
            for (PanelRegistry.PanelDef.FixedGroup fg : def.fixedItems()) {
                Map<String, Object> one = new LinkedHashMap<>();
                one.put("group", fg.group());
                one.put("items", fg.items());
                one.put("label", fg.columnLabel());   // 组列名(分区占位行的检验项目名,与报表同源)
                fixedList.add(one);
            }
            metadata.put("fixedItems", fixedList);
        }
        if (!disabledActions.isEmpty()) metadata.put("disabledActions", disabledActions);
        // 行标题/指标列的声明(2026-10-29,见 PanelDef.editableRowLabels/waterIndicators/rowLabels):
        // 现役唯一消费者是功能性滤效 RD_FILTER_EFF 的「原水水质条件」——那个块原本 8 个指标
        // 硬编码在 DataRecordSheet.vue 模板里,增删改名都得改代码。现在改成元数据驱动:
        //   声明了 waterIndicators ⇒ 前端按它铺指标格;声明了 editableRowLabels ⇒ 左侧标题格可改。
        if (!def.waterIndicators().isEmpty()) metadata.put("waterIndicators", def.waterIndicators());
        if (!def.editableRowLabels().isEmpty()) metadata.put("editableRowLabels", def.editableRowLabels());
        if (!def.rowLabels().isEmpty()) metadata.put("rowLabels", def.rowLabels());
        // 新建默认值(2026-10-29 用户口径「密级/文件使用范围默认保密、银嘉内部,可以换」):
        // 后端「新增」建单时已写库,但前端新建后的**本地草稿对象**是空的 ——
        // 不下发就会出现"库里是保密、屏幕上却空着"的错位(本轮实测)。
        if (!def.headDefaults().isEmpty()) metadata.put("headDefaults", def.headDefaults());
        // 状态闸门 + 查询条件区默认收起(2026-11-11,见 PanelDef.statusGate / collapseQueryBar):
        //   检验数据记录明细表要「默认只列已完成检验,勾选后才含正在检验中」——闸门本体在
        //   QueryService 里执行(服务端强制),这里只把声明下发给前端,用来渲染那个复选框;
        //   collapseQueryBar 让条件区默认收起(用户口径「表头做个收缩」)。
        PanelRegistry.PanelDef.StatusGate gate = def.statusGate();
        if (gate != null) {
            Map<String, Object> gm = new LinkedHashMap<>();
            gm.put("field", gate.field());
            gm.put("value", gate.value());
            metadata.put("statusGate", gm);
        }
        if (def.collapseQueryBar()) metadata.put("collapseQueryBar", true);
        if ("QC_INSP".equals(def.code())) {
            metadata.put("inspectionScope", true);
            metadata.put("inspectionReceiptScope", true);
        }
        // 列表「未处理优先」排序能力位(2026-12-03 用户口径):
        //   「多一个可以设置的选项,就是可以选择未处理的先排序再按时间排序还是正常按时间顺序排序」。
        //   未处理 = **不是已审核 或 未转ERP**(二级审核等中间态不单独算),见 QueryService#queryDocs 的口径注释。
        //   只有**参与转ERP链的单据**(单据表上有 是否已转ERP 列)才下发 —— 前端据此决定左栏出不出那个下拉;
        //   不合格品处理单、各类检验单没有这一列 ⇒ 不下发 ⇒ 界面与改动前一模一样。
        //   2026-12-07 追加例外:送料暂收单(QC_RECV)是仓储收货单、前端与采购入库单同款,但**暂收不转ERP**
        //   ⇒ 表上没有那一列而被判掉(用户口径「送料暂收单没有时间和未处理的选项」)。
        //   这类面板登记在 PanelPendingSort(未处理只按"未审核"算),见该类注释。
        if (doc && (hasErpFlagColumn(def) || PanelPendingSort.extra(def.code()))) {
            metadata.put("pendingSort", true);
        }
        // 生单动作 → 目标面板(前端据此判断该动作是否走"分批送料对话框":目标面板配了批次号即分批)
        Map<String, Object> pushTargets = new LinkedHashMap<>();
        for (Map<String, Object> g : buttonGroups) {
            Object acts = g.get("actions");
            if (!(acts instanceof List<?> list)) continue;
            for (Object a : list) {
                String action = String.valueOf(a);
                String t = pushTarget(def.code(), action);
                // 目标必须是真实面板:2026-10-28 起 SO_ORDER「生成生产工单」的目标是页面 WORK_ORDER_LIST
                // (不是 yj_panel),它只用于前端「是否需要分批送料弹窗」判断 —— 页面码不满足该判断,不登记。
                // ⚠ 必须用 find():panel() 找不到是抛异常,写成 panel(t) != null 会当场 400 把整个面板配置打挂
                //   (2026-10-28~10-30 销售订单左栏恒 0 条、右栏空白就是这个)。
                if (t != null && !disabledActions.contains(action) && registry.find(t) != null) pushTargets.put(action, t);
            }
        }
        if (!pushTargets.isEmpty()) metadata.put("pushTargets", pushTargets);
        metadata.put("panelPageDto", pageDto);
        metadata.put("formPages", List.of(formPage));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("metadata", metadata);
        // 选单配置(对齐 T+ SelectVoucher:来源面板/查询字段/列/头行映射全自动生成)
        Map<String, Object> selectConfig = buildSelectConfig(def);
        if (selectConfig != null) out.put("selectConfig", selectConfig);
        out.put("dataSchema", Map.of("fields", headerFields));
        Map<String, Object> detail = new LinkedHashMap<>();
        Map<String, Object> tab = new LinkedHashMap<>();
        tab.put("key", "items");
        tab.put("label", detailLabel);
        tab.put("fields", detailFields);
        // 有明细字段的单据面板:至少需要一行明细才可保存(前端 validateInlineDraft 消费)
        tab.put("isRequired", !detailFields.isEmpty());
        // 自动计算规则(引擎 calculateDetailRow 消费:参照带回与保存时重算)
        List<Map<String, Object>> calcRules = buildCalcRules(def.fieldsAt("detail"));
        if (!calcRules.isEmpty()) tab.put("calc", calcRules);
        // 汇总字段(对齐 PANDA 双层契约之二:detail.tabs[].summaryItems,如 数量合计/金额合计)。
        // 列表页汇总视图据此合计列全集(补齐前端 KNOWN_NUM 未覆盖的 销售金额/折扣金额 等);
        // 表单页明细区出现「明细汇总」子页签(汇总项目/数值 对照,PANDA PxService 同款)。
        if (!measureFields.isEmpty()) {
            List<Map<String, Object>> summaryItems = new ArrayList<>();
            for (PanelRegistry.FieldDef f : measureFields) {
                summaryItems.add(Map.of("label", f.label() + "合计", "field", f.label()));
            }
            tab.put("summaryItems", summaryItems);
        }
        detail.put("tabs", List.of(tab));
        out.put("detail", detail);
        return out;
    }

    /** 数值型判定(yj_field.data_type:小数/整数/数值)。 */
    private static boolean isNumericType(String dataType) {
        if (dataType == null) return false;
        String t = dataType;
        return t.contains("小数") || t.contains("整数") || t.contains("数值");
    }

    /**
     * 汇总度量字段(参与合计的数量/金额类数值列)。
     * 取数值型且名称含 数量/金额/税额/总重 的字段——排除 单价/税率%/换算率/现存量 等
     * 加总无业务意义的数值列(对齐 PANDA summaryItems 只配 数量合计/金额合计/含税金额合计)。
     */
    private static final java.util.regex.Pattern MEASURE_LABEL =
            java.util.regex.Pattern.compile("数量|金额|税额|总重");

    private static List<PanelRegistry.FieldDef> measuresOf(List<PanelRegistry.FieldDef> fields) {
        List<PanelRegistry.FieldDef> out = new ArrayList<>();
        for (PanelRegistry.FieldDef f : fields) {
            if (f.hidden() || !f.visible()) continue;
            if (isNumericType(f.dataType()) && MEASURE_LABEL.matcher(f.label()).find()) out.add(f);
        }
        return out;
    }

    /** 汇总页签列(PANDA 契约:维度列 + 分组键 + 规格单位 + 数值列;前端汇总视图按主明细列展示)。 */
    private static List<String> summaryColumns(List<PanelRegistry.FieldDef> fields) {
        java.util.Set<String> labels = new java.util.HashSet<>();
        for (PanelRegistry.FieldDef f : fields) labels.add(f.label());
        java.util.LinkedHashSet<String> out = new java.util.LinkedHashSet<>();
        for (String d : List.of("仓库", "加工单号", "项目")) if (labels.contains(d)) out.add(d);
        for (String k : List.of("存货编码", "产品编码", "材料编码", "存货名称", "产品名称", "材料名称", "工序编码", "工序名称")) {
            if (labels.contains(k)) out.add(k);
        }
        for (String u : List.of("规格型号", "计量单位", "单位", "采购单位", "销售单位", "生产单位")) {
            if (labels.contains(u)) out.add(u);
        }
        for (PanelRegistry.FieldDef f : fields) {
            if (!f.visible()) continue;
            if (isNumericType(f.dataType())) out.add(f.label());
        }
        return new ArrayList<>(out);
    }

    /**
     * 明细自动计算规则,下发给前端 detail.tabs[].calc(浏览器改一格即时算)。
     *
     * ⚠ 规则本体与求值口径已收敛到 {@link CalcRuleService} —— 服务端保存时用**同一份规则**
     * 重算(ButtonService.upsertLineRows),两边不会各写一套(2026-10-05「采购入库单金额要
     * 自动计算」:改前只有这里下发、只有前端算,生单/保存路径从来没算过)。
     */
    private List<Map<String, Object>> buildCalcRules(List<PanelRegistry.FieldDef> detailFields) {
        return calcRules.asContract(calcRules.rulesFor(detailFields));
    }

    /** 单号字段标签(供 autoCodeField 展示) */
    private String autoCodeLabel(PanelRegistry.PanelDef def) {
        PanelRegistry.FieldDef g = def.byCol(def.groupCol());
        return g == null ? "单据编号" : g.label();
    }

    private Map<String, Object> group(String name, List<String> actions) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("actions", actions);
        return m;
    }

    /** 直接审核动作名。与前端 PanelxList.DIRECT_AUDIT_ACTION 同字面量 —— 按钮名是**数据键**(ADR-0001 永不翻译)。 */
    private static final String DIRECT_AUDIT_ACTION = "审核";

    /** 审批流水线固定动作,与前端 engine.js APPROVAL_WORKFLOW_ACTIONS 同集合(归一化时会被收进同一个「审批」组)。 */
    private static final List<String> APPROVAL_WORKFLOW_ACTIONS =
            List.of("提交审批", "审批通过", "审批驳回", "审批情况", "弃审");

    /**
     * 给**单据面板**的审批组补一颗「审核」(直接审核),2026-11-17。
     *
     * <p>为什么需要:后端下发的审批组来自 {@code PANDA_BUTTONS}(T+/PANDA 一比一复刻),其中出入库那一代
     * 写的是 {@code {"审核","提交审批","审批通过","审批驳回","审批情况","弃审"}} —— 组名是「审核」,
     * 动作里却没有「审核」;前端 {@code normalizeApprovalGroups} 归一时只保留
     * {@link #APPROVAL_WORKFLOW_ACTIONS} 之外的 extras,于是这 10 张单的工具栏根本没有「审核」。</p>
     *
     * <p>做法:已有「审核」→ 原样返回(其余 67 张 doc 面板走这条,下发面 0 变化);
     * 没有 → 找到第一个"含工作流动作"的组,把「审核」**追加在组尾**。追加在尾部是有意的:
     * 归一化后它只是 extras,前端 {@code hoistDirectAudit} 会把它单独提成一颗按钮,
     * 「审批 ▼」的主按钮仍是「提交审批」,既有点击习惯不变。</p>
     *
     * <p>没有任何审批组的单据面板(供应商采购打印 SUPPLIER_PU_ORDER 只有查询+打印、
     * 物料清单 WLBOM 自助维护无审批流)**不加** —— 给只读面板塞一颗点了必被拒的按钮是死入口。</p>
     */
    private static void ensureDirectAuditAction(List<Map<String, Object>> groups) {
        for (Map<String, Object> g : groups) {
            Object acts = g.get("actions");
            if (acts instanceof List<?> list && list.contains(DIRECT_AUDIT_ACTION)) return;
        }
        for (Map<String, Object> g : groups) {
            Object acts = g.get("actions");
            if (!(acts instanceof List<?> list)) continue;
            boolean approvalGroup = list.stream()
                    .anyMatch(a -> APPROVAL_WORKFLOW_ACTIONS.contains(String.valueOf(a)));
            if (!approvalGroup) continue;
            List<String> merged = new ArrayList<>();
            for (Object a : list) merged.add(String.valueOf(a));
            merged.add(DIRECT_AUDIT_ACTION);
            g.put("actions", merged);
            return;
        }
    }

    /** 单个字段规格:dataName 为字段键(对齐 light-mes 中文键契约,永不随语言变化);
     *  displayName 为显示名,按 locale 从翻译表选择(别名 > 译名 > 原标签)。 */
    private Map<String, Object> fieldSpec(PanelRegistry.PanelDef def, PanelRegistry.FieldDef f) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dataName", f.label());
        m.put("dataType", f.dataType());
        boolean foreign = isForeign();
        String display = foreign
                ? (f.alias() != null && !f.alias().isBlank() ? f.alias() : fieldDict().getOrDefault(f.label(), f.label()))
                : f.displayName();
        if (!display.equals(f.label())) m.put("displayName", display);
        if (f.width() != null) m.put("width", f.width());
        // 分组表头(父字段):运行时自定义列「设计分叉」靠它 —— 前端 RecordSheetPanels 用
        // core/panel/extCols.js 把带 colGroup 的自定义列并进 subHeads(2026-11-11)。
        if (f.colGroup() != null && !f.colGroup().isBlank()) m.put("colGroup", f.colGroup());
        if (f.hidden()) m.put("hidden", true);
        // 字段编辑的显隐开关(存 yj_field.visible):显式 false 才下发,前端据此隐藏该列
        if (!f.visible()) m.put("visible", false);
        if (!f.editable()) m.put("readonly", true);
        if ("下拉框".equals(f.dataType()) && f.dictSql() != null) {
            m.put("options", dictOptions(f.dictSql()));
        } else if ("标准库".equals(f.dataType()) && f.dictSql() != null) {
            // 标准库:dict_sql 存标准库编码(见 migrate-lab-stdlib.sql),选项来自 yj_std_lib,可维护
            m.put("options", stdLibOptions(f.dictSql()));
            m.put("stdLib", f.dictSql());
        }
        if (f.isRef()) {
            m.put("refPanel", f.refPanel());
            m.put("refField", refLabelOf(f.refPanel(), f.refField()));
            m.put("displayField", refLabelOf(f.refPanel(), f.displayField()));
            // 参照过滤(数据驱动,存 yj_field.ref_filter;见 tools/migrate-ref-filter.sql):
            //   原先硬编码 if ("RD_APPROVAL".equals(refPanel)) —— 新增参照(RD_PROD_INFO/RD_PROGRESS)
            //   同样要"只列已归档"口径,继续堆 if 就是又一份清单,与新面板/新字段脱节。
            //   ref_filter 为 NULL ⇒ 不下发 filter ⇒ 行为与改造前**逐字等价**(纯增量)。
            Map<String, Object> refFilter = parseRefFilter(f.refFilter());
            if (!refFilter.isEmpty()) m.put("filter", refFilter);
            List<Map<String, String>> refMap = buildRefMap(def, f);
            if (!refMap.isEmpty()) m.put("refMap", refMap);
        }
        // 面板名称(2026-10-18,数据建模·字段管理 FIELDMGR):数据来自 yj_field 自身,而 yj_field 里
        // **没有面板名称这一列** —— 名称是 panel_code 的关联显示名。故按"同名物理列不存在"判定为
        // **派生列**:下发 profile=panel,由 QueryService 按 codeCol(面板编码) LEFT JOIN yj_panel 带出。
        // 判定标准是"这张表上确实没有这一列"(sys.columns),没有任何面板靠约定名起作用;
        // 表/列不存在时 profile 不下发 ⇒ 行为与改造前一致。
        if (derivedPanelName(def, f)) m.put("profile", "panel");
        return m;
    }

    /** 该字段是否为「面板名称」派生列(表上没有同名物理列,且字段名恰为 面板名称) */
    private boolean derivedPanelName(PanelRegistry.PanelDef def, PanelRegistry.FieldDef f) {
        if (!"面板名称".equals(f.label())) return false;
        String table = def.lineTable();
        if (table == null || table.isBlank() || def.codeCol() == null || def.codeCol().isBlank()) return false;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, "dbo." + table, f.col());
            return n != null && n == 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 解析参照过滤条件文本 → Map。
     * 格式:<b>k=v</b> 单条件,或 <b>k=v,k2=v2</b> 多条件(逗号分隔,值可含 =)。
     * 空白/非法项直接跳过 —— 解析不出任何条件时返回空 Map(等价"不过滤"),
     * 保证老数据(ref_filter 为 NULL)行为不变。
     */
    private Map<String, Object> parseRefFilter(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        Map<String, Object> out = new LinkedHashMap<>();
        for (String part : raw.split(",")) {
            String seg = part.trim();
            if (seg.isEmpty()) continue;
            int i = seg.indexOf('=');
            if (i <= 0 || i == seg.length() - 1) continue;       // 缺键或缺值:跳过
            String k = seg.substring(0, i).trim();
            String v = seg.substring(i + 1).trim();
            if (!k.isEmpty() && !v.isEmpty()) out.put(k, v);
        }
        return out;
    }

    /** 参照带回映射(对齐 light-mes ref.map 契约):
     *  1) 同名字段自动映射;2) 同义词映射(引用面板字段 → 本面板异名字段)。
     *  参照弹窗选中后整串回填——如选存货同时带出 存货编码/规格型号/单位/单价 等。
     *  2026-09-09:本单自身标识字段(分组列/单据号列/日期列/主键列)永不参与带回——
     *  单据→单据参照(数据记录表→立项申请)同名标签会冲掉本单的单据编号/单据日期,
     *  保存时唯一性校验把本单当成重复单据而拒绝。 */
    List<Map<String, String>> buildRefMap(PanelRegistry.PanelDef def, PanelRegistry.FieldDef f) {
        List<Map<String, String>> out = new ArrayList<>();
        if (def == null || f.refPanel() == null) return out;
        try {
            PanelRegistry.PanelDef refDef = registry.panel(f.refPanel());
            java.util.Set<String> mapped = new java.util.HashSet<>(selfIdentityLabels(def));
            // 档案/来源单的「落库留痕」不进带回(见 REF_CARRY_EXCLUDE):先占位,两个循环都会跳过它们
            mapped.addAll(REF_CARRY_EXCLUDE);
            for (PanelRegistry.FieldDef sibling : def.fields()) {
                if (sibling.label().equals(f.label())) continue;
                if (mapped.contains(sibling.label())) continue;
                // 只读回执字段(editable=0,如报工单.入库单号)不参与参照带入——它是下游回执,不该被来源单覆盖(2026-09-24)
                if (!sibling.editable()) continue;
                PanelRegistry.FieldDef refSide = refDef.byLabel(sibling.label());
                if (refSide != null && carryTypeAllowed(sibling.dataType(), refSide.dataType())) {
                    out.add(Map.of("from", sibling.label(), "to", sibling.label()));
                    mapped.add(sibling.label());
                }
            }
            // 同义词:引用面板字段名 → 本面板可能的异名字段名(如 存货的"计量单位"→单据的"销售单位/单位/采购单位")
            for (Map.Entry<String, List<String>> e : REF_SYNONYMS.entrySet()) {
                PanelRegistry.FieldDef fromSide = refDef.byLabel(e.getKey());
                if (fromSide == null) continue;
                for (String target : e.getValue()) {
                    if (target.equals(f.label()) || mapped.contains(target) || def.byLabel(target) == null) continue;
                    if (!carryTypeAllowed(def.byLabel(target).dataType(), fromSide.dataType())) continue;
                    out.add(Map.of("from", e.getKey(), "to", target));
                    mapped.add(target);
                }
            }
        } catch (Exception ignore) { /* 引用面板不存在时静默跳过 */ }
        return out;
    }

    /** 本单自身标识字段的标签集合(分组列=单据编号 / 单据号列 / 日期列 / 主键列):参照带回禁止覆盖 */
    private java.util.Set<String> selfIdentityLabels(PanelRegistry.PanelDef def) {
        java.util.Set<String> out = new java.util.HashSet<>();
        for (String col : new String[]{def.groupCol(), def.codeCol(), def.dateCol(), def.pkCol()}) {
            if (col == null || col.isBlank()) continue;
            PanelRegistry.FieldDef fd = def.byCol(col);
            if (fd != null) out.add(fd.label());
        }
        return out;
    }

    /** 参照带回的排除标签:档案/来源单的**落库留痕**不该写到本单上。
     *  2026-09-28 实测踩到:生产领料单「计量单位」改参照 UOM 后,refMap 里冒出
     *  创建时间→创建时间 / 修改时间→修改时间 / 创建人→创建人 / 修改人→修改人 ——
     *  原因是 UOM 面板(计量单位档案)也有这几个同名字段,而同名带回是无条件的;
     *  照此带过去,选个单位就把**单位档案的**创建/修改留痕写进了单据行。
     *  这些列一律按本单真实值落库,故纳入带回排除(与 selfIdentityLabels 同一处置)。
     *  2026-10-09 加「仓位」:采购入库明细的仓位是**本行该仓的具体库位**(由生单预设或人工选),
     *  而仓库档案(WH)/仓位档案(WHLOC)上也有同名字段(WH.仓位 是遗留空列)—— 同名带回会让
     *  「选一次仓库」把刚预设/已选的仓位冲成仓档里的空值。仓位不是来源档案的属性,一律不带回。 */
    private static final java.util.Set<String> REF_CARRY_EXCLUDE = java.util.Set.of(
            "创建时间", "修改时间", "创建人", "修改人", "创建人编码", "修改人编码", "创建人id", "修改人id", "仓位");

    /** 参照带回类型闸门:「是否」型不参与带回(任一侧是即禁止)。
     *  同名≠同义——如 往来单位.结算客户(是否,0/1标志) 与 销售订单.结算客户(客户名下拉) 同名异义,
     *  映射会把 0/1 写进名称字段;「停用」等档案标志同理不该串到单据上。
     *  文本/下拉框/参照之间存值同构(中文字符串),互带合法。 */
    private static boolean carryTypeAllowed(String a, String b) {
        return !"是否".equals(a) && !"是否".equals(b);
    }

    /** 参照带回同义词词典(引用面板字段 → 本面板异名字段候选,命中即映射)。
     *  选存货整串带回:编码/名称的 材料/产品/物料 异名口径 + 各单位口径 + 参考成本→单价。
     *  ⚠ 条目数已超 10,必须用 Map.ofEntries —— Map.of 最多 10 对,超了编译期即报错
     *  (2026-09-28 加 员工编码/计量单位编码 两条时实测踩到)。 */
    private static final Map<String, List<String>> REF_SYNONYMS = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(Map.ofEntries(
            Map.entry("计量单位", List.of("单位", "销售单位", "采购单位", "生产单位")),
            Map.entry("参考成本", List.of("单价")),
            Map.entry("存货编码", List.of("材料编码", "产品编码", "物料编码")),
            // 2026-11-04 组装物料清单(ASM_BOM)子件编码改参照 INV(存货档案)后,子件名称/子件规格
            // 与存货档案异名(存货名称/规格型号),靠下面两条同义词带回(产品名称那条已在原条目里)。
            Map.entry("存货名称", List.of("材料名称", "产品名称", "物料名称", "子件名称")),
            Map.entry("规格型号", List.of("子件规格")),
            // 选客户/供应商整串带回:往来单位的编码/名称 → 单据的客户编码/供应商编码 与 客户/供应商(编码↔名称双向带动)
            Map.entry("往来单位编码", List.of("客户编码", "供应商编码")),
            Map.entry("往来单位名称", List.of("供应商", "客户")),
            // 供应商档案(GFDA)整串带回:编码/名称 ↔ 单据的 供应商代码/供应商 异名字段(编码↔名称双向带动)
            Map.entry("供应商编码", List.of("供应商代码")),
            Map.entry("供应商名称", List.of("供应商")),
            // 产品信息表 炭棒尺寸(整串) → 产品文件面板异名规格字段;三窄格 炭棒规格1/2/3 由前端拆分回填
            Map.entry("炭棒尺寸", List.of("炭棒规格", "滤芯尺寸")),
            // X烧结工艺清单(2026-10-30 用户报障「数据没带全」):refMap 只按 **label 同名** + 本表生成,
            //   而 X烧结的格名与产品信息表不一致 ⇒ 选产品编号后这两格一直是空的。
            //   实测:产品信息表 炭棒长度=110 / 产品管控等级=A类,
            //         X烧结 炭棒出货长度 / 产品管控类型 ⇒ 不同名,带不回来。
            //   「产品管控类型」在 RD_MOLD_PROC 也有同名 label,那边本来就显式配了参照,
            //   多这一条只是再兜一次同值,不会覆盖已填内容。
            Map.entry("炭棒长度", List.of("炭棒出货长度")),
            Map.entry("产品管控等级", List.of("产品管控类型")),
            // 烧结工艺清单(RD_MOLD_PROC)页 1「外观要求」= 产品信息表(RD_PROD_INFO)「产品形态」。
            // 2026-11-04 用户报障「选产品编号后产品形态没带出来」:两面板 label **不同名**
            // (产品形态 vs 外观要求),同名循环(L834-838)带不回来,只能走同义词。
            // 该条只在「引用面板确有 产品形态 且 本面板确有 外观要求」时生效,对其它面板零影响
            // (byLabel 两侧都查过才加映射,见下面的循环)。
            Map.entry("产品形态", List.of("外观要求")),
            // 立项申请 项目等级(审核人定级) → 项目实施计划的 项目定级(异名同义):
            // 计划按「文档编号」参照立项申请时自动把等级带过来 —— 等级因此成为后续立项/进度流程的属性
            // (2026-09-21 用户口径:全链路一/二/三/四级)
            Map.entry("项目等级", List.of("项目定级")),
            // 职员档案(EMP)整串带回:员工编码 → 单据的 经手人编码(2026-09-28,生产领料单字段关联)。
            // 转ERP 要推金蝶 emp_number,而单据头上只有「经手人/领用人」(存名称)+空着的「经手人编码」;
            // 让选人时把编码一起带出来,省得再按名称回查档案。已存在 经手人编码 文本列的面板
            // (采购入库/销售出库/材料出库…)一并受益,不会覆盖任何已填值。
            Map.entry("员工编码", List.of("经手人编码")),
            // 计量单位档案(UOM)整串带回:计量单位编码 → 单据的 单位编码/基本单位编码(同上)。
            // 计量单位列改「参照 UOM」后(见 tools/migrate-material-out-ref-links.sql),选单位即带出编码,
            // 与金蝶单位档案对齐(推送按名称换 unit_id,编码列备查)。
            Map.entry("计量单位编码", List.of("单位编码", "基本单位编码")),
            // 立项申请 项目责任人(对接人签核确认的那位,2026-10-08 研发流程图④) → 项目实施计划的 负责人。
            // 同名字段那条路走不通:RD_PLAN.负责人 是 editable=0(UI 级只读、由登录用户锁定),
            // 同名映射循环会跳过它;同义词循环不做 editable 检查 ⇒ 只有这条能把它带过去。
            // (带入后前端 docDefaults 不再锁死负责人,见 core/panel/docDefaults.js)
            Map.entry("项目责任人", List.of("负责人")),
            // 产品信息表「主要性能描述」(列名 特殊性能描述) → 规格书「产品主要性能」(2026-10-16 用户口径):
            // 两侧**标签不同**(主要性能描述 vs 产品主要性能),同名映射带不过去 —— 规格书选产品编号时就靠这条。
            // 该条只在"引用面板确有 主要性能描述 且 本面板确有 产品主要性能"时生效,对其它面板零影响。
            Map.entry("主要性能描述", List.of("产品主要性能"))
    )));

    /** 委外单据按钮组骨架(2026-10-08 起只剩 委外加工单 OUTSOURCE_ORDER 用它:委外入库单/委外发料单已下架)。 */
    private static final List<String[]> OUTSOURCE_BASE = List.of(
            new String[]{"新增", "新增"},
            new String[]{"保存", "保存", "保存新增", "保存为草稿"},
            new String[]{"删除", "删除", "删除单据"},
            new String[]{"审核", "审核", "弃审", "审批情况", "提交审批", "审批通过", "审批驳回"},
            new String[]{"打印", "打印", "预览", "导出"},
            new String[]{"更多", "复制", "导出", "表格调整", "退出"});

    /** 生单组插入位(固定在审核组之后):[审核, 生单, 打印, ...] */
    private static List<String[]> withGenerate(List<String[]> base, String... actions) {
        List<String[]> out = new ArrayList<>(base);
        int at = 0;
        for (int i = 0; i < out.size(); i++) {
            if ("审核".equals(out.get(i)[0]) || "审批".equals(out.get(i)[0])) { at = i + 1; break; }
        }
        out.add(at, buttonGroup("生单", actions));
        return List.copyOf(out);
    }

    /** 组数组构造:[组名, 动作...] */
    private static String[] buttonGroup(String name, String... actions) {
        String[] g = new String[1 + actions.length];
        g[0] = name;
        System.arraycopy(actions, 0, g, 1, actions.length);
        return g;
    }

    // 2026-10-08:outsourceGroups(...) 与 OUTSOURCE_GROUPS_IN / OUTSOURCE_GROUPS_ISSUE 两个常量
    // 随「委外入库单 / 委外发料单」下架一并移除(它们的唯一用处就是这两张面板)。
    /** 委外加工单:新增|选单|保存|删除|审核|生单(灰)|打印|更多。 */
    private static final List<String[]> OUTSOURCE_GROUPS_ORDER = withGenerate(
            new ArrayList<>(List.of(new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选销售订单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审", "审批情况", "提交审批", "审批通过", "审批驳回"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "导出", "表格调整", "退出"})),
            // 原为「生成委外发料单」——委外发料单下架后无目标面板,改回通用「生单」灰占位
            // (无 PUSH_TARGETS 登记即前端置灰不可点,不指向已删面板)
            "生单");

    /**
     * 单据面板工具栏按钮组(PANDA 复刻 + 固定位于约定,2026-09-01 用户约定):
     * - 选单组固定在「新增」之后;生单组固定在「审核/审批」之后;每个单据面板两组必备,
     *   无对应流转/生单逻辑的输出灰色占位(metadata.disabledActions,前端恒置灰不可点);
     * - 占位动作名优先取 PANDA 该面板生单组首个动作(如 生成进货单/生成销货单),PANDA
     *   无生单组的面板用通用「生单」;
     * - 可执行动作与 PANDA 一致(保存/删除/审批/打印/查找/导入/更多含表格调整);
     *   审核+审批 双组由前端 normalizeApprovalGroups 归一为一个审批组(动作并集)。
     */
    /** 读 inv_cost_ledger(移动加权成本)的库存三报表:工具栏放出「重算成本」(与 ButtonService.INV_COST_PANELS 同集合)。 */
    private static final List<String> INV_COST_PANELS = List.of("STOCK_LEDGER", "STOCK_SUMMARY", "STOCK_BALANCE");

    /** 支持「库存月结」三按钮的面板(与 ButtonService.MONTH_CLOSE_PANELS 同集合)。 */
    private static final List<String> MONTH_CLOSE_PANELS = List.of("STOCK_DETAIL");

    /**
     * 条码管理三面板(2026-10-18,附件一 WMS 三条「条码管理」):只读 flat 报表,数据在
     * v_barcode_material / v_barcode_wip / v_barcode_finished 三个视图里。
     * 工具栏多一颗「打印标签」(前端本地出纸)+ 勾选列(行键=码内容),打印留痕落 yj_barcode_label_log
     * (端点 /px/barcode/print,见 BarcodeLabelService)。
     */
    private static final java.util.Set<String> BARCODE_PANELS =
            java.util.Set.of("BARCODE_MAT", "BARCODE_WIP", "BARCODE_FIN");

    /**
     * 支持 Excel 批量导入的**无 PANDA 基准**单据面板(2026-10-21)。
     *
     * <p>背景:扫码领料要按 BOM 展开「工单该领哪些料」,但三条料源全断 ——
     * 金蝶 {@code /jdy/v2/bd/bom} 实测 count=0(真实账套 3878 个商品一个 BOM 都没建)、
     * MES 自建 {@code bs_bom}+{@code v_wo_kit} 已于 2026-10-04 下架、遗留 {@code mate}
     * 只剩 T382 一个产品的 5 行。用户拍板(2026-10-21)「在 MES 里维护 BOM」,
     * 故给物料清单面板开一个 Excel 导入入口,一次录几百个产品。
     *
     * <p>只对**本集合内**的面板加「导入」组:其余无 PANDA 基准的面板维持原样,不扩大改动面。
     * 前端动作复用通用 {@code ImportDialog.vue}(识别明细字段名 → 追加行 → 保存落库),
     * 与采购订单/采购入库单等 PANDA 面板的「导入」同一套实现,不新增后端端点。
     */
    private static final java.util.Set<String> IMPORTABLE_PANELS = java.util.Set.of("WLBOM");



    /**
     * 平表面板「更多」组的动作清单。
     *
     * <p>为什么抽成一个方法:这组按钮是**按面板能力**拼的,而且「表格调整/表头调整」的相对位置有讲究
     * ({@code 表头调整} 是按 {@code 表格调整} 的位置注入的,不能打乱)。
     *
     * <p>⚠ 月结两个按钮**不在这里**(用户 2026-10-15:「放出来,不要在更多里面」)——
     * 它们在 {@link #buildDocConfig} 的 flat 分支里各自成组,渲染成工具栏上的可见按钮。
     * 这里只剩:库存三报表(STOCK_LEDGER/SUMMARY/BALANCE)→ 重算成本(读 inv_cost_ledger)。
     */
    private static List<String> flatMoreActions(String panelCode) {
        List<String> out = new java.util.ArrayList<>();
        out.add("发送邮件");
        if (INV_COST_PANELS.contains(panelCode)) out.add("重算成本");
        out.add("表格调整");
        out.add("退出");
        return out;
    }

    /** 用服务端「复制单据」的 4 张单（旧「复制」对这些面板不再下发，见「更多」组的注释） */
    private static final java.util.Set<String> COPY_DOC_PANELS =
            com.yinjia.mes.service.ButtonService.COPY_DOC_PANELS;

    private static final Map<String, List<String[]>> PANDA_BUTTONS = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(Map.ofEntries(
            // 供应商采购打印(2026-10-25 用户口径「是多做一个和采购订单一样的供应商面版,
            //   只有打印按钮和查询(查询必须只能查供应商关联的数据)按钮的」):
            // 同一张 bd_pu_order/bl_pu_order、同一套字段与版式(见 migrate-supplier-po-panel-20261025.sql,
            // 字段按 PU_ORDER 逐列复制),但工具栏**只有「查询」和「打印」两颗**:
            //   · 查询:由前端那颗常驻查询按钮承担(所有面板都有),这里登记动作只为让
            //     「查询弹窗按表头字段过滤」的链路成立;组内**不带「刷新」** —— 否则工具栏会多出一颗
            //     "刷新"(用户口径「只有打印按钮和查询按钮」)。
            //   · 打印:与采购订单一字不差的纸质单版式(打印采购订单/预览/导出/无金额/材料码)。
            // 没有 新增/保存/删除/审核/生单/转ERP/导入/更多:内部账号进来也只读(数据全量),
            // 供应商账号进来的数据由 QueryService.enforceSupplierScope 按登录态供应商编码强制过滤。
            java.util.Map.entry("SUPPLIER_PU_ORDER", List.of(
                    new String[]{"查询", "查询"},
                    // 合单送货单(2026-12-07 用户口径「无金额打印(送货单)也需要有和合单生单一样的功能」):
                    // 与采购订单同一颗入口,供应商只能合自己供应商的订单(服务端逐单归属核对)
                    new String[]{"打印", "打印采购订单", "预览", "导出", "打印订单无金额", "合单送货单", "打印材料码"})),
            // 销售订单:选单灰(无上游);生单=生产工单/销售出库单(已实现)
            java.util.Map.entry("SO_ORDER", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审", "审批情况", "提交审批", "审批通过", "审批驳回"},
                    // 生成生产工单(2026-09-24 改名:原名「生成生产加工单」;按钮名是数据键,须与
                    // ManuScheduleHandler.supports / PUSH_TARGETS / PushGenerateHandler 同步)
                    new String[]{"生单", "生成生产工单", "生成销售出库单"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "整单中止", "表格调整", "导入", "刷新"})),
            // 请购单(PU_REQ)已下架(2026-10-08 用户口径:请购单不需要;面板/表/菜单/生单映射一并删,
            // 见 tools/migrate-drop-extra-docs-pu-req-20261008.sql)——此处不再登记按钮组。
            // 采购订单:选单组已随请购单下架移除(原「选请购单」);生单=送料暂收单(唯一出口)
            java.util.Map.entry("PU_ORDER", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成送料暂收单"},
                    new String[]{"查找", "查找", "刷新"},
                    // 打印采购订单(2026-09-23):银嘉固定版式纸质单(前端 print-formats.js,列表选中单打印,无后端处理器)
                    // —— 2026-10-06 用户口径「点『打印』直接出纸质单版式,但原来的『打印采购订单』要保留」:
                    //    ① 本组 actions[0](主按钮,按钮文字取组名「打印」)= 打印采购订单 ⇒ 默认即纸质单;
                    //    ② **同名动作在下拉里再列一次**(actions 里出现两次是刻意的),界面与原样一致:
                    //       下拉 = 预览 / 导出 / 打印采购订单 / 打印订单无金额 / 打印材料码。
                    //    通用屏幕表格打印由「预览」承接(前端 打印/预览 走同一条 window.print 分支,输出一致,无功能损失)。
                    //    注:主按钮取 actions[0]、下拉取 actions[1..](前端 PanelxList/PanelxForm 同款),
                    //    故这里的重复只会让下拉保留入口,不会出现两个同名按钮;权限矩阵走的是另一份 flatButtons,不受影响。
                    // 打印材料码(2026-09-28):供应商自己打码场景——订单明细行出材料二维码标签
                    // (QrLabelDialog,二维码=物料编码|批号@数量,订单行无批号→编码@数量,收货扫码解析入库与追溯)
                    // 打印订单无金额(2026-09-28):采购订单另一种报表,同版式仅去 单价/小计/总计金额(print-formats.printPuOrderNoAmount)
                    new String[]{"打印", "打印采购订单", "预览", "导出", "打印采购订单", "打印订单无金额", "合单送货单", "打印材料码"},
                    new String[]{"导入", "导入"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"})),
            // 采购入库单:选单=送料暂收单(2026-09-22 起;原为采购订单,那条免检直达已被取消);
            // 生单灰(PANDA:生成进货单,进货单未迁移)。
            // 打头的「选单」必须保留:工具栏主按钮取 actions[0],而 selectConfigFor() 只认字面量
            // 「选单」—— 主按钮若写成「选XX」会回落成「演示环境暂未实现」。
            java.util.Map.entry("PURCHASE_IN", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选送料暂收单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成进货单"},
                    // 多仓库入库(2026-11-17 用户口径「有个多仓库入库按钮(在顶部)。点击后和生单一样的界面。
                    //   然后每行明细的头部有个下拉扩展的倒三角,点一下就多出一行明细来。但是总数量不超过最大数量」):
                    // 工具栏一颗按钮 → PurInMultiWhDialog(整单明细列表 + 每行下拉展开成多个仓库子行);
                    // 提交走 POST /px/purIn/multiWh(一个事务里把展开的行拆开,金额按占比分摊、占用链一起拆)。
                    // 按钮名是**数据键**,前端按这个字面量分派,改名要同步 PanelxForm.onButton。
                    new String[]{"多仓库入库", "多仓库入库"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    // 打印标识卡(2026-09-28):明细行打印,复用商品档案「二维码标签」的 75×100mm 产品标识卡版式
                    // (前端 print-formats.printProductCards,一行一卡,字段/二维码口径同商品,订单编号/供应商等取单据事实填充)
                    new String[]{"打印", "打印", "预览", "导出", "打印标识卡"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"修改", "修改"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"导入", "导入"})),
            // 来料检验单(原检验单,2026-09-15 改名):选单=送料暂收单(QC_RECV 暂收入库单已下线,
            // 其表头角色由 QC_RECV 送料暂收单承接);审核/审批通过时自动生成
            // 采购入库单(合格行,实收数量=合格数量)+暂收退回单(不良行,数量=不良数量)
            // (ButtonService.inspAutoPurchaseIn/inspAutoReturn)。工具栏生单组保留占位(对齐 T+ 灰按钮):
            // 无 pushTarget 实现时由 metadata.disabledActions 输出恒灰占位,不参与实际生单
            java.util.Map.entry("QC_INSP", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选送料暂收单"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审"},
                    // 跳检审核(2026-12-09 用户口径:「来料检验单加一个跳检审核按钮,可以不输入来料检验的
                    //   合格数量,直接审核全部到采购入库单里面去……为了处理生产加急的问题」)。
                    // 单动作单组 ⇒ 工具栏直接一颗可见按钮(塞进「审核 ▼」下拉会让人找不到)。
                    // 动作名是**数据键**,前端 PanelxList 按这个字面量分派(见 SKIP_INSPECT_ACTION),
                    // 后端 ButtonService.callButton 同名 case;改名要三处同步。
                    new String[]{"跳检审核", "跳检审核"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成采购入库单", "生成暂收退回单"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"})),
            // 暂收退回单:选单=来料检验单;生单灰(无下游)。
            // 2026-10-04「不放特采按钮」的口径仍成立,但**发起口已经换了**(2026-11-28):
            // 退料单明细的「特采」字段已下线,特采改由「检验数据记录判不合格 → 不合格品处理单(来料)」发起
            // (ButtonService.inspRecNgGenerate)。本单现在只承接**不特采**的不合格数量(退回供应商)。
            java.util.Map.entry("QC_RETURN", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选来料检验单"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    // 转ERP(2026-10-19《10.19 问题》第 8 条「暂收退料单需要转 ERP」):
                    // 推到金蝶**采购退货单**(`/jdy/v2/scm/pur_ret`,单据类型 pur_bill_outbound)——
                    // 退料=不合格来料退回供应商,金蝶侧唯一能挂供应商/参与往来结算的单据就是它
                    // (见 KingdeePushService.pushDocument 的 isQcReturn 分支)。
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"查找", "查找", "刷新"},
                    // 打印退货单(2026-09-23):银嘉固定版式纸质单(前端 print-formats.js,列表选中单打印,无后端处理器)
                    // —— 2026-10-06 同采购订单口径:主按钮即纸质单版式(下拉保留原「打印退货单」入口),通用表格打印走「预览」
                    new String[]{"打印", "打印退货单", "预览", "导出", "打印退货单"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"})),
            // 送料暂收单(库存核算,2026-09-20 面板编码 SL_RECV→QC_RECV):选单=采购订单;
            // 生单=**一个按钮**(2026-10-05 用户口径),去向由**商品基本档案(bs_inv)的「来料检验」**
            // 逐行决定 —— 是 → 来料检验单(QC_INSP)、否则 → 采购入库单(PURCHASE_IN,免检直达);
            // 同一张暂收单两种行都有时**分别生成两张**(见 QcRecvGenerateHandler)。
            // 此前是两个按钮(生成来料检验单/生成采购入库单)由人工判,现收为一个,不再依赖人为选择。
            // 本单头有批次号 → 不进分批对话框,点一下即整单按行分流生单。
            // 修改保存后由 ButtonService.syncInspFromSlRecv 同步修改已生成的来料检验单
            java.util.Map.entry("QC_RECV", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选采购订单"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成检验或入库单"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"})),
            // 生产工单(计划层):选单=销售订单;五道工序共用工单;标签=工单二维码(扫码报工/领料入口)
            java.util.Map.entry("WO_ORDER", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选销售订单"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "审核", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    // 生单组已随 BOM 下架移除(2026-10-04):原「生成领料单」按默认 BOM 展开生成生产领料单草稿
                    // (WoPickingHandler,已删),本面板现无任何推式生单链路,不再登记生单按钮
                    new String[]{"标签", "打印工单二维码", "打印产品二维码"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"})),
            // 产成品入库单:选单=生产工单;生单灰(PANDA:生成产成品入库单（自制退库）)
            java.util.Map.entry("FINISH_BIN", List.of(
                    new String[]{"查找","查找","刷新"},new String[]{"打印","打印","预览","导出"},
                    new String[]{"撤销作业","撤销作业"})),
            java.util.Map.entry("FINISH_IN", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"成品打码", "成品打码"},
                    new String[]{"仓位分单","仓位分单"},
                    new String[]{"选单", "选单", "选生产工单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成产成品入库单（自制退库）"},
                    // 转ERP(2026-10-14 用户口径「先把产品入库的转erp补齐」):产品入库单 → 金蝶「产品入库单」
                    // /jdy/v2/scm/inv_product。字段完全对照金蝶接口(沙箱实测见
                    // tools/archive/_dump-out/kingdee-save-inv-product-1014.md);
                    // 明细行的「检验方式」(全检/抽检)是 MES 本地字段 —— 金蝶保存接口对检验类键静默忽略,不推送。
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"导入", "导入"})),
            // 其他入库单(2026-10-14 重建):面板/表/视图按金蝶字段重建(migrate-other-docs-rebuild-20261014.sql),
            // 并接入转ERP(推金蝶「其他入库单」/jdy/v2/scm/inv_other_in)。
            // ⚠ 金蝶该单据**必须传 trans_type_id**(业务类型;真实账套 其他入库=12),
            //   而金蝶无业务类型档案接口 ⇒ 值落在 MES 的「业务类型id」字段上(空则用账套默认)。
            java.util.Map.entry("OTHER_IN", List.of(
                    new String[]{"新增", "新增"},
                    // 选单(2026-10-14 补,与产成品入库单同形):来源 = SELECT_FLOWS 的 PU_ORDER;
                    // ⚠ actions[0] 必须是字面量「选单」,写成「选采购订单」会让工具栏主按钮回落成未实现
                    new String[]{"选单", "选单", "选采购订单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"修改", "修改"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"导入", "导入"})),
            // 销售出库单:选单=销售订单;生单灰(PANDA:生成销货单,销货单未迁移)
            java.util.Map.entry("SALE_OUT", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选销售订单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成销货单"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"修改", "修改"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"导入", "导入"})),
            // 销售退货单(2026-11-13 新增,用户口径「销售退货 sal_in_bound … 补齐这两个单,并且测试转erp」):
            // 表单/表/面板字段由 tools/migrate-return-docs-20261113.sql 按金蝶 sal_in_bound 键集克隆销售出库单而来;
            // 转ERP 推金蝶「销售退货单」/jdy/v2/scm/sal_in_bound(见 KingdeePushService 的 isSaleRet 分支)。
            // 选单来源 = 销售订单(SELECT_FLOWS),与销售出库单同源;没有下游生单,故不放「生单」组。
            java.util.Map.entry("SALE_IN", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选销售订单"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"导入", "导入"})),
            // 生产领料单:选单=生产工单;生单灰(PANDA:生成生产领料单（直接退料）)
            // 转ERP(2026-09-28):生产领料单 → 金蝶「生产领料单」/jdy/v2/scm/inv_pick
            java.util.Map.entry("MATERIAL_OUT", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选生产工单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"生单", "生成生产领料单（直接退料）"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"修改", "修改"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"导入", "导入"})),
            // 生产退料单(2026-11-13 新增,与生产领料单同形):
            // 表单/表/面板字段由 tools/migrate-return-docs-20261113.sql 按金蝶 inv_pick_ret 键集克隆生产领料单而来
            // (金蝶生产退料单是生产领料单的**严格子集**,故只隐藏 MES 独有的领料类型/领料用途/单据标签);
            // 转ERP 推金蝶「生产退料单」/jdy/v2/scm/inv_pick_ret(见 KingdeePushService 的 isPickRet 分支)。
            java.util.Map.entry("MATERIAL_RET", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"导入", "导入"})),
            // 其他出库单(2026-10-14 重建):同其他入库单,转ERP 推金蝶「其他出库单」/jdy/v2/scm/inv_other_out
            // (业务类型 trans_type_id 真实账套=13)。委外三单(OUTSOURCE_*)仍保持 2026-10-08 下架状态。
            java.util.Map.entry("OTHER_OUT", List.of(
                    new String[]{"新增", "新增"},
                    // 选单(2026-10-14 补,与生产领料单同形):来源 = SELECT_FLOWS 的 MANU_ORDER
                    new String[]{"选单", "选单", "选生产工单"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"转ERP", "转ERP", "批量转ERP"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"修改", "修改"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"导入", "导入"})),
            // 调拨单(2026-10-18 新增,面板/表/视图见 tools/migrate-transfer-stocktake-20261018.sql):
            // 仓库间移库,审核 = 调出仓出库 + 调入仓入库双腿过账 kucun(StockLedgerService.applyTransfer)。
            // 没有上游选单/下游生单(调拨是独立作业),故不放「选单」「生单」两组 —— 省略比放个恒灰占位干净。
            // 「修改」组放在保存之后(与采购入库单同序),用于已存在的草稿单进入可编辑状态。
            java.util.Map.entry("TRANSFER", List.of(
                    new String[]{"新增", "新增"},
                    // 选单(2026-10-18):来源 = 库存选货 STOCK_PICK(见 SELECT_FLOWS)。
                    // ⚠ actions[0] 必须是字面量「选单」—— 前端 selectConfigFor 只认它,写成「选库存」
                    //   主按钮会回落成「演示环境暂未实现」。
                    new String[]{"选单", "选单", "选库存"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"导入", "导入"})),
            // 盘点单(2026-10-18 新增):实盘调平,审核时按 kucun 现值算差异并回写明细
            // (StockLedgerService.applyStocktake);账实相符的行不产生流水。
            // 同样没有上游/下游单据;选单来源 = 库存选货(挑要盘的货,带出账面数量)。
            java.util.Map.entry("STOCKTAKE", List.of(
                    new String[]{"新增", "新增"},
                    new String[]{"选单", "选单", "选库存"},
                    new String[]{"修改", "修改"},
                    new String[]{"保存", "保存", "保存新增", "保存为草稿"},
                    new String[]{"删除", "删除", "删除单据"},
                    new String[]{"审核", "提交审批", "审批通过", "审批驳回", "审批情况", "弃审"},
                    new String[]{"审批", "提交审批", "审批通过", "驳回审批"},
                    new String[]{"打印", "打印", "预览", "导出"},
                    new String[]{"查找", "查找", "刷新"},
                    new String[]{"更多", "复制", "放弃", "草稿", "表格调整", "刷新"},
                    new String[]{"导入", "导入"})),
            // 委外三单:OUTSOURCE_IN / OUTSOURCE_ISSUE 于 2026-10-08 下架(面板+表+视图+菜单),
            // 只留 委外加工单 OUTSOURCE_ORDER(其「生成委外发料单」动作随之改为通用「生单」占位)。
            java.util.Map.entry("OUTSOURCE_ORDER", OUTSOURCE_GROUPS_ORDER)             // 委外加工单:选单=销售订单;生单=产成品入库单(已实现)
    )));

    /**
     * 推式生单已实现链路((面板|动作) → 目标面板)。与 PushGenerateHandler 共用——
     * Handler 经 {@link #pushTarget} 查询;按钮生成据此区分可执行动作与灰色占位。
     *
     * 2026-09-22 用户口径:**所有采购订单都必须先生成送料暂收单** —— 取消「采购订单→采购入库单」
     * 免检直达(该跳原为 PU_ORDER|生成采购入库单),改由送料暂收单去向分流承接。
     * 2026-10-05 用户口径:暂收单的分流**不再由人工点两个按钮**,改为**一个「生单」按商品基本档案
     * (bs_inv)的「来料检验」逐行判定**(是→QC_INSP,否则→PURCHASE_IN;同一单可各出一张)。
     * 故 QC_RECV 这条**一条动作两个去向**,这里登记的 QC_INSP 只作**路由标记**(按钮据此不置灰),
     * 真正的分流在 QcRecvGenerateHandler —— 该动作同时登记在 PushGenerateHandler.CUSTOM_OWNED,
     * 通用推式生单处理器不认领它(一个动作只能有一个处理器)。
     */
    private static final Map<String, String> PUSH_TARGETS = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(java.util.Map.ofEntries(
            // 「PU_REQ|生成采购订单」已随请购单下架移除(2026-10-08):请购单不需要,采购订单不再有该上游
            java.util.Map.entry("PU_ORDER|生成送料暂收单", "QC_RECV"),
            // 2026-10-28 生产加工单 MANU_ORDER 下架:工单实体=plang,页面=WORK_ORDER_LIST(ManuScheduleHandler 实际落 plang)
            java.util.Map.entry("SO_ORDER|生成生产工单", "WORK_ORDER_LIST"),
            java.util.Map.entry("SO_ORDER|生成销售出库单", "SALE_OUT"),
            // 暂收单生单(2026-10-05):按行分流到 来料检验单 / 采购入库单 —— 见上方注释(值仅为路由标记)
            java.util.Map.entry("QC_RECV|生成检验或入库单", "QC_INSP")
            // 「WO_ORDER|生成领料单」→ MATERIAL_OUT 已随 BOM 下架移除(2026-10-04):
            // 处理器 WoPickingHandler 已删,该动作在 WO_ORDER 按钮组里也已撤销,不再登记推式生单
    )));

    /** 推式生单目标面板(无实现返回 null)。 */
    public String pushTarget(String panelCode, String action) {
        return PUSH_TARGETS.get(panelCode + "|" + action);
    }

    /**
     * 推式生单行过滤((面板|动作) → {字段, =/!=, 值}):同一来源按行拆到不同目标单时使用。
     * 现无在用条目(2026-09-16:检验单→入库/退回两条已随手工生单组移除——该过滤仅支持等值
     * 匹配且引用的 处置方式 列在检验明细并不存在,行级 合格/不良 拆分改由审核自动生单实现)。
     */
    private static final Map<String, String[]> PUSH_DETAIL_FILTERS = Map.of();

    /** 推式生单行过滤条件(无则 null)。 */
    public String[] detailFilter(String panelCode, String action) {
        return PUSH_DETAIL_FILTERS.get(panelCode + "|" + action);
    }

    /** 表单底部按钮(PANDA bottomOperationBarBtn:保存,删除,审核,弃审,+中止类,+放弃)。 */
    private static final Map<String, List<String>> FORM_BOTTOM = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(Map.of(
            "SO_ORDER", List.of("保存", "删除", "审核", "弃审", "整单中止", "放弃")
    )));
    private static final List<String> FORM_BOTTOM_DEFAULT = List.of("保存", "删除", "审核", "弃审", "放弃");

    /** 单据流转关系(目标面板 ← 来源面板;对齐 T+ 业务流)。有配置即出现「选单」按钮。 */
    private static final Map<String, String> SELECT_FLOWS = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(Map.ofEntries(
            java.util.Map.entry("PURCHASE_IN", "QC_RECV"),           // 送料暂收单 → 采购入库单(2026-09-22:原 采购订单,
                                                                     //   免检直达已取消,来源收敛到暂收单;见 PUSH_TARGETS 注释)
            // 2026-10-28 生产加工单 MANU_ORDER 下架:生产领料单 / 产成品入库单 / 工序派工单 不再以它作选单来源 ——
            //   生产领料单由生产工单列表「转领料单」直接生成;产成品入库单由组装成品检验单审核自动生成;
            //   工序派工单(DISPATCH)菜单早已下架。这四条来源面板在改造后一直是 0 行,选单弹窗本来就是空的。
            java.util.Map.entry("OUTSOURCE_ORDER", "SO_ORDER"),      // 销售订单 → 委外加工单
            // OUTSOURCE_ISSUE / OUTSOURCE_IN 两条「委外加工单 → 委外发料单/入库单」已随两张面板下架移除(2026-10-08)
            java.util.Map.entry("SALE_OUT", "SO_ORDER"),             // 销售订单 → 销售出库单
            // 2026-11-13 新增销售退货单:与销售出库单同源(销售订单 → 退货单:按订单挑货再退回来)
            java.util.Map.entry("SALE_IN", "SO_ORDER"),
            // 「PU_ORDER ← PU_REQ」已随请购单下架移除(2026-10-08):采购订单现无上游可选单
            java.util.Map.entry("QC_RECV", "PU_ORDER"),              // 采购订单 → 送料暂收单(库存核算,2026-09-15;编码 9-20 由 SL_RECV 改)
            java.util.Map.entry("QC_INSP", "QC_RECV"),               // 送料暂收单 → 来料检验单(暂收入库单已下线,来源指向送料暂收单 QC_RECV)
            java.util.Map.entry("QC_RETURN", "QC_INSP"),             // 来料检验单 → 暂收退回单
            java.util.Map.entry("WO_ORDER", "SO_ORDER")              // 销售订单 → 生产工单(计划层:选单生单)
   // 2026-10-14 其他入库重建后补选单(用户口径「没有将面板的全部实现与产成品入库单对齐,如左侧的订单选择栏目」):
   //   其他入库 ← 采购订单(与采购入库单同源:客供/采购到货类入库)。
   //   ⚠ 这是**按同族面板的最近邻**取的默认口径,若业务上另有来源,改 SELECT_FLOWS 这一行即可(选单按钮由它派生)。
   //   其他出库原 ← MANU_ORDER,随 2026-10-28 生产加工单下架一并移除(与生产领料单同源,来源已不存在)。
   , java.util.Map.entry("OTHER_IN", "PU_ORDER")
            // 2026-10-18 调拨单/盘点单:来源不是单据,而是**库存可用量**(批号级 kucun 视图 v_stock_pick)。
            // 用户口径「功能和界面要和出入库单对齐」—— 出入库单的「选单」挑的是上游单据,这两张单挑的是"货",
            // 所以来源登记成平表面板 STOCK_PICK(只读、无菜单入口、仅作选单来源)。
            // ⚠ 为什么不用现成的 STOCK_DETAIL:它按 (仓库,存货) **跨批号聚合**,选出来的行没有批号,
            //   而 kucun 是三键(物料,仓库,批号) ⇒ 落不到正确结存行,审核会报「台账无该批库存」。
   , java.util.Map.entry("TRANSFER", "STOCK_PICK")
   , java.util.Map.entry("STOCKTAKE", "STOCK_PICK")
            // 2026-09-30:原最后两条 RKD/CKD(采购单(旧)→入库单(旧) / 客户订单(旧)→出库单(旧))
            // 随 RKD/CKD 面板元数据一并删除 —— 这两个纺织遗留面板的 yj_field 按旧列名登记,
            // inh/outh 重建后已永久失效(菜单侧也从未挂载),保留映射只会让「选单」指向不存在的面板。
    )));

    /** 头字段映射排除项(状态/审批类不参与选单带入;附件1-6是按单号锚定的文件实体,
     *  靠字段值映射带入既无意义又占 7 条映射上限的坑——曾把 QC_RECV→QC_INSP 的日期挤丢)。 */
    private static final java.util.Set<String> FLOW_HEAD_EXCLUDE = java.util.Set.of(
            "编号", "单据状态", "审核人", "审核时间", "审批人", "审批时间", "创建时间", "更新时间",
            "附件1", "附件2", "附件3", "附件4", "附件5", "附件6");

    /**
     * **按链路**排除的字段(头/行映射都不带;键 = {@code 来源面板|目标面板})。
     *
     * <p>2026-10-05 用户口径:「生单不用带入部门,这个生单是跨部门的」—— 送料暂收单是**仓库口**的单
     * (部门 = 收货仓库),来料检验单由**品质口**做,两者不是同一个部门,把暂收单的部门带过去只会
     * 让检验单头一开始就挂着错的部门(用户报「来料检验单表头缺少部门与部门编码」,补上后必须由
     * 检验口自己选)。故这一跳的 部门/部门名称/部门编码 一律不带(生单与暂收保存后的镜像都不带,
     * 后者见 {@code ButtonService.syncInspFromSlRecv});检验单上人工选部门,编码由参照带回。
     *
     * <p>与 {@link #FLOW_HEAD_EXCLUDE} 的区别:那个是**全局**排除(状态/审批/附件类,任何链路都不带),
     * 这个是**单条链路**的语义差异(别的链路该带还得带)。</p>
     */
    private static final Map<String, java.util.Set<String>> FLOW_LINK_EXCLUDE = java.util.Collections.unmodifiableMap(
            Map.of("QC_RECV|QC_INSP", java.util.Set.of("部门", "部门名称", "部门编码")));

    /** 该链路排除的字段(无登记 → 空集,行为与改造前逐字等价) */
    private static java.util.Set<String> flowLinkExclude(String sourceCode, String targetCode) {
        return FLOW_LINK_EXCLUDE.getOrDefault(sourceCode + "|" + targetCode, java.util.Set.of());
    }

    /** 明细字段同义词(来源字段 → 目标字段;同名映射之外的补充)。 */
    private static final String[][] FLOW_DETAIL_SYNONYMS = {
            {"存货名称", "产品名称"}, {"存货名称", "材料名称"},
            {"存货编码", "产品编码"}, {"存货编码", "材料编码"},
            {"数量", "实收数量"},
            {"预计交货日期", "预完工日"},
            {"计量单位", "销售单位"}, {"计量单位", "单位"},
            // 两条链路补齐(采购链 PU_ORDER 物料口径 ↔ PURCHASE_IN 存货口径;销售链单位换名;
            // 原 PU_REQ 一侧的口径随请购单下架于 2026-10-08 移除)
            {"物料编码", "存货编码"}, {"物料名称", "存货名称"},
            {"存货编码", "物料编码"}, {"存货名称", "物料名称"},
            {"规格型号", "型号"},
            {"单位", "计量单位"}, {"销售单位", "计量单位"}, {"生产单位", "计量单位"},
            {"采购单位", "单位"}, {"销售单位", "生产单位"},
            // 品检分流三链(暂收→检验→入库/退回)的数量口径换名
            {"暂收数量", "送检数量"},
            // 送料暂收单行字段名为「数量」,而检验单侧为「送检数量」——同义词只登记了 暂收数量→送检数量,
            // 致 送料暂收→来料检验 生单后 送检数量 永远为空(实测存量 0/9 行有值),检验员无从知道送检量;
            // 2026-09-20 补 数量→送检数量(仅 QC_INSP 有该目标字段,不影响其它链路)
            {"数量", "送检数量"},
            {"合格数量", "实收数量"},
            {"不合格数量", "退货数量"},
            // 行级仓库沿链贯通(2026-09-21):采购订单行/暂收行叫「仓库」,检验行叫「仓库代码」,入库行又叫「仓库」
            {"仓库", "仓库代码"}, {"仓库代码", "仓库"},
            // ⚠ 同名链路(暂收「仓库」→ 入库「仓库」)也必须显式登记一条,不能只靠同名映射(2026-12-08):
            //   同名循环**上限 14 条**,而暂收明细的「仓库」seq=370 排在最后 —— 前 14 个命中在
            //   现存量(seq=360)就占满了 ⇒ 仓库进不了 detailMap。后果:免检直达(暂收→采购入库,
            //   是否来料检验=否)生出来的入库行仓库恒空,采购入库单保存只能再让人逐行选一次
            //   (客户原话「生单的时候已经选了一次仓库了,为什么采购入库的时候还要再选一次」)。
            //   实测证据(正式库 HSDZ_MES):暂收 SL-2026-12-0001 三行 仓库=华北工控仓 ⇒ 它生成的
            //   PI-2026-12-0003 五行 仓库全空;全库 993 行入库明细里仓库空的 20 行**全部**是
            //   「是否来料检验=否」的免检直达行(走检验/历史未标记的行仓库都有值)。
            //   与 现存量/仓位/采购单号 同一套兜底口径:同义词循环不占那 14 条名额,已带过的目标字段
            //   按 mapped 去重,不会重复带入。
            {"仓库", "仓库"},
            // 行级**仓位**沿链贯通(2026-11-13 用户口径「从采购订单生单的时候就开始预填仓库仓位」):
            // 采购订单行的仓位列 label 是「仓位编码」,暂收行/检验行/入库行是「仓位」(物理列都是 仓位编码),
            // 且仓位系列都是**hidden 列**(visible=0) —— 同名映射按 seq 排在最后,必被 14 条上限挤爆
            // (实测暂收口径根本带不到),故同义词兜底(同义词循环不占那 14 条名额)。
            {"仓位编码", "仓位"}, {"仓位", "仓位"},
            {"仓位名称", "仓位名称"}, {"仓位id", "仓位id"},
            // 行级**采购单号**(2026-11-13 合单生单):暂收行已有「采购单号」,检验/退回为本次新增列 ——
            // 合单后一张暂收单跨多张采购订单,靠它与「采购订单行号」一起把行归回origin订单;
            // 同名字段映射按 seq 排在后面、会被 14 条上限挤掉,故同义词兜底。
            {"采购单号", "采购单号"},
            // 采购入库行的行级订单号沿用**已有的 源单编号**(金蝶 src_bill_no 同名同义;
            // 见 docs/development/金蝶采购入库单-多订单混装核查.md §四.1),故 采购单号 → 源单编号
            {"采购单号", "源单编号"}, {"源单编号", "源单编号"},
            {"仓库编码", "仓库编码"}, {"仓库id", "仓库id"},
            {"仓库启用仓位管理", "仓库启用仓位管理"},
            // 采购链订单行号(2026-09-20):采购订单行 行号(金蝶 seq)→ 下游各站 采购订单行号,
            // 逐站下传后在 采购入库行 落 源单行号,转ERP 推给金蝶作 src_seq
            {"行号", "采购订单行号"},
            // 2026-11-28:暂收/检验行**已经**叫「采购订单行号」,再往入库行走时按同名就能带,
            // 但同名映射只取前 14 条(seq 靠后的会被挤掉)⇒ 显式登记一条,保证入库行 源单行号 一定有值。
            // 没有这条时的实测后果:入库行 源单行号 空 ⇒ 转ERP 不带 src_seq ⇒ 金蝶按物料自己匹配订单行。
            {"采购订单行号", "采购订单行号"},
            // 销售链订单行号(2026-10-15 用户口径):销售订单行 行号 → 销售出库行「销售订单行号」
            // (物理列仍是 bl_sale_out.源单行号,label 由 migrate-sale-out-order-cols-20261015 正名)。
            // 该表是**全局**同义词表(非按链路键控),故一并作用于其它有该目标字段的链路;
            // 实测当前只有 SALE_OUT 登记了「销售订单行号」这个 label,targetDets 不含者自动跳过。
            {"行号", "销售订单行号"},
            // 送料批次号(2026-09-20 分批送料 P0):同名直通,逐站下传(暂收→检验→入库/退回)
            {"批次号", "批次号"},
            // 采购链「现存量」沿链贯通(2026-11-12 用户口径:采购订单→送料暂收→检验/退料/特采→采购入库
            // 全流程都要有这个信息,可以隐藏但要保留字段)。同名映射**本来就能带**,但它是按来源 seq
            // 先到先得、上限 14 条 —— 暂收行的现存量 seq 360 排在最后,必然被挤爆(实测 QC_INSP 侧的
            // detailMap 14 条里根本没有它),故用同义词兜底登记(同义词循环不占那 14 条名额)。
            // 值口径:金蝶采购订单行 inv_qty = 制单时的库存快照,非实时库存(见 deploy/金蝶采购订单现存量口径.md)。
            {"现存量", "现存量"},
            // 计划层(销售订单 → 生产工单)的产品口径换名
            {"存货编码", "产品编码"}, {"存货名称", "产品名称"},
            {"数量", "订单数量"},
            // 生产工单排产口径(2026-09-21,对齐参考库 plang_pc):订单数落「需求数量」、批次号落「批号」;
            // 单价/金额与「数量」为同名自动映射,需求数量与数量并存(前者=订单需求,后者=排产数量口径)
            {"数量", "需求数量"}, {"批次号", "批号"},
    };

    /** 头字段同义词(按链路 source|target 键控;同名映射之外的补充)。 */
    private static final Map<String, String[][]> FLOW_HEAD_SYNONYMS = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(Map.of(
            // 2026-09-24 用户拍板:供应链域以远端实现为准 —— 此处撤回本地新增的
            // "PU_REQ|PU_ORDER"({建议供应商→供应商})携带映射,回到远端口径
            // (该链路本身也已随 2026-10-08 请购单下架整体消失)。
            // 送料暂收单 → 采购入库单(2026-09-22 新增;原 PU_ORDER|PURCHASE_IN 免检直达已取消,
            // 那条只需 单据编号→采购订单号,本跳的采购订单号随链从采购订单带下来了、同名直通无需登记)。
            // 供应商代码→供应商编码:暂收单头叫「供应商代码」,入库头叫「供应商编码」——异名不带则入库单
            // 供应商编码恒空(与 QC_INSP|PURCHASE_IN 当年同一个坑)。注:批次键与**批次号**由
            // PushGenerateHandler.generateBatch 直接写入(生单即定号),不走映射
            // (头映射 7 条上限会把它挤掉,不影响)。
            "QC_RECV|PURCHASE_IN", new String[][]{{"供应商代码", "供应商编码"}},
            // 2026-09-24 用户拍板:供应链域以远端实现为准 —— 撤回本地新增的
            // "PU_ORDER|PURCHASE_IN"({单据编号→采购订单号});该免检直达链远端已取消
            // (采购入库单现在只从「送料暂收单」选单,采购订单号随链带入,见上行注释),
            // 本地那条属悬空登记,无实际链路生效。
            // 销售订单 → 销售出库单(2026-10-15 用户口径:「销售出库单是从销售订单生单或者选单过来的,
            // 要带有销售订单号和销售订单行号」)。头映射的自动同名规则带不到它 —— 来源头的单号标签是
            // 「单据编号」、目标头要的是「销售订单号」,属异名,必须显式登记;
            // 而通用 hmap 的 `单据编号 → 来源单号` 落的是「来源单号」列,不是「销售订单号」。
            // 行上的「销售订单行号」由 FLOW_DETAIL_SYNONYMS 的 {行号 → 销售订单行号} 承担。
            "SO_ORDER|SALE_OUT", new String[][]{{"单据编号", "销售订单号"}},
            // 来料检验单 → 采购入库单:检验单号落外部单据号;采购订单号随链带入(2026-09-20,
            // 选单路径走本表;审核自动生单路径见 ButtonService.inspAutoPurchaseIn 同步补列)
            // + 批次号(2026-10-04 口径:号在生单那一刻定稿,逐站继承 —— 这里是同名直通的兜底登记,
            // 真正的写入在 PushGenerateHandler.generateBatch / ButtonService.inspAutoPurchaseIn)
            "QC_INSP|PURCHASE_IN", new String[][]{{"单号", "外部单据号"}, {"采购订单号", "采购订单号"}, {"批次号", "批次号"}, {"批次键", "批次键"},
                    // 供应商编码(2026-09-21):检验单头字段叫「供应商代码」,入库头叫「供应商编码」——
                    // 异名不带则入库单供应商编码恒空(实测 0/13,并连带影响下游)
                    {"供应商代码", "供应商编码"}},
            // 来料检验单 → 暂收退回单:检验单号落「检验单号」;采购订单号随链带入(2026-09-20,
            // 选单路径走本表;审核自动生单路径见 ButtonService.inspAutoReturn)+ 批次号
            "QC_INSP|QC_RETURN", new String[][]{{"单据编号", "检验单号"}, {"采购订单号", "采购订单号"}, {"批次号", "批次号"}},
            "SO_ORDER|WO_ORDER", new String[][]{{"单据编号", "销售订单号"}, {"预计交货日期", "交期"}},
            // 采购订单 → 送料暂收单:表头日期标签不同(单据日期→日期);供应商编码→供应商代码(异名,不带则生单丢失编码)
            // + 采购订单号(2026-09-20:订单号/订单行号须沿链下传,转ERP 时作金蝶源单关联 src_bill_no/src_seq)
            // 注:批次号由分批生单自动取号写入(PushGenerateHandler.generateBatch),不走映射
            "PU_ORDER|QC_RECV", new String[][]{{"供应商编码", "供应商代码"}, {"单据编号", "采购订单号"}}, // 日期已同名(暂收单头字段 2026-09-21 统一为「单据日期」)
            // 送料暂收单 → 来料检验单:日期同名,但头映射 7 条上限曾被附件占坑挤丢,同义词追加无上限兜底
            // (采购订单号同理显式登记,不受同名 7 条上限影响;批次号同批补,保证检验单继承暂收单批次)
            "QC_RECV|QC_INSP", new String[][]{{"采购订单号", "采购订单号"}, {"批次号", "批次号"}, {"批次键", "批次键"},
                    // 暂收单号(2026-09-21):检验单头有**专门的「暂收单号」字段**(参照 QC_RECV),
                    // 原先只盲写「来源单号」(qc_insp 表根本没这列) → 实测 0/22;改写到真实字段
                    {"单号", "暂收单号"}}
    )));

    /** 生单/选单共用的头行映射(目标面板 → {source, headerMap, detailMap});供 PushGenerateHandler 复用。 */
    public Map<String, Object> flowMaps(String targetPanel) {
        return flowMaps(SELECT_FLOWS.get(targetPanel), targetPanel);
    }

    /**
     * 指定来源的头行映射:推式生单用(目标面板可有多个来源,如 采购入库单 ← 送料暂收单(暂收后判免检) /
     * 来料检验单(检验合格);2026-09-22 起来源不再含采购订单本身);
     * 选单 UI 仍用单来源 flowMaps(target)(SELECT_FLOWS 主来源)。
     */
    public Map<String, Object> flowMaps(String sourcePanel, String targetPanel) {
        if (sourcePanel == null) return null;
        Map<String, Object> cfg = buildSelectConfig(registry.panel(targetPanel), sourcePanel);
        if (cfg == null) return null;
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("source", cfg.get("source"));
        out.put("headerMap", cfg.get("headerMap"));
        out.put("detailMap", cfg.get("detailMap"));
        return out;
    }

    /**
     * 平表来源的「选货」配置(2026-10-18)。目前唯一用户 = 调拨单/盘点单 ← 库存选货 STOCK_PICK。
     *
     * <p>与单据来源的区别(不是风格差异,是语义差异):
     * <ul>
     *   <li>没有单号、没有「已审核」前提 —— 库存行本身就是事实,不存在待审状态
     *       (前端仍会塞一个 `单据状态:'已审核'` 条件,QueryService 对没有该列的面板会跳过它);</li>
     *   <li>没有表头/表体两层 —— 选中即明细行,故 {@code masterDetail=false};</li>
     *   <li>不需要「来源单号」回填,也不写 form_flow_link 占用(货不是单据,没有占用概念)。</li>
     * </ul>
     *
     * <p>列与映射:先按「存货/仓库/批号/数量」的固定顺序给列,再补其余可见列(上限 8);
     * 行映射 = 同名优先 + {@link #STOCK_PICK_ALIAS} 的面板专属换名(如 仓库 → 调出仓库)。
     */
    private Map<String, Object> buildStockPickConfig(PanelRegistry.PanelDef def, PanelRegistry.PanelDef src,
                                                     String sourceCode) {
        Map<String, Object> cfg = new java.util.LinkedHashMap<>();
        String srcName = src.displayName(false);
        // 标题:面板名「库存选货」直接拼会得到「选库存选货」,先去尾部「选货/选择/清单」再拼 ⇒「选库存」
        String baseName = srcName;
        for (String sfx : List.of("选货", "选择", "清单")) {
            if (baseName.endsWith(sfx) && baseName.length() > sfx.length()) {
                baseName = baseName.substring(0, baseName.length() - sfx.length());
                break;
            }
        }
        cfg.put("source", sourceCode);
        cfg.put("title", "选" + baseName);
        cfg.put("tip", "勾选库存行后点「确定」,物料/仓库/批号将带入当前单据的明细行(数量需自己填)。");
        cfg.put("masterDetail", false);
        cfg.put("detailKey", src.tabKey());
        cfg.put("targetDetailKey", def.tabKey());
        cfg.put("condition", Map.of());
        cfg.put("headerMap", List.of());

        List<Map<String, Object>> qf = new ArrayList<>();
        for (PanelRegistry.FieldDef f : src.fieldsAt("query")) {
            if (qf.size() >= 6) break;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("dataName", f.label());
            m.put("dataType", f.dataType());
            if (f.isRef()) {
                m.put("refPanel", f.refPanel());
                m.put("refField", refLabelOf(f.refPanel(), f.refField()));
                m.put("displayField", refLabelOf(f.refPanel(), f.displayField()));
            }
            qf.add(m);
        }
        cfg.put("queryFields", qf);

        // 列:固定优先级在前,其余可见列顺延(上限 8,与单据选单同)
        List<String> cols = new ArrayList<>();
        for (String want : List.of("存货编码", "存货名称", "规格型号", "仓库", "批号", "现存量")) {
            if (src.byLabel(want) != null && !cols.contains(want)) cols.add(want);
        }
        for (PanelRegistry.FieldDef f : src.fieldsAt("detail")) {
            if (cols.size() >= 8) break;
            if (f.hidden() || !f.visible()) continue;
            if (!cols.contains(f.label())) cols.add(f.label());
        }
        cfg.put("columns", cols);

        // 行映射
        java.util.Set<String> targetDets = new java.util.HashSet<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) targetDets.add(f.label());
        Map<String, String> alias = STOCK_PICK_ALIAS.getOrDefault(def.code(), Map.of());
        List<Map<String, String>> dmap = new ArrayList<>();
        java.util.Set<String> mappedTo = new java.util.HashSet<>();
        for (PanelRegistry.FieldDef f : src.fieldsAt("detail")) {
            String from = f.label();
            String to = targetDets.contains(from) ? from : alias.get(from);
            if (to == null || !targetDets.contains(to) || !mappedTo.add(to)) continue;
            dmap.add(Map.of("from", from, "to", to));
        }
        cfg.put("detailMap", dmap);
        return cfg;
    }

    /**
     * 库存选货的**面板专属换名**(源列 → 本面板列)。同名能对上的不必登记。
     *
     * <p>为什么不复用 {@code FLOW_DETAIL_SYNONYMS}:那张表是**全局**的(不按链路键控),
     * 往里加「仓库→调出仓库」「现存量→账面数量」会影响所有链路;而这两个换名只对这两张单成立。
     */
    private static final Map<String, Map<String, String>> STOCK_PICK_ALIAS = Map.of(
            // 调拨单:选中的仓库是**调出仓**;结存单价带进单价(金额随后台按 单价×数量 落流水)
            "TRANSFER", Map.of("仓库", "调出仓库", "仓库编码", "调出仓库编码", "结存单价", "单价"),
            // 盘点单:选中行的现存量就是**账面数量**(审核时会按 kucun 现值重算并覆盖,这里只是让界面先看得见)
            "STOCKTAKE", Map.of("现存量", "账面数量", "结存单价", "单价"));

    /** 生成 selectConfig(查询字段/表头表体列/头行映射全自动:同名优先 + 同义词补充)。 */
    private Map<String, Object> buildSelectConfig(PanelRegistry.PanelDef def) {
        return buildSelectConfig(def, SELECT_FLOWS.get(def.code()));
    }

    /** 指定来源版本(推式生单多来源链路)。 */
    private Map<String, Object> buildSelectConfig(PanelRegistry.PanelDef def, String sourceCode) {
        if (sourceCode == null) return null;
        try {
            PanelRegistry.PanelDef src = registry.panel(sourceCode);
            // 平表来源(库存选货,2026-10-18):下面那套是**按单据**写的(groupCol / 表头 / 来源单号),
            // 对 flat 来源会生成空表头 + 指向不存在列的单号映射 ⇒ 单独走「平表选货」配置。
            if (!src.isDoc()) return buildStockPickConfig(def, src, sourceCode);
            String srcName = src.displayName(false);
            String noLabel = src.byCol(src.groupCol()) == null ? "单据编号" : src.byCol(src.groupCol()).label();

            Map<String, Object> cfg = new LinkedHashMap<>();
            cfg.put("source", sourceCode);
            cfg.put("title", "选" + srcName);
            cfg.put("tip", "查询已审核" + srcName + ",选择表头后在下方查看并带入对应表体。");
            cfg.put("masterDetail", true);
            cfg.put("headerTitle", srcName + "表头");
            cfg.put("detailTitle", srcName + "表体");
            cfg.put("outsourceFlow", true);
            // 分批送料(2026-09-20 P0):目标面板配了「批次号」表头字段 → 选单走分批生单接口
            // (按量占用 + 自动批次号 + 台账),不再走"整行照搬 + link"通用路径
            cfg.put("batchFlow", def.fieldsAt("header").stream().anyMatch(f -> "批次号".equals(f.label())));
            cfg.put("detailKey", "items");
            cfg.put("targetDetailKey", def.tabKey());
            cfg.put("targetBusinessType", "");
            cfg.put("maxSourceDocuments", 0);

            // 查询字段:来源面板的查询字段(限 6)
            List<Map<String, Object>> qf = new ArrayList<>();
            for (PanelRegistry.FieldDef f : src.fieldsAt("query")) {
                if (qf.size() >= 6) break;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("dataName", f.label());
                m.put("dataType", f.dataType());
                if (f.isRef()) {
                    m.put("refPanel", f.refPanel());
                    m.put("refField", refLabelOf(f.refPanel(), f.refField()));
                    m.put("displayField", refLabelOf(f.refPanel(), f.displayField()));
                }
                qf.add(m);
            }
            cfg.put("queryFields", qf);

            // 表头列:单号 + 日期 + 来源头可见字段(限 8)
            List<String> headCols = new ArrayList<>();
            headCols.add(noLabel);
            PanelRegistry.FieldDef dateField = src.dateCol() == null ? null : src.byCol(src.dateCol());
            if (dateField != null) headCols.add(dateField.label());
            for (PanelRegistry.FieldDef f : src.fieldsAt("header")) {
                if (headCols.size() >= 8) break;
                if (f.hidden() || !f.visible()) continue;
                if (!headCols.contains(f.label()) && !FLOW_HEAD_EXCLUDE.contains(f.label())) headCols.add(f.label());
            }
            cfg.put("headerColumns", headCols);

            // 表体列:来源明细可见字段(限 8)
            List<String> detCols = new ArrayList<>();
            for (PanelRegistry.FieldDef f : src.fieldsAt("detail")) {
                if (detCols.size() >= 8) break;
                if (f.hidden() || !f.visible()) continue;
                detCols.add(f.label());
            }
            cfg.put("detailColumns", detCols);

            // 头映射:来源单号 → 来源单号 + 同名头字段(排除状态类) + 链路同义词(如 合同号→加工单号)
            java.util.Set<String> targetHeads = new java.util.HashSet<>();
            for (PanelRegistry.FieldDef f : def.fieldsAt("header")) targetHeads.add(f.label());
            java.util.Set<String> mappedHeads = new java.util.HashSet<>();
            java.util.Set<String> linkExcl = flowLinkExclude(sourceCode, def.code());
            List<Map<String, String>> hmap = new ArrayList<>();
            hmap.add(Map.of("from", noLabel, "to", "来源单号"));
            // 2026-09-28 上限事故修复:旧逻辑单轮按 seq 先到先得、上限 7 且隐藏字段同占坑——
            // 服务器实测 QC_RECV→QC_INSP 把 seq 靠后的可见字段「供应商」挤出映射窗口(代码能过、名称丢失)。
            // 改两轮收集:先可见字段、后隐藏字段(保留隐藏字段可映射的旧能力),上限 7→12,seq 不再决定生死。
            for (boolean visiblePass = true; ; visiblePass = false) {
                for (PanelRegistry.FieldDef f : src.fieldsAt("header")) {
                    if (hmap.size() >= 12) break;
                    String l = f.label();
                    if ((!f.hidden() && f.visible()) != visiblePass) continue;
                    if (FLOW_HEAD_EXCLUDE.contains(l) || l.equals(noLabel) || !targetHeads.contains(l)) continue;
                    if (linkExcl.contains(l)) continue;      // 单链路语义排除(如 QC_RECV→QC_INSP 的 部门,见 FLOW_LINK_EXCLUDE)
                    if (mappedHeads.add(l)) hmap.add(Map.of("from", l, "to", l));
                }
                if (!visiblePass) break;
            }
            String[][] headSyn = FLOW_HEAD_SYNONYMS.get(sourceCode + "|" + def.code());
            if (headSyn != null) {
                for (String[] s : headSyn) {
                    if (linkExcl.contains(s[1])) continue;
                    if (src.byLabel(s[0]) != null && targetHeads.contains(s[1]) && mappedHeads.add(s[0])) {
                        hmap.add(Map.of("from", s[0], "to", s[1]));
                    }
                }
            }
            cfg.put("headerMap", hmap);

            // 行映射:同名明细字段 + 同义词补充
            java.util.Set<String> targetDets = new java.util.HashSet<>();
            for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) targetDets.add(f.label());
            List<Map<String, String>> dmap = new ArrayList<>();
            java.util.Set<String> mapped = new java.util.HashSet<>();
            for (PanelRegistry.FieldDef f : src.fieldsAt("detail")) {
                if (dmap.size() >= 14) break;
                if (linkExcl.contains(f.label())) continue;  // 同上:排除字段连行也不带(头行口径一致)
                if (targetDets.contains(f.label()) && mapped.add(f.label())) {
                    dmap.add(Map.of("from", f.label(), "to", f.label()));
                }
            }
            for (String[] syn : FLOW_DETAIL_SYNONYMS) {
                if (linkExcl.contains(syn[1])) continue;
                if (src.byLabel(syn[0]) != null && targetDets.contains(syn[1]) && mapped.add(syn[1])) {
                    dmap.add(Map.of("from", syn[0], "to", syn[1]));
                }
            }
            cfg.put("detailMap", dmap);
            return cfg;
        } catch (Exception e) {
            return null;
        }
    }

    /** 构建网格列定义(仅可见列,含别名映射)。列键=原中文标签(数据契约);
     *  显示名按 locale 从翻译表供给 columnAliases(别名 > 译名),displayToKey 供反向映射。 */
    private Map<String, Object> buildGridColumns(List<PanelRegistry.FieldDef> fields) {
        boolean foreign = isForeign();
        Map<String, String> dict = foreign ? fieldDict() : Map.of();
        List<String> columns = new ArrayList<>();
        Map<String, Object> aliases = new LinkedHashMap<>();
        Map<String, Object> displayToKey = new LinkedHashMap<>();
        Map<String, List<String>> groupOrder = new LinkedHashMap<>(); // 父表头分组:col_group → 数据键列表(首现顺序)
        for (PanelRegistry.FieldDef f : fields) {
            if (!f.visible()) continue;
            columns.add(f.label()); // data key = 原标签
            if (f.colGroup() != null && !f.colGroup().isBlank()) {
                groupOrder.computeIfAbsent(f.colGroup(), k -> new ArrayList<>()).add(f.label());
            }
            String display = foreign
                    ? (f.alias() != null && !f.alias().isBlank() ? f.alias() : dict.getOrDefault(f.label(), f.label()))
                    : f.displayName();
            if (!display.equals(f.label())) {
                aliases.put(f.label(), display);
                displayToKey.put(display, f.label());
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columns", columns);
        out.put("columnAliases", aliases);
        out.put("displayToKey", displayToKey);
        if (!groupOrder.isEmpty()) {
            List<Map<String, Object>> groups = new ArrayList<>();
            groupOrder.forEach((g, cols) -> groups.add(Map.of("label", g, "columns", cols)));
            out.put("columnGroups", groups); // 报表两级表头(前端 reportColumnTree 消费:组列+无组散列)
        }
        return out;
    }

    /** 列名 → 引用面板对应字段的中文标签(找不到则原样返回) */
    String refLabelOf(String refPanelCode, String colName) {
        if (colName == null || colName.isBlank()) return colName;
        try {
            PanelRegistry.PanelDef refDef = registry.panel(refPanelCode);
            PanelRegistry.FieldDef fd = refDef.byCol(colName);
            return fd != null ? fd.label() : colName;
        } catch (Exception e) {
            return colName;
        }
    }

    /** 执行字典 SQL 取选项(首列);失败返回空列表 */
    public List<String> dictOptions(String dictSql) {
        try {
            List<String> out = new ArrayList<>();
            jdbc.query(dictSql, rs -> {
                Object v = rs.getObject(1);
                if (v != null && !out.contains(String.valueOf(v))) out.add(String.valueOf(v));
            });
            return out;
        } catch (Exception e) {
            return List.of();
        }
    }

    /**
     * 标准库选项:字段 data_type=\u0027标准库\u0027 时,dict_sql 里存的是**标准库编码**(lib_code),
     * 不再是可执行 SQL;条目取自 yj_std_lib,可在界面上增删维护(StdLibController /api/stdlib/add|remove)。
     */
    /**
     * 标准库条目的**下拉候选**。
     *
     * 2026-11-06 加标水「一个条目 = 一套表格样式」之后，条目正文（content）存的是表格结构 JSON，
     * 不能再当下拉文字 —— 否则下拉里显示的是一整段 JSON（实测踩过）。
     * 口径：**item_code 不是占位名「默认」时优先用它**（它就是条目名），否则退回 content
     * （实验室其它库仍是「item_code=默认 + 正文即条目名」的老口径，逐字不变）。
     */
    public List<String> stdLibOptions(String libCode) {
        try {
            List<String> out = new ArrayList<>();
            jdbc.query("SELECT content, item_code FROM yj_std_lib WHERE lib_code = ? AND enabled = 1"
                            + " AND ISNULL(asp_cancel, 'N') <> 'Y' ORDER BY seq, id",
                    rs -> {
                        Object content = rs.getObject(1);
                        Object item = rs.getObject(2);
                        String byItem = item == null ? "" : String.valueOf(item).trim();
                        String v = (!byItem.isEmpty() && !"默认".equals(byItem))
                                ? byItem
                                : (content == null ? "" : String.valueOf(content));
                        if (!v.isEmpty() && !out.contains(v)) out.add(v);
                    }, libCode);
            return out;
        } catch (Exception e) {
            return List.of();
        }
    }
    // ---------- 表格列自定义 ----------

    /** 保存列排序/栏名/显隐(更新 yj_field 的 seq/alias;显隐 hidden+visible 同开同关——
     *  编辑表格按 hidden 过滤,只写 visible 会出现"取消勾选后字段仍在表格末尾显示"的不一致,
     *  2026-09-17 对齐表头调整口径修复) */
    @SuppressWarnings("unchecked")
    public void saveColumnPrefs(String panelCode, List<Map<String, Object>> columns) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        // 只在明细字段集合内匹配,防同名头/行字段(如 SO_ORDER 备注)误改头字段
        List<PanelRegistry.FieldDef> details = def.fieldsAt("detail");
        for (int i = 0; i < columns.size(); i++) {
            Map<String, Object> col = columns.get(i);
            String label = String.valueOf(col.getOrDefault("label", ""));
            String alias = String.valueOf(col.getOrDefault("alias", ""));
            boolean visible = !Boolean.FALSE.equals(col.get("visible")) && !"false".equals(String.valueOf(col.get("visible")));
            PanelRegistry.FieldDef fd = details.stream().filter(f -> f.label().equals(label)).findFirst().orElse(null);
            if (fd == null) continue;
            // 2026-09-30 补 place 过滤:此前按 col_name 裸 UPDATE,会把同名列的**表头行** seq 一并改写成
            // 明细网格的位置(QC_INSP 部门/部门名称 表头行 60/70 被写成 290/300 即此故)。
            jdbc.update("UPDATE yj_field SET seq = ?, alias = ?, hidden = ?, visible = ? WHERE panel_code = ? AND col_name = ? AND place LIKE '%detail%'",
                    (i + 1) * 10, alias.isBlank() ? null : alias, !visible, visible, panelCode, fd.col());
        }
        registry.reload();
    }

    /**
     * 保存「原水水质条件」块的行标题与指标列名(2026-10-29)。
     *
     * <p>用户口径:「原水水质条件这一行做成可以自己新增列表格,和可以自己编辑这些列以及最前的
     * 标题的名字」。数据键(物理列/字段 label)**永不改** —— 只把显示名写进 {@code yj_panel.config}
     * 的 {@code rowLabels} 映射(原名 → 新名),与 ADR-0001「数据键中文不变、翻译只落显示层」同一条规矩,
     * 也和 columnPrefs 的 alias 是同一类东西:改显示不改数据。
     *
     * @param rowLabel 行标题新名(空 = 不修改)
     * @param cols     {@code [{key, name}]} 指标列显示名(空/缺省 = 不修改)
     */
    public void saveRowLabels(String panelCode, String rowLabel, List<Map<String, Object>> cols) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) throw new IllegalArgumentException("面板不存在：" + panelCode);
        // 只允许改**声明过**的块(否则任何面板都能被塞任意显示名,失去元数据闸门)
        boolean declaresIndicators = !def.waterIndicators().isEmpty();
        // 研发记录表的父表头沿用 rowLabels。只接受迁移登记的纸面组或该表已绑定的动态组。
        List<String> rowNames = def.editableRowLabels().stream().filter(k -> !k.startsWith("父表头：")).toList();
        boolean declaresRows = !rowNames.isEmpty();
        java.util.Set<String> groups = new java.util.HashSet<>();
        if (EXT_FIELD_CAP.containsKey(panelCode)) {
            def.editableRowLabels().stream().filter(k -> k.startsWith("父表头：")).forEach(groups::add);
            for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) {
                if (f.colGroup() != null && !f.colGroup().isBlank()) groups.add("父表头：" + f.colGroup().trim());
            }
        }
        if (!declaresIndicators && !declaresRows && groups.isEmpty()) {
            throw new IllegalArgumentException("该面板没有可编辑的行标题/指标列:" + panelCode);
        }
        // 读出既有 config(可能是 null / 非法 JSON —— 非法时宁可报错也不能把它覆盖掉,
        // 那份 config 里通常还有 uniqueKeys/fixedItems 等别的声明)
        java.util.Map<String, Object> cfg = new java.util.LinkedHashMap<>();
        String raw = def.config();
        if (raw != null && !raw.isBlank()) {
            try {
                com.fasterxml.jackson.databind.JsonNode root = JSON.readTree(raw);
                if (root.isObject()) {
                    root.fields().forEachRemaining(e -> cfg.put(e.getKey(), JSON.convertValue(e.getValue(), Object.class)));
                }
            } catch (Exception ex) {
                throw new IllegalStateException("该面板的 config 不是合法 JSON,拒绝覆盖(请先修 yj_panel.config):" + panelCode);
            }
        }
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> labels = cfg.get("rowLabels") instanceof java.util.Map<?, ?> m
                ? new java.util.LinkedHashMap<>((java.util.Map<String, Object>) m)
                : new java.util.LinkedHashMap<String, Object>();
        List<String> validKeys = new ArrayList<>();
        for (Map<String, Object> w : def.waterIndicators()) validKeys.add(String.valueOf(w.get("key")));
        int changed = 0;
        LOG.info("[ROWLABELS] panel={} rowLabel=[{}] declaresRows={} declaresIndicators={} rawConfigLen={}",
                panelCode, rowLabel, declaresRows, declaresIndicators, raw == null ? -1 : raw.length());
        if (rowLabel != null && !rowLabel.isBlank()) {
            String name = rowLabel.trim();
            if (name.length() > 30) throw new IllegalArgumentException("行标题过长(≤30)");
            // 行标题本身也是"原字段名 → 新名";原名用第一个可编辑行标题字段(现役只有「原水水质条件」)
            if (declaresRows) {
                String origin = rowNames.getFirst();
                // 与原值相同 ⇒ 不必写,但也不能当成"没改"而把整次保存跳掉(列名可能同时改了)
                if (!name.equals(labels.get(origin))) {
                    labels.put(origin, name);
                    changed++;
                }
            }
        }
        for (Map<String, Object> c : cols == null ? List.<Map<String, Object>>of() : cols) {
            String key = String.valueOf(c.getOrDefault("key", "")).trim();
            String name = String.valueOf(c.getOrDefault("name", "")).trim();
            if (groups.contains(key)) {
                if (name.length() > 60) throw new IllegalArgumentException("父表头过长(≤60)：" + name);
                if (name.isEmpty() || key.equals("父表头：" + name)) labels.remove(key);
                else labels.put(key, name);
                changed++;
                continue;
            }
            if (key.isEmpty() || name.isEmpty()) continue;
            if (!validKeys.contains(key)) throw new IllegalArgumentException("指标列不属于该块:" + key);
            if (name.length() > 20) throw new IllegalArgumentException("列名过长(≤20)：" + name);
            labels.put(key, name);
            changed++;
        }
        if (changed == 0) return;
        cfg.put("rowLabels", labels);
        LOG.info("[ROWLABELS] panel={} 写入 {} 条显示名: {}", panelCode, labels.size(), labels);
        String json;
        try {
            json = JSON.writeValueAsString(cfg);
        } catch (Exception ex) {
            throw new IllegalStateException("配置序列化失败:" + ex.getMessage());
        }
        if (json.length() > 4000) throw new IllegalArgumentException("配置过长(>4000),请精简列名");
        jdbc.update("UPDATE yj_panel SET config = ?, config_at = SYSDATETIME() WHERE panel_code = ?", json, panelCode);
        registry.reload();
    }

    /** config 读写用的 ObjectMapper(与 PanelRegistry 同款;放在这里避免再引一个静态字段到领域记录里) */
    private static final com.fasterxml.jackson.databind.ObjectMapper JSON =
            new com.fasterxml.jackson.databind.ObjectMapper();

    /**
     * 某张测试申请单关联了哪些「数据记录表」(2026-10-29)。
     *
     * <p>用户口径:「测试申请单的汇总也能看到有哪些数据记录表关联了测试申请单,
     * 然后点击可以弹窗显示对应的数据记录表的数据」。
     *
     * <p><b>关联判据(2026-10-29 修正)</b>:记录表右上角那格「文档编号」填的就是测试申请单的
     * 单据编号 —— 用户原话「数据记录表也是引用的申请单的右上角的单据编号」。
     * 所以主判据是 {@code [文档编号]}。
     * <p>为什么之前查不到(踩坑记录):第一版只查迁移新增的 {@code [测试申请单编号]} 列,
     * 而那列在纸面上是 place=query 的**不可见**字段,用户在界面上根本不会去填它 ——
     * 他填的是「文档编号」。于是记录表明明存了 DT-…,汇总表却一直显示「无」。
     *
     * <p>兼容口径:两列任一命中即算关联(老数据可能只填了「测试申请单编号」;
     * 未来若把那个隐藏列彻底移除,这段也能原样工作)。
     *
     * @param domNo 测试申请单的单据编号(DT-…);空串直接返回空表
     * @return {@code [{panelCode, panelName, docNo, date}]},按单据日期倒序
     */
    public List<Map<String, Object>> linkedRecordSheets(String domNo) {
        String no = domNo == null ? "" : domNo.trim();
        if (no.isEmpty()) return List.of();
        // 面板码 ↔ 头表。新增实验室记录表时,与迁移脚本里的清单一起加(两处同源)。
        String[][] panels = {
                {"RD_ALKALINE", "rd_alkaline_head"},
                {"RD_MINERAL", "rd_mineral_head"},
                {"RD_ANTIBACT", "rd_antibact_head"},
                {"RD_SCALE", "rd_scale_head"},
                {"RD_RO_PROTECT", "rd_ro_protect_head"},
                {"RD_SOAK", "rd_soak_head"},
                {"RD_DROP_PREC", "rd_drop_prec_head"},
                {"RD_FILTER_EFF", "rd_filter_eff_head"},
        };
        List<Map<String, Object>> out = new ArrayList<>();
        for (String[] p : panels) {
            String table = p[1];
            // 表名来自上面的白名单常量(不是用户输入),不接受外部拼接
            List<String> cols = jdbc.queryForList(
                    "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(?)", String.class, "dbo." + table);
            if (cols.isEmpty()) continue;                 // 表不存在
            boolean hasDocNo = cols.contains("文档编号");       // 主判据(用户实际填的那格)
            boolean hasLink = cols.contains("测试申请单编号");   // 兼容判据(隐藏列)
            if (!hasDocNo && !hasLink) continue;

            // 两列任一等于该申请单号即命中;用 ISNULL 包一层,避免 NULL 参与比较
            StringBuilder where = new StringBuilder();
            if (hasDocNo) where.append("LTRIM(RTRIM(ISNULL([文档编号],''))) = ?");
            if (hasLink) {
                if (where.length() > 0) where.append(" OR ");
                where.append("LTRIM(RTRIM(ISNULL([测试申请单编号],''))) = ?");
            }
            List<Object> args = new ArrayList<>();
            if (hasDocNo) args.add(no);
            if (hasLink) args.add(no);
            args.add(p[0]);
            try {
                for (Map<String, Object> r : jdbc.queryForList(
                        "SELECT 单据编号 AS docNo, 单据日期 AS docDate FROM dbo." + table + " r"
                                + " WHERE (" + where + ") AND ISNULL(r.asp_cancel,'N')<>'Y'"
                                + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=?"
                                + " AND s.doc_no=r.单据编号 AND s.canceled='Y') ORDER BY 单据日期 DESC, id DESC", args.toArray())) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("panelCode", p[0]);
                    m.put("panelName", panelDisplayName(p[0]));
                    m.put("docNo", r.get("docNo"));
                    m.put("date", r.get("docDate"));
                    out.add(m);
                }
            } catch (Exception ex) {
                LOG.warn("[LINKED-SHEETS] 查询 {} 失败(跳过该表): {}", table, ex.getMessage());
            }
        }
        return out;
    }

    /** 面板显示名(取不到回退面板码) */
    private String panelDisplayName(String code) {
        PanelRegistry.PanelDef def = registry.panel(code);
        return def == null ? code : def.name();
    }

    /**
     * 单据表上有没有「是否已转ERP」列 = 该单是否参与转ERP链路(2026-12-03,列表「未处理优先」的能力位)。
     *
     * <p>只有参与转ERP的单据(采购入库/销售出库/产成品入库/材料出库/其他出入库/暂收退料/采购订单/
     * 销售退货/生产退料/调拨/盘点)才有这一列;不合格品处理单、各类检验单、文书类单据没有 ⇒
     * 前端不出「未处理优先」下拉。探测失败按"没有"处理(宁可不给这个选项,也不能把面板配置打挂)。
     */
    private boolean hasErpFlagColumn(PanelRegistry.PanelDef def) {
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        if (table == null || table.isBlank()) return false;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = N'是否已转ERP'",
                    Integer.class, "dbo." + table);
            return n != null && n > 0;
        } catch (RuntimeException e) {
            LOG.warn("[pendingSort] 面板 {} 探测 是否已转ERP 列失败(不出未处理优先下拉):{}",
                    def.code(), e.getMessage());
            return false;
        }
    }

    /** 保存表头字段排序/栏名/显隐(表头调整;更新 yj_field 的 seq/alias,显隐 hidden+visible 同开同关) */
    public void saveHeaderPrefs(String panelCode, List<Map<String, Object>> columns) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        List<PanelRegistry.FieldDef> headers = def.fieldsAt("header");
        for (int i = 0; i < columns.size(); i++) {
            Map<String, Object> col = columns.get(i);
            String label = String.valueOf(col.getOrDefault("label", ""));
            String alias = String.valueOf(col.getOrDefault("alias", ""));
            boolean visible = !Boolean.FALSE.equals(col.get("visible")) && !"false".equals(String.valueOf(col.get("visible")));
            // 同名标签可能头/行并存(如 SO_ORDER 备注):只在表头字段集合内匹配,避免误改行字段
            PanelRegistry.FieldDef fd = headers.stream().filter(f -> f.label().equals(label)).findFirst().orElse(null);
            if (fd == null) continue;
            jdbc.update("UPDATE yj_field SET seq = ?, alias = ?, hidden = ?, visible = ? "
                            + "WHERE panel_code = ? AND col_name = ? AND place LIKE '%header%'",
                    (i + 1) * 10, alias.isBlank() ? null : alias, !visible, visible, panelCode, fd.col());
        }
        registry.reload();
    }

    // ---------- 权限矩阵(对齐 light-mes 契约) ----------

    public Map<String, Object> getPermMatrix(String panelCode) {
        Map<String, Object> cfg = getPanelConfig(panelCode);
        @SuppressWarnings("unchecked")
        Map<String, Object> metadata = (Map<String, Object>) cfg.get("metadata");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> buttons = (List<Map<String, Object>>) metadata.get("panelButtons");
        List<Map<String, Object>> actions = new ArrayList<>();
        for (Map<String, Object> b : buttons) {
            Map<String, Object> a = new HashMap<>();
            a.put("name", String.valueOf(b.get("buttonName")));
            a.put("visible", true);
            a.put("operatable", true);
            actions.add(a);
        }
        Map<String, Object> privilege = new HashMap<>();
        privilege.put("actionPrivileges", actions);
        privilege.put("fieldPrivileges", new ArrayList<>());
        privilege.put("groupPrivileges", new ArrayList<>());
        Map<String, Object> out = new HashMap<>();
        out.put("privilege", privilege);
        return out;
    }

    // ---------- meta(表单字段描述,对齐 light-mes buildMeta) ----------

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> buildMeta(PanelRegistry.PanelDef def) {
        List<Map<String, Object>> meta = new ArrayList<>();
        // 基础档案(单单据):表单元数据仅"备注"(规范 §八:dataSchema 仅备注)
        if ("archive".equals(def.mode())) {
            Map<String, Object> remark = new LinkedHashMap<>();
            remark.put("code", "备注");
            remark.put("name", "备注");
            remark.put("dataType", "文本");
            remark.put("isNotNull", false);
            remark.put("defaultValue", "");
            meta.add(remark);
            return meta;
        }
        for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", f.label());
            m.put("name", isForeign()
                    ? (f.alias() != null && !f.alias().isBlank() ? f.alias() : fieldDict().getOrDefault(f.label(), f.label()))
                    : f.label());
            m.put("dataType", f.dataType());
            m.put("isNotNull", f.required());
            m.put("defaultValue", "");
            if (f.hidden()) m.put("hidden", true);   // 表头调整隐藏的字段:表单渲染侧过滤(PanelxForm visibleMeta)
            if ("下拉框".equals(f.dataType()) && f.dictSql() != null) {
                m.put("options", dictOptions(f.dictSql()));
            } else if ("标准库".equals(f.dataType()) && f.dictSql() != null) {
                m.put("options", stdLibOptions(f.dictSql()));
                m.put("stdLib", f.dictSql());
            }
            if (f.isRef()) {
                Map<String, Object> ref = new HashMap<>();
                ref.put("panel", f.refPanel());
                ref.put("field", refLabelOf(f.refPanel(), f.refField()));
                ref.put("display", refLabelOf(f.refPanel(), f.displayField()));
                // 参照过滤:此前**硬编码 null** ⇒ 表单侧参照弹窗拿不到"只列已归档"限制,
                // 与列表侧 fieldSpec 下发的不一致(同一字段两处口径不同)。改为同源解析。
                Map<String, Object> refFilter = parseRefFilter(f.refFilter());
                ref.put("filter", refFilter.isEmpty() ? null : refFilter);
                ref.put("map", buildRefMap(def, f));
                ref.put("multi", false);
                ref.put("columns", null);
                m.put("ref", ref);
            }
            meta.add(m);
        }
        return meta;
    }

    /** 从配置取 buttonGroups(轻量路径) */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> groupsOfConfig(Map<String, Object> cfg) {
        Map<String, Object> metadata = (Map<String, Object>) cfg.get("metadata");
        return (List<Map<String, Object>>) metadata.get("buttonGroups");
    }

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> actionPrivileges(Map<String, Object> cfg, boolean formPage) {
        Map<String, Object> metadata = (Map<String, Object>) cfg.get("metadata");
        Map<String, Object> pageDto = (Map<String, Object>) metadata.get("panelPageDto");
        List<?> pages = pageDto == null ? null
                : (List<?>) pageDto.get(formPage ? "formPages" : "tablePages");
        if (pages == null || pages.isEmpty()) return new ArrayList<>();
        Map<String, Object> page = (Map<String, Object>) pages.get(0);
        List<?> btns = (List<?>) page.get(formPage ? "bottomOperationBarBtn" : "topBarBtn");
        List<Map<String, Object>> actions = new ArrayList<>();
        if (btns != null) {
            for (Object b : btns) {
                Map<String, Object> btn = (Map<String, Object>) b;
                Map<String, Object> a = new HashMap<>();
                a.put("name", String.valueOf(btn.get("buttonName")));
                a.put("visible", true);
                a.put("operatable", true);
                actions.add(a);
            }
        }
        return actions;
    }

    /**
     * 单单据面板判定:yj_panel.config 里写了 "singleDoc": true,即认为该面板只有一张单据 ——
     * 前端会隐藏「新增单据」等入口(PanelxList 的 singleDocMode 分支),但**保留 doc 状态机**
     * (草稿/已审核/归档流程不变)。项目进度查询(RD_PROGRESS)即用它:全部项目都放在同一张单据里。
     * 读 config 用字符串匹配而不是 JSON_VALUE —— 库兼容级别 100,JSON 函数要 130+。
     */
    private boolean panelSingleDoc(String panelCode) {
        try {
            String cfg = jdbc.queryForObject(
                    "SELECT ISNULL(CONVERT(nvarchar(max), config), '') FROM yj_panel WHERE panel_code = ?",
                    String.class, panelCode);
            if (cfg == null || cfg.isBlank()) return false;
            String compact = cfg.replace(" ", "").replace("\r", "").replace("\n", "").replace("\t", "");
            return compact.contains("\"singleDoc\":true");
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 当前登录账号可填写的产品变更申请单**纸面部门行**(2026-09-21)。
     * 口径与 ButtonService.gateChangeDetail 完全一致:yj_user.dept_id → yj_change_dept.dept_id → 纸面部门名;
     * 取不到账号/未登记部门返回空表(前端则整表只读,只有管理员可代填)。
     */
    private List<String> changeDeptsOfCurrentUser() {
        try {
            var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
            String user = auth == null ? null : auth.getName();
            if (user == null || user.isBlank()) return List.of();
            // ⚠ 不能用 SELECT DISTINCT ... ORDER BY sort:SQL Server 要求 DISTINCT 的排序列出现在选择列表里,
            //    否则整条语句报错(被本方法的 catch 吞成空表 → 界面整表只读,2026-09-21 实测踩到)。
            //    与 ButtonService.changeDeptRows 同一写法:GROUP BY 部门, sort + ORDER BY MIN(sort)。
            return jdbc.queryForList("SELECT c.部门 FROM yj_change_dept c JOIN yj_user u ON u.dept_id = c.dept_id"
                    + " WHERE u.username = ? GROUP BY c.部门, c.sort ORDER BY MIN(c.sort)", String.class, user);
        } catch (Exception e) {
            // 表还没迁移/查询失败:返回空=界面整表只读(服务端仍有强制还原),但**要留日志**,别静默
            org.slf4j.LoggerFactory.getLogger(PanelConfigService.class)
                    .warn("[RD_CHANGE] 读取当前账号可填部门失败,界面将整表只读: {}", e.getMessage());
            return List.of();
        }
    }

    // ---------- 动态字段(备用列池;规格 docs/design/动态字段扩展-备用列池-V1.0.md) ----------

    private static final java.util.Set<String> EXT_DATA_TYPES = java.util.Set.of("文本", "下拉框", "日期", "是否");
    private static final int EXT_SPARE_COUNT = 20;
    /**
     * 分页签的来料检验要求面板(一张宽表当多张表用,行按 物料类别 分流):
     * · QC_INSP_REQ —— 7 张**固定**表(Excel 一比一复刻)+ 每表可加自定义列;
     * · QC_INSP_REQ_SERIES —— 10 张**全自定义**表(阻垢系列…原料来料),列全由动态字段承载。
     * 只有这两个面板:①页签 = 物料类别 字典值;②扩展池**每张表各 20 位**;③自定义列要指明所属页签;
     * ④父字段(分组表头,父无数据格)可用。(2026-10-04 用户口径:表太多挤在一个面板,拆成两个)
     */
    private static final java.util.Set<String> TABBED_PANELS = java.util.Set.of("QC_INSP_REQ", "QC_INSP_REQ_SERIES");
    /** 来料检验要求面板码:其列名 = 检验项(动态字段绑定需同批登记进 qc.insp_item,见 addExtField) */
    private static final String QC_INSP_REQ_PANEL = "QC_INSP_REQ";

    /**
     * 「运行时新增测试数据列」的面板及其**列数上限**(2026-11-11 用户口径)。
     *
     * <p>原话:「数据记录表的所有单据的测试数据字段要能新增列功能，自定义列数，**最多插入 8 个列**，
     * 列还可以设计分叉」。备用列池本身有 20 个，这里按用户口径只放 8 个 ——
     * 上限写在服务端(而不是只在前端禁用按钮)，否则直接调接口就能绕过。</p>
     *
     * <p>与前端的 EXT_COL_PANELS(RecordSheetPanels.vue)同一份名单，两处一起改。</p>
     */
    private static final Map<String, Integer> EXT_FIELD_CAP = Map.of(
            "RD_FILTER_EFF", 8, "RD_ALKALINE", 8, "RD_MINERAL", 8, "RD_ANTIBACT", 8,
            "RD_SCALE", 8, "RD_RO_PROTECT", 8, "RD_SOAK", 8, "RD_DROP_PREC", 8);

    /** 该面板自定义字段的上限(未登记 = 走备用列池总数) */
    private static int extFieldCapOf(String panelCode) {
        Integer cap = EXT_FIELD_CAP.get(panelCode == null ? "" : panelCode);
        return cap == null ? EXT_SPARE_COUNT : cap;
    }

    /** 该面板已绑定的动态字段数(备用列上的 yj_field 行) */
    private int extFieldUsedOf(String panelCode) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_field WHERE panel_code = ? AND col_name LIKE '备用%'",
                Integer.class, panelCode);
        return n == null ? 0 : n;
    }

    /**
     * 分页签面板「某一张表已用几个扩展位」= 该页签那一段备用列里**已绑定**的列数。
     *
     * <p>与分配器(见 {@link #addExtField} 的 poolFrom/poolTo)同源:一段 =
     * 备用[(i-1)*20+1 .. i*20],段内没有空闲列就加不进去 ⇒ 上限判据必须按段算,
     * **不能按面板总数**(2026-11-17 报障根因:系列面板累计 28 列就整面板加不了列)。</p>
     *
     * <p>按物理列号(而不是 yj_field.tab_key)数:分配器是按列号找空闲列的,
     * 两者在词典顺序变动后可能不一致,这里取「池段」口径。</p>
     */
    private int tabUsedOf(String panelCode, String tabKey) {
        int[] range = extTabRangeOf(panelCode, tabKey);
        if (range == null) return 0;
        // 单条 SQL 数段内已绑定的备用列:取出 备用N 的 N 比区间(备用1..备用200 都是「备用」+数字)
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_field WHERE panel_code = ? AND col_name LIKE '备用%' "
                        + "AND TRY_CAST(SUBSTRING(col_name, 3, 10) AS int) BETWEEN ? AND ?",
                Integer.class, panelCode, range[0], range[1]);
        return n == null ? 0 : n;
    }

    /**
     * 工序检验单 —— 工具栏注入「检验项目维护」入口的面板集。
     * 2026-10-09 用户口径:「给出一个按钮,让他可以在组装成品检验处对这个检验项目和检验方案进行维护」;
     * 各单同构、共用同一套检验标准库(bs_qc_plan + bs_qc_item),故都注入(组装单是主入口)。
     * 2026-10-16 用户口径「删除成型检验单和切炭检验单」⇒ 这两张已整体下架,从本集移除。
     */
    private static final java.util.Set<String> WO_INSP_PANELS =
            java.util.Set.of("QC_ASM_INSP", "QC_PROC_INSP", "QC_FIRST_INSP");

    /**
     * 「删除」组额外下发「删除单据」动作的面板(2026-10-29 从 WO_INSP_PANELS 抽出)。
     *
     * <p>与 {@link #WO_INSP_PANELS} **刻意分开**:那张表还用来给「检验项目维护」入口定位面板
     * (见 buildDocConfig 里的 WO_INSP_PANELS 注入),把工艺路线塞进去会连维护入口一起下发。
     *
     * <p>工艺路线(ROUTE)2026-10-29 用户口径:「给这个工艺路线下发删除单据」——
     * 它是 doc 面板(表头 + 工序明细,head_table=NULL 单表式)但没有 PANDA_BUTTONS 基准,
     * 走兜底分支时原来只给「删除」(勾选明细行删除),整张路线单没有删除入口。
     * 引擎侧能力本已具备(前端 engine.deleteForms → /api/px/deleteForms → ButtonService.delete),
     * 这里只补下发。注意语义:仅**草稿**可整单删除(已审核需先弃审),且作废的是单据状态,
     * 不替代明细行删除。
     */
    private static final java.util.Set<String> DELETE_DOC_PANELS = java.util.Set.of(
            "QC_ASM_INSP", "QC_PROC_INSP", "QC_FIRST_INSP", "ROUTE",
            // 2026-11-18 用户口径:「怎么样能让这个单能真正被删除,在删除中增加删除单据的按钮可以实现吗」
            //   ⇒ 组装/混料物料清单(基础数据、单表式 doc)也下发「删除单据」。语义与上面同:仅**草稿**可删
            //   (这两张没有审批流,所以恒为草稿),删的是**整张清单**(yj_doc_status.canceled='Y',
            //   列表不再显示、领料/报工取 BOM 也随之排除),行数据留档不物理删除。
            //   ⚠ 删掉的是同步出来的那张清单时,下次归档会按「忽略已作废清单」重新生成一张新号单
            //   (见 ProcBomArchiveSyncService 的 target 查询),不会往废单里写。
            "ASM_BOM", "MIX_BOM");

    /**
     * 「取出货检验计划」(RD_INSP_PLAN)入口下发的面板集 —— **不含首件检验单**:
     * 首件检验的检验要求来自《成型工艺清单》RD_MOLD_PROC(见 {@link #FIRST_INSP_PANEL}),
     * 走「取成型工艺清单」另一个入口;把出货检验计划也挂上去只会让品质点错来源。
     * 2026-10-16:成型/切炭两张已下架,同步移出本集。
     */
    private static final java.util.Set<String> SHIP_PLAN_PANELS =
            java.util.Set.of("QC_ASM_INSP", "QC_PROC_INSP");

    /**
     * 「选生产工单」入口下发的面板集(2026-11-12 从「仅 QC_PROC_INSP」扩到表观单):
     * 制程检验单 QC_PROC_INSP(2026-10-15)+ 出货检验表观 QC_ASM_INSP(2026-11-12 用户口径
     * 「同时增加当前出货表观可选生产工单,实现方式和出货功能检验的选择工单一致」)。
     * 首件检验单 QC_FIRST_INSP 不在此集 —— 它有自己的注入条件(见上面 FIRST_INSP_PANEL 那段)。
     */
    private static final java.util.Set<String> WO_PICK_PANELS =
            java.util.Set.of("QC_PROC_INSP", "QC_ASM_INSP");

    /** 首件检验单(2026-10-15):工具栏注入「取成型工艺清单」入口 */
    private static final String FIRST_INSP_PANEL = "QC_FIRST_INSP";
    /** 检验项标准库编码(检验数据记录 QC_INSP_REC 的「检验项」字段 dict_sql 就是它) */
    private static final String QC_INSP_ITEM_LIB = "qc.insp_item";

    private static boolean isTabbed(String panelCode) {
        return panelCode != null && TABBED_PANELS.contains(panelCode);
    }

    /** 动态字段总览:现有动态字段 + 各表备用列池占用/脏数据行数(规格 §8 契约 1)。
     *  分页签面板(来料检验要求)额外下发 **tabPools**:每个页签 20 个扩展位各自算账(用户口径 2026-10-04)。 */
    public Map<String, Object> extFieldOverview(String panelCode) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) throw new IllegalArgumentException("面板不存在：" + panelCode);
        List<Map<String, Object>> fields = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fields()) {
            if (f.col() != null && f.col().matches("备用\\d+")) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", extFieldIdOf(panelCode, f.col()));
                m.put("label", f.label());
                m.put("col", f.col());
                m.put("dataType", f.dataType());
                m.put("place", f.place());
                // 所属页签(分页签面板):前端按它把自定义列渲染到对应那张表里,并随该表带入检验数据记录
                if (f.tabKey() != null && !f.tabKey().isBlank()) m.put("tab", f.tabKey());
                // 父字段(分组表头):只做表头分组、没有数据格 ⇒ 检验数据记录只带入子字段(label)
                if (f.colGroup() != null && !f.colGroup().isBlank()) m.put("parent", f.colGroup());
                fields.add(m);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("capacity", EXT_SPARE_COUNT);
        // 该面板的**自定义列上限**(2026-11-11:8 张数据记录表最多 8 列)与已用量。
        // 前端据此显示「已用 3/8」并在满额时禁用「添加」;真闸门在 addExtField 同源校验。
        // ⚠ 分页签面板(两个来料检验要求)的上限是**每张表各 20 个**,不用这两个字段当闸门:
        //   前端据 tabPools 逐表显示/判满(2026-11-17 修:以前 addExtField 误按这里的面板总数判,
        //   系列面板累计超 20 列就整面板加不了列)。
        int cap = extFieldCapOf(panelCode);
        out.put("cap", cap);
        out.put("usedOfCap", extFieldUsedOf(panelCode));
        out.put("fields", fields);
        if (isTabbed(panelCode)) {
            // 每张表各 20 个:按页签顺序分段给账(段 = 备用[(i-1)*20+1 .. i*20]);tabs 一并下发,
            // 前端凭它渲染页签条(全自定义面板的页签集完全由词典决定,加页签不用改前端)
            Map<String, Object> tabPools = new LinkedHashMap<>();
            List<String> tabs = tabKeysOf(panelCode);
            for (String tabKey : tabs) {
                int[] range = extTabRangeOf(panelCode, tabKey);
                if (range == null) continue;
                // 每张表各 20 个:按**该页签那一段**给账(与 addExtField 的上限判据、分配器同源)
                int used = tabUsedOf(panelCode, tabKey);
                Map<String, Object> tp = new LinkedHashMap<>();
                tp.put("capacity", EXT_SPARE_COUNT);
                tp.put("used", used);
                tp.put("free", EXT_SPARE_COUNT - used);
                tp.put("from", range[0]);
                tp.put("to", range[1]);
                tabPools.put(tabKey, tp);
            }
            out.put("tabPools", tabPools);
            out.put("tabs", tabs);
            out.put("poolAvailable", !tabPools.isEmpty());
        } else {
            List<Map<String, Object>> linePool = extPoolOf(def.lineTable());
            List<Map<String, Object>> headPool = def.hasHeadTable() ? extPoolOf(def.headTable()) : null;
            out.put("linePool", linePool);
            if (headPool != null) out.put("headPool", headPool);
            // 承载表**一列备用列都没有**(或表不存在)⇒ 这张表加不了自定义字段。
            // 前端据此显示明确提示并禁用「添加」,而不是让用户吃一个 500(2026-10-16 审计)。
            out.put("poolAvailable", !linePool.isEmpty() || (headPool != null && !headPool.isEmpty()));
        }
        return out;
    }

    /**
     * 分页签来料检验要求面板的页签集 = 该面板 物料类别 字段的字典值(数据键即页签名,顺序即扩展池分段序)。
     * 前端页签条也由它决定(全自定义面板加页签只改词典,不用改前端);
     * ⚠ QC_INSP_REQ 的 Excel 复刻页签配置(qcInspReqConfig.js)必须与词典顺序一致。
     */
    private List<String> tabKeysOf(String panelCode) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) return List.of();
        PanelRegistry.FieldDef f = def.byCol("物料类别");
        if (f == null || f.dictSql() == null) return List.of();
        List<String> out = new ArrayList<>();
        for (String opt : dictOptions(f.dictSql())) if (!out.contains(opt)) out.add(opt);
        return out;
    }

    /**
     * 分页签面板每个页签的扩展池区间 [start, end](1-based 备用列序号)。
     * 段序 = 物料类别 词表顺序,第 i 个页签 = 备用[(i-1)*20+1 .. i*20],
     * 与 migrate-qc-insp-req-tab-pools.sql / migrate-qc-insp-req-series.sql 的分段口径必须一致。
     */
    private int[] extTabRangeOf(String panelCode, String tabKey) {
        int idx = tabKeysOf(panelCode).indexOf(tabKey);
        if (idx < 0) return null;
        return new int[]{ idx * EXT_SPARE_COUNT + 1, (idx + 1) * EXT_SPARE_COUNT };
    }

    /** yj_field 行号(面板+备用列唯一定位) */
    private Integer extFieldIdOf(String panelCode, String col) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id FROM yj_field WHERE panel_code = ? AND col_name = ?", panelCode, col);
        return rows.isEmpty() ? null : ((Number) rows.get(0).get("id")).intValue();
    }

    /** 某表备用列池:占用(G3:任一面板引用即占用,表可跨面板共用)/空闲列脏行数 */
    private List<Map<String, Object>> extPoolOf(String table) {
        List<Map<String, Object>> pool = new ArrayList<>();
        if (table == null || table.isBlank()) return pool;
        // 2026-10-16 修:先读该表**实际存在**哪些 备用N 列再逐个探脏行。
        // 旧写法对不存在的列直接 `SELECT COUNT(*) FROM [表] WHERE [备用1] IS NOT NULL`,承载表没预置备用列
        // (yj_share_file / qc_fin_spec_head/detail)或表已被删(RD_ASM_BOM/RD_MOLD_FORMULA)时抛
        // "列名/对象名无效" ⇒ 整个 GET /px/extFields 500,用户在「字段管理」里只看到
        // 「Request failed with status code 500」且对话框自动关闭(2026-10-16 审计实测)。
        // 现在:只探存在的列;一列都没有 ⇒ 返回空池(前端据 poolAvailable=false 给明确提示)。
        java.util.Set<String> spares = spareColsOf(table);
        for (int i = 1; i <= EXT_SPARE_COUNT; i++) {
            String spare = "备用" + i;
            if (!spares.contains(spare)) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("col", spare);
            List<Map<String, Object>> bound = jdbc.queryForList(
                    "SELECT TOP 1 f.label FROM yj_field f JOIN yj_panel p ON f.panel_code = p.panel_code "
                            + "WHERE (p.line_table = ? OR p.head_table = ?) AND f.col_name = ?", table, table, spare);
            m.put("bound", bound.isEmpty() ? null : bound.get(0).get("label"));
            if (bound.isEmpty()) { // 仅空闲列算脏行(占用列的脏行无意义)
                Integer dirty = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM " + bracket(table) + " WHERE " + bracket(spare) + " IS NOT NULL", Integer.class);
                m.put("dirtyRows", dirty == null ? 0 : dirty);
            }
            pool.add(m);
        }
        return pool;
    }

    /**
     * 该表实际存在的 备用N 列名(表不存在 / 没有该前缀列 → 空集,**绝不抛错**)。
     * 走 sys.columns + OBJECT_ID():表不存在时 OBJECT_ID 返回 NULL,子查询天然 0 行。
     */
    private java.util.Set<String> spareColsOf(String table) {
        List<String> names = jdbc.queryForList(
                "SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID(?) AND c.name LIKE N'备用%'",
                String.class, table);
        return new java.util.LinkedHashSet<>(names);
    }

    private static String bracket(String ident) {
        return "[" + ident.replace("]", "]]") + "]";
    }

    /** 绑定新动态字段(规格 §4/§5,守卫 G1-G4) */
    @org.springframework.transaction.annotation.Transactional
    public Map<String, Object> addExtField(Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panel", "")).trim();
        String label = String.valueOf(body.getOrDefault("label", "")).trim();
        String labelEn = String.valueOf(body.getOrDefault("labelEn", "")).trim();
        String dataType = String.valueOf(body.getOrDefault("dataType", "文本"));
        String place = String.valueOf(body.getOrDefault("place", "detail"));
        boolean inQuery = Boolean.TRUE.equals(body.get("inQuery"));
        Integer width = body.get("width") instanceof Number n ? n.intValue() : 120;
        boolean required = Boolean.TRUE.equals(body.get("required"));
        boolean confirmDirty = Boolean.TRUE.equals(body.get("confirmDirty"));
        boolean clearFirst = Boolean.TRUE.equals(body.get("clearFirst"));
        // 所属明细页签(2026-10-04 用户口径「自定义字段单独针对每个表」):
        // 分页签面板(来料检验要求 QC_INSP_REQ:一张表一个页签)加列时必须指明住哪张表;
        // 其余面板不传 = NULL(不区分页签),行为与改动前逐字一致。
        String tab = String.valueOf(body.getOrDefault("tab", "")).trim();
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) throw new IllegalArgumentException("面板不存在：" + panelCode);
        if (!tab.isEmpty() && !isTabbed(panelCode))
            throw new IllegalArgumentException("所属页签仅分页签面板支持:" + panelCode);
        if (isTabbed(panelCode)) {
            if (tab.isEmpty()) throw new IllegalArgumentException("请选择所属页签(自定义列住哪张表)");
            if (!tabKeysOf(panelCode).contains(tab)) throw new IllegalArgumentException("所属页签不存在:" + tab);
        } else {
            tab = null;
        }
        // 父字段(分组表头,2026-10-04 用户口径「自定义字段能不能实现父子字段」):
        // 父只做表头分组(**没有数据格、不占数据列**),子才是数据列 —— 检验数据记录只带入子字段。
        // 承载 = yj_field.col_group(其固有语义就是「父表头分组」,见 migrate-col-group.sql),
        // 与固定 7 张表的 规格/外观 是同一种东西:前端两行表头算法直接复用,不用另写一套。
        String parent = String.valueOf(body.getOrDefault("parent", "")).trim();
        if (!parent.isEmpty()) {
            // ⚠ 2026-11-11 放开:原先是"仅分页签面板支持",而用户要求 8 张数据记录表的自定义列
            //   「列还可以设计分叉…可以自己新建一个分组」—— 这些表都不是分页签面板。
            //   分组承载本就是 yj_field.col_group 的固有语义(见 migrate-col-group.sql),
            //   与"分页签"没有本质耦合,限制是历史遗留。下面的大小/字符校验对两者一视同仁。
            if (parent.length() > 50) throw new IllegalArgumentException("父字段名过长(≤50):" + parent);
            for (char ch : parent.toCharArray())
                if (".%/() \t\r\n".indexOf(ch) >= 0) throw new IllegalArgumentException("父字段名禁止含 . % / ( ) 或空格:" + parent);
            if (parent.equals(label)) throw new IllegalArgumentException("父字段名不能与字段名相同:" + parent);
        } else {
            parent = null;
        }
        // G1 标签守卫(列名安全规范:禁 . % / ( ) 与空格;数据键保持中文)
        if (label.isEmpty() || label.length() > 60) throw new IllegalArgumentException("字段名必须 1-60 个字符");
        for (char ch : label.toCharArray())
            if (".%/() \t\r\n".indexOf(ch) >= 0) throw new IllegalArgumentException("字段名禁止含 . % / ( ) 或空格:" + label);
        if (!labelEn.isEmpty() && labelEn.length() > 60) throw new IllegalArgumentException("英文名过长(≤60)");
        if (!EXT_DATA_TYPES.contains(dataType)) throw new IllegalArgumentException("动态字段仅支持:文本/下拉框/日期/是否");
        // G2 标签唯一 —— 直查 yj_field(注册表快照有 30s TTL 窗口,不能当唯一性凭据)。
        // 分页签面板改为「**同一页签内**唯一」:不同表可以有同名自定义列(用户口径 2026-10-04),
        // 物理列各占一个备用列、显示名相同互不影响;其余面板 tab 为 NULL,与改动前等价。
        Integer dup = jdbc.queryForObject("SELECT COUNT(*) FROM yj_field WHERE panel_code = ? AND label = ? "
                + "AND ISNULL(tab_key, N'') = ISNULL(?, N'')", Integer.class, panelCode, label, tab);
        if (dup != null && dup > 0) throw new IllegalStateException("该页签已有同名字段:" + label);
        // place 规则:archive 固定 detail;doc 可 header/detail
        if ("archive".equals(def.mode())) place = "detail";
        else if (!"header".equals(place) && !"detail".equals(place)) throw new IllegalArgumentException("位置仅支持 header/detail");
        if ("header".equals(place) && !def.hasHeadTable()) throw new IllegalArgumentException("该面板没有头表,不能加表头字段");
        String table = "header".equals(place) ? def.headTable() : def.lineTable();
        // 下拉框词表 → 引擎 VALUES 格式 dict_sql(dictOptions 是引擎唯一下发通道)
        String dictSql = null;
        if ("下拉框".equals(dataType)) {
            String raw = String.valueOf(body.getOrDefault("dictOptions", "")).trim();
            if (raw.isEmpty()) throw new IllegalArgumentException("下拉框必须提供词表(逗号分隔)");
            StringBuilder sb = new StringBuilder("SELECT v FROM (VALUES ");
            for (String w : raw.split("[,，]")) {
                String t = w.trim();
                if (t.isEmpty()) continue;
                if (sb.charAt(sb.length() - 1) != '(') sb.append(",");
                sb.append("(N'").append(t.replace("'", "''")).append("')");
            }
            sb.append(") AS t(v)");
            dictSql = sb.toString();
            if (dictSql.length() > 500) throw new IllegalArgumentException("词表过长(生成 SQL 超 500 字符),请精简");
        }
        // 列数上限(2026-11-11 用户口径:8 张数据记录表「最多插入 8 个列」)。
        // 放在分配备用列**之前** —— 超限时不能留下任何副作用(绑定/清空/日志)。
        // 上限在服务端强制:只在界面上禁用按钮，直接调接口就能绕过。
        // ⚠ 2026-11-17 修:分页签面板(两个来料检验要求)的池是**每张表各 20 个**(见 extTabRangeOf),
        //   上限必须**按该页签那一段**判;原来统一按面板总数判 ⇒ 系列面板累计满 20 列就整面板加不了列
        //   (用户报障:每张表都 0/20~14/20,却提示「已达上限(28/20)」)。判据与下面的分配器同源。
        if (isTabbed(panelCode)) {
            int usedTab = tabUsedOf(panelCode, tab);
            if (usedTab >= EXT_SPARE_COUNT) {
                throw new IllegalStateException("「" + tab + "」自定义列已达上限(" + usedTab + "/" + EXT_SPARE_COUNT + ")，"
                        + "无法继续新增；如需更多请先停用这张表不用的列。");
            }
        } else {
            int cap = extFieldCapOf(panelCode);
            int used = extFieldUsedOf(panelCode);
            if (used >= cap) {
                throw new IllegalStateException("该面板自定义列已达上限(" + used + "/" + cap + ")，"
                        + "无法继续新增；如需更多请先停用不用的列。");
            }
        }
        // G3/G4 分配空闲备用列:优先干净列;脏列需 confirmDirty(+可选清空,规格:全系统唯一写业务数据的动作)。
        // 分页签面板(来料检验要求):**每张表各 20 个扩展位** —— 只在本页签那一段里找(用户口径 2026-10-04),
        // 段序 = 物料类别 词表顺序,第 i 个页签 = 备用[(i-1)*20+1 .. i*20](见 migrate-qc-insp-req-tab-pools.sql)。
        String chosen = null, dirtyWarn = null;
        int dirtyRows = 0;
        int poolFrom = 1, poolTo = EXT_SPARE_COUNT;
        if (isTabbed(panelCode)) {
            int[] range = extTabRangeOf(panelCode, tab);
            if (range == null) throw new IllegalArgumentException("所属页签不存在:" + tab);
            poolFrom = range[0];
            poolTo = range[1];
        }
        // 2026-10-16:承载表必须**真的**有备用列。旧写法对每个候选列直接
        // `SELECT COUNT(*) FROM [表] WHERE [备用N] IS NOT NULL`,表没预置备用列 / 表不存在时抛
        // "列名无效"/"对象名无效" ⇒ 用户看到的是 500 而不是"这张表不能加字段"。
        java.util.Set<String> spares = isTabbed(panelCode) ? null : spareColsOf(table);
        if (spares != null && spares.isEmpty())
            throw new IllegalStateException("承载表(" + table + ")未预置备用列池(缺少 备用1..20 列),"
                    + "无法新增自定义字段;请先补列(参考 tools/migrate-share-file-spare-cols-20261016.sql)");
        for (int i = poolFrom; i <= poolTo && chosen == null; i++) {
            String spare = "备用" + i;
            if (spares != null && !spares.contains(spare)) continue;
            Integer occ = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_field f JOIN yj_panel p ON f.panel_code = p.panel_code "
                            + "WHERE (p.line_table = ? OR p.head_table = ?) AND f.col_name = ?", Integer.class, table, table, spare);
            if (occ != null && occ > 0) continue;
            Integer dirty = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM " + bracket(table) + " WHERE " + bracket(spare) + " IS NOT NULL", Integer.class);
            if (dirty != null && dirty > 0) {
                if (dirtyWarn == null) { dirtyWarn = spare; dirtyRows = dirty; }
                continue;
            }
            chosen = spare;
        }
        if (chosen == null && dirtyWarn != null) {
            if (!confirmDirty) throw new IllegalStateException("备用列 " + dirtyWarn + " 存在历史数据 " + dirtyRows + " 行,需确认后才可绑定");
            chosen = dirtyWarn;
            if (clearFirst) {
                jdbc.update("UPDATE " + bracket(table) + " SET " + bracket(chosen) + " = NULL");
                extLog(panelCode, label, chosen, "clear", "清空历史数据 " + dirtyRows + " 行后绑定");
            }
        }
        if (chosen == null) {
            if (isTabbed(panelCode))
                throw new IllegalStateException("「" + tab + "」的扩展池已满(" + EXT_SPARE_COUNT + "/" + EXT_SPARE_COUNT + "),请走正式迁移扩展");
            throw new IllegalStateException("备用列池已满(" + EXT_SPARE_COUNT + "/" + EXT_SPARE_COUNT + "),请走正式迁移扩展");
        }
        String finalPlace = (inQuery ? "query," : "") + place;
        Integer maxSeq = jdbc.queryForObject(
                "SELECT MAX(seq) FROM yj_field WHERE panel_code = ? AND place LIKE ?", Integer.class, panelCode, "%" + place + "%");
        jdbc.update("INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, place, seq, width, editable, required, hidden, visible, tab_key, col_group) "
                        + "VALUES (?,?,?,?,?,?,?,?,?,?,?,0,1,?,?)",
                panelCode, chosen, label, labelEn.isEmpty() ? null : labelEn, dataType, dictSql, finalPlace,
                (maxSeq == null ? 0 : maxSeq) + 10, width, 1, required, tab, parent);
        // 多语言强制规范(AGENTS):至少 en 译名;label_en 列同写(引擎显示层直读)。
        // MERGE 覆盖式(人工 manual 优先于机翻 mt;退绑后换英文名重绑也能更新),
        // 写完失效译名缓存 —— 显示名优先走 fieldDict(),不失效会用到 30s TTL 内的旧字典(实测踩到)。
        jdbc.update("MERGE yj_translation AS t USING (SELECT CAST(? AS nvarchar(20)) AS scope, "
                        + "CAST(? AS nvarchar(200)) AS ref_key, CAST(? AS nvarchar(10)) AS locale, "
                        + "CAST(? AS nvarchar(500)) AS text) AS s "
                        + "ON t.scope = s.scope AND t.ref_key = s.ref_key AND t.locale = s.locale "
                        + "WHEN MATCHED THEN UPDATE SET text = s.text, source = 'manual', updated_at = SYSDATETIME() "
                        + "WHEN NOT MATCHED THEN INSERT (scope, ref_key, locale, text, source) VALUES (s.scope, s.ref_key, s.locale, s.text, 'manual');",
                "field", label, "en", labelEn.isEmpty() ? label : labelEn);
        translations.invalidateLoadedLocales();
        extDescribe(table, chosen, label + "(动态字段,绑定" + chosen + ")");
        extLog(panelCode, label, chosen, "bind", "place=" + finalPlace + ",type=" + dataType);
        // 来料检验要求(QC_INSP_REQ):本面板的**列名就是检验项** —— 检验数据记录按
        // 「表头列名 → 检验项、命中行该列数据 → 检测标准」带入(见 core/qc/qcInspReqCarry.js),
        // 而该面板新增的「自定义检验要求」页签的列就是这里绑定的动态字段,故绑定即同批登记进
        // 「检验项」标准库 qc.insp_item —— 报告里那个下拉直接选得到(用户口径 2026-10-04)。
        if (isTabbed(panelCode)) registerInspItem(label);
        registry.reload();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("colName", chosen);
        out.put("fieldId", extFieldIdOf(panelCode, chosen));
        return out;
    }

    /** 退绑(规格 §7:数据保留,永不 DROP 物理列;守卫 G6 仅动态字段可退绑) */    @org.springframework.transaction.annotation.Transactional
    public void retireExtField(String panelCode, int fieldId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT col_name, label, place FROM yj_field WHERE id = ? AND panel_code = ?", fieldId, panelCode);
        if (rows.isEmpty()) throw new IllegalArgumentException("字段不存在:id=" + fieldId);
        String col = String.valueOf(rows.get(0).get("col_name"));
        String label = String.valueOf(rows.get(0).get("label"));
        String place = String.valueOf(rows.get(0).get("place"));
        if (col == null || !col.matches("备用\\d+")) throw new IllegalArgumentException("仅动态字段(备用列)可停用:" + label);
        jdbc.update("DELETE FROM yj_field WHERE id = ?", fieldId);
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def != null) {
            String table = place.contains("header") && def.hasHeadTable() ? def.headTable() : def.lineTable();
            extDescribe(table, col, "预留(已停用:原" + label + ")");
        }
        extLog(panelCode, label, col, "retire", null);
        registry.reload();
    }

    /**
     * 「检验项」标准库(qc.insp_item)幂等登记 —— 来料检验要求的列名就是检验项
     * (2026-10-04 用户口径:「自定义检验要求」页签的列名要能在检验报告的检验项下拉里选到)。
     *
     * 只由 QC_INSP_REQ 的动态字段绑定调用(见 {@link #addExtField});同名条目已存在则不动。
     * 退绑(retire)**不**删条目:标准库是供人维护的候选词表,条目可能已被别处引用/人工编辑过,
     * 要撤就去「检验项标准库维护」里停用(StdLibController /api/stdlib/remove)。
     */
    private void registerInspItem(String label) {
        try {
            Integer dup = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_std_lib WHERE lib_code = ? AND content = ?", Integer.class, QC_INSP_ITEM_LIB, label);
            if (dup != null && dup > 0) return;
            Integer maxSeq = jdbc.queryForObject(
                    "SELECT MAX(seq) FROM yj_std_lib WHERE lib_code = ?", Integer.class, QC_INSP_ITEM_LIB);
            jdbc.update("INSERT INTO yj_std_lib (lib_code, item_code, content, seq, enabled) VALUES (?,?,?,?,1)",
                    QC_INSP_ITEM_LIB, "默认", label, (maxSeq == null ? 0 : maxSeq) + 10);
        } catch (Exception e) {
            // 标准库只是候选词表:登记失败不该把"字段绑定成功"整体回滚(绑定是主动作),
            // 但要留痕,免得下拉里选不到还查不出原因。
            org.slf4j.LoggerFactory.getLogger(PanelConfigService.class)
                    .warn("[EXT_FIELD] 检验项标准库登记失败({}): {}", label, e.getMessage());
        }
    }

    /** MS_Description 幂等更新(先查后改,避免异常控制流) */
    private void extDescribe(String table, String col, String descr) {
        Integer has = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sys.extended_properties ep JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id "
                        + "WHERE ep.major_id = OBJECT_ID(?) AND ep.name = 'MS_Description' AND c.name = ?", Integer.class, table, col);
        if (has != null && has > 0)
            jdbc.update("EXEC sp_updateextendedproperty N'MS_Description', ?, N'SCHEMA', N'dbo', N'TABLE', ?, N'COLUMN', ?", descr, table, col);
        else
            jdbc.update("EXEC sp_addextendedproperty N'MS_Description', ?, N'SCHEMA', N'dbo', N'TABLE', ?, N'COLUMN', ?", descr, table, col);
    }

    /** 绑定审计(append-only;审计失败不阻断主流程) */
    private void extLog(String panelCode, String label, String col, String action, String detail) {
        try {
            String user = "system";
            var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getName() != null && !auth.getName().isBlank()) user = auth.getName();
            jdbc.update("INSERT INTO yj_ext_bind_log (panel_code, label, col_name, action, op_by, detail) VALUES (?,?,?,?,?,?)",
                    panelCode, label, col, action, user, detail);
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(PanelConfigService.class)
                    .warn("[EXT_FIELD] 绑定审计写入失败({} {} {}): {}", action, label, col, e.getMessage());
        }
    }

    /**
     * 下拉字段「选项库」自动增项(2026-11-11 用户口径:处理意见「选择库可自动增加处理意见」)。
     *
     * <p>用途:纸面上把「处理意见」做成 el-select(allow-create)后,用户手输一个新意见时,前端调本方法把
     * 新值追加进该字段的选项库({@code yj_field.dict_sql}),以后所有人在下拉里都能直接选 ——
     * 只靠 allow-create 的话新值只存在于当前浏览器会话,下次打开又没了(不满足「选择库」语义)。
     *
     * <p>实现边界(只做加法,绝不改结构):
     * <ul>
     *   <li>只认「下拉框」字段,且 dict_sql 必须是 {@code SELECT v FROM (VALUES (N'a'),(N'b')) AS t(v)}
     *       这种字面量列表形态 —— 其它形态(查字典表/JOIN)一律不动并返回 false;</li>
     *   <li>已存在(去首尾空格比较)直接返回 false,不重复插;</li>
     *   <li>值长度 ≤ 200、不含换行等控制字符;单引号按 T-SQL 规则转义,避免注入;</li>
     *   <li>UPDATE 带 panel_code + label 精确条件,受影响行数 != 1 视为失败。</li>
     * </ul>
     *
     * @return true = 已追加;false = 不需要/不允许追加(前端静默,不阻断保存)
     */
    public boolean appendDropdownOption(String panelCode, String label, String option) {
        String code = panelCode == null ? "" : panelCode.trim();
        String lab = label == null ? "" : label.trim();
        String val = option == null ? "" : option.trim();
        if (code.isEmpty() || lab.isEmpty() || val.isEmpty() || val.length() > 200) return false;
        if (val.indexOf('\n') >= 0 || val.indexOf('\r') >= 0) return false;
        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT data_type, dict_sql FROM yj_field WHERE panel_code = ? AND label = ?", code, lab);
            if (rows.isEmpty()) return false;
            Object type = rows.get(0).get("data_type");
            Object sqlObj = rows.get(0).get("dict_sql");
            if (!"下拉框".equals(type == null ? "" : String.valueOf(type).trim())) return false;
            String sql = sqlObj == null ? "" : String.valueOf(sqlObj).trim();
            // 只认 VALUES 字面量列表:SELECT v FROM (VALUES (N'a'),(N'b')) AS t(v)
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("(?is)^SELECT\\s+v\\s+FROM\\s*\\(\\s*VALUES\\s*(.*?)\\)\\s*(?:AS\\s+)?t\\(v\\)$")
                    .matcher(sql);
            if (!m.matches()) return false;
            String values = m.group(1);
            // 已有值:抽出所有 N'xxx' 字面量(去首尾空格比较)
            java.util.regex.Matcher lit = java.util.regex.Pattern.compile("N?'((?:[^']|'')*)'").matcher(values);
            java.util.List<String> existing = new java.util.ArrayList<>();
            while (lit.find()) existing.add(lit.group(1).replace("''", "'").trim());
            if (existing.contains(val)) return false;
            String escaped = val.replace("'", "''");
            String newValues = values.trim() + ", (N'" + escaped + "')";
            String newSql = "SELECT v FROM (VALUES " + newValues + ") AS t(v)";
            int n = jdbc.update("UPDATE yj_field SET dict_sql = ? WHERE panel_code = ? AND label = ?",
                    newSql, code, lab);
            return n == 1;
        } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(PanelConfigService.class)
                    .warn("[OPTION_LIB] 追加下拉选项失败({} {} {}): {}", code, lab, val, e.getMessage());
            return false;
        }
    }

    /** VALUES 字面量选项 SQL 的正则(两个方法共用一份口径:appendDropdownOption / saveDropdownOptions) */
    private static final java.util.regex.Pattern VALUES_OPTIONS_RX = java.util.regex.Pattern
            .compile("(?is)^SELECT\\s+v\\s+FROM\\s*\\(\\s*VALUES\\s*(.*?)\\)\\s*(?:AS\\s+)?t\\(v\\)$");
    /** 单个选项里的 N'xxx' 字面量 */
    private static final java.util.regex.Pattern VALUES_LITERAL_RX = java.util.regex.Pattern
            .compile("N?'((?:[^']|'')*)'");

    /**
     * 下拉字段「选项库」**整体维护**(2026-11-11 用户口径:「能不能增加按钮或者弹窗?我觉得当前实现可行但是
     * 弹窗形式更好维护」)—— 供纸面上的「⚙ 维护选项」弹窗调用:一次提交整份选项清单(可增、可删、可改名/排序)。
     *
     * <p>与 {@link #appendDropdownOption} 同一套边界:只认「下拉框」字段 + VALUES 字面量 dict_sql,
     * 其它形态一律拒绝(返回 false,不动库)。额外约束:
     * <ul>
     *   <li>清单去首尾空格、去空项、去重(保序);</li>
     *   <li>至少保留 1 项(否则下拉就空了,没法用);</li>
     *   <li>每项 ≤ 200 字、不含换行;单引号转义;</li>
     *   <li>写库仍是 {@code SELECT v FROM (VALUES (N'a'),(N'b')) AS t(v)} 形态(与手工维护一致)。</li>
     * </ul>
     *
     * <p>⚠ 删除一个选项**不会**改动历史单据里的值:纸面对"不在选项里的历史值"有临时兜底项,
     * 老单据照常显示原值(见 QcProcInspSheet.withCurrentOption)。
     *
     * @return true = 已保存;false = 拒绝(字段不是下拉框 / dict_sql 非 VALUES 形态 / 清单不合法)
     */
    public boolean saveDropdownOptions(String panelCode, String label, java.util.List<String> options) {
        String code = panelCode == null ? "" : panelCode.trim();
        String lab = label == null ? "" : label.trim();
        if (code.isEmpty() || lab.isEmpty() || options == null) return false;
        java.util.LinkedHashSet<String> cleaned = new java.util.LinkedHashSet<>();
        for (String raw : options) {
            String v = raw == null ? "" : raw.trim();
            if (v.isEmpty()) continue;
            if (v.length() > 200 || v.indexOf('\n') >= 0 || v.indexOf('\r') >= 0) return false;
            cleaned.add(v);
        }
        if (cleaned.isEmpty()) return false;
        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT data_type, dict_sql FROM yj_field WHERE panel_code = ? AND label = ?", code, lab);
            if (rows.isEmpty()) return false;
            Object type = rows.get(0).get("data_type");
            Object sqlObj = rows.get(0).get("dict_sql");
            if (!"下拉框".equals(type == null ? "" : String.valueOf(type).trim())) return false;
            String sql = sqlObj == null ? "" : String.valueOf(sqlObj).trim();
            if (!VALUES_OPTIONS_RX.matcher(sql).matches()) return false;   // 非字面量列表形态:不碰
            StringBuilder values = new StringBuilder();
            for (String v : cleaned) {
                if (values.length() > 0) values.append(",");
                values.append("(N'").append(v.replace("'", "''")).append("')");
            }
            String newSql = "SELECT v FROM (VALUES " + values + ") AS t(v)";
            int n = jdbc.update("UPDATE yj_field SET dict_sql = ? WHERE panel_code = ? AND label = ?",
                    newSql, code, lab);
            return n == 1;
        } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(PanelConfigService.class)
                    .warn("[OPTION_LIB] 保存下拉选项失败({} {}): {}", code, lab, e.getMessage());
            return false;
        }
    }
}
