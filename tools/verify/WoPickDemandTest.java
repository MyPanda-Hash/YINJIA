package com.yinjia.mes.service;

import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.controller.OtherPickController;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

/** 离线回归。分别以默认参数和 -Dmes.stock.guard.issue=true 执行。 */
public class WoPickDemandTest {
    private static int checks;
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError("检查失败 " + (checks+1));
        checks++;
    }
    private static void blocked(Runnable call) {
        try { call.run(); throw new AssertionError("未拦截"); }
        catch (IllegalStateException | IllegalArgumentException | AccessDeniedException expected) { checks++; }
    }
    private static Map<String,Object> line(String unit,double n) {
        return Map.of("物料编号","A","计量单位",unit,"用量",n);
    }
    public static void main(String[] args) {
        var combined=WoPickDemandService.merge(List.of(line("个",1),line("个",2)));
        check(combined.size()==1 && combined.iterator().next().get("用量").equals(3d));
        blocked(()->WoPickDemandService.merge(List.of(line("个",1),line("盒",2))));
        check(new WoPickDemandService.Movement(200,300,50).free(1000,400)==150);
        check(new WoPickDemandService.Movement(0,100,200).free(1000,0)==1000);
        for (String n:List.of("-1","0.00001","NaN","Infinity","1e25","abc")) blocked(()->WoPickDemandService.quantity(n));
        check(WoPickDemandService.quantity("1.0001")==1.0001);

        // 同料另一张申请已超发，不阻断在途申请。重开和 BOM 有效性仍须校验。
        var pending = Map.of("A",new WoPickProgressService.Balance(50,30));
        var over = List.of(Map.<String,Object>of("物料编码","A","剩余数量",0,"超额数量",5));
        WoPickDemandService.checkOrder(over,pending,false);
        blocked(()->WoPickDemandService.checkOrder(over,pending,true));
        blocked(()->WoPickDemandService.checkOrder(List.of(),pending,false));
        var excess = new WoPickProgressService.Balance(45,50);
        check(excess.got()==50 && excess.remaining()==0);

        // 两类角色即便分别拥有自己入口的全部权限，也不能操作另一岗或提交退料。
        for (String role:List.of(PagePanelRegistry.MOBILE_PICK_CREATE,PagePanelRegistry.MOBILE_PICK)) {
            var permission=new PanelPermissionService(null,null) {
                @Override public void requirePanelView(String code) {
                    if (!code.equals(role)) throw new AccessDeniedException(code);
                }
                @Override public void requireAnyPerm(String code,String label,String... words){requirePanelView(code);}
            };
            var controller=new MobilePickController(null,null,null,permission,null,null,null,null,null,null,null,null,null,null);
            var other=new OtherPickController(null,permission);
            // 单独的两个工单页面权限均不再包含无工单的申请与发料。
            denied(()->other.warehouse(1,"",true));
            denied(()->other.stock(1,"A"));
            denied(other::warehouses);
            denied(()->other.issue(null));
            denied(()->other.mine(1,""));
            denied(()->other.material("A"));
            denied(()->other.create(null));
            denied(()->other.add(null));
            denied(()->other.withdraw(null));
            if (role.equals(PagePanelRegistry.MOBILE_PICK_CREATE)) {
                denied(()->controller.setQty(Map.of()));
                denied(()->controller.submit(Map.of()));
                denied(()->controller.close(Map.of()));
                denied(()->controller.reopen(Map.of()));
            } else {
                denied(()->controller.generateBatch(Map.of()));
                denied(()->controller.createBatch(Map.of()));
                denied(()->controller.generate(Map.of()));
                denied(()->controller.setDept(Map.of()));
            }
            denied(()->controller.submitReturn(Map.of()));
        }
        otherPickPermissions();
        var jdbc=new JdbcTemplate(){
            @Override public List<Map<String,Object>> queryForList(String sql,Object... params) {
                if(sql.contains("AS avail"))return List.of();
                return List.of(Map.of("yl",-1,"warn","warn".equals(params[0])?3:0));
            }
        };
        var warn=new StockWarnService(jdbc);
        blocked(()->warn.checkOutbound("T","warn","W","L",BigDecimal.ONE,new HashMap<>(),true));
        blocked(()->warn.checkOutbound("T","zero","W","L",BigDecimal.ONE,new HashMap<>(),false));
        Runnable material=()->warn.checkOutbound("T","zero","W","L",BigDecimal.ONE,new HashMap<>(),true);
        if(Boolean.getBoolean("mes.stock.guard.issue")) blocked(material);
        else {material.run(); checks++;}
        System.out.println("[PASS] WoPickDemandTest "+checks+" strict="+Boolean.getBoolean("mes.stock.guard.issue"));
    }
    /** 独立授权的其他领料申请和原其他领料页，仅读取时不需要任何出库或生产权限。 */
    private static void otherPickPermissions() {
        String request=PagePanelRegistry.MOBILE_OTHER_PICK_CREATE, warehouse=PagePanelRegistry.MOBILE_OTHER_PICK;
        var def=PagePanelRegistry.byCode(request);
        check("其他领料申请".equals(def.name()) && "手机扫码".equals(def.module()));
        check(Arrays.stream(def.actions()).map(a->a[0]).toList().equals(List.of("view","query","create")));
        var service=new OtherPickService(null,null,null,null,null) {
            @Override public Map<String,Object> list(boolean all,boolean pending,int page,String keyword) {
                return Map.of("warehouse",all,"pending",pending);
            }
            @Override public Map<String,Object> material(String code){return Map.of("物料编码",code);}
            @Override public Map<String,Object> create(Create body){return Map.of();}
            @Override public Map<String,Object> change(Change body,boolean withdraw){return Map.of("withdraw",withdraw);}
            @Override public List<Map<String,Object>> stock(long id,String code){return List.of();}
            @Override public List<Map<String,Object>> warehouses(){return List.of();}
            @Override public Map<String,Object> issue(Issue body){return Map.of();}
        };
        var permissions=new HashMap<String,Set<String>>();
        var perm=new PanelPermissionService(null,null) {
            @Override public boolean hasAnyPerm(String code,String... words) {
                return Arrays.stream(words).anyMatch(permissions.getOrDefault(code,Set.of())::contains);
            }
            @Override public void requirePanelViewAny(String... codes) {
                if(Arrays.stream(codes).noneMatch(code->hasAnyPerm(code,"view"))) throw new AccessDeniedException("不可见");
            }
        };
        var other=new OtherPickController(service,perm);
        var jdbc=new JdbcTemplate() {
            @Override public List<Map<String,Object>> queryForList(String sql,Object... params) {return List.of();}
            @Override public List<Map<String,Object>> queryForList(String sql) {return List.of();}
        };
        var mobile=new MobilePickController(jdbc,null,null,perm,null,null,null,null,null,null,null,null,null,null);
        permissions.put(request,Set.of("view"));
        denied(()->other.mine(1,""));
        permissions.put(request,Set.of("view","query"));
        check(other.mine(1,"").getData().get("warehouse").equals(false));
        denied(()->other.create(null));
        denied(()->other.add(null));
        denied(()->other.withdraw(null));
        permissions.put(request,Set.of("view","query","create"));
        check(mobile.depts().getCode()==200 && mobile.myDept().getCode()==200);
        check(other.material("A").getCode()==200 && other.create(null).getCode()==200);
        check(other.add(null).getData().get("withdraw").equals(false));
        check(other.withdraw(null).getData().get("withdraw").equals(true));
        denied(()->other.warehouse(1,"",true));
        denied(()->other.issue(null));
        permissions.clear();
        permissions.put(warehouse,Set.of("view","add"));
        denied(()->other.issue(null));
        permissions.put(warehouse,Set.of("view","query"));
        check(other.warehouse(1,"",true).getData().equals(Map.of("warehouse",true,"pending",true)));
        check(other.warehouses().getCode()==200 && other.stock(1,"A").getCode()==200);
        denied(()->other.issue(null));
        permissions.put(warehouse,Set.of("view","query","add"));
        check(other.issue(null).getCode()==200);
        denied(()->other.create(null));
        denied(()->other.withdraw(null));
    }

    private static void denied(Runnable action) {
        try {action.run();throw new AssertionError("角色越权");}
        catch(AccessDeniedException expected){checks++;}
    }
}
