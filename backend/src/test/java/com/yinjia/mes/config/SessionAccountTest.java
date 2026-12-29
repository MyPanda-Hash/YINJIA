package com.yinjia.mes.config;

import com.yinjia.mes.controller.AuthController;
import com.yinjia.mes.service.AuthService;
import com.yinjia.mes.service.SupplierPortalService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 离线校验账号闸门。只使用内存里的 JDBC 替身，不初始化 Spring 或数据源。 */
public final class SessionAccountTest {
    private static final String ACTION = "/api/px/callButton";
    private static final class Accounts extends JdbcTemplate {
        List<Map<String, Object>> rows = List.of();
        boolean unavailable;
        int calls;
        @Override public List<Map<String, Object>> queryForList(String sql, Object... params) {
            calls++;
            require(sql.contains("yj_user") && sql.contains("enabled") && sql.contains("asp_cancel"), sql);
            if (sql.contains("yj_supplier_account")) {
                require(params.length == 2 && params[0].equals(params[1]), "供应商与内部账号需核对同一登录人");
            }
            if (unavailable) throw new IllegalStateException("offline test");
            return rows;
        }
    }
    private static Map<String, Object> row(int active, String supplier) {
        var row = new HashMap<String, Object>();
        row.put("active", active);
        row.put("supplier_code", supplier);
        return row;
    }
    private static void require(boolean ok, String reason) {
        if (!ok) throw new AssertionError(reason);
    }
    private final Accounts db = new Accounts();
    private final SupplierPortalGuardFilter guard = new SupplierPortalGuardFilter(new SupplierPortalService(db, null, null));

    private void verifyPermissions() {
        class Profile extends JdbcTemplate {
            int reads;
            boolean revoked;
            @Override public <T> List<T> query(String sql, RowMapper<T> mapper, Object... args) {
                if (sql.startsWith("SELECT panel_code, perms")) reads++; // 独立自审资格
                return List.of();
            }
            @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
                if (sql.contains("FROM yj_user")) {
                    return List.of(Map.of("active", 1, "username", "system", "is_admin", "N", "role_id", 2));
                }
                require(sql.contains("FROM yj_role_panel"), sql);
                reads++;
                return revoked ? List.of() : List.of(
                        Map.of("panel_code", "A", "perms", "view, field, warn,view_all"),
                        Map.of("panel_code", "B", "perms", "view_all, field2"),
                        Map.of("panel_code", "SUPPLIER_ACCOUNT", "perms", "supplier"));
            }
        }
        var profile = new Profile();
        var auth = new AuthController(profile, null, null, null, null, true);
        var user = auth.userinfo().getData();
        require(user.get("viewAllPanels").equals(List.of("A", "B")), "可见全部范围");
        require(user.get("visiblePanels").equals(List.of("A", "SUPPLIER_ACCOUNT")), "view_all 不授予 view");
        require(user.get("fieldPanels").equals(List.of("A")) && user.get("warnPanels").equals(List.of("A")), "按词授权");
        require(Boolean.TRUE.equals(user.get("canConfigSupplierAccount")), "供应商配置权");
        require("view,supplier".equals(((Map<?, ?>) user.get("pagePerms")).get("SUPPLIER_ACCOUNT")), "供应商入口");
        require(profile.reads == 2, "一次取权限矩阵，独立查自审");
        var perms = auth.perms().getData();
        for (var key : perms.keySet()) {
            require(java.util.Objects.equals(perms.get(key), user.get(key)), "两种刷新方式权限一致 " + key);
        }
        profile.revoked = true;
        var revoked = auth.perms().getData();
        require(revoked.get("viewAllPanels").equals(List.of()) && revoked.get("visiblePanels").equals(List.of()), "撤权立即有效");
        require(Boolean.FALSE.equals(revoked.get("canConfigSupplierAccount")), "供应商配置权撤回");
        var admin = new HashMap<String, Object>();
        admin.put("panelPerms", Map.of("*", "*"));
        AuthService.applyPanelVisibility(admin, true);
        require(admin.get("viewAllPanels").equals(List.of("*")), "管理员权限");
    }

    private void check(String path, int expectedQueries, int expectedCode) throws Exception {
        int start = db.calls;
        var request = (HttpServletRequest) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "getRequestURI" -> path;
                    case "getMethod" -> "POST";
                    default -> null;
                });
        var text = new StringWriter();
        int[] status = {200};
        var response = (HttpServletResponse) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[]{HttpServletResponse.class}, (proxy, method, args) -> {
                    if ("getWriter".equals(method.getName())) return new PrintWriter(text);
                    if ("setStatus".equals(method.getName())) status[0] = (Integer) args[0];
                    return null;
                });
        int[] passes = {0};
        guard.doFilterInternal(request, response, (req, res) -> passes[0]++);
        require(db.calls - start == expectedQueries, path + " 账号查询次数");
        require(passes[0] == (expectedCode == 200 ? 1 : 0), path + " 执行次数");
        require(status[0] == (expectedCode == 403 ? 200 : expectedCode), path + " HTTP 状态");
        if (expectedCode != 200) require(text.toString().contains("\"code\":" + expectedCode), path + " " + text);
    }

    private void run() throws Exception {
        var context = SecurityContextHolder.getContext();
        context.setAuthentication(new AnonymousAuthenticationToken("anonymous", "anonymousUser",
                List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))));
        check("/api/auth/login", 0, 200);
        check("/api/dc/ingest", 0, 200);
        check("/api/base/factory/list", 0, 200);
        check(ACTION, 0, 200); // 匿名的认证要求由 Spring Security 配置承担。
        context.setAuthentication(new UsernamePasswordAuthenticationToken("system", null, List.of()));
        verifyPermissions();
        for (String path : List.of("/api/auth/login", "/api/dc/ingest", "/api/dc/ingest/text",
                "/api/dc/heartbeat", "/api/base/factory/list", "/api/locale/list", "/api/locale/dict")) {
            check(path, 0, 200);
        }
        check(ACTION, 1, 401); // 用户被删除
        require(AuthService.internalAccount(db, "other", true) == null, "允许继续核对独立供应商账号");
        db.rows = List.of(row(1, null));
        check(ACTION, 1, 200);
        require(AuthService.internalAccount(db, "system", false) != null, "启用账号");
        db.rows = List.of(row(0, null));
        check(ACTION, 1, 401);
        for (boolean login : List.of(true, false)) {
            try {
                AuthService.internalAccount(db, "system", login);
                throw new AssertionError("停用后不可登录或恢复会话");
            } catch (IllegalStateException expected) { /* 拒绝 */ }
        }
        db.rows = List.of(row(1, null), row(1, "S"));
        check(ACTION, 1, 401);
        db.rows = List.of(row(0, "S"));
        check("/api/auth/userinfo", 1, 401);
        db.rows = List.of(row(1, " "));
        check(ACTION, 1, 401);
        db.rows = List.of(row(1, "S"));
        db.unavailable = true;
        check(ACTION, 1, 503);
        db.unavailable = false;
        check(ACTION, 1, 403); // 故障恢复后不能把供应商当内部账号放行。
        check("/api/auth/perms", 1, 200);
        check("/api/px/puPrint/print", 1, 200);
        System.out.println("SessionAccountTest PASS");
    }

    public static void main(String[] args) throws Exception {
        try {
            new SessionAccountTest().run();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
