package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.lang.reflect.InvocationTargetException;
import java.sql.Timestamp;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/** 只测试保存送审和独立提交共用的留痕与落款，不连接数据库。编译后直接运行 main。 */
public class SpecSubmissionTest {
    private static final String PANEL = "RD_SPEC_DOC";
    private static final String NO = "SD-test";
    private static class MemoryDb extends JdbcTemplate {
        int trailRows = 1, signRows = 1, stamps;
        String actor, signature;
        Timestamp submitted;

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.startsWith("INSERT INTO yj_form_approval") && sql.contains("OUTPUT INSERTED.create_time")
                            && sql.contains("SYSDATETIME()"), "制订日期必须来自本次提交留痕");
            check(PANEL.equals(args[0]) && NO.equals(args[1]) && "SUBMIT".equals(args[2])
                    && "PENDING".equals(args[3]), "只有规格书提交才取签名时间");
            actor = (String) args[5];
            return trailRows == 0 ? null : type.cast(submitted);
        }

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            check(sql.contains("FROM yj_user") && actor.equals(args[0]), "必须按留痕账号查姓名");
            return List.of(type.cast("测试员-" + actor));
        }

        @Override public int update(String sql, Object... args) {
            if (sql.startsWith("INSERT INTO yj_form_approval")) {
                check(!sql.contains("OUTPUT") && sql.contains("SYSDATETIME()"), "其他留痕沿用原来的插入方式");
                return trailRows;
            }
            if (sql.startsWith("UPDATE rd_spec_doc_head SET [测试审核列] = ?")) {
                check(sql.contains("[测试批准列] = NULL") && !sql.contains("[测试制订列]"), "审核不能沿用旧批准");
                check(args[0].toString().startsWith("测试员-second/"), "审核必须带签名");
                return 1;
            }
            check(sql.contains("UPDATE rd_spec_doc_head SET [测试制订列]") && sql.contains("asp_cancel"),
                    "应按元数据更新有效规格书的制订列");
            check(sql.contains("[测试审核列] = NULL") && sql.contains("[测试批准列] = NULL"), "送审时同时清空两格");
            check(NO.equals(args[2]) && actor.equals(args[1]), "单号、操作人应与本次送审一致");
            if (signRows < 0) throw new IllegalStateException("模拟写入失败");
            signature = (String) args[0];
            stamps++;
            return signRows;
        }
    }

    private static ButtonService service(MemoryDb db) throws Exception {
        var registry = new PanelRegistry(db) {
            @Override public PanelDef panel(String code) {
                check(PANEL.equals(code), "不应查询其他面板的签名列");
                var fields = List.of("制订", "审核", "批准").stream().map(name ->
                        new FieldDef("测试" + name + "列", name + "日期", null, "文本", null, null, null, null, null,
                                "header", 1, false, false, false, null, null, true, null, null)).toList();
                return new PanelDef(code, "规格书", null, null, "doc", null, "rd_spec_doc_head", "单据编号",
                        null, null, null, null, null, null, null, null, fields);
            }
        };
        var deps = Map.of(JdbcTemplate.class, db, PanelRegistry.class, registry);
        var ctor = ButtonService.class.getConstructors()[0];
        return (ButtonService) ctor.newInstance(Arrays.stream(ctor.getParameterTypes()).map(deps::get).toArray());
    }

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    public static void main(String[] args) throws Exception {
        var db = new MemoryDb();
        var buttons = service(db);
        var record = ButtonService.class.getDeclaredMethod("recordApproval",
                String.class, String.class, String.class, String.class, String.class);
        record.setAccessible(true);
        try {
            // 故意使用和 JVM 当天不同的模拟数据库时间，覆盖跨年零点前后。
            for (int i = 0; i < 2; i++) {
                String actor = i == 0 ? "first" : "second";
                SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor, null));
                db.submitted = Timestamp.valueOf(i == 0 ? "2024-12-31 23:59:59.999" : "2025-01-01 00:00:00.000");
                record.invoke(buttons, PANEL, NO, "SUBMIT", "PENDING", i == 0 ? "" : "重提");
                check(db.stamps == i + 1 && actor.equals(db.actor), "每次送审只签一次，以当次提交人为准");
                String expected = "测试员-" + actor + "/" + (i == 0 ? "2024.12.31" : "2025.1.1");
                check(expected.equals(db.signature), "签名应为提交人姓名和留痕日期");
            }
            record.invoke(buttons, PANEL, NO, "APPROVE", "APPROVED", "");
            var sign = ButtonService.class.getDeclaredMethod("writeSpecSignCell",
                    String.class, String.class, String.class, String.class);
            sign.setAccessible(true);
            sign.invoke(buttons, PANEL, NO, "审核日期", "second");
            record.invoke(buttons, PANEL, NO, "REJECT", "REJECTED", "");
            record.invoke(buttons, "RD_APPROVAL", "AP-test", "SUBMIT", "PENDING", "");
            check(db.stamps == 2, "审核、驳回和其他文书不能重签制订");
            for (int[] rows : List.of(new int[]{0, 1}, new int[]{1, 0}, new int[]{1, 2}, new int[]{1, -1})) {
                db.trailRows = rows[0];
                db.signRows = rows[1];
                try {
                    record.invoke(buttons, PANEL, NO, "SUBMIT", "PENDING", "");
                    throw new AssertionError("留痕或落款未写入唯一一行时不能送审成功");
                } catch (InvocationTargetException failure) {
                    if (!(failure.getCause() instanceof IllegalStateException)) throw failure;
                }
            }
            SecurityContextHolder.clearContext();
            db.signRows = 1;
            try {
                record.invoke(buttons, PANEL, NO, "SUBMIT", "PENDING", "");
                throw new AssertionError("无提交账号不能以系统名义签名");
            } catch (InvocationTargetException failure) {
                if (!(failure.getCause() instanceof IllegalStateException)) throw failure;
            }
            System.out.println("PASS SpecSubmissionTest");
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
