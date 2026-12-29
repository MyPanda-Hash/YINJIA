package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** JDK 25 与 MoldInspectionRollbackTest.java 一同编译，传 --rollback-test-db 在本机测试账套执行。 */
public class XsinterMoldDocumentTest {
    private static final String PANEL = "RD_X_SINTER";
    private static final String NO = "XS-T-" + UUID.randomUUID().toString().substring(0, 12);

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("--rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            check(remaining(db) == 0, "随机单号未占用 " + NO);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)),
                            "写入事务仍在测试库");
                    exercise(db, ctx);
                });
            } finally {
                check(remaining(db) == 0, NO + " 回滚后单头、明细、状态、审批留痕各 0 行");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int remaining(JdbcTemplate db) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM dbo.rd_x_sinter_head WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM dbo.rd_x_sinter_detail WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='RD_X_SINTER' AND doc_no=?)
                     + (SELECT COUNT(*) FROM dbo.yj_form_approval WHERE panel_code='RD_X_SINTER' AND form_no=?)
                """, Integer.class, NO, NO, NO, NO);
    }

    private static void exercise(JdbcTemplate db, AnnotationConfigApplicationContext ctx) {
        var panel = ctx.getBean(PanelRegistry.class).panel(PANEL);
        var query = ctx.getBean(QueryService.class);
        var buttons = ctx.getBean(ButtonService.class);
        check(db.queryForObject("""
                SELECT COUNT(*) FROM dbo.rd_sinter_tolerance
                WHERE 车间=N'1/3' AND 型号=N'45*25' AND 停用=0
                  AND 模具尺寸=N'45' AND 中心杆尺寸=N'25' AND 炭棒外径=N'44.5' AND 炭棒内径=N'24.5'
                """, Integer.class) == 1, "1# 和 3# 共用 45*25 模具");
        db.update("INSERT dbo.rd_x_sinter_head(单据编号,产品编号) VALUES(?,?)", NO, NO);
        var expected = Map.of("生产车间", "3#", "炭棒外径", "44.5", "炭棒内径", "24.5",
                "模具出料口内径", "45", "中心杆外径", "25", "炭棒外径公差", "±0.5", "炭棒内径公差", "+0.4-0.2");
        var form = new HashMap<String,Object>(expected);
        form.put("编号", NO);
        form.put("单据编号", NO);
        form.put("产品编号", NO);
        buttons.callButton(PANEL, "保存", form, Map.of());
        var saved = query.loadOneDoc(panel, NO);
        expected.forEach((key, value) -> check(value.equals(saved.get(key)), "保存回读 " + key + "=" + value));
    }
}
