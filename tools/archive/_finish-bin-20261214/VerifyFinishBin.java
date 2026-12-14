import com.yinjia.mes.service.FinishBinService;
import com.yinjia.mes.service.FinishBinService.Job;
import com.yinjia.mes.service.FinishBinService.Line;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

/** Only the local test tenant. No commits or external requests. */
public class VerifyFinishBin {
    static String id(){return UUID.randomUUID().toString();}
    static void check(boolean b,String message){ if(!b) throw new AssertionError(message); }
    static Line line(String from,String to,int q){
        return new Line(1267,"CP-02","20261021",from,to,"支",BigDecimal.valueOf(q));
    }
    static void stage(JdbcTemplate db,long id,int expected) {
        var n=db.queryForObject("SELECT 待拣数量 FROM v_finish_stage WHERE 销售行id=?",BigDecimal.class,id);
        check(n.intValueExact()==expected,"stage "+n);
    }
    static void rejected(Runnable task){
        try{ task.run(); throw new AssertionError("should reject"); }
        catch(IllegalArgumentException expected){ System.out.println("PASS rejection "+expected.getMessage()); }
    }
    public static void main(String[] args) {
        var ds=new DriverManagerDataSource("jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false",
                System.getenv("YINJIA_SQL_USER"),System.getenv("YINJIA_SQL_PASS"));
        var db=new JdbcTemplate(ds);
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)),"test only");
        var tx=new TransactionTemplate(new DataSourceTransactionManager(ds));
        var bins=new FinishBinService(db);
        int before=db.queryForObject("SELECT COUNT(*) FROM bd_finish_bin",Integer.class);
        tx.executeWithoutResult(status->{
            status.setRollbackOnly();
            String a="B1-01-1",b="B1-01-2",c="B1-02-1",user="FG-TEST";
            String receipt="FI-2026-10-0124";
            long sid=db.queryForObject("""
                SELECT TOP 1 d.id FROM bl_sale_out d JOIN bd_sale_out h ON d.单据编号=h.单据编号
                WHERE h.业务类型=N'普通销售' AND h.单据状态=N'已审核' AND d.仓库编码='CP-02'
                 AND NULLIF(h.外部数据ID,'') IS NOT NULL AND ISNULL(d.asp_cancel,'N')<>'Y' ORDER BY d.id DESC
                """,Long.class);
            db.update("UPDATE bd_sale_out SET 单据日期=GETDATE() WHERE 单据编号=(SELECT 单据编号 FROM bl_sale_out WHERE id=?)",sid);
            db.update("""
                UPDATE bl_sale_out SET 存货编码='T201',基本单位名称=N'支',基本数量='30',数量=30,仓位编码=NULL,
                    批号='PC0000',源单编号='TEST-SO',源单行号=3 WHERE id=?
                """,sid);
            stage(db,sid,30);
            var split=new Job(id(),receipt,null,0,null,List.of(line(null,a,40),line(null,b,20)));
            var res=bins.commit("分仓",split,user);
            check("Y".equals(db.queryForObject("SELECT effective FROM yj_doc_status WHERE panel_code='FINISH_BIN' AND doc_no=?",
                    String.class,res.get("单据编号"))),"effective");
            check(res.equals(bins.commit("分仓",split,user)),"dedupe");
            check(((List<?>)bins.scan("T201|20261021",true).get("明细")).size()>=2,"two bins");
            var pick=new Job(id(),null,"T201",sid,null,List.of(line(a,null,12)));
            bins.commit("拣货",pick,user);
            stage(db,sid,18);
            var more=new Job(id(),null,"T201",sid,null,List.of(line(a,null,3),line(b,null,15)));
            var result=bins.commit("拣货",more,user);
            stage(db,sid,0);
            check(db.queryForObject("SELECT COUNT(*) FROM v_finish_pick_log WHERE 单据编号=? AND 销售订单号='TEST-SO' AND 订单行号=3",
                Integer.class,result.get("单据编号"))==2,"order trace");
            var move=new Job(id(),null,"T201",0,null,List.of(line(a,c,4),line(b,c,2)));
            var moved=bins.commit("移位",move,user);
            check(db.queryForObject("SELECT SUM(现存量) FROM v_finish_position WHERE 入库行id=1267 AND 仓位=?",BigDecimal.class,c).intValueExact()==6,"move");
            bins.commit("移位",new Job(id(),null,null,0,(String)moved.get("单据编号"),null,"测试移位",false,null),user);
            db.update("UPDATE bl_sale_out SET 基本数量='35',数量=35 WHERE id=?",sid);
            stage(db,sid,5);
            String orig=(String)result.get("单据编号");
            rejected(()->bins.commit("拣货",new Job(id(),null,null,0,orig,null,"",true,null),user));
            rejected(()->bins.commit("拣货",new Job(id(),null,null,0,orig,null,"核对",false,null),user));
            var undo=new Job(id(),null,null,0,orig,null,"拣货纠错",true,null);
            Object sp=status.createSavepoint();
            db.update("UPDATE bl_sale_out SET 仓位编码='OTHER' WHERE id=?",sid);
            rejected(()->bins.commit("拣货",undo,user));
            status.rollbackToSavepoint(sp);
            Object shipped=status.createSavepoint();
            db.update("UPDATE bd_sale_out SET 发货状态=N'已发货' WHERE 单据编号=(SELECT 单据编号 FROM bl_sale_out WHERE id=?)",sid);
            rejected(()->bins.commit("拣货",undo,user));
            status.rollbackToSavepoint(shipped);
            var reversed=bins.commit("拣货",undo,user);
            check(db.queryForObject("SELECT COUNT(*) FROM yj_usage_log WHERE doc_no=? AND action_name LIKE N'%拣货纠错'",
                    Integer.class,reversed.get("单据编号"))==1,"reverse audit");
            stage(db,sid,23);
            rejected(()->bins.commit("拣货",new Job(id(),null,"T201",sid,null,List.of(line(a,null,24))),user));
            rejected(()->bins.commit("移位",new Job(id(),null,"T201",0,null,List.of(line(a,a,1))),user));
            rejected(()->bins.commit("分仓",new Job(id(),receipt,null,0,null,List.of(line(null,a,999999999))),user));
            var excess=new Job(id(),null,"T201",0,null,List.of(line(a,c,31)));
            Object beforeExcess=status.createSavepoint();
            List<String> gaps;
            try {
                bins.commit("移位",excess,user);
                throw new AssertionError("missing confirmation");
            } catch (FinishBinService.Shortage e) {
                gaps=e.details();
                check(gaps.size()==1 && gaps.getFirst().endsWith("3 支"),"shortage "+gaps);
                status.rollbackToSavepoint(beforeExcess);
            }
            var accepted=new Job(excess.请求号(),null,"T201",0,null,excess.明细(),null,false,gaps);
            var done=bins.commit("移位",accepted,user);
            check(done.equals(bins.commit("移位",excess,user)),"retry after confirm");
            check(db.queryForObject("SELECT SUM(现存量) FROM v_finish_position WHERE 入库行id=1267 AND 仓位=?",BigDecimal.class,a).intValueExact()==-3,"negative stock");
            System.out.println("PASS confirmation, reason, closed source, negative bin and retry");
            System.out.println("PASS duplicate, split, stage -30/-18/0, two bins, sales link, move and undo, changed demand, unpick");
        });
        check(db.queryForObject("SELECT COUNT(*) FROM bd_finish_bin",Integer.class)==before,"rollback");
        System.out.println("PASS rollback");
    }
}
