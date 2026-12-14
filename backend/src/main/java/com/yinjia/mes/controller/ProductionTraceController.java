package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.ProductionTraceService;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** 生产工单的电脑端只读追溯入口，沿用生产工单查看权。 */
@RestController
@RequestMapping("/api/px/productionTrace")
public class ProductionTraceController {
    private final ProductionTraceService service;
    private final PanelPermissionService perm;

    public ProductionTraceController(ProductionTraceService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    @PostMapping("/search")
    public ApiResult<Map<String, Object>> search(@RequestBody ProductionTraceService.Lookup query) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.search(query));
    }

    @GetMapping("/detail")
    public ApiResult<Map<String, Object>> detail(@RequestParam("id") long id) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.detail(id));
    }
}
