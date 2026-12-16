package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.StdLibController;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.check;

/**
 * 从仓库根目录运行，需要 Node、JDK 25 和后端运行依赖。
 * 与 MoldInspectionRollbackTest.java 一起编译，传 --rollback-test-db，仅连本机测试账套。
 * 事务内调用真实动态字段服务、标准库控制器和前端模板读写逻辑，不保存业务单据。
 */
public final class SpikeWaterRollbackTest {
    private static final String PANEL = "RD_SPIKE_WATER";
    private static final String LIB = "lab.test_item";
    private static final ObjectMapper JSON = new ObjectMapper();

    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0])) return;
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        MoldInspectionRollbackTest.actor("admin");
        String item = "加标水回滚" + UUID.randomUUID();
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            var counts = """
                    SELECT (SELECT COUNT(*) FROM dbo.yj_std_lib WHERE lib_code=?) templates,
                           (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code=?) fields,
                           (SELECT COUNT(*) FROM dbo.yj_translation WHERE scope='field' AND ref_key LIKE N'加标水列%') translations,
                           (SELECT COUNT(*) FROM dbo.yj_ext_bind_log WHERE panel_code=?) bindings,
                           (SELECT COUNT(*) FROM dbo.rd_spike_water_head) heads,
                           (SELECT COUNT(*) FROM dbo.rd_spike_water_detail) lines
                    """;
            var before = db.queryForMap(counts, LIB, PANEL, PANEL);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exercise(db, ctx.getBean(PanelConfigService.class), new StdLibController(db), item);
                });
            } finally {
                check(before.equals(db.queryForMap(counts, LIB, PANEL, PANEL)), "模板、字段、翻译、绑定记录及业务头行六表计数还原");
                check(db.queryForObject("SELECT COUNT(*) FROM dbo.yj_std_lib WHERE lib_code=? AND item_code=?",
                        Integer.class, LIB, item) == 0, "本次测试模板残留 0");
            }
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
        }
    }

    private static void exercise(JdbcTemplate db, PanelConfigService config, StdLibController api, String item) {
        var added = layout(config, "add", "");
        String key = added.path("key").asText();
        check(key.startsWith("加标水列") && !key.contains("%"), "前端将 40% 转为合规字段名");
        var binding = config.addExtField(Map.of("panel", PANEL, "label", key, "place", "detail", "dataType", "文本", "width", 90));
        check(binding.get("colName").toString().matches("备用[0-9]+"), "新字段绑定可用备用列");
        var create = api.add(Map.of("lib", LIB, "item", item, "content", added.path("content").asText()));
        check(create.getCode() == 200, "标准库新增七列表格");
        var stored = api.list(LIB, item, "1").getData().getFirst();
        String content = stored.get("content").toString();
        check(layout(config, "read", content).path("key").asText().equals(key), "新增列保存后桌面及手机读回 40% 和原绑定");
        var edit = layout(config, "update", content);
        var update = api.update(Map.of("id", stored.get("id"), "content", edit.path("content").asText()));
        check(update.getCode() == 200, "标准库按 ID 修改原模板");
        var loaded = api.list(LIB, item, null).getData();
        check(loaded.size() == 1 && stored.get("id").equals(loaded.getFirst().get("id")), "模板修改未另存副本");
        var read = layout(config, "read", loaded.getFirst().get("content").toString());
        check("配置用水".equals(read.path("key").asText()), "已有列改显 40%，桌面及手机读回原始字段键");
        check(1 == db.queryForObject("""
                SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code=? AND label=? AND col_name=?
                """, Integer.class, PANEL, key, binding.get("colName")), "复用字段不重复绑定");
    }

    private static JsonNode layout(PanelConfigService config, String mode, String content) {
        var fields = JSON.valueToTree(config.getPanelConfig(PANEL)).path("detail").path("tabs").path(0).path("fields");
        var names = fields.valueStream().map(f -> f.path("dataName").asText()).filter(s -> !"项目归属".equals(s)).toList();
        try {
            var process = new ProcessBuilder("node", "tools/verify/spike-water-roundtrip.mjs")
                    .redirectError(ProcessBuilder.Redirect.INHERIT).start();
            try (var out = process.getOutputStream()) {
                JSON.writeValue(out, Map.of("fields", names, "mode", mode, "content", content));
            }
            var result = JSON.readTree(process.getInputStream());
            if (process.waitFor() != 0 || result == null) throw new AssertionError("前端校验失败 " + mode);
            return result;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(ex);
        } catch (IOException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
