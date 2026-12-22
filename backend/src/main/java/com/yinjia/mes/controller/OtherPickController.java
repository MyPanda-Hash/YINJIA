package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.OtherPickService;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.PagePanelRegistry.MOBILE_PICK;
import static com.yinjia.mes.service.PagePanelRegistry.MOBILE_PICK_CREATE;

/** 沿用生产申请和仓库发料的分岗权限，原手机其他领料入口独立。 */
@RestController
@RequestMapping("/api/px/otherPick")
public class OtherPickController {
    private final OtherPickService service;
    private final PanelPermissionService perm;

    public OtherPickController(OtherPickService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    private void requireRequest() {
        perm.requirePanelView(MOBILE_PICK_CREATE);
        perm.requireAnyPerm(MOBILE_PICK_CREATE, "提交请领", "create");
    }

    private void requirePick() {
        perm.requirePanelView(MOBILE_PICK);
        perm.requireAnyPerm(MOBILE_PICK, "扫码核销", "pick");
    }

    @GetMapping("/material")
    public ApiResult<Map<String,Object>> material(@RequestParam String code) {
        requireRequest();
        return ApiResult.ok(service.material(code));
    }

    @GetMapping("/mine")
    public ApiResult<Map<String,Object>> mine(@RequestParam(defaultValue="1") int page,
                                             @RequestParam(defaultValue="") String keyword) {
        perm.requirePanelView(MOBILE_PICK_CREATE);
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
        perm.requirePanelView(MOBILE_PICK);
        return ApiResult.ok(service.list(true, pending, page, keyword));
    }

    @GetMapping("/stock")
    public ApiResult<List<Map<String,Object>>> stock(@RequestParam long id, @RequestParam String code) {
        requirePick();
        return ApiResult.ok(service.stock(id, code));
    }

    @GetMapping("/warehouses")
    public ApiResult<List<Map<String,Object>>> warehouses() {
        requirePick();
        return ApiResult.ok(service.warehouses());
    }

    @PostMapping("/issue")
    public ApiResult<Map<String,Object>> issue(@RequestBody OtherPickService.Issue body) {
        requirePick();
        perm.requireAnyPerm(MOBILE_PICK, "提交本轮发料", "submit");
        return ApiResult.ok(service.issue(body));
    }
}
