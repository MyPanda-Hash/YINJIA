package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.QcMaterialSummary;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
public class QcMaterialSummaryController {
    private final QcMaterialSummary summary;

    public QcMaterialSummaryController(QcMaterialSummary summary) {
        this.summary = summary;
    }

    @GetMapping("/api/qc/materialSummary")
    public ApiResult<List<Map<String, Object>>> summary(@RequestParam String panelCode,
                                                       @RequestParam(required = false) LocalDate start,
                                                       @RequestParam(required = false) LocalDate end) {
        return ApiResult.ok(summary.list(panelCode, start, end));
    }
}
