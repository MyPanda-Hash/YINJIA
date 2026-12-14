package com.yinjia.mes.service;

import com.yinjia.mes.controller.FinishBinController;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.*;

/** 只读测试库。标签使用缺批次/行号的历史数据样例，权限探针不提交作业。 */
public class VerifyReview {
    static void check(boolean ok,String message) { if (!ok) throw new AssertionError(message); }

    public static void main(String[] args) {
        var db=new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false",
            System.getenv("YINJIA_SQL_USER"),System.getenv("YINJIA_SQL_PASS")));
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)),"test only");
        var calls=new ArrayList<String>();
        var perms=new PanelPermissionService(db,null) {
            @Override public boolean hasAnyPerm(String panel,String... words) { return false; }
            @Override public void requirePanelView(String panel) { calls.add(panel); }
            @Override public void requireAnyPerm(String panel,String action,String... words) {
                calls.add(panel+"."+String.join(",",words));
                throw new SecurityException("test-deny");
            }
        };
        var controller=new FinishBinController(null,perms);
        Map.of("allocate","FINISH_BIN","pick","FINISH_PICK","move","FINISH_MOVE").forEach((kind,panel)->{
            calls.clear();
            try {
                controller.submit(kind,new FinishBinService.Job("id",null,null,0,"original",null),()->"demo");
                throw new AssertionError("unexpected access");
            } catch (SecurityException denied) {
                check(calls.contains(panel) && calls.contains(panel+".del")
                    && calls.contains(kind.equals("allocate")?panel:panel+"_LOG")
                    && !calls.contains("FINISH_IN"),calls.toString());
            }
        });
        System.out.println("PASS reversal permission routing");
        var trace=new ProductionTraceService(db,null,null,perms);
        var first=trace.search(new ProductionTraceService.Lookup("","","",0,1));
        var beyond=trace.search(new ProductionTraceService.Lookup("","","",0,Integer.MAX_VALUE));
        check(((Number)first.get("total")).intValue()>0 && first.get("total").equals(beyond.get("total"))
            && ((List<?>)beyond.get("rows")).isEmpty(),"pagination");
        System.out.println("PASS out-of-range total "+first.get("total"));
        var src=new FinishLabelSource(null) {
            @Override Map<String,Object> source(long id,boolean lock) {
                return Map.of("产品编码","FG","入库单号","OLD","批号","PC0000","工单号","","工单行号",0,
                        "可打数量",30,"已打数量",0,"产品名称","Demo");
            }
        };
        var service=new FinishLabelService(null,src,null);
        for(boolean qr:List.of(true,false)) {
            var form=new FinishLabelService.Form(1,"OLD","FG","PC0000","0","28*12*178",
                    "2026-11-10","2026-11-24","10","10","70x50",qr,"page",UUID.randomUUID().toString(),"","");
            var preview=service.preview(form);
            check(preview.containsKey("预览提示") && ((List<?>)preview.get("标签")).size()==1,"legacy preview");
        }
        try {
            FinishLabelService.carton(src.source(1,false),10,"x");
            throw new AssertionError("invalid label");
        } catch (IllegalArgumentException required) {
            check(required.getMessage().contains("实际批次号"),"lot");
        }
        System.out.println("PASS legacy previews and strict new carton");
        System.out.println("Scope "+db.queryForList("SELECT 仓库编码,启用日期 FROM bs_finish_bin_scope WHERE asp_cancel='N'"));
        System.out.println("Shipment fields "+db.queryForList("""
                SELECT name FROM sys.columns WHERE object_id IN(OBJECT_ID('dbo.bd_sale_out'),OBJECT_ID('dbo.bl_sale_out'))
                 AND (name LIKE N'%签收%' OR name LIKE N'%发货%' OR name LIKE N'%发运%')
                """));
    }
}
