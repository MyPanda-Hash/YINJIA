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
        requireQuery();
        return ApiResult.ok(frames.orders(wo,line));
    }

    @PostMapping("/scan")
    public ApiResult<Map<String,Object>> scan(@RequestBody FrameLabelService.Scan input) {
        requireQuery();
        return ApiResult.ok(frames.scan(input));
    }

    @PostMapping("/print")
    public ApiResult<Map<String,Object>> print(@RequestBody FrameLabelService.Scan input, Principal user) {
        requirePrint();
        try {
            return ApiResult.ok(frames.print(input,user.getName()));
        } catch (FrameLabelService.MixChanged warning) {
            var result = ApiResult.<Map<String,Object>>fail(409,warning.getMessage());
            result.setData(warning.details());
            return result;
        }
    }

    @GetMapping("/docs")
    public ApiResult<List<Map<String,Object>>> docs() {
        requireQuery();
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

    private void requireQuery() {
        perm.requirePanelView(PagePanelRegistry.MOBILE_FRAME_LABEL);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_FRAME_LABEL, "查询", "query");
    }

    private void requirePrint() {
        perm.requirePanelView(PagePanelRegistry.MOBILE_FRAME_LABEL);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_FRAME_LABEL,"打印标签","print");
    }
}
