package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.EquipSummaryService;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * 设备使用汇总表（2026-12-10）—— 实验室全部设备的「设备使用登记表」使用记录总表 +
 * 导出「实验室设备使用记录表」。
 *
 * <p>用户口径：「为当前的设备使用增加汇总表，需要包含上述状态内容，再增加单据编号、单据日期、
 * 单据状态。菜单放在当前的实验使用记录表中。」列 = 单据编号 / 单据日期 / 单据状态 / 设备名称 /
 * 使用日期 / 测试项目 / 测试标准 / 使用工位 / 设备状态 / 使用人 / 备注 / 手机照片。
 *
 * <p>页面 = {@code views/modules/rd/EquipSummary.vue}，**不是** yj_panel 单据面板（不承载单据）
 * ⇒ 按页面级虚拟面板 {@link PagePanelRegistry#EQUIP_SUMMARY} 登记，授权落 {@code yj_role_panel}；
 * 动作集 = 可见 / 查询 / 导出（与仪器使用汇总表同一套口径）。
 */
@RestController
@RequestMapping("/api/px/equipSummary")
public class EquipSummaryController {

    private final EquipSummaryService service;
    private final PanelPermissionService perm;

    public EquipSummaryController(EquipSummaryService service, PanelPermissionService perm) {
        this.service = service;
        this.perm = perm;
    }

    /**
     * 汇总取数（只读）。
     *
     * @param body 条件：{@code 日期起} / {@code 日期止}（YYYY-MM-DD，任一端可空 = 不限）、
     *             {@code 设备名称}（模糊）、{@code 使用人}（模糊）、
     *             {@code 单据状态}（草稿/审批中/已审核/已作废/已中止/全部）、
     *             {@code keyword}（单据编号 / 设备 / 项目 / 标准 / 备注 / 使用人）
     */
    @PostMapping("/summary")
    public ApiResult<Map<String, Object>> summary(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.EQUIP_SUMMARY);
        return ApiResult.ok(service.summary(body));
    }

    /**
     * 导出「实验室设备使用记录表」(.xlsx：跨列大标题 + 表头 + 记录行；A4 横向一页宽)。
     *
     * <p>权限：页面查看权 + 「导出」词（组织架构里可单独取消某角色的导出格子）。
     *
     * @param body 与 {@link #summary(Map)} 同一套查询条件；另可带 {@code 记录id:[…]} 只导选中的行
     */
    @PostMapping("/export")
    public ResponseEntity<byte[]> export(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.EQUIP_SUMMARY);
        perm.requireButton(PagePanelRegistry.EQUIP_SUMMARY, "导出");
        EquipSummaryService.ExportFile file = service.export(body);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename(file.fileName(), StandardCharsets.UTF_8).build());
        headers.setContentLength(file.bytes().length);
        return ResponseEntity.ok().headers(headers).body(file.bytes());
    }
}
