import com.yinjia.mes.service.*;
import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Proxy;
import java.util.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.context.request.*;

class MobileAccessAudit {
    static void verify(String page, String panel, String path, String button, String words, boolean allowed) {
        var request = (HttpServletRequest) Proxy.newProxyInstance(MobileAccessAudit.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, args) -> switch(method.getName()) {
                    case "getHeader" -> "X-Mobile-Page".equals(args[0]) ? page : null;
                    case "getServletPath" -> "/api/"+path;
                    default -> null;
                });
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        var perms = new PanelPermissionService(null, null) {
            public boolean hasAnyPerm(String code, String... needs) {
                return code.equals(page) && !Collections.disjoint(Arrays.asList(words.split(",")),Arrays.asList(needs));
            }
        };
        try {
            if (!MobilePageAccess.check(perms,panel,button) || !allowed) throw new AssertionError(path);
        } catch (AccessDeniedException e) {
            if (allowed) throw e;
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
    }
    public static void main(String[] args) {
        String read="view,query", edit=read+",add", call="px/callButton";
        verify("MOBILE_OTHER_PICK","OTHER_OUT",call,"保存",edit,true);
        verify("MOBILE_OTHER_PICK","OTHER_OUT",call,"提交",edit,true);
        verify("MOBILE_OTHER_RET","MATERIAL_RET",call,"提交",edit,true);
        verify("MOBILE_OTHER_PICK","OTHER_OUT",call,"提交",read,false);
        verify("MOBILE_OTHER_RET","MATERIAL_RET",call,"提交",read,false);
        verify("MOBILE_OTHER_RET","OTHER_OUT",call,"提交",edit,false);
        verify("MOBILE_OTHER_PICK","OTHER_OUT","px/slip/rows","提交",edit,false);
        verify("MOBILE_OTHER_PICK","MATERIAL_RET",call,"保存",edit,false);
        verify("MOBILE_OTHER_RET","MATERIAL_RET",call,"保存",read,false);
        verify("MOBILE_OTHER_RET","MATERIAL_RET",call,"审核",edit,false);
        verify("MOBILE_WO_BOM_SHEET","WO_BOM_SHEET","px/woBomSheet/lines",null,read,true);
        verify("MOBILE_FIRST_INSP","QC_FIRST_INSP",call,"提交审批",edit,true);
        verify("MOBILE_LINE_PATROL","QC_LINE_PATROL","qc/mold/firstPatrolSave","新增",read+",modify",false);
        verify("MOBILE_LAB_SPIKE_WATER","RD_SPIKE_WATER","attachment/upload","上传附件",read,false);
        verify("MOBILE_LAB_EQUIP_USE","RD_EQUIP_USE",call,"保存为草稿",edit,true);
        verify("MOBILE_LAB_INSTR_USE","RD_INSTR_USE","px/getFormDescriptor",null,"query",false);
        System.out.println("[PASS] 16 mobile access checks");
    }
}
