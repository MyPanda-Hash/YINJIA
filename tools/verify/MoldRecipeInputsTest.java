package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.MoldRecipeInputsController;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/**
 * JDK 25 与 MoldInspectionRollbackTest.java 一起编译，类路径包含 backend/target/classes 及运行时依赖。
 * 运行 com.yinjia.mes.service.MoldRecipeInputsTest --rollback-test-db，只使用本机测试库临时单。
 */
public class MoldRecipeInputsTest {
    private static final String KEY = "TM-" + UUID.randomUUID().toString().substring(0, 12);
    private static final String A = KEY + "A", B = KEY + "B";
    private static final String FIRST = """
            {"version":1, "form":{"cavities":"0","conversion_ratio":"1.200","length_tol_low":"-0.2",
             "length_tol_high":"","demold_low_factor":"0.10","demold_high_factor":"1"},
             "workshop":" 成型 ","model":"试验",
             "rows":[{"物料种类":"炭","物料编号":"001","物料名称":"材料","设计添加量":"0.00"}],
             "moisture":["","0","1","2","3","4","5","6","7","8"]}
            """;
    private static final String NEXT = FIRST.replace("试验", "复测");

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("--rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class,
                MoldRecipeInputsController.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            var api = ctx.getBean(MoldRecipeInputsController.class);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            check(remaining(db) == 0, "随机单号未占用");
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)),
                            "写入事务仍在测试库");
                    exercise(db, api);
                });
            } finally {
                check(remaining(db) == 0, "回滚后临时单头及状态残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static int remaining(JdbcTemplate db) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM dbo.rd_mold_proc_head WHERE 单据编号 IN (?,?))
                     + (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='RD_MOLD_PROC' AND doc_no IN (?,?))
                """, Integer.class, A, B, A, B);
    }

    private static Map<String, Object> request(String no, String content, String previous) {
        var body = new HashMap<String, Object>();
        body.put("docNo", no);
        body.put("content", content);
        body.put("previous", previous);
        return body;
    }

    private static void exercise(JdbcTemplate db, MoldRecipeInputsController api) {
        db.update("INSERT INTO dbo.rd_mold_proc_head(单据编号,产品编号) VALUES(?,?),(?,?)", A, KEY, B, KEY);
        check(api.read(A).getData().content() == null, "首次读取无参数");
        blocked(IllegalArgumentException.class, () -> api.save(Map.of("docNo", A, "content", FIRST)),
                "必须显式传 previous");
        blocked(IllegalArgumentException.class, () -> api.save(request(A, FIRST.replace(",\"8\"", ""), null)),
                "水分读数不足十个");
        blocked(IllegalArgumentException.class, () -> api.save(request(A, FIRST.replace("\"0.00\"", "0"), null)),
                "设计添加量必须是原始字符串");
        check(FIRST.equals(api.save(request(A, FIRST, null)).getData().content())
                && FIRST.equals(api.read(A).getData().content()), "保存回读保留空值、零、精度和空白");
        check(db.queryForObject("""
                SELECT COUNT(*) FROM dbo.rd_mold_proc_head WHERE 单据编号=? AND 产品编号=?
                  AND asp_user2='admin' AND asp_time2 IS NOT NULL
                """, Integer.class, A, KEY) == 1 && remaining(db) == 2, "留痕且不新建状态");
        check(api.read(B).getData().content() == null, "相同产品不同单据隔离");
        actor(KEY);
        try {
            blocked(AccessDeniedException.class, () -> api.read(A), "无面板权限不能读取本单参数");
            blocked(AccessDeniedException.class, () -> api.save(request(A, NEXT, FIRST)), "无面板权限不能改写本单参数");
        } finally {
            actor("admin");
        }
        blocked(IllegalStateException.class, () -> api.save(request(A, NEXT, null)), "过时空值被拒绝");
        blocked(IllegalStateException.class, () -> api.save(request(A, NEXT, FIRST.strip())),
                "上次内容须逐字匹配");
        db.update("INSERT INTO dbo.yj_doc_status(panel_code,doc_no,pending) VALUES('RD_MOLD_PROC',?,'Y')", A);
        blocked(IllegalStateException.class, () -> api.save(request(A, NEXT, FIRST)), "审批中不可修改");
        check(FIRST.equals(api.read(A).getData().content()), "拒绝保存后原值未变");
        db.update("UPDATE dbo.yj_doc_status SET pending='N',modify_state='Y' WHERE panel_code='RD_MOLD_PROC' AND doc_no=?", A);
        check(NEXT.equals(api.save(request(A, NEXT, FIRST)).getData().content()), "修改中可按原值更新");
        blocked(IllegalStateException.class, () -> api.save(request(A, FIRST, FIRST)), "拒绝覆盖已更新的版本");
        check(NEXT.equals(api.read(A).getData().content()), "冲突后保留最新版本");
        db.update("UPDATE dbo.yj_doc_status SET canceled='Y' WHERE panel_code='RD_MOLD_PROC' AND doc_no=?", A);
        db.update("UPDATE dbo.rd_mold_proc_head SET asp_cancel='Y' WHERE 单据编号=?", B);
        blocked(IllegalStateException.class, () -> api.read(A), "状态作废不可读");
        blocked(IllegalStateException.class, () -> api.save(request(A, FIRST, NEXT)), "状态作废不可写");
        blocked(IllegalStateException.class, () -> api.read(B), "单头作废不可读");
        blocked(IllegalStateException.class, () -> api.save(request(B, NEXT, null)), "单头作废不可写");
    }
}
