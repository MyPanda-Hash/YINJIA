package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.OtherPickService;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.PagePanelRegistry.MOBILE_OTHER_PICK;
import static com.yinjia.mes.service.PagePanelRegistry.MOBILE_OTHER_PICK_CREATE;

/** 无工单申请单独授权。按申请出库与直接扫码出库使用同一个「其他领料」页面权限。 */
@RestController
@RequestMapping("/api/px/otherPick")
public class OtherPickController {
    private final OtherPickService service;
    private final PanelPermissionService perm;

    public OtherPickController(OtherPickService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    private void requireQuery(String page) {
        perm.requireAnyPerm(page, "可见", "view");
        perm.requireAnyPerm(page, "查询", "query");
    }

    private void requireRequest() {
        requireQuery(MOBILE_OTHER_PICK_CREATE);
        perm.requireAnyPerm(MOBILE_OTHER_PICK_CREATE, "提交请领", "create");
    }

    @GetMapping("/material")
    public ApiResult<Map<String,Object>> material(@RequestParam String code) {
        requireRequest();
        return ApiResult.ok(service.material(code));
    }

    @GetMapping("/mine")
    public ApiResult<Map<String,Object>> mine(@RequestParam(defaultValue="1") int page,
                                             @RequestParam(defaultValue="") String keyword) {
        requireQuery(MOBILE_OTHER_PICK_CREATE);
        return ApiResult.ok(service.list(false, false, page, keyword));
    }

    @PostMapping("/create")
    public ApiResult<Map<String,Object>> create(@RequestBody OtherPickService.Create body) {
        requireRequest();
        return ApiResult.ok(service.create(body));
    }

    @PostMapping("/add")
    public ApiResult<Map<String,Object>> add(@RequestBody OtherPickService.Change body) {
        requireRequest();
        return ApiResult.ok(service.change(body, false));
    }

    @PostMapping("/withdraw")
    public ApiResult<Map<String,Object>> withdraw(@RequestBody OtherPickService.Change body) {
        requireRequest();
        return ApiResult.ok(service.change(body, true));
    }

    @GetMapping("/warehouse")
    public ApiResult<Map<String,Object>> warehouse(@RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="") String keyword, @RequestParam(defaultValue="true") boolean pending) {
        requireQuery(MOBILE_OTHER_PICK);
        return ApiResult.ok(service.list(true, pending, page, keyword));
    }

    @GetMapping("/pendingByMaterial")
    public ApiResult<Map<String,Object>> pendingByMaterial(@RequestParam String code,
            @RequestParam(defaultValue="1") int page) {
        requireQuery(MOBILE_OTHER_PICK);
        return ApiResult.ok(service.pendingByMaterial(code, page));
    }

    @GetMapping("/stock")
    public ApiResult<List<Map<String,Object>>> stock(@RequestParam long id, @RequestParam String code) {
        requireQuery(MOBILE_OTHER_PICK);
        return ApiResult.ok(service.stock(id, code));
    }

    @GetMapping("/warehouses")
    public ApiResult<List<Map<String,Object>>> warehouses() {
        requireQuery(MOBILE_OTHER_PICK);
        return ApiResult.ok(service.warehouses());
    }

    @PostMapping("/issue")
    public ApiResult<Map<String,Object>> issue(@RequestBody OtherPickService.Issue body) {
        requireQuery(MOBILE_OTHER_PICK);
        perm.requireAnyPerm(MOBILE_OTHER_PICK, "新增", "add");
        return ApiResult.ok(service.issue(body));
    }
}
