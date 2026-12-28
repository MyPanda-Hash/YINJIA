package com.yinjia.mes.service;

import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Proxy;
import java.util.Map;
import java.util.Set;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

public final class MobileMoldQualityTest {
    public static void main(String[] args) {
        if (!FirstInspectionService.reuseToday(null, "SJ1")
                || FirstInspectionService.reuseToday("", "")
                || FirstInspectionService.reuseToday("SJ1", "SJ1")
                || FirstInspectionService.reuseToday("SJ2", "SJ2")) throw new AssertionError();
        for (String stale : new String[]{"", "SJ1"}) {
            try {
                FirstInspectionService.reuseToday(stale, "SJ2");
                throw new AssertionError("过期重复请求不能另建");
            } catch (IllegalStateException expected) {
                if (!expected.getMessage().contains("刷新")) throw expected;
            }
        }
        var request = (HttpServletRequest) Proxy.newProxyInstance(MobileMoldQualityTest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class}, (proxy, method, values) -> switch (method.getName()) {
                    case "getHeader" -> "MOBILE_LINE_PATROL";
                    case "getServletPath" -> "/api/px/callButton";
                    default -> null;
                });
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        try {
            verify("add", "modify", "提交审批", true);
            verify("modify", "add", "提交审批", true);
            verify("add", "audit", "提交审批", false);
            verify("audit", "modify", "提交审批", false);
            verify("add", "modify", "保存", false);
            verify("add", "audit", "审核", false);
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
        System.out.println("MobileMoldQuality PASS");
    }

    private static void verify(String mobile, String desktop, String button, boolean allowed) {
        var permissions = new PanelPermissionService(null, null) {
            @Override boolean isAdmin(String user) { return false; }
            @Override public Map<String, Set<String>> permsOf(String user) {
                return Map.of("MOBILE_LINE_PATROL", Set.of("view", "query", mobile),
                        "QC_LINE_PATROL", Set.of("view", "query", desktop));
            }
        };
        try {
            permissions.requireButton("QC_LINE_PATROL", button);
            if (!allowed) throw new AssertionError(button);
        } catch (AccessDeniedException denied) {
            if (allowed) throw denied;
        }
    }
}
