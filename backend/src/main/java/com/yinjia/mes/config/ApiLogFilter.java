package com.yinjia.mes.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** 在安全链外计时，包含认证被拒的请求。仅记录路由模板，不读取请求体、查询串或认证头。 */
@Component
@Order(SecurityProperties.DEFAULT_FILTER_ORDER - 1)
public class ApiLogFilter extends OncePerRequestFilter {
    private static final Logger access = LoggerFactory.getLogger("mes.access");
    private static final Logger log = LoggerFactory.getLogger(ApiLogFilter.class);
    private static final Pattern UNSAFE = Pattern.compile("[^\\p{L}\\p{N}._@:/-]");
    private final long slowMs;

    public ApiLogFilter(@Value("${YINJIA_LOG_SLOW_MS:2000}") long slowMs) {
        this.slowMs = Math.max(1, slowMs);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith(request.getContextPath() + "/api/");
    }

    /** JWT 解析或登录选择账套后调用。只在本过滤器建立的上下文内写入。 */
    public static void identity(String factory, String user) {
        if (MDC.get("requestId") == null) return;
        MDC.put("factory", DataSourceRouter.TEST.equals(factory) ? DataSourceRouter.TEST : DataSourceRouter.PROD);
        MDC.put("user", field(user));
    }

    static void result(int code) {
        if (MDC.get("requestId") != null) MDC.put("code", Integer.toString(code));
    }

    /** 面板引擎共用同一路由，仅补充面板和动作，避免记录表单和查询条件。 */
    public static void panel(String panel, String action) {
        if (MDC.get("requestId") != null) MDC.put("operation", field(panel) + "/" + field(action));
    }

    private static String field(String value) {
        if (value == null || value.isBlank()) return "-";
        return UNSAFE.matcher(value.substring(0, Math.min(80, value.length()))).replaceAll("_");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        Map<String, String> previous = MDC.getCopyOfContextMap();
        long start = System.nanoTime();
        boolean escaped = false;
        try {
            String id = UUID.randomUUID().toString();
            MDC.put("requestId", id);
            MDC.put("factory", DataSourceRouter.current());
            MDC.put("user", "-");
            MDC.remove("code");
            MDC.remove("operation");
            res.setHeader("X-Request-Id", id);
            try {
                chain.doFilter(req, res);
            } catch (IOException | ServletException | RuntimeException e) {
                escaped = true;
                DiagnosticLog.failure(log, "请求未被 MVC 处理", e);
                throw e;
            } finally {
                long ms = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
                int status = escaped && !res.isCommitted() ? 500 : res.getStatus();
                String code = MDC.get("code") == null ? "-" : MDC.get("code");
                Object route = req.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
                String path = route == null ? "/api/<unmapped>" : route.toString();
                String method = field(req.getMethod());
                access.info("{} {} {}ms status={} code={} peer={} escaped={}", method, path, ms,
                        status, code, field(req.getRemoteAddr()), escaped);
                if (ms >= slowMs) {
                    log.warn("[慢请求] {} {} {}ms status={} code={}", method, path, ms, status, code);
                }
            }
        } finally {
            if (previous == null) MDC.clear();
            else MDC.setContextMap(previous);
        }
    }
}
