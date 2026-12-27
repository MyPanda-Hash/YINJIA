package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.MobileReceiptService;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/px/mobileReceipt")
public class MobileReceiptController {
    private final MobileReceiptService receipts;

    public MobileReceiptController(MobileReceiptService receipts) {
        this.receipts = receipts;
    }

    @GetMapping("/list")
    public ApiResult<MobileReceiptService.Page> list(@RequestParam String panel,
            @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "1") int page) {
        return ApiResult.ok(receipts.list(panel, q, page));
    }

    @GetMapping("/detail")
    public ApiResult<MobileReceiptService.Receipt> detail(@RequestParam String panel, @RequestParam String no) {
        return ApiResult.ok(receipts.detail(panel, no));
    }

    @PostMapping("/submit")
    public ApiResult<Map<String,Object>> submit(@RequestBody MobileReceiptService.Receipt receipt,
            @RequestParam(required = false) String warehouseCode) {
        return ApiResult.ok(receipts.submit(receipt, warehouseCode));
    }
}
