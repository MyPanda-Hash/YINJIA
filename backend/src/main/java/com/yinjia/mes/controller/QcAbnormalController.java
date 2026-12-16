package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.QcAbnormalOrders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class QcAbnormalController {
    private final QcAbnormalOrders orders;

    public QcAbnormalController(QcAbnormalOrders orders) {
        this.orders = orders;
    }

    @GetMapping("/api/qc/abnormal/woLines")
    public ApiResult<Map<String, Object>> woLines(@RequestParam(required = false) String keyword,
                                                  @RequestParam(defaultValue = "1") int pageNo,
                                                  @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResult.ok(orders.page(keyword, pageNo, pageSize));
    }
}
