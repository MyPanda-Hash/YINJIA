package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.XsinterToleranceService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class XsinterToleranceController {
    private final XsinterToleranceService tolerances;

    public XsinterToleranceController(XsinterToleranceService tolerances) {
        this.tolerances = tolerances;
    }

    @PostMapping("/api/stdlib/xSinterDefault")
    public ApiResult<Boolean> setDefault(@RequestBody Map<String, Object> body) {
        Object clear = body.getOrDefault("clear", false);
        if (!(body.get("lib") instanceof String lib) || !(body.get("id") instanceof Integer id)
                || id <= 0 || !(clear instanceof Boolean cancel)) {
            throw new IllegalArgumentException("请指定公差库、有效条目编号和布尔型取消标记");
        }
        tolerances.setDefault(lib, id, cancel);
        return ApiResult.ok(true);
    }
}
