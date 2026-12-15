package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.MobilePatrolSaveService;
import com.yinjia.mes.service.MoldInspectionOrders;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Map;

/** 桌面巡线、手机巡线与手机首件的生产工单行查询。 */
@RestController
@RequestMapping("/api/qc/mold")
public class MoldInspectionController {
    private final MoldInspectionOrders orders;
    private final MobilePatrolSaveService patrol;

    public MoldInspectionController(MoldInspectionOrders orders, MobilePatrolSaveService patrol) {
        this.orders = orders;
        this.patrol = patrol;
    }

    @PostMapping("/firstPatrolSave")
    public ApiResult<Map<String, Object>> firstPatrolSave(@RequestBody MobilePatrolSaveService.Request body) {
        return ApiResult.ok(patrol.save(body));
    }

    @GetMapping("/woLines")
    public ApiResult<Map<String, Object>> woLines(
            @RequestParam String panelCode,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) String workshop,
            @RequestParam(required = false) String team,
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize) {
        var query = new MoldInspectionOrders.Query(panelCode, keyword, date, workshop, team, pageNo, pageSize);
        return ApiResult.ok(orders.page(query, false));
    }
}
