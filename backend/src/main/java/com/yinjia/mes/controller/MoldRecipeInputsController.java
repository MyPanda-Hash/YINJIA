package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.MoldRecipeInputsService;
import com.yinjia.mes.service.MoldRecipeInputsService.Inputs;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/px/moldRecipeInputs")
public class MoldRecipeInputsController {
    private final MoldRecipeInputsService recipes;

    public MoldRecipeInputsController(MoldRecipeInputsService recipes) {
        this.recipes = recipes;
    }

    @GetMapping
    public ApiResult<Inputs> read(@RequestParam("docNo") String docNo) {
        return ApiResult.ok(recipes.read(docNo));
    }

    @PostMapping
    public ApiResult<Inputs> save(@RequestBody Map<String, Object> body) {
        Object previous = body.get("previous");
        if (!(body.get("docNo") instanceof String no) || !(body.get("content") instanceof String content)
                || !body.containsKey("previous") || (previous != null && !(previous instanceof String))) {
            throw new IllegalArgumentException("请提供单据编号、配方计算参数和上次读取的原值");
        }
        return ApiResult.ok(recipes.save(no, content, (String) previous));
    }
}
