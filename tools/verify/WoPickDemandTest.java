package com.yinjia.mes.service;

import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.controller.OtherPickController;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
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
    private static boolean equal(Map<String,Object> row, String key, double expected) {
        return row.get(key) instanceof Number n && new BigDecimal(n.toString()).compareTo(BigDecimal.valueOf(expected)) == 0;
    }
    private static boolean free(int draft,int audited,int returned,int limit,int held,int expected) {
        var m = new WoPickDemandService.Movement(BigDecimal.valueOf(draft),BigDecimal.valueOf(audited),BigDecimal.valueOf(returned));
        return m.free(BigDecimal.valueOf(limit),BigDecimal.valueOf(held)).compareTo(BigDecimal.valueOf(expected)) == 0;
    }
    private static List<ProcessFlow.Step> cutToAssembly(double plan, double approved) {
        // 成型超产不代表切炭已经超产，装箱在组装后面也不能作为组装的前道。
        var ops = List.of("成型","切炭","组装","装箱").stream()
                .map(op -> Map.<String,Object>of("工序名称",op,"换算率",1d)).toList();
        return ProcessFlow.steps(ops, plan, Map.of(), Map.of("成型",plan*2,"切炭",approved));
    }
    public static void main(String[] args) {
        assemblyLimits();
        decimalReservations();
        var combined=WoPickDemandService.merge(List.of(line("个",1),line("个",2)));
        check(combined.size()==1 && equal(combined.iterator().next(),"用量",3));
        blocked(()->WoPickDemandService.merge(List.of(line("个",1),line("盒",2))));
        check(free(200,300,50,1000,400,150));
        check(free(0,100,200,1000,0,1000));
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
    private static void decimalReservations() {
        // decimal(18,4) 的最后一位不能在扣减、跨批合计和重开前被 double 吞掉。
        var whole = new BigDecimal("10000000000000");
        var tiny = new BigDecimal("0.0001");
        var asked = whole.add(tiny);
        check(ProcessFlow.planLimit(asked,3).compareTo(new BigDecimal("10300000000000.0001"))==0);
        var balance = new WoPickProgressService.Balance(asked,whole,whole);
        check(balance.remainingQty().compareTo(tiny)==0);
        var held = new WoPickProgressService.Reservation(whole,whole)
                .plus(new WoPickProgressService.Reservation(tiny,balance.remainingQty()));
        check(held.askedQty().compareTo(asked)==0 && held.remainingQty().compareTo(asked)==0);
        var full = List.of(Map.<String,Object>of("物料编码","A","剩余数量",0,"超额数量",0));
        blocked(()->WoPickDemandService.checkOrder(full,Map.of("A",balance),true));
    }
    private static void assemblyLimits() {
        var jdbc = new JdbcTemplate() {
            String percent = "3";
            int audited;
            @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
                check(sql.contains("yj_app_setting") && "production.report_over_percent".equals(args[0]));
                return List.of(type.cast(percent));
            }
            @Override public void query(String sql, RowCallbackHandler callback, Object... args) {
                check(sql.contains("bd_material_out"));
                if (audited == 0) return;
                var rs = (java.sql.ResultSet) java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(),
                        new Class<?>[]{java.sql.ResultSet.class}, (proxy,method,params) -> switch (method.getName()) {
                            case "getString" -> "A";
                            case "getBigDecimal" -> BigDecimal.valueOf((int)params[0] == 3 ? audited : 0);
                            default -> throw new AssertionError(method.getName());
                        });
                try { callback.processRow(rs); }
                catch (java.sql.SQLException e) { throw new AssertionError(e); }
            }
        };
        var progress = new WoPickProgressService(jdbc,null,null) {
            double held;
            @Override public Map<String,Reservation> reservations(String wo,int line) {
                return Map.of("A",new Reservation(held,held));
            }
        };
        var units = new UnitQtyNormalizer(new BatchService(jdbc,null) {
            @Override public int unitDecimals(String unit) {
                return switch (unit) { case "支" -> 0; case "kg" -> 3; default -> 4; };
            }
        });
        var service = new WoPickDemandService(jdbc,progress,units);
        var plan = BigDecimal.valueOf(500);
        jdbc.percent = "10";
        var mixOrder = Map.<String,Object>of("排产数量",300,"计量单位","支","行id",0);
        check(equal(service.mixBasis(mixOrder),"请领上限",330));
        for (int[] scenario : List.of(new int[]{0,330},new int[]{200,330},new int[]{300,330},
                new int[]{320,352},new int[]{330,363},new int[]{340,374})) {
            int approved=scenario[0], limit=scenario[1];
            var demand=service.assembly("W",1,BigDecimal.valueOf(300),List.of(line("支",1)),
                    cutToAssembly(300,approved));
            check(equal(demand.rows().getFirst(),"请领上限",limit));
            check(equal(demand.rows().getFirst(),"总需求数量",300));
            check(demand.basis().get("按上道实绩").equals(approved>300));
            check(service.select(demand.rows(),List.of(Map.of("物料编码","A","数量",limit))).size()==1);
            blocked(()->service.select(demand.rows(),List.of(Map.of("物料编码","A","数量",limit+1))));
            var route = List.of(Map.<String,Object>of("工序名称","备料","换算率",2d),
                    Map.<String,Object>of("工序名称","混料"),Map.<String,Object>of("工序名称","组装"));
            var mixing=ProcessFlow.steps(route,300,Map.of(),Map.of("备料",approved*2d,"混料",600d));
            var info=service.mixBasis(mixOrder,mixing);
            check(equal(info,"上道折成品",approved) && equal(info,"请领上限",limit));
            check(equal(service.mixBasis(mixOrder,mixing.subList(1,3)),"请领上限",330));
        }
        jdbc.percent="2";
        var actual = cutToAssembly(500,0);
        // 同料分两行时 0.1 + 0.7 不能先产生浮点尾差，再向下截成 407.9999。
        for (var parts : List.of(List.of(line("支",0.8)),List.of(line("支",0.1),line("支",0.7)))) {
            var all = service.assembly("W",1,plan,parts,actual).rows();
            check(all.size()==1 && equal(all.getFirst(),"请领上限",408) && equal(all.getFirst(),"总需求数量",400));
            check(service.select(all,List.of(Map.of("物料编码","A","数量",408))).size()==1);
            jdbc.audited=400;
            var left = service.assembly("W",1,plan,parts,actual).rows();
            check(equal(left.getFirst(),"净已领数量",400) && equal(left.getFirst(),"剩余数量",8));
            check(service.select(left,List.of(Map.of("物料编码","A","数量",8))).size()==1);
            blocked(()->service.select(left,List.of(Map.of("物料编码","A","数量",9))));
            jdbc.audited=0;
        }
        var bom = List.of(line("支",0.5),line("支",0.5));
        jdbc.percent="3";
        var full = cutToAssembly(500,500);
        var rows = service.assembly("W",1,plan,bom,full).rows();
        var row = rows.getFirst();
        check(rows.size()==1 && equal(row,"总需求数量",500) && equal(row,"允许超产比例",3));
        check(equal(row,"请领上限",515) && equal(row,"剩余数量",515) && equal(row,"已扣减数量",0));
        check(service.select(rows,List.of(Map.of("物料编码","A","数量",515))).size()==1);
        blocked(()->service.select(rows,List.of(Map.of("物料编码","A","数量",516))));
        blocked(()->service.select(rows,List.of(Map.of("物料编码","A","数量",514.5))));
        progress.held=500;
        var next = service.assembly("W",1,plan,bom,full).rows();
        check(equal(next.getFirst(),"已扣减数量",500) && equal(next.getFirst(),"剩余数量",15));
        WoPickDemandService.checkOrder(next,Map.of("A",new WoPickProgressService.Balance(15,0)),true);
        blocked(()->WoPickDemandService.checkOrder(next,Map.of("A",new WoPickProgressService.Balance(16,0)),true));
        var partial = service.assembly("W",1,plan,bom,cutToAssembly(500,508));
        check(partial.basis().get("上道工序").equals("切炭") && equal(partial.basis(),"请领基数",523.24));
        check(equal(partial.rows().getFirst(),"剩余数量",23));
        blocked(()->service.select(partial.rows(),List.of(Map.of("物料编码","A","数量",24))));
        blocked(()->WoPickDemandService.checkOrder(partial.rows(),Map.of("A",new WoPickProgressService.Balance(24,0)),true));
        var none = service.assembly("W",1,plan,bom,List.of());
        var early = service.assembly("W",1,plan,bom,cutToAssembly(500,480));
        check(equal(none.rows().getFirst(),"请领上限",515));
        check(equal(early.rows().getFirst(),"剩余数量",15));
        check(WoPickDemandService.revision(none.rows()).equals(WoPickDemandService.revision(early.rows())));
        check(!WoPickDemandService.revision(partial.rows()).equals(WoPickDemandService.revision(early.rows())));
        check(service.assembly("W",1,plan,bom,full.subList(2,4)).rows().equals(none.rows()));
        check(service.assembly("W",1,plan,bom,full.subList(0,2)).rows().equals(none.rows()));
        var route = List.of(Map.<String,Object>of("工序名称","成型","换算率",0.5),
                Map.<String,Object>of("工序名称","组装装箱","换算率",1d));
        var formed = ProcessFlow.steps(route,500,Map.of(),Map.of("成型",254d));
        var converted = service.assembly("W",1,plan,List.of(line("支",2)),formed);
        check(equal(converted.basis(),"上道已报工",254) && equal(converted.basis(),"上道折成品",508));
        check(equal(converted.rows().getFirst(),"请领上限",1046));
        check(free(100,350,30,515,90,5));
        check(free(20,500,0,515,0,-5));
        service.checkIssue(row,520); // 仓库按实发，超过请领上限也只提示。
        progress.held=0;
        check(equal(service.assembly("W",1,BigDecimal.ONE,List.of(line("kg",1.234)),cutToAssembly(1,0)).rows().getFirst(),"请领上限",1.271));
        check(equal(service.assembly("W",1,BigDecimal.ONE,List.of(line("米",1.2345)),cutToAssembly(1,0)).rows().getFirst(),"请领上限",1.2715));
        var semi = service.assembly("W",1,plan,List.of(Map.of("物料编号","A**TB","用量",1,"计量单位","支")),full).rows();
        check(equal(semi.getFirst(),"请领上限",0));
        blocked(()->service.select(semi,List.of(Map.of("物料编码","A**TB","数量",1))));
        var small = service.assembly("W",1,BigDecimal.TEN,bom,cutToAssembly(10,11)).rows();
        jdbc.percent="0";
        var zero = service.assembly("W",1,plan,bom,full).rows();
        check(equal(zero.getFirst(),"请领上限",500));
        check(equal(service.assembly("W",1,plan,bom,cutToAssembly(500,508)).rows().getFirst(),"请领上限",508));
        blocked(()->service.select(zero,List.of(Map.of("物料编码","A","数量",501))));
        // 两种比例下小单取整后的上限相同，比例变化仍须让旧申请版本失效。
        check(!WoPickDemandService.revision(small).equals(WoPickDemandService.revision(
                service.assembly("W",1,BigDecimal.TEN,bom,cutToAssembly(10,11)).rows())));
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
