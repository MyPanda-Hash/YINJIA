package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.SelfmadePhotoService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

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
 * <h3>只有两个读端点,上传走既有附件服务 —— 这是刻意的</h3>
 * 「和已有开放的开发模板里的一样」= 实验室记录手机登记那套形态:手机端存的就是电脑端同一张单。
 * 所以照片**不经过本控制器**:前端直接调 {@code /api/attachment/upload}
 * (panelCode={@code RD_SELFMADE},docNo=单据编号,field={@code 正面照片-<行id>} / {@code 反面照片-<行id>}),
 * 由 {@link com.yinjia.mes.service.AttachmentService} 把文件名串回填到**那一行**的附件列。
 * 这样:① 重拍 = 删掉旧附件再传一张(同一套接口);② 电脑端同一面板里直接看得到照片,无需同步。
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

    public SelfmadePhotoController(SelfmadePhotoService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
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

    /** 手机拍照入口:独立页面码 ∪ 原 RD_SELFMADE 查看权(兼容既有授权)。 */
    private void requirePhotoPage() {
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_SELFMADE_PHOTO, SelfmadePhotoService.PANEL);
    }
}
