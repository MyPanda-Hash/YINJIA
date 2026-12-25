package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.QcCatalogService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 待检验目录的**只读**辅助接口(2026-12-11)。
 *
 * <p>背景(现场报障):检验单被删 / 检验数据记录被删之后,目录行会变成
 * 「检验单已作废 + 记录还活着」的死行 —— 完成检验被拒、删除记录又被守卫拒绝,
 * 而作废单不进列表,用户看不到任何原因。用户口径:
 * 「检验数据记录需要存在提示,说明是什么原因」⇒ 单据一张都不删,由这两个接口把
 * **哪张单、什么时候、被谁作废的**取回来,给目录纸面和检验报告纸面显示。</p>
 *
 * <p>只读、只取状态元数据(不碰业务数据);权限沿用面板查看权限:</p>
 * <ul>
 *   <li>{@code GET /api/px/qc/catalog/deadLinks?docNo=JYML-…} —— 需要待检验目录查看权限;</li>
 *   <li>{@code GET /api/px/qc/docStatus?panel=QC_INSP&no=IJ-…} —— 目录 / 检验数据记录 / 检验单
 *       任一查看权限即可(报告纸面展示"关联检验单已作废"用)。</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/px/qc")
public class QcCatalogController {

    /** 允许查询状态的面板(防止拿任意面板码探测状态表) */
    private static final Set<String> STATUS_PANELS = Set.of(
            QcCatalogService.CATALOG_PANEL, QcCatalogService.INSP_PANEL, QcCatalogService.REC_PANEL,
            QcCatalogService.SELF_REC_PANEL, QcCatalogService.SELF_CATALOG_PANEL);

    private final QcCatalogService service;
    private final PanelPermissionService perm;

    public QcCatalogController(QcCatalogService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    /** 目录单里"失去挂靠"的行(未完成检验,且检验单/检验数据记录有一侧已作废) */
    @GetMapping("/catalog/deadLinks")
    public ApiResult<List<Map<String, Object>>> deadLinks(@RequestParam("docNo") String docNo) {
        perm.requirePanelView(service.catalogPanel(docNo));
        return ApiResult.ok(service.deadLinksOf(docNo));
    }

    /** 单张单据的作废信息(只读) */
    @GetMapping("/docStatus")
    public ApiResult<Map<String, Object>> docStatus(@RequestParam("panel") String panel, @RequestParam("no") String no) {
        if (!STATUS_PANELS.contains(panel)) throw new IllegalArgumentException("不支持的面板:" + panel);
        if (QcCatalogService.SELF_REC_PANEL.equals(panel) || QcCatalogService.SELF_CATALOG_PANEL.equals(panel)) {
            perm.requirePanelViewAny(QcCatalogService.SELF_CATALOG_PANEL, QcCatalogService.SELF_REC_PANEL);
        } else {
            perm.requirePanelViewAny(QcCatalogService.CATALOG_PANEL, QcCatalogService.INSP_PANEL, QcCatalogService.REC_PANEL);
        }
        return ApiResult.ok(service.docStatusOf(panel, no));
    }
}

