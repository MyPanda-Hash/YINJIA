package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.WoBomSheetService;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** 两端共用物料表预览；电脑本机打印，手机交给车间打印站。 */
@RestController
@RequestMapping("/api/px/woBomSheet")
public class WoBomSheetController {
    private static final String PANEL = PagePanelRegistry.WO_BOM_SHEET;
    private final WoBomSheetService service;
    private final PanelPermissionService perm;

    private final PrintStationController station;

    public WoBomSheetController(WoBomSheetService service, PanelPermissionService perm, PrintStationController station) {
        this.service = service;
        this.perm = perm;
        this.station = station;
    }

    @GetMapping("/lines")
    public ApiResult<Map<String, Object>> lines(@RequestParam String orderNo,
                                                @RequestParam(defaultValue = "0") int lineNo) {
        perm.requirePanelView(PANEL);
        return ApiResult.ok(Map.of("list", service.lineViews(orderNo, lineNo)));
    }

    @GetMapping("/preview")
    public ApiResult<Map<String, Object>> preview(@RequestParam String orderNo, @RequestParam int lineNo,
            @RequestParam long rowId, @RequestParam String kind,
            @RequestParam(defaultValue = "") String semiId) {
        perm.requirePanelView(PANEL);
        return ApiResult.ok(service.preview(orderNo, lineNo, rowId, kind, semiId));
    }

    public record PrintRequest(String 目标, String 工单号, int 工单行号, long 行id, String 清单类型,
                               String 子件行id, String 预览标识) {}

    @PostMapping("/print")
    public ApiResult<Map<String, Object>> print(@RequestBody PrintRequest body) {
        boolean local = "local".equals(body.目标());
        String panel = local ? PANEL : PagePanelRegistry.MOBILE_WO_BOM_SHEET;
        perm.requireAnyPerm(panel, "可见", "view");
        perm.requireAnyPerm(panel, "打印", "print");
        if (!local && !"station".equals(body.目标())) throw new IllegalArgumentException("无效的物料表打印目标");
        Map<String, Object> verified = service.forPrint(body.工单号(), body.工单行号(), body.行id(),
                body.清单类型(), body.子件行id(), body.预览标识());
        if (local) return ApiResult.ok(verified);

        // Only dispatch the server-generated version that matched the preview token.
        Map<String, Object> job = new LinkedHashMap<>();
        job.put("类型", WoBomSheetService.KIND_MIX.equals(verified.get("清单类型"))
                ? PrintStationController.WO_MIX_TABLE : PrintStationController.WO_ASM_TABLE);
        job.put("工单号", body.工单号());
        job.put("工单行号", body.工单行号());
        job.put("纸面", verified.get("纸面"));
        job.put("明细", verified.get("明细"));
        job.put("来源", "woBomSheet");
        return ApiResult.ok(station.sendWorkOrderBomSheet(job));
    }
}
