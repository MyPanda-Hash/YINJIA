package com.yinjia.mes.service;

import java.sql.SQLException;
import java.time.LocalDate;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** 与 MoldInspectionRollbackTest 一起编译。仅使用本机测试库，两个独立连接，不新增或修改业务记录。 */
public class PatrolAndClosureLockTest {
    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        var config = new MoldInspectionRollbackTest();
        var source = config.dataSource();
        var db = config.jdbc(source);
        if (!"HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)))
            throw new AssertionError("仅允许测试库");
        var tx = new TransactionTemplate(config.txManager(source));
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        LocalDate day = LocalDate.now().plusYears(3);
        verify(db, tx, "同日首次建单的空日期范围", () -> {
            if (!PatrolDay.lockDay(db, day).isEmpty()) throw new AssertionError("测试日期已有巡线单");
        });
        var row = db.queryForMap("""
                SELECT TOP 1 id,pl_no FROM dbo.plang
                WHERE ISNULL(asp_cancel,'N')<>'Y' AND pl_no IS NOT NULL ORDER BY id DESC
                """);
        long id = ((Number)row.get("id")).longValue();
        verify(db, tx, "同一工单行的过期撤销", () -> {
            try {
                // 缺少原确认 ID 必须在取得工单行锁之后、任何写操作之前拒绝。
                WorkOrderForceClose.change(db,id,row.get("pl_no").toString(),"测试",true,"lock-test",null);
                throw new AssertionError("允许缺失记录编号");
            } catch (IllegalStateException ex) {
                if (!ex.getMessage().contains("强制结案记录已变化")) throw ex;
            }
        });
    }

    private static void verify(JdbcTemplate db, TransactionTemplate tx, String scenario, Runnable lock) {
        tx.executeWithoutResult(first -> {
            first.setRollbackOnly();
            int session = db.queryForObject("SELECT @@SPID", Integer.class);
            lock.run();
            tx.executeWithoutResult(second -> {
                second.setRollbackOnly();
                if (session == db.queryForObject("SELECT @@SPID", Integer.class))
                    throw new AssertionError("需要第二个连接");
                db.execute("SET LOCK_TIMEOUT 750");
                try {
                    lock.run();
                    throw new AssertionError(scenario + " 未阻塞");
                } catch (DataAccessException ex) {
                    if (!(ex.getMostSpecificCause() instanceof SQLException cause) || cause.getErrorCode()!=1222)
                        throw ex;
                }
            });
        });
        tx.executeWithoutResult(after -> {
            after.setRollbackOnly();
            db.execute("SET LOCK_TIMEOUT 2000");
            lock.run();
        });
        System.out.println("PASS " + scenario + " 第二连接等待超时，首事务释放后恢复");
    }
}
