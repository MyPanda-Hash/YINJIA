package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.FirstInspectionService;
import com.yinjia.mes.service.MoldInspectionOrders;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.WoInspGateGuard;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 首件桌面和手机共用。自动按工单行预建，人工按工单行及当天防重。 */
@RestController
@RequestMapping("/api/qc/firstInsp")
public class QcFirstInspController {
    private static final String PANEL = MoldInspectionOrders.FIRST;
    private final FirstInspectionService service;
    private final MoldInspectionOrders orders;
    private final PanelPermissionService perm;
    private final WoInspGateGuard gate;

    public QcFirstInspController(FirstInspectionService service, MoldInspectionOrders orders,
                                 PanelPermissionService perm, WoInspGateGuard gate) {
        this.service = service;
        this.orders = orders;
        this.perm = perm;
        this.gate = gate;
    }

    @GetMapping("/fromMoldProc")
    public ApiResult<Map<String, Object>> fromMoldProc(@RequestParam String productCode,
                                                       @RequestParam(required = false) String moldProcNo) {
        return ApiResult.ok(service.fromMold(productCode, moldProcNo));
    }

    /** 保留原桌面选择器准入，仅列当天尚未开首件的未完工行。 */
    @GetMapping("/woLines")
    public ApiResult<Map<String, Object>> woLines(@RequestParam(required = false) String keyword,
                                                  @RequestParam(defaultValue = "1") int pageNo,
                                                  @RequestParam(defaultValue = "20") int pageSize) {
        var query = new MoldInspectionOrders.Query(PANEL, keyword, null, "", "", pageNo, pageSize);
        return ApiResult.ok(orders.page(query, true));
    }

    @PostMapping("/fromWoLine")
    public ApiResult<Map<String, Object>> fromWoLine(@RequestBody Map<String, Object> body,
                                                     HttpServletRequest request) {
        perm.requirePanelView(PANEL);
        String woNo = str(body.get("工单号"));
        Integer xc = intOf(body.get("工单行号"));
        if (woNo.isEmpty() || xc == null) return ApiResult.error(400, "请先选择生产工单行(工单号 + 工单行号)");
        WoInspGateGuard.Decision d = gate.enforce(PANEL, woNo, xc, body, clientIp(request));
        if (!d.allowed()) return ApiResult.error(d.code(), d.error());
        return ApiResult.ok(service.fromLine(woNo, xc, str(body.get("工艺清单单号"))));
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static Integer intOf(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        if (s.isEmpty()) return null;
        try {
            return Integer.valueOf(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** 调用方 IP(门禁留痕用;与 PxController 同一写法) */
    private static String clientIp(HttpServletRequest request) {
        String fwd = request.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return request.getRemoteAddr();
    }
}
