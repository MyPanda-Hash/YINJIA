package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.FrameLabelService;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/px/semi/frame")
public class FrameLabelController {
    private final FrameLabelService frames;
    private final PanelPermissionService perm;

    public FrameLabelController(FrameLabelService frames, PanelPermissionService perm) {
        this.frames = frames;
        this.perm = perm;
    }

    @GetMapping("/orders")
    public ApiResult<List<Map<String,Object>>> orders(@RequestParam String wo, @RequestParam int line) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        return ApiResult.ok(frames.orders(wo,line));
    }

    @PostMapping("/scan")
    public ApiResult<Map<String,Object>> scan(@RequestBody FrameLabelService.Scan input) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        return ApiResult.ok(frames.scan(input));
    }

    @PostMapping("/print")
    public ApiResult<Map<String,Object>> print(@RequestBody FrameLabelService.Scan input, Principal user) {
        requirePrint();
        return ApiResult.ok(frames.print(input,user.getName()));
    }

    @GetMapping("/docs")
    public ApiResult<List<Map<String,Object>>> docs() {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        return ApiResult.ok(frames.documents(null));
    }

    @PostMapping("/reprint")
    public ApiResult<Map<String,Object>> reprint(@RequestParam String no) {
        requirePrint();
        return ApiResult.ok(frames.document(no));
    }

    @PostMapping("/printed")
    public ApiResult<Integer> printed(@RequestParam String no, Principal user) {
        requirePrint();
        return ApiResult.ok(frames.printed(no,user.getName()));
    }

    private void requirePrint() {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT,"打印标签","print");
    }
}
