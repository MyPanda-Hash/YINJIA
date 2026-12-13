import com.yinjia.mes.service.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

// 模拟 HTTP 请求进入 saveScan，必须是事务中的首条 SQL。不要先在该事务内做数据库检查。
class MixLockCheck {
    public static void main(String[] args) {
        var ds=new DriverManagerDataSource(
            "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true",
            "yinjia",Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS")));
        var jdbc=new JdbcTemplate(ds);
        var mix=new MixScanService(jdbc,new MixBomService(jdbc));
        if (!"HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()",String.class))) throw new AssertionError();
        var tx=new TransactionTemplate(new DataSourceTransactionManager(ds));
        tx.executeWithoutResult(s->{
            s.setRollbackOnly();
            try {
                mix.saveScan(Map.of("工单号","MIX-LOCK-TEST-NONEXISTENT","工单行号",1,"物料编号","CHECK"),"mixLockCheck");
                throw new AssertionError("虚拟工单不应存在");
            } catch(IllegalArgumentException ex) {
                if (!ex.getMessage().contains("没有找到工单")) throw ex;
            }
            System.out.println("PASS first statement transaction lock");
        });
    }
}
