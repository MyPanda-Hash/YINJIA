package com.yinjia.mes.service;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Set;

import static com.yinjia.mes.service.PagePanelRegistry.*;

/** 手机复用电脑接口时，按服务端限定的资源和操作授权，不授予电脑面板权限。 */
public final class MobilePageAccess {
    private MobilePageAccess() {}
    private static final Set<String> LAB_READ = Set.of("/api/px/getNewFormPermMatrix",
            "/api/px/getFormDescriptor", "/api/px/queryFormDataList", "/api/attachment/list");

    public static boolean check(PanelPermissionService permissions, String panel, String button) {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs)) return false;
        var request = attrs.getRequest();
        String page = request.getHeader("X-Mobile-Page");
        if (page == null) return false;
        String path = request.getServletPath();
        String expected = switch (panel) {
            case "OTHER_OUT" -> MOBILE_OTHER_PICK;
            case "MATERIAL_RET" -> MOBILE_OTHER_RET;
            case "RD_SPIKE_WATER" -> MOBILE_LAB_SPIKE_WATER;
            case "RD_EQUIP_USE" -> MOBILE_LAB_EQUIP_USE;
            case "RD_INSTR_USE" -> MOBILE_LAB_INSTR_USE;
            case WO_BOM_SHEET -> MOBILE_WO_BOM_SHEET;
            case "QC_FIRST_INSP" -> MOBILE_FIRST_INSP;
            case "QC_LINE_PATROL" -> MOBILE_LINE_PATROL;
            default -> null;
        };
        if (!page.equals(expected)) throw new AccessDeniedException("手机页面与单据不匹配");
        boolean allowed = switch (page) {
            case MOBILE_OTHER_PICK, MOBILE_OTHER_RET -> button == null
                    ? path.equals("/api/px/slip/list") || path.equals("/api/px/slip/rows")
                    // engine.callButton 将保存映射为提交，旧客户端也可能直接发送保存。
                    : path.equals("/api/px/callButton") && ("保存".equals(button) || "提交".equals(button));
            case MOBILE_WO_BOM_SHEET -> button == null && (path.equals("/api/px/woBomSheet/preview")
                    || path.equals("/api/px/woBomSheet/lines"));
            case MOBILE_FIRST_INSP -> qualityAllowed(path, button);
            case MOBILE_LINE_PATROL -> path.equals("/api/px/callButton")
                    ? "提交审批".equals(button) : qualityAllowed(path, button);
            case MOBILE_LAB_SPIKE_WATER, MOBILE_LAB_EQUIP_USE, MOBILE_LAB_INSTR_USE -> button == null
                    ? LAB_READ.contains(path) || path.matches("/api/attachment/[0-9]+/download")
                    : switch (button) {
                        case "保存为草稿" -> path.equals("/api/px/callButton");
                        case "上传附件" -> path.equals("/api/attachment/upload");
                        case "删除附件" -> path.equals("/api/attachment/delete");
                        default -> false;
                    };
            default -> false;
        };
        if (!allowed) throw new AccessDeniedException("手机页面不支持该操作");
        permissions.requireAnyPerm(page, "可见", "view");
        permissions.requireAnyPerm(page, "查询", "query");
        if (button != null) {
            if ((MOBILE_FIRST_INSP.equals(page) || MOBILE_LINE_PATROL.equals(page)) && !"新增".equals(button))
                permissions.requireAnyPerm(page, button, "add", "modify");
            else permissions.requireAnyPerm(page, button, "add");
        }
        // 手机可追加明细，但整单送审还须继续走电脑端同一面板的按钮授权。
        return !(MOBILE_LINE_PATROL.equals(page) && "提交审批".equals(button));
    }

    private static boolean qualityAllowed(String path, String button) {
        return switch (path) {
            case "/api/px/queryFormDataList", "/api/px/getFormDescriptor",
                 "/api/qc/mold/woLines", "/api/qc/firstInsp/fromMoldProc" -> button == null;
            case "/api/qc/mold/firstPatrolSave", "/api/qc/firstInsp/fromWoLine" ->
                    button == null || "新增".equals(button);
            case "/api/px/callButton" -> "保存".equals(button) || "提交审批".equals(button);
            default -> false;
        };
    }
}
