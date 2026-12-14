import com.yinjia.mes.service.FinishLabelService;
import com.yinjia.mes.service.FinishLabelService.Form;
import com.yinjia.mes.service.FinishLabelSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/** 仅本机测试账套，真实服务和 SQL，事务始终回滚，模拟打印站不连接打印机。 */
public final class VerifyFinishFlow {
    private static Map<String,Object> row;
    private static Map<String,Object> job;
    private static String request;
    private static Form form(int used,int qty,int size,boolean qr,String channel,String doc,String code) {
        return new Form(((Number)row.get("行id")).longValue(),row.get("入库单号").toString(),
                row.get("产品编码").toString(),row.get("批号").toString(),""+used,
                "28*12*178","2026-11-10","2026-11-24",""+qty,""+size,
                qr?"70x50":"75x100",qr,channel,request,doc,code);
    }
    private static Form first(int qty) { return form(0,qty,25,true,"page","",""); }
    private static void check(boolean b,String msg) { if(!b) throw new AssertionError(msg); }
    private static void rejected(Runnable task,String expected) {
        try { task.run(); throw new AssertionError(expected); }
        catch (IllegalArgumentException | IllegalStateException ex) {
            check(ex.getMessage().contains(expected),ex.getMessage());
        }
    }
    private static List<?> boxes(Map<String,Object> r) { return (List<?>)r.get("标签"); }
    private static String verify(Map<String,Object> r,int index,int qty,boolean qr) {
        var label=(Map<?,?>)boxes(r).get(index);
        String key=label.get("箱码").toString();
        check(key.matches(".+#[0-9]+@[^@]+@[^@]+@"+qty+"@FG2:[0-9A-F]{32}"),"box ID");
        check(label.get("装箱数量").equals(qty),"quantity");
        try {
            var im=VerifyFinishCard.png(label.get("成品卡图").toString());
            check(Objects.equals(VerifyFinishCard.decode(im),qr?key:null),"decode");
        } catch(Exception e) { throw new AssertionError(e); }
        return key;
    }
    private static int count(JdbcTemplate db) {
        return db.queryForObject("SELECT (SELECT COUNT(*) FROM dbo.wo_finish_label_head)+(SELECT COUNT(*) FROM dbo.wo_finish_label_detail)",Integer.class);
    }
    public static void main(String[] args) {
        var ds=new DriverManagerDataSource("jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false",
                System.getenv("YINJIA_SQL_USER"),System.getenv("YINJIA_SQL_PASS"));
        var db=new JdbcTemplate(ds);
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)),"test only");
        check(count(db)==0,"requires empty label tables");
        var tx=new TransactionTemplate(new DataSourceTransactionManager(ds));
        var src=new FinishLabelSource(db);
        var labels=new FinishLabelService(db,src,payload->{
            job=payload;
            return Map.of("queued",true,"online",false,"taskId",1,"station","QA");
        });
        String receipt="FI-2026-10-0124";
        row=src.search(receipt,0,"").getFirst();
        int available=((Number)row.get("可打数量")).intValue();
        check(available>=40 && available<999999999,"fixture changed");
        check(src.search("",0,receipt).equals(List.of(row)),"PC receipt");
        check(src.search(row.get("工单号").toString(),((Number)row.get("工单行号")).intValue(),"").contains(row),"work order line");
        request=UUID.randomUUID().toString();
        tx.executeWithoutResult(status->{
            status.setRollbackOnly();
            var preview=labels.preview(first(40));
            check(boxes(preview).size()==2 && count(db)==0,"preview");
            rejected(()->labels.print(first(available+1),false,"QA"),"超过");
            rejected(()->labels.print(first(0),false,"QA"),"正整数");
            rejected(()->labels.print(form(0,40,0,true,"page","",""),false,"QA"),"正整数");
            var result=labels.print(first(40),false,"QA");
            String a=verify(result,0,25,true),b=verify(result,1,15,true);
            check(!a.equals(b) && count(db)==3,"2 boxes");
            check(((Number)src.search(b,0,"").getFirst().get("可打数量")).intValue()==available-40,"scan");
            rejected(()->labels.print(first(40),false,"QA"),"刷新");
            String no=result.get("打码单号").toString();
            var single=labels.print(form(40,1,1,false,"page",no,b),true,"QA");
            check(boxes(single).size()==1 && b.equals(verify(single,0,15,false)),"single reprint");
            var both=labels.print(form(40,1,1,true,"page",no,""),true,"QA");
            check(a.equals(verify(both,0,25,true)) && b.equals(verify(both,1,15,true)),"batch reprint");
            rejected(()->labels.print(form(40,1,1,true,"page",no,b+"1"),true,"QA"),"没有匹配");
            var rows=(List<?>)src.details(first(40).行id()).get("记录");
            check(count(db)==3 && rows.size()==2 && ((Map<?,?>)rows.get(1)).get("打印次数").equals(3),"no new rows");
            System.out.println("PASS preview, quantity limits, two unique readable codes, scan, stale request, single/group reprint");
        });
        check(count(db)==0,"rollback 1");
        tx.executeWithoutResult(status->{
            status.setRollbackOnly();
            var part=labels.print(first(10),false,"QA");
            verify(part,0,10,true);
            var rest=form(10,30,25,true,"station","","");
            rejected(()->labels.print(rest,false,"QA"),"已登记");
            request=UUID.randomUUID().toString();
            var queued=labels.print(form(10,30,25,true,"station","",""),false,"QA");
            check(job.get("类型").equals("FINISH_LABEL") && !queued.containsKey("标签") && boxes(job).size()==2,"station");
            verify(job,0,25,true);
            verify(job,1,5,true);
            check(((Map<?,?>)boxes(job).get(1)).get("箱序号").equals(3),"sequence");
            System.out.println("PASS partial 10 + 30, request deduplication, station payload 25 + 5");
        });
        check(count(db)==0,"rollback 2");
        var unavailable=new FinishLabelService(db,src,payload->Map.of("queued",false));
        rejected(()->tx.executeWithoutResult(status->{
            status.setRollbackOnly();
            unavailable.print(form(0,3,25,true,"station","",""),false,"QA");
        }),"未找到可用");
        check(count(db)==0 && src.search(receipt,0,"").getFirst().equals(row),"rollback 3");
        System.out.println("PASS station error, all transactions rolled back, heads + details = 0, receipt unchanged");
    }
}
