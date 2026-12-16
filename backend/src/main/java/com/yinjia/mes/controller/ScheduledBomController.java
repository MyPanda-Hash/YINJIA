package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.ScheduledBomService;
import java.security.Principal;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** 电脑端工单物料表。展开读取现存量，导出仍按工单需求生成。 */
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

    private void requireQuery() {
        perm.requirePanelView(PANEL);
        perm.requireAnyPerm(PANEL, "查询", "query");
    }

    @PostMapping
    public ApiResult<Map<String,Object>> query(Principal user, @RequestBody Map<String,Object> filters) {
        requireQuery();
        return ApiResult.ok(service.query(user.getName(), filters));
    }

    public record StockRequest(long 行id, String 工单号) {}

    @PostMapping("/stock")
    public ApiResult<Map<String,Map<String,Object>>> stock(Principal user, @RequestBody StockRequest row) {
        requireQuery();
        return ApiResult.ok(service.currentStock(user.getName(), row.行id(), row.工单号()));
    }

    @PostMapping("/export")
    public ApiResult<Map<String,Object>> export(Principal user, @RequestBody Map<String,Object> filters) {
        perm.requireAnyPerm(PANEL, "导出", "export");
        return query(user, filters);
    }
}
