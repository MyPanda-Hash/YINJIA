package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.DocEditService;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

@RestController
public class DocEditController {
    private final DocEditService edits;
    private final PanelPermissionService permissions;

    public DocEditController(DocEditService edits, PanelPermissionService permissions) {
        this.edits = edits;
        this.permissions = permissions;
    }

    @PostMapping("/api/px/docEdit")
    public ApiResult<DocEditService.State> edit(@RequestBody DocEditService.Command input, Principal actor) {
        input.validate();
        permissions.requirePanelView(input.panelCode());
        if (!"status".equals(input.action())) permissions.requireButton(input.panelCode(), "保存");
        return ApiResult.ok(edits.edit(input, actor.getName()));
    }
}
