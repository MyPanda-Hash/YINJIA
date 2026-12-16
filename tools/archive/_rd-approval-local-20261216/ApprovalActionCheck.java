import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.PanelRegistry;
import org.springframework.cglib.proxy.Enhancer;
import org.springframework.cglib.proxy.MethodInterceptor;

import java.util.List;
import java.util.Map;

/** 直接调用包内 callButton，仅替换元数据和 save，检查进入数据库之前的提交语义。 */
class ApprovalActionCheck {
    public static void main(String[] args) {
        var registry = new PanelRegistry(null) {
            @Override public PanelDef panel(String code) {
                return new PanelDef(code,code,null,null,"doc",null,null,null,null,null,null,null,
                                    null,null,null,null,List.of());
            }
        };
        var enhancer = new Enhancer();
        enhancer.setSuperclass(ButtonService.class);
        enhancer.setCallback((MethodInterceptor) (obj,method,params,proxy) -> {
            if (method.getName().equals("save")) return Map.of("markSaved",params[2]);
            return proxy.invokeSuper(obj,params);
        });
        Class<?>[] types = ButtonService.class.getConstructors()[0].getParameterTypes();
        Object[] deps = new Object[types.length];
        deps[List.of(types).indexOf(PanelRegistry.class)] = registry;
        var service = (ButtonService) enhancer.create(types,deps);
        String panel = "RD_APPROVAL";
        verify(service,panel,"提交",Map.of(),false);
        verify(service,panel,"提交",Map.of("编号","LXA-test"),true);
        verify(service,panel,"提交",Map.of("项目名称","未填客户"),true);
        verify(service,panel,"提交",Map.of("客户编号","KH00019"),true);
        verify(service,panel,"保存",Map.of(),true);
        verify(service,panel,"保存新增",Map.of(),true);
        verify(service,panel,"新增",Map.of(),false);
        verify(service,panel,"保存为草稿",Map.of("编号","LXA-test"),false);
        verify(service,"RD_PROD_INFO","提交",Map.of(),true);
    }

    static void verify(ButtonService service, String panel, String button, Map<String,Object> body, boolean expected) {
        var result = service.callButton(panel,button,body,Map.of());
        String test = panel+" "+button+" "+body.keySet()+" markSaved="+result.get("markSaved");
        if (!Boolean.valueOf(expected).equals(result.get("markSaved"))) throw new AssertionError(test);
        System.out.println("PASS "+test);
    }
}
