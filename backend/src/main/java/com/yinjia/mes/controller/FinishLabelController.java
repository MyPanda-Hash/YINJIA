package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.FinishLabelService;
import com.yinjia.mes.service.FinishLabelSource;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/px/finishLabel")
public class FinishLabelController {
    private final FinishLabelSource source;
    private final FinishLabelService labels;
    private final PanelPermissionService perm;

    public FinishLabelController(FinishLabelSource source, FinishLabelService labels, PanelPermissionService perm) {
        this.source=source;
        this.labels=labels;
        this.perm=perm;
    }

    private void authorize(boolean print) {
        // 电脑沿用产成品入库单的打印权限。独立手机岗位无需获得完整的仓库面板或站点管理权限。
        if (perm.hasAnyPerm("FINISH_IN","view") && perm.hasAnyPerm("FINISH_IN","export","print")) return;
        perm.requirePanelView(PagePanelRegistry.FINISH_LABEL);
        if (print) perm.requireAnyPerm(PagePanelRegistry.FINISH_LABEL,"成品打码","print");
    }

    @GetMapping("/list")
    public ApiResult<List<Map<String,Object>>> list(@RequestParam(defaultValue="") String q,
                                                   @RequestParam(defaultValue="0") int line,
                                                   @RequestParam(defaultValue="") String receipt) {
        authorize(false);
        return ApiResult.ok(source.search(q,line,receipt));
    }

    @GetMapping("/details")
    public ApiResult<Map<String,Object>> details(@RequestParam long id) {
        authorize(false);
        return ApiResult.ok(source.details(id));
    }

    @PostMapping("/preview")
    public ApiResult<Map<String,Object>> preview(@RequestBody FinishLabelService.Form body) {
        authorize(false);
        return ApiResult.ok(labels.preview(body));
    }

    @PostMapping("/print")
    public ApiResult<Map<String,Object>> print(@RequestBody FinishLabelService.Form body, Principal user) {
        authorize(true);
        return ApiResult.ok(labels.print(body,false,user.getName()));
    }

    @PostMapping("/reprint")
    public ApiResult<Map<String,Object>> reprint(@RequestBody FinishLabelService.Form body, Principal user) {
        authorize(true);
        return ApiResult.ok(labels.print(body,true,user.getName()));
    }
}
