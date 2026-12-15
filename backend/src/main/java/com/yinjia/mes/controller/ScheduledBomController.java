package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.ScheduledBomService;
import java.security.Principal;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** 仅供电脑端汇总。导出返回同一查询的完整结果，由现有 Excel 工具生成多表。 */
@RestController
@RequestMapping("/api/px/woBomSheet/scheduled")
public class ScheduledBomController {
    private static final String PANEL = PagePanelRegistry.WO_BOM_SHEET;
    private final ScheduledBomService service;
    private final PanelPermissionService perm;

    public ScheduledBomController(ScheduledBomService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    @PostMapping
    public ApiResult<Map<String,Object>> query(Principal user, @RequestBody Map<String,Object> filters) {
        perm.requirePanelView(PANEL);
        perm.requireAnyPerm(PANEL, "查询", "query");
        return ApiResult.ok(service.query(user.getName(), filters));
    }

    @PostMapping("/export")
    public ApiResult<Map<String,Object>> export(Principal user, @RequestBody Map<String,Object> filters) {
        perm.requireAnyPerm(PANEL, "导出", "export");
        return query(user, filters);
    }
}
