import com.yinjia.mes.service.*;
import java.util.UUID;

/** 与 WoPickRollbackTest 一起运行，仅本机测试库，整笔回滚。 */
public class WorkOrderForceCloseRollbackTest {
    public static void main(String[] args) {
        WoPickRollbackTest.run((ctx,db)-> {
            String no = "GD-"+UUID.randomUUID().toString().substring(0,10);
            for (int line : new int[]{1,2})
                db.update("INSERT INTO dbo.plang(comm,pl_no,pl_xc,pl_date,dm,mc,pl_sl,rk_sl,scx,ja,asp_cancel)"
                        +" VALUES('0',?,?,GETDATE(),?,N'强制结案测试',10000,0,N'测试','N','N')",no,line,no);
            long id=db.queryForObject("SELECT id FROM dbo.plang WHERE pl_no=? AND pl_xc=1",Long.class,no);
            WoPickRollbackTest.reject(()->ProductionClosure.requireReady(db,id),"未达");
            WoPickRollbackTest.reject(()->WorkOrderForceClose.change(db,id,no," ",false,"test",null),"原因");
            WorkOrderForceClose.change(db,id,no,"现场完工",false,"test",null);
            String current="SELECT id FROM dbo.wo_force_close WHERE 工单行id=? AND asp_time2 IS NULL";
            long first=db.queryForObject(current,Long.class,id);
            WoPickRollbackTest.reject(()->WorkOrderForceClose.change(db,id,no,"重复",false,"test",null),"已结案");
            db.update("UPDATE dbo.plang SET ja=CASE WHEN pl_xc=1 THEN 'N' ELSE 'Y' END WHERE pl_no=?",no);
            WoPickRollbackTest.check("Y".equals(ctx.getBean(ProcessTaskService.class).syncCloseState(id,"test")),"重算");
            WoPickRollbackTest.check(db.queryForObject("SELECT COUNT(*) FROM dbo.plang p WHERE pl_no=? AND rk_sl=0 AND pl_sl=10000"
              +" AND NOT "+PlangClose.anomaly("p")+" AND ((pl_xc=1 AND "+PlangClose.closed("p")+") OR (pl_xc=2 AND ja='N'))",
              Integer.class,no)==2,"人工确认保护及误写回正");
            WoPickRollbackTest.reject(()->WorkOrderForceClose.change(db,id,no,"缺版本",true,"test",null),"已变化");
            WorkOrderForceClose.change(db,id,no,"重新生产",true,"test",first);
            WoPickRollbackTest.check("N".equals(db.queryForObject("SELECT ja FROM dbo.plang WHERE id=?",String.class,id)),"撤销");
            WoPickRollbackTest.check(db.queryForObject("SELECT COUNT(*) FROM dbo.wo_force_close WHERE 工单行id=? AND asp_time2 IS NOT NULL AND 入库数量=0 AND 排产数量=10000",
                Integer.class,id)==1,"留痕");
            WorkOrderForceClose.change(db,id,no,"余量不再生产",false,"other",null);
            long second=db.queryForObject(current,Long.class,id);
            WoPickRollbackTest.reject(()->WorkOrderForceClose.change(db,id,no,"旧弹窗",true,"test",first),"已变化");
            WoPickRollbackTest.check(first!=second && second==db.queryForObject(current,Long.class,id)
                    && "Y".equals(db.queryForObject("SELECT ja FROM dbo.plang WHERE id=?",String.class,id)),"旧请求保留新确认");
            WorkOrderForceClose.change(db,id,no,"核对后撤销",true,"test",second);
            WoPickRollbackTest.reject(()->WorkOrderForceClose.change(db,id,no,"重放",true,"test",second),"已变化");
            System.out.println("PASS "+no+" normal / manual / trigger / sync / cancel / stale / replay");
        });
    }
}
