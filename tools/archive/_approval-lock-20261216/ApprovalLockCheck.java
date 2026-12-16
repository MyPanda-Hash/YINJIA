import com.yinjia.mes.service.ButtonService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.ReflectionUtils;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;

/** 仅用于本机一次性 SQL Server 容器。JDK 25，参数为映射端口，类路径为后端类和运行依赖。 */
class ApprovalLockCheck {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final ButtonService service;
    private final Method lock;

    public static void main(String[] args) throws Exception {
        int port = args.length == 1 ? Integer.parseInt(args[0]) : -1;
        if (port <= 1023 || port > 65535 || port == 1433)
            throw new IllegalArgumentException("请指定临时 SQL Server 的非默认映射端口");
        var ds = new DriverManagerDataSource("jdbc:sqlserver://127.0.0.1:" + port
                + ";databaseName=tempdb;encrypt=true;trustServerCertificate=true;loginTimeout=5;socketTimeout=25000",
                "sa", Objects.requireNonNull(System.getenv("MSSQL_SA_PASSWORD"), "MSSQL_SA_PASSWORD"));
        var check = new ApprovalLockCheck(ds);
        // 这条查询在事务外，DriverManagerDataSource 为后面的每个事务创建独立连接。
        require("tempdb".equals(check.jdbc.queryForObject("SELECT DB_NAME()", String.class)), "数据库不符");
        require(check.jdbc.queryForObject(
                "SELECT COUNT(*) FROM sys.databases WHERE name IN ('HSDZ_MES','HSDZ_MES_TEST')", Integer.class) == 0,
                "禁止在 MES 实例运行");
        // 仅在一次性实例的 tempdb 创建元数据空表。若同名对象已经存在，创建直接失败，不接管该对象。
        check.jdbc.execute("CREATE TABLE dbo.yj_panel (panel_code nvarchar(80) PRIMARY KEY)");
        try {
            check.firstStatementAndRollback();
            check.existingTransaction();
            check.noTransaction();
        } finally {
            check.jdbc.execute("DROP TABLE tempdb.dbo.yj_panel");
        }
    }

    ApprovalLockCheck(DriverManagerDataSource ds) throws ReflectiveOperationException {
        jdbc = new JdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        // 仅注入实际取锁需要的 JdbcTemplate，避免启动应用的定时任务。
        var ctor = ButtonService.class.getConstructors()[0];
        Object[] args = Arrays.stream(ctor.getParameterTypes()).map(t -> t == JdbcTemplate.class ? jdbc : null).toArray();
        service = (ButtonService) ctor.newInstance(args);
        lock = ButtonService.class.getDeclaredMethod("lockApprovalNumbers");
        ReflectionUtils.makeAccessible(lock);
    }

    void acquireAndVerify() {
        ReflectionUtils.invokeMethod(lock, service);
        require(jdbc.queryForObject("SELECT @@TRANCOUNT", Integer.class) == 1, "事务层数不等于 1");
        String mode = jdbc.queryForObject(
                "SELECT APPLOCK_MODE('public', N'YINJIA.RD_APPROVAL.Number', 'Transaction')", String.class);
        require("Exclusive".equals(mode), "事务未持有立项编号独占锁，mode=" + mode);
    }

    void firstStatementAndRollback() throws Exception {
        try (var worker = Executors.newSingleThreadExecutor()) {
            Future<?> second = tx.execute(status -> {
                // 关键回归条件：此处不能先查 @@TRANCOUNT、业务表或任何元数据。
                acquireAndVerify();
                System.out.println("PASS first SQL acquired exclusive transaction lock");
                var pending = worker.submit(() -> tx.executeWithoutResult(other -> acquireAndVerify()));
                // 看到真实的 WAIT 后再回滚，避免误把第二线程尚未启动当作排队。
                long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(8);
                while (jdbc.queryForObject("""
                        SELECT COUNT(*) FROM sys.dm_tran_locks a JOIN sys.dm_tran_locks b
                          ON a.resource_description=b.resource_description AND a.resource_database_id=b.resource_database_id
                        WHERE a.request_session_id=@@SPID AND a.resource_type='APPLICATION' AND a.request_status='GRANT'
                          AND b.request_session_id<>@@SPID AND b.resource_type='APPLICATION' AND b.request_status='WAIT'
                        """, Integer.class) == 0) {
                    if (pending.isDone()) throw new AssertionError("并发请求未等待持锁事务",
                            pending.state() == Future.State.FAILED ? pending.exceptionNow() : null);
                    require(System.nanoTime() < limit, "未观察到并发等待");
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(30));
                }
                status.setRollbackOnly();
                return pending;
            });
            second.get(10, TimeUnit.SECONDS);
            System.out.println("PASS concurrent request waited, then acquired after rollback");
        }
    }

    void existingTransaction() {
        tx.executeWithoutResult(status -> {
            jdbc.queryForObject("SELECT COUNT(*) FROM dbo.yj_panel", Integer.class);
            require(jdbc.queryForObject("SELECT @@TRANCOUNT", Integer.class) == 1, "未建立初始事务");
            acquireAndVerify();
            status.setRollbackOnly();
        });
        System.out.println("PASS existing transaction reused without nesting");
    }

    void noTransaction() {
        try {
            ReflectionUtils.invokeMethod(lock, service);
            throw new AssertionError("事务外取锁未被拒绝");
        } catch (IllegalStateException expected) {
            System.out.println("PASS missing transaction rejected");
        }
    }

    static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
