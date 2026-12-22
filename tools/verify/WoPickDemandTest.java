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
            if (role.equals(PagePanelRegistry.MOBILE_PICK_CREATE)) {
                denied(()->other.warehouse(1,"",true));
                denied(()->other.stock(1,"A"));
                denied(other::warehouses);
                denied(()->other.issue(null));
                denied(()->controller.setQty(Map.of()));
                denied(()->controller.submit(Map.of()));
                denied(()->controller.close(Map.of()));
                denied(()->controller.reopen(Map.of()));
            } else {
                denied(()->other.mine(1,""));
                denied(()->other.material("A"));
                denied(()->other.create(null));
                denied(()->other.add(null));
                denied(()->other.withdraw(null));
                denied(()->controller.generateBatch(Map.of()));
                denied(()->controller.createBatch(Map.of()));
                denied(()->controller.generate(Map.of()));
                denied(()->controller.setDept(Map.of()));
            }
            denied(()->controller.submitReturn(Map.of()));
        }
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
    private static void denied(Runnable action) {
        try {action.run();throw new AssertionError("角色越权");}
        catch(AccessDeniedException expected){checks++;}
    }
}
