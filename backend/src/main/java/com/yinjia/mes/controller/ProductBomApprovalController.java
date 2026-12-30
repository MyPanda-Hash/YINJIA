package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PanelOperationLog;
import com.yinjia.mes.service.ProductBomApprovalService;
import com.yinjia.mes.service.ProductBomApprovalService.Sheet;
import com.yinjia.mes.service.ProductBomApprovalService.Status;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/px/productBomApproval")
public class ProductBomApprovalController {
    private final ProductBomApprovalService approvals;
    private final PanelOperationLog operations;

    public ProductBomApprovalController(ProductBomApprovalService approvals, PanelOperationLog operations) {
        this.approvals = approvals;
        this.operations = operations;
    }

    @PostMapping("/status")
    public ApiResult<Status> status(@RequestBody Sheet sheet) {
        return ApiResult.ok(approvals.status(sheet));
    }

    @PostMapping("/approve")
    public ApiResult<Status> approve(@RequestBody Sheet sheet, HttpServletRequest http) {
        return ApiResult.ok(operations.approval("RD_PROD_INFO", "规格与BOM审批", sheet.docNo(),
                http.getRemoteAddr(), () -> approvals.approve(sheet)));
    }

    public record Revocation(Sheet sheet, String approvalId) {}

    @PostMapping("/revoke")
    public ApiResult<Status> revoke(@RequestBody Revocation request, HttpServletRequest http) {
        Sheet sheet = request.sheet();
        return ApiResult.ok(operations.approval("RD_PROD_INFO", "规格与BOM弃审", sheet == null ? null : sheet.docNo(),
                http.getRemoteAddr(), () -> approvals.revoke(sheet, request.approvalId())));
    }
}
