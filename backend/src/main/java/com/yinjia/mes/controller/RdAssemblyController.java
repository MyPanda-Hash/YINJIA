package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.RdAssemblyService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 产品信息表专用引用。按承载面板授权，只返回纸面所需的产品与子件信息。 */
@RestController
public class RdAssemblyController {
    private final PanelPermissionService permission;
    private final RdAssemblyService assembly;

    public RdAssemblyController(PanelPermissionService permission, RdAssemblyService assembly) {
        this.permission = permission;
        this.assembly = assembly;
    }

    @GetMapping("/api/rd/product/assemblyBom")
    public ApiResult<Map<String, Object>> assemblyBom(@RequestParam String code) {
        permission.requirePanelView("RD_PROD_INFO");
        if (code.isBlank() || code.length() > 100) throw new IllegalArgumentException("产品编号无效");
        return ApiResult.ok(assembly.byProduct(code.trim()));
    }
}
