package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** 直接运行 main。附加 --local 参数时再用本机两个账套只读核对所有实际跨面板参照。 */
public final class PanelListScopeTest {
    private static int checks;

    private static void check(boolean ok, String message) {
        checks++;
        if (!ok) throw new AssertionError(message);
    }

    private static void denied(Runnable test) {
        try {
            test.run();
            throw new AssertionError("预期拒绝未授权访问");
        } catch (AccessDeniedException expected) {
            checks++;
        }
    }

    private static PanelRegistry.PanelDef panel(String code, String module, PanelRegistry.FieldDef... fields) {
        return new PanelRegistry.PanelDef(code, code, null, "", "doc", "lines", "head", "单据编号", "id",
                "单据编号", null, "单据日期", 20, null, module, null, List.of(fields));
    }

    private static PanelRegistry.FieldDef field(String label, String reference) {
        return new PanelRegistry.FieldDef(label, label, null, reference == null ? "文本" : "参照", null,
                reference, label, label, "单据状态=已归档", "header", 0, true, false, false, 90, null, true, null, null);
    }

    public static void main(String[] args) {
        var approval = panel("RD_APPROVAL", "研发管理", field("文档编号", null), field("项目名称", null),
                field("项目等级", null), field("项目责任人", null), field("说明", null));
        var plan = panel("RD_PLAN", "研发管理", field("文档编号", "RD_APPROVAL"), field("项目名称", null),
                field("项目定级", null), field("负责人", null));
        var other = panel("RD_SAMPLE_ND", "研发管理", field("样品", null));
        var record = panel("RD_FILTER_EFF", "研发管理", field("文档编号", "RD_APPROVAL"));
        var test = panel("RD_DOM_TEST", "研发管理", field("申请单类型", null));
        var mold = panel("RD_MOLD_PROC", "研发管理", field("产品编号", "RD_PROD_INFO"));
        var spec = panel("RD_SPEC_DOC", "研发管理", field("产品编号", "RD_PROD_INFO"));
        var product = panel("RD_PROD_INFO", "研发管理", field("产品编号", null));
        var registry = new PanelRegistry(null) {
            @Override public List<PanelDef> all() { return List.of(approval, plan, other, record, test, spec, product, mold); }
            @Override public PanelDef find(String code) {
                return all().stream().filter(p -> p.code().equals(code)).findFirst().orElse(null);
            }
            @Override public PanelDef panel(String code) { return find(code); }
        };
        var granted = new java.util.HashMap<String, Set<String>>();
        granted.put("RD_APPROVAL", Set.of("view_all"));
        granted.put("RD_SAMPLE_ND", Set.of("view"));
        var access = new PanelPermissionService(null, registry) {
            boolean admin;
            @Override public Map<String, Set<String>> permsOf(String user) { return granted; }
            @Override boolean isAdmin(String user) { return admin; }
        };
        var config = new PanelConfigService(registry, null, null, null, null, null);
        check(!PanelListScope.isCatalogLookup(registry, granted.keySet(), "OTHER_ARCHIVE", true),
                "同模块无关档案不因参照标记变成候选");
        check(PanelListScope.isCatalogLookup(registry, granted.keySet(), "SAMPLE_REG", false),
                "送样目录旧入口仍由原可读集合校验");
        denied(() -> access.requirePanelView("RD_APPROVAL"));
        denied(() -> access.requirePanelViewAny("RD_APPROVAL", "RD_PLAN"));
        denied(() -> access.requirePanelList("RD_APPROVAL", false, Map.of()));
        denied(() -> access.requirePanelList("RD_APPROVAL", true, Map.of()));
        access.requirePanelView("RD_SAMPLE_ND");
        granted.put("RD_PLAN", Set.of("view"));
        access.requirePanelRead("RD_APPROVAL");
        denied(() -> access.requirePanelView("RD_APPROVAL"));
        denied(() -> access.requirePanelList("RD_APPROVAL", false, Map.of()));
        var scope = access.requirePanelList("RD_APPROVAL", true, Map.of());
        var cond = scope.condition(Map.of("单据状态", "草稿", "_rdPreview", true));
        check(!cond.containsKey("单据状态") && !cond.containsKey("_rdPreview"), "参照条件和预览隔离");
        var capture = new JdbcTemplate() {
            String countSql;
            @Override public <T> T queryForObject(String sql, Class<T> type, Object... params) {
                if (sql.contains("COUNT(DISTINCT")) countSql = sql;
                return type.cast(0);
            }
        };
        var query = new QueryService(registry, capture, null, null);
        query.queryFormDataList("RD_APPROVAL", "", cond, 1, 1, null, true);
        check(capture.countSql.contains("s.archived='Y'") && capture.countSql.contains("s.modify_state"),
                "只列已归档的参照在实际计数 SQL 中排除草稿和修改申请");
        query.queryFormDataList("RD_APPROVAL", "", Map.of(), 1, 1, null, true);
        check(!capture.countSql.contains("s.archived='Y'"), "普通列表保留草稿");
        var raw = Map.<String, Object>of("list", List.of(Map.of("文档编号", "01", "项目名称", "A", "单据状态", "已归档",
                "项目责任人", "U", "项目等级", "1", "说明", "X", "审批版本", "v2", "detail", Map.of("items", List.of())),
                Map.of("文档编号", "02", "单据状态", "草稿")));
        var projectedRows = (List<?>) scope.project(raw, config).get("list");
        check(projectedRows.size() == 1, "取号后已撤档的单据不返回");
        var projected = (Map<?, ?>) projectedRows.getFirst();
        check(projected.keySet().equals(Set.of("文档编号", "项目名称", "项目等级", "项目责任人", "单据状态")), "只带回合法的同名与异名列");
        denied(() -> access.requirePanelList("RD_DOM_TEST", true, Map.of()));
        granted.put("RD_FILTER_EFF", Set.of("view"));
        check(access.requirePanelList("RD_DOM_TEST", true, Map.of()) != PanelListScope.DIRECT, "记录表允许按单号选测试申请");
        granted.put("RD_SPEC_DOC", Set.of("view"));
        denied(() -> access.requirePanelList("RD_PROD_INFO", true, Map.of("_devFilePanel", "RD_ASM_PROC")));
        var productScope = access.requirePanelList("RD_PROD_INFO", true, Map.of("_devFilePanel", "RD_SPEC_DOC"));
        var bom = Map.of("items", List.of(Map.of("物料编号", "A", "数量", 3, "成本", 10)));
        Map<String, Object> line = Map.of("产品编号", "P", "整体内径", "10", "detail", bom, "审批版本", "v1", "单据状态", "已归档");
        var data = productScope.project(Map.of("list", List.of(line)), config);
        var doc = (Map<?, ?>) ((List<?>) data.get("list")).get(0);
        check(doc.get("detail").equals(Map.of("items", List.of(Map.of("物料编号", "A", "数量", 3))))
                && doc.containsKey("整体内径") && !doc.containsKey("审批版本"), "规格书候选保留尺寸及 BOM 必需字段");
        granted.put("RD_MOLD_PROC", Set.of("view"));
        var moldScope = access.requirePanelList("RD_PROD_INFO", true, Map.of("_devFilePanel", "RD_MOLD_PROC"));
        var moldRows = moldScope.project(Map.of("list", List.of(line)), config);
        var candidate = (Map<?, ?>) ((List<?>) moldRows.get("list")).get(0);
        check(Map.of("items", List.of(Map.of("物料编号", "A"))).equals(candidate.get("detail")),
                "成型工艺参照只投影 BOM 物料编号");
        granted.put("RD_APPROVAL", Set.of("view"));
        check(access.requirePanelList("RD_APPROVAL", false, Map.of()).project(raw, config) == raw, "已授权维持原结果");
        granted.clear();
        access.admin = true;
        access.requirePanelView("RD_APPROVAL");
        check(access.requirePanelList("RD_APPROVAL", false, Map.of()) == PanelListScope.DIRECT, "保留超级管理员权限");
        if (List.of(args).contains("--local")) local();
        System.out.println("PanelListScopeTest PASS " + checks);
    }

    private static void local() {
        for (String ledger : List.of("HSDZ_MES", "HSDZ_MES_TEST")) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;loginTimeout=5;databaseName=" + ledger;
            try (var ds = new SingleConnectionDataSource(url, System.getenv("YINJIA_SQL_USER"),
                    System.getenv("YINJIA_SQL_PASS"), true)) {
                var jdbc = new JdbcTemplate(ds);
                var registry = new PanelRegistry(jdbc);
                var access = new PanelPermissionService(jdbc, registry);
                var config = new PanelConfigService(registry, null, null, null, null, null);
                var users = jdbc.queryForList("SELECT MIN(username) FROM yj_user WHERE ISNULL(enabled,1)=1"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(is_admin,'N')<>'Y' GROUP BY role_id", String.class);
                int references = 0;
                for (String user : users) {
                    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null));
                    Set<String> visible = access.visiblePanels(user);
                    for (String code : visible) {
                        var source = registry.find(code);
                        if (source == null) continue;
                        for (var f : source.fields()) {
                            if (!f.isRef() || f.refPanel() == null || visible.contains(f.refPanel())) continue;
                            var target = registry.find(f.refPanel());
                            if (target == null) continue;
                            var condition = DevTaskService.isDevFilePanel(code)
                                    ? Map.<String, Object>of("_devFilePanel", code) : Map.<String, Object>of();
                            var scope = access.requirePanelList(target.code(), true, condition);
                            if (target.isDoc()) {
                                denied(() -> access.requirePanelView(target.code()));
                                denied(() -> access.requirePanelList(target.code(), false, condition));
                                String key = config.refLabelOf(target.code(), f.refField());
                                var sample = new java.util.HashMap<String, Object>();
                                sample.put(key, "样例");
                                sample.put("单据状态", "已归档");
                                var result = scope.project(Map.of("list", List.of(sample)), config);
                                check(((List<?>) result.get("list")).equals(List.of(sample)), "保留引用值");
                            }
                            references++;
                        }
                    }
                }
                System.out.println(ledger + " roles=" + users.size() + " references=" + references);
            } finally {
                SecurityContextHolder.clearContext();
            }
        }
    }
}
