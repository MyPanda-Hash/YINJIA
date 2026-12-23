package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.ProductBomApprovalService;
import com.yinjia.mes.service.ProductBomApprovalService.Sheet;
import com.yinjia.mes.service.ProductBomApprovalService.Status;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/px/productBomApproval")
public class ProductBomApprovalController {
    private final ProductBomApprovalService approvals;

    public ProductBomApprovalController(ProductBomApprovalService approvals) {
        this.approvals = approvals;
    }

    @PostMapping("/status")
    public ApiResult<Status> status(@RequestBody Sheet sheet) {
        return ApiResult.ok(approvals.status(sheet));
    }

    @PostMapping("/approve")
    public ApiResult<Status> approve(@RequestBody Sheet sheet) {
        return ApiResult.ok(approvals.approve(sheet));
    }

    public record Revocation(Sheet sheet, String approvalId) {}

    @PostMapping("/revoke")
    public ApiResult<Status> revoke(@RequestBody Revocation request) {
        return ApiResult.ok(approvals.revoke(request.sheet(), request.approvalId()));
    }
}
