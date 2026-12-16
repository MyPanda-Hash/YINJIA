package com.yinjia.mes.controller;

import com.yinjia.mes.config.ApiLogFilter;
import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.SelfmadeRowService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class SelfmadeRowController {
    private final PanelPermissionService permissions;
    private final SelfmadeRowService rows;

    public SelfmadeRowController(PanelPermissionService permissions, SelfmadeRowService rows) {
        this.permissions = permissions;
        this.rows = rows;
    }

    @PostMapping("/api/px/selfmadeQuery/deleteRows")
    public ApiResult<Map<String, Integer>> deleteRows(@RequestBody List<SelfmadeRowService.Target> targets,
                                                      Authentication auth) {
        ApiLogFilter.panel(SelfmadeRowService.PANEL, "删除");
        permissions.requirePanelView(SelfmadeRowService.PANEL);
        permissions.requireButton(SelfmadeRowService.PANEL, "删除");
        return ApiResult.ok(rows.deleteRows(targets, auth.getName()));
    }
}
