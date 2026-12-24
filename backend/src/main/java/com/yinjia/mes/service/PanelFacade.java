package com.yinjia.mes.service;

import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 面板门面:组装 getNewFormPermMatrix / getFormDescriptor(对齐 light-mes PxService 契约)。
 */
@Service
public class PanelFacade {

    private final PanelRegistry registry;
    private final PanelConfigService configService;
    private final QueryService queryService;
    private final FormNoService formNoService;
    private final ButtonService buttonService;

    public PanelFacade(PanelRegistry registry, PanelConfigService configService,
                       QueryService queryService, FormNoService formNoService,
                       ButtonService buttonService) {
        this.registry = registry;
        this.configService = configService;
        this.queryService = queryService;
        this.formNoService = formNoService;
        this.buttonService = buttonService;
    }

    /** 新建表单元数据(默认值+meta+权限+明细+按钮组) */
    public Map<String, Object> getNewFormPermMatrix(String panelCode, String operationName) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        Map<String, Object> cfg = configService.getPanelConfig(panelCode);

        Map<String, Object> data = new LinkedHashMap<>();
        if (def.isDoc()) {
            data.put("单据状态", "草稿");
            data.put("单据日期", LocalDate.now().toString());
            if (def.prefix() != null) {
                PanelRegistry.FieldDef g = def.byCol(def.groupCol());
                // 2026-11-18：编号规则按面板分流（外部开发样品单 = 账号 + yyyyMMdd + 序号），
                //   预览也必须同源，否则新建表单先显示 SPW-…、点「新增」又变成 lily2026122401。
                if (g != null) data.putIfAbsent(g.label(), buttonService.previewDocNo(def));
            }
        } else if ("archive".equals(def.mode())) {
            data.put("状态", "启用");   // 基础档案单单据:panelState.dataName=状态
        } else {
            data.put("单据状态", "启用");
            data.put("单据日期", LocalDate.now().toString());
        }

        Map<String, Object> privilege = new HashMap<>();
        privilege.put("actionPrivileges", configService.actionPrivileges(cfg, true));
        privilege.put("fieldPrivileges", new ArrayList<>());
        privilege.put("groupPrivileges", new ArrayList<>());

        Map<String, Object> out = new HashMap<>();
        out.put("data", data);
        out.put("meta", configService.buildMeta(def));
        out.put("privilege", privilege);
        out.put("detail", detailOf(cfg));
        out.put("buttonGroups", configService.groupsOfConfig(cfg));
        out.put("panelName", def.name());
        out.put("selectConfig", selectConfigOf(cfg));
        return out;
    }

    /** 编辑表单描述符(既有单据的头+明细) */
    public Map<String, Object> getFormDescriptor(String panelCode, String code) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        Map<String, Object> cfg = configService.getPanelConfig(panelCode);
        // 档案型面板（mode='archive'，如「生产模具表 PROD_MOLD」）**没有单据号/单据头**：
        // yj_panel.group_col 为 NULL ⇒ loadOneDoc → loadDocs 会拼出 `t.[null] AS __no`
        // 并抛 500（2026-11-17 生产实测）。这类面板的列表走 queryArchive（全量行 + 一张虚拟单），
        // 表单描述符必须走同一口径的 loadOneArchiveDoc，形状才和列表一致。
        Map<String, Object> doc = "archive".equals(def.mode())
                ? queryService.loadOneArchiveDoc(def, code)
                : queryService.loadOneDoc(def, code);

        Map<String, Object> data = new LinkedHashMap<>(doc);
        Object detailObj = data.remove("detail");

        Map<String, Object> privilege = new HashMap<>();
        privilege.put("actionPrivileges", configService.actionPrivileges(cfg, true));
        privilege.put("fieldPrivileges", new ArrayList<>());
        privilege.put("groupPrivileges", new ArrayList<>());

        Map<String, Object> out = new HashMap<>();
        out.put("data", data);
        out.put("meta", configService.buildMeta(def));
        out.put("privilege", privilege);
        out.put("detail", detailOf(cfg));
        out.put("detailData", detailObj == null ? new HashMap<>() : detailObj);
        out.put("buttonGroups", configService.groupsOfConfig(cfg));
        out.put("panelName", def.name());
        out.put("selectConfig", selectConfigOf(cfg));
        return out;
    }

    /**
     * 选单配置(2026-10-18 修):这两个描述符方法此前都**硬写空 HashMap** ——
     * 前端 `selectConfigFor()` 拿到 `{}` 后(JS 里空对象是 truthy,被当成"有配置")继续往下走,
     * `cfg.source` 是 undefined ⇒ 查询来源面板时一律报「来源单据加载失败」,**选单按钮等于点不动**。
     * 配置本身在 {@link PanelConfigService#getPanelConfig} 里早已算好并放在 selectConfig 键上,
     * 这里透传即可 —— 修在门面层,所有带选单的面板(采购入库单/生产工单/调拨单/盘点单…)一起恢复。
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> selectConfigOf(Map<String, Object> cfg) {
        Object sc = cfg.get("selectConfig");
        return sc instanceof Map<?, ?> m ? (Map<String, Object>) m : new HashMap<>();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> detailOf(Map<String, Object> cfg) {
        Object d = cfg.get("detail");
        return d instanceof Map<?, ?> m ? (Map<String, Object>) m : new HashMap<>();
    }

    /** 审批历史:返回该单据全部审批记录(照搬 light-mes 契约,时间升序) */
    public List<Map<String, Object>> getApprovalHistory(String panelCode, String formNo) {
        return buttonService.queryApprovalHistory(panelCode, formNo);
    }
}
