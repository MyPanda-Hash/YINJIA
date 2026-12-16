package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.SelfmadePhotoFiles;
import com.yinjia.mes.service.SelfmadePhotoService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 手机扫码 · **自制料制程拍照录入**的接口(2026-12-05,新增)。
 *
 * <h3>用户口径(原话)</h3>
 * 「自制料制成拍照录入:和已有开放的开发模板里的一样,现在客户需要选择比如多个子批次号可以按顺序拍照
 *  (需要在电脑上新增并且已经保存,登录手机后才可以看到,一个子批次号有正反两面要照,然后再到下一个。
 *  并且要方便拍错修改)。」
 *
 * 重拍在一个事务内按子批次、面和旧附件 ID 替换。沿用现有附件存储和字段，电脑可读。
 *
 * <pre>
 *   GET /api/px/selfmade/docs?keyword=   电脑上已保存的单据清单(手机只看得见这些)
 *   GET /api/px/selfmade/doc?no=         一张单的子批次行 + 正/反两面照片现状
 * </pre>
 *
 * <p>权限:2026-12-17 起按**独立页面码** {@link PagePanelRegistry#MOBILE_SELFMADE_PHOTO}
 * 放行(组织架构 → 角色与面板权限 → 手机扫码 里能看到并单独授予「自制料制程拍照」),
 * 同时保留 {@code RD_SELFMADE} 兼容 —— 既有只授了电脑端制程记录面板的角色仍可调用。
 * 数据与附件归属仍是 {@code RD_SELFMADE},两套授权不改变落库。
 */
@RestController
@RequestMapping("/api/px/selfmade")
public class SelfmadePhotoController {

    private final SelfmadePhotoService service;
    private final PanelPermissionService perm;
    private final SelfmadePhotoFiles files;

    public SelfmadePhotoController(SelfmadePhotoService service, PanelPermissionService perm, SelfmadePhotoFiles files) {
        this.service = service;
        this.perm = perm;
        this.files = files;
    }

    /**
     * 可拍照的单据清单(电脑上新增并已保存的才看得到)。
     *
     * @param keyword 可选:单据编号 / 材料名 / 主批次
     */
    @GetMapping("/docs")
    public Map<String, Object> docs(@RequestParam(required = false) String keyword) {
        requirePhotoPage();
        List<Map<String, Object>> list = service.docs(keyword);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        out.put("照片字段", service.photoFields());
        return out;
    }

    /**
     * 一张单的子批次行 + 两面照片现状(手机拍照页按 {@code 序号} 顺序走这一份)。
     *
     * @param no 单据编号
     */
    @GetMapping("/doc")
    public ApiResult<Map<String, Object>> doc(@RequestParam("no") String no) {
        requirePhotoPage();
        return ApiResult.ok(service.docOf(no));
    }

    @PostMapping(value = "/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResult<Map<String, Object>> upload(@RequestParam String docNo, @RequestParam long rowId,
            @RequestParam String face, @RequestParam String expectedIds, @RequestPart("file") MultipartFile file,
            Authentication authentication) throws IOException {
        requirePhotoPage();
        return ApiResult.ok(files.upload(new SelfmadePhotoFiles.Target(docNo, rowId, face, expectedIds),
                file, authentication.getName()));
    }

    @PostMapping("/photo/delete")
    public ApiResult<Map<String, Object>> delete(@RequestParam String docNo, @RequestParam long rowId,
            @RequestParam String face, @RequestParam String expectedIds, Authentication authentication) {
        requirePhotoPage();
        return ApiResult.ok(files.delete(new SelfmadePhotoFiles.Target(docNo, rowId, face, expectedIds),
                authentication.getName()));
    }

    @GetMapping(value = "/photo/{id}/thumbnail", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> thumbnail(@PathVariable long id) throws IOException {
        requirePhotoPage();
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                .header("Cache-Control", "private, no-store").body(files.thumbnail(id));
    }

    /** 手机拍照入口:独立页面码 ∪ 原 RD_SELFMADE 查看权(兼容既有授权)。 */
    private void requirePhotoPage() {
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_SELFMADE_PHOTO, SelfmadePhotoService.PANEL);
    }
}
