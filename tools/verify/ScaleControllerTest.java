package com.yinjia.mes.service;

import com.yinjia.mes.controller.DcController;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.lang.reflect.Proxy;
import java.util.Map;
import java.util.Set;

/** 直接调用生产控制器。隔离网关、权限存储和设备表，既不启服务也不写库。 */
public final class ScaleControllerTest {
    private static final class Permission extends PanelPermissionService {
        boolean allow;
        Permission() { super(new JdbcTemplate(), null); }
        @Override public void requirePanelViewAny(String... codes) {
            if (!Set.of(codes).equals(Set.of(PagePanelRegistry.MIX_SCAN,
                    PagePanelRegistry.SEMI_PRINT, PagePanelRegistry.DC_MONITOR))) throw new AssertionError();
            if (!allow) throw new SecurityException();
        }
    }

    private static final class Gateway extends DcService {
        boolean allow;
        Gateway() { super(new JdbcTemplate()); }
        @Override public Map<String,Object> heartbeat(Map<String,Object> body, String key) {
            if (!allow) throw new IllegalArgumentException();
            if (!"DZ-001".equals(body.get("deviceCode"))) throw new AssertionError();
            return Map.of("status", "online");
        }
    }

    public static void main(String[] args) {
        Permission perm = new Permission();
        Gateway dc = new Gateway();
        var jdbc = new JdbcTemplate() {
            @Override public java.util.List<Map<String,Object>> queryForList(String sql, Object... args) {
                if (!perm.allow) throw new AssertionError("鉴权之前不能读设备");
                return java.util.List.of(Map.of("point_id", 1, "unit", "kg",
                        "last_seen_at", java.time.LocalDateTime.now().minusSeconds(1)));
            }
        };
        var scale = new ScaleReadingService(jdbc);
        var controller = new DcController(null, perm, dc, scale);
        try {
            controller.scale();
            throw new AssertionError("不能绕过查看权限");
        } catch (SecurityException expected) { }
        perm.allow = true;
        var result = controller.scale();
        if (!"no-store".equals(result.getHeaders().getCacheControl())
                || result.getBody().getCode() != 200
                || !"missing".equals(result.getBody().getData().get("status"))) throw new AssertionError();
        var req = (HttpServletRequest) Proxy.newProxyInstance(ScaleControllerTest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, params) -> null);
        Runnable zero = () -> controller.ingestText(null, null, "+000.00000.00kg",
                null, null, null, null, req);
        try {
            zero.run();
            throw new AssertionError("网关鉴权失败应拒绝零帧");
        } catch (IllegalArgumentException expected) { }
        if (scale.read().get("unloadedId") != null) throw new AssertionError("未授权零帧不应解锁");
        dc.allow = true;
        zero.run();
        if (!"zero".equals(controller.scale().getBody().getData().get("status"))) throw new AssertionError();
        System.out.println("[PASS] permission / no-store / response / authenticated zero");
    }
}
