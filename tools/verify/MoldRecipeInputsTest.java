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
                    exerciseX(db, api, ctx.getBean(QueryService.class),
                            ctx.getBean(PanelRegistry.class).panel("RD_X_SINTER"));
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
                     + (SELECT COUNT(*) FROM dbo.rd_x_sinter_head WHERE 单据编号 IN (?,?))
                     + (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code IN ('RD_MOLD_PROC','RD_X_SINTER') AND doc_no IN (?,?))
                """, Integer.class, A, B, A, B, A, B);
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

    // 复用普通烧结的单号，验证状态与参数都由面板隔离。
    private static void exerciseX(JdbcTemplate db, MoldRecipeInputsController api,
                                  QueryService query, PanelRegistry.PanelDef panel) {
        String empty = "{\"code\":\"\",\"name\":\"\",\"design\":\"\"}";
        String first = """
                {"version":1,"form":{"rodOuter":"45.00","rodInner":"25","shipLength":"178",
                "dieOutlet":"45.5","rodDiameter":"26.5","granuleFactor":"0.65",
                "lengthFix":"0.5","densLow":"0.55","densHigh":"0.58"},
                "rows":[%s,{"code":"TF-01","name":"炭粉","design":"0.00"},%s]}
                """.formatted(empty + "," + empty, (empty + ",").repeat(6) + empty);
        String next = first.replace("炭粉", "复测");
        db.update("INSERT INTO dbo.rd_x_sinter_head(单据编号,产品编号,炭棒外径,炭棒内径) VALUES(?,?,N'45.00',N'25'),(?,?,NULL,NULL)", A, KEY, B, KEY);
        check(api.readX(A).getData().content() == null, "X烧结同号不读取普通烧结参数");
        blocked(IllegalArgumentException.class, () -> api.saveX(request(A, FIRST, null)), "拒绝普通烧结的参数结构");
        blocked(IllegalArgumentException.class, () -> api.saveX(request(A, first.replace(empty + ",", ""), null)), "X烧结料位缺失");
        check(first.equals(api.saveX(request(A, first, null)).getData().content())
                && first.equals(api.readX(A).getData().content()), "X烧结输入原文保存、读取一致");
        check(api.readX(B).getData().content() == null, "X烧结同产品不同单参数隔离");
        check(next.equals(api.saveX(request(B, next, null)).getData().content())
                && first.equals(api.readX(A).getData().content()), "X烧结新单保存不覆盖旧单");
        blocked(IllegalStateException.class, () -> api.saveX(request(A, next, null)), "X烧结拒绝旧版本覆盖");
        actor(KEY);
        try {
            blocked(AccessDeniedException.class, () -> api.readX(A), "X烧结无面板权限不可读");
            blocked(AccessDeniedException.class, () -> api.saveX(request(A, next, first)), "X烧结无面板权限不可写");
        } finally {
            actor("admin");
        }
        db.update("INSERT INTO dbo.yj_doc_status(panel_code,doc_no,pending) VALUES('RD_X_SINTER',?,'Y')", A);
        blocked(IllegalStateException.class, () -> api.saveX(request(A, next, first)), "X烧结审批中不可写");
        check(first.equals(api.readX(A).getData().content()), "X烧结拒绝保存后原参数未变");
        var pending = query.loadOneDoc(panel, A);
        check("".equals(pending.get("审核人")), "X烧结审批中不显示审核签名");
        check(Double.parseDouble(pending.get("炭棒外径").toString()) == 45 &&
                Double.parseDouble(pending.get("炭棒内径").toString()) == 25, "X烧结纸面内外径分列回读");
        db.update("UPDATE dbo.yj_doc_status SET pending='N', archived='Y', shr='admin', shsj=GETDATE() WHERE panel_code='RD_X_SINTER' AND doc_no=?", A);
        String name = db.queryForObject("SELECT real_name FROM dbo.yj_user WHERE username='admin'", String.class);
        check(name != null && name.equals(query.loadOneDoc(panel, A).get("审核人")), "X烧结归档后显示最终审核人姓名");
    }
}
