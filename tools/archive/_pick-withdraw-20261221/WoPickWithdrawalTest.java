import com.yinjia.mes.service.WoPickDocService;
import com.yinjia.mes.service.WoPickRoundService;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.List;
import java.util.Map;

/** 独立离线试验。JDK 25，classpath 加后端 classes、依赖和 H2 2.3.232，不需要 MES 数据库。 */
public class WoPickWithdrawalTest {
    // 只适配 H2 不支持的 SQL Server 方言，不验证真实行锁。真实锁与语法另由 WoPickRollbackTest 回归。
    static class Memory extends JdbcTemplate {
        Memory() {
            super(new DriverManagerDataSource("jdbc:h2:mem:pick;DB_CLOSE_DELAY=-1;MODE=MSSQLServer;DATABASE_TO_UPPER=FALSE"));
        }
        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            return super.queryForList(sql.replace("SYSDATETIME()", "CURRENT_TIMESTAMP")
                    .replace("CONVERT(varchar(23),r.asp_time2,121)", "CAST(r.asp_time2 AS varchar(23))"), args);
        }
        @Override public int update(String sql, Object... args) {
            return super.update(sql.replace("SYSDATETIME()", "CURRENT_TIMESTAMP")
                    .replace("UPDATE x SET x.", "UPDATE dbo.wo_pick_line x SET ")
                    .replace("  FROM dbo.wo_pick_line x WHERE", " WHERE")
                    .replace("UPDATE d SET", "UPDATE dbo.wo_pick_doc d SET")
                    .replace("FROM dbo.wo_pick_doc d WHERE d.id=", "WHERE d.id="), args);
        }
    }

    static int checks;
    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        checks++;
    }
    static void rejected(Runnable action, String reason) {
        try { action.run(); throw new AssertionError(reason); }
        catch (IllegalStateException e) { check(e.getMessage().contains(reason), e.getMessage()); }
    }

    public static void main(String[] args) {
        var db = new Memory();
        db.execute("""
            CREATE SCHEMA dbo;
            CREATE TABLE dbo.plang(id int, pl_no varchar, pl_xc int, ja varchar, asp_cancel varchar,
                pl_sl int, rk_sl int, 是否补工单 varchar, 补工单来源行id int);
            CREATE TABLE dbo.wo_pick_doc(id int, 工单号 varchar, 工单行号 int, 领料单号 varchar, 状态 varchar,
                完成方式 varchar, 提交人 varchar, 提交时间 timestamp, 领料类型 varchar, 批次号 int,
                asp_user2 varchar, asp_time2 timestamp, asp_cancel varchar);
            CREATE TABLE dbo.wo_pick_round(id int, 台账id int, 领料单号 varchar, 轮次 int, 提交人 varchar,
                提交时间 timestamp, asp_user2 varchar, asp_time2 timestamp, asp_cancel varchar);
            CREATE TABLE dbo.wo_pick_return(领料单号 varchar, asp_cancel varchar);
            CREATE TABLE dbo.yj_doc_status(panel_code varchar, doc_no varchar, canceled varchar);
            CREATE TABLE dbo.wo_pick_line(单头id int, 物料编码 varchar, 已提交数量 int, asp_cancel varchar, 需求数量 int);
            CREATE TABLE dbo.bd_material_out(单据编号 varchar);
            CREATE TABLE dbo.bl_material_out(单据编号 varchar, 材料编码 varchar, 原物料编号 varchar, 数量 int, asp_cancel varchar);
            INSERT INTO dbo.plang VALUES(1,'GD',1,'N','N',100,0,'N',NULL);
            INSERT INTO dbo.wo_pick_doc VALUES(9,'GD',1,'LL1','已完成','领满','b',CURRENT_TIMESTAMP,'组装',1,NULL,NULL,'N');
            INSERT INTO dbo.wo_pick_round VALUES
                (10,9,'LL1',1,'a',DATEADD(day,-2,CURRENT_TIMESTAMP),NULL,NULL,'N'),
                (11,9,'LL2',2,'b',DATEADD(day,-1,CURRENT_TIMESTAMP),NULL,NULL,'N');
            INSERT INTO dbo.wo_pick_line VALUES (9,'A',100,'N',100);
            INSERT INTO dbo.bd_material_out VALUES ('LL1'),('LL2');
            INSERT INTO dbo.bl_material_out VALUES ('LL1','A',NULL,40,'N'),('LL2','B','A',60,'N');
            INSERT INTO dbo.yj_doc_status VALUES('MATERIAL_OUT','LL1','N');
            """);
        var proxy = new ProxyFactory(new WoPickRoundService(db));
        var advice = new TransactionInterceptor();
        advice.setTransactionManager(new DataSourceTransactionManager(db.getDataSource()));
        advice.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
        proxy.addAdvice(advice);
        var rounds = (WoPickRoundService) proxy.getProxy();
        var docs = new WoPickDocService(db) {
            @Override public boolean tableReady() { return true; }
            @Override public PickDoc findByOutNo(String no) {
                return "LEGACY".equals(no) ? new PickDoc(19,"GD",1,"P","P",no,null,"组装","已完成",
                        1,1,0,"b",null,"b",null,null,null,1,null,null,null,"提交") : null;
            }
            @Override public void clearPickedQty(long id,String user) { check(id==9 || id==19,"清错请领单"); }
        };
        check(rounds.withdrawals("a",null).isEmpty(),"草稿不应退回");
        db.update("INSERT INTO dbo.wo_pick_return VALUES('LL1','N')");
        rejected(()->rounds.requireNoReturnForDelete("LL1"), "已经退过料");
        db.update("UPDATE dbo.wo_pick_return SET asp_cancel='Y'");
        rounds.requireNoReturnForDelete("LL1");
        // 第二轮的替代料数量独立覆盖全部需求，删第一轮后保留完成状态，仍须替换原领料单号。
        rejected(()->rounds.deleteDraft("LL1",()->{
            db.update("UPDATE dbo.wo_pick_line SET 需求数量=60");
            db.update("INSERT INTO dbo.wo_pick_line VALUES(9,'P**tb',0,'N',100),(9,'X',0,'Y',50)");
            check(!rounds.onVoid("LL1",docs,"store"),"已发足的申请不应重开");
            check(rounds.withdrawals("a",null).isEmpty(),"仍发足时不提醒重发");
            check("已完成".equals(db.queryForObject("SELECT 状态 FROM dbo.wo_pick_doc",String.class))
                    && "LL2".equals(db.queryForObject("SELECT 领料单号 FROM dbo.wo_pick_doc",String.class)),
                    "保留完成并替换已作废的单号");
            throw new IllegalStateException("恢复超发样本");
        }), "恢复超发样本");
        rejected(()->rounds.deleteDraft("LL1",()->{
            db.update("UPDATE dbo.wo_pick_line SET 需求数量=50");
            db.update("INSERT INTO dbo.wo_pick_line VALUES(9,'X',0,'N',5)");
            check(rounds.onVoid("LL1",docs,"store"),"A 超发不能抵 X 的缺口");
            throw new IllegalStateException("恢复多物料样本");
        }), "恢复多物料样本");
        rejected(()->rounds.deleteDraft("LL1",()->{
            db.update("UPDATE dbo.yj_doc_status SET canceled='Y'");
            rounds.onVoid("LL1",docs,"store");
            throw new IllegalStateException("模拟失败");
        }), "模拟失败");
        check("N".equals(db.queryForObject("SELECT canceled FROM dbo.yj_doc_status",String.class))
                && db.queryForObject("SELECT 已提交数量 FROM dbo.wo_pick_line",Integer.class)==100,"应整笔回滚");
        rounds.deleteDraft("LL1",()->{
            db.update("UPDATE dbo.yj_doc_status SET canceled='Y'");
            check(rounds.onVoid("LL1",docs,"store"),"应重开");
            return Map.of();
        });
        rejected(()->rounds.lockDraft("LL1"), "已作废");
        check(!rounds.onVoid("LL1",docs,"store"),"重复删除");
        check(db.queryForObject("SELECT 已提交数量 FROM dbo.wo_pick_line",Integer.class)==60
                && "LL2".equals(db.queryForObject("SELECT 领料单号 FROM dbo.wo_pick_doc",String.class)),"其他轮次应保留");
        check(rounds.withdrawals("a",null).size()==1 && rounds.withdrawals("a",9L).size()==1,"先提交后删除的老轮次应通知");
        check(rounds.withdrawals("b",9L).isEmpty() && rounds.withdrawals("a",8L).isEmpty()
                && rounds.withdrawals(" ",null).isEmpty(),"不能越权");
        db.update("UPDATE dbo.plang SET ja='Y', rk_sl=100");
        check(rounds.withdrawals("a",null).isEmpty(),"工单已结案");
        db.update("UPDATE dbo.plang SET ja='N', rk_sl=0");
        db.update("UPDATE dbo.wo_pick_doc SET 状态='已完成',完成方式='结单',提交时间=DATEADD(day,1,CURRENT_TIMESTAMP)");
        check(rounds.withdrawals("a",null).isEmpty(),"事后结单不应提醒");
        db.update("UPDATE dbo.wo_pick_doc SET 提交时间=DATEADD(day,-1,CURRENT_TIMESTAMP)");
        check(!rounds.onVoid("LL2",docs,"store") && rounds.withdrawals("b",9L).size()==1,"应保留手工结单");
        db.update("UPDATE dbo.wo_pick_doc SET 状态='未完成',完成方式=NULL,提交时间=NULL");
        db.update("UPDATE dbo.wo_pick_round SET asp_time2=DATEADD(day,-8,CURRENT_TIMESTAMP) WHERE id=11");
        check(rounds.withdrawals("b",null).isEmpty(),"超过七天");
        check(rounds.withdrawals("a",null).size()==1,"重新发料前应提醒");
        db.update("INSERT INTO dbo.wo_pick_round VALUES(12,9,'LL3',3,'c',DATEADD(day,1,CURRENT_TIMESTAMP),NULL,NULL,'N')");
        check(rounds.withdrawals("a",null).isEmpty(),"删除后已重提");
        db.update("INSERT INTO dbo.wo_pick_doc VALUES(19,'GD',1,'LEGACY','已完成','提交','b',CURRENT_TIMESTAMP,'组装',2,NULL,NULL,'N')");
        db.update("INSERT INTO dbo.wo_pick_line VALUES(19,'A',60,'N',60)");
        check(rounds.onVoid("LEGACY",docs,"store"),"旧单无轮次时仍应重开");
        check("未完成".equals(db.queryForObject("SELECT 状态 FROM dbo.wo_pick_doc WHERE id=19",String.class))
                && db.queryForObject("SELECT 领料单号 FROM dbo.wo_pick_doc WHERE id=19",String.class)==null,"旧单作废释放预留号");
        System.out.println("PASS " + checks);
    }
}
