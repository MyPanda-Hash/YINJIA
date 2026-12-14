import com.yinjia.mes.config.*;
import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.UsageLogService;
import org.slf4j.LoggerFactory;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.sql.SQLException;
import java.util.UUID;
import java.util.zip.GZIPInputStream;

/** 用打包产物启动仅监听回环地址的临时测试接口，不扫描 MES 业务类、不连接数据库。 */
@Configuration
@EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
@Import({ApiLogFilter.class, ApiLogAdvice.class, GlobalExceptionHandler.class, SecurityConfig.class,
        JwtAuthFilter.class, JwtUtil.class, BackendLogAudit.Endpoints.class})
public class BackendLogAudit {
    private static final String CANARY = "never-print-this-391";
    private static final HttpClient CLIENT = HttpClient.newHttpClient();
    private static String base;

    @RestController
    public static class Endpoints {
        @GetMapping("/api/probe/{value}")
        ApiResult<String> broken() {
            ApiLogFilter.panel("DEMO", "审批通过");
            throw new RuntimeException(CANARY, new SQLException(CANARY, "42000", 207));
        }

        @GetMapping("/api/locked")
        ApiResult<String> locked() throws SQLException {
            throw new SQLException(CANARY, "42000", 1222);
        }

        @GetMapping("/api/denied")
        ApiResult<String> denied() {
            throw new AccessDeniedException(CANARY);
        }

        @PostMapping("/api/auth/login")
        ApiResult<String> rejected() {
            ApiLogFilter.identity("YJ_TEST", null);
            throw new IllegalStateException(CANARY);
        }

        @GetMapping("/api/locale/list")
        ApiResult<String> normal() throws InterruptedException {
            Thread.sleep(90);
            LoggerFactory.getLogger(Endpoints.class).info("脱敏验证 password={}, \"access_token\":\"{}\", Bearer {}",
                    CANARY, CANARY, CANARY);
            LoggerFactory.getLogger(Endpoints.class).info("脱敏验证 密码={}, \"口令\":\"{}\", 用户密码：{}, 系统口令={}",
                    CANARY, CANARY, CANARY, CANARY);
            new UsageLogService(new JdbcTemplate() {
                @Override public int update(String sql, Object... args) { throw new RuntimeException(CANARY); }
            }).recordLogin("demo", "demo", "127.0.0.1");
            return ApiResult.ok(CANARY);
        }
    }

    private static void check(boolean ok, String reason) {
        if (!ok) throw new AssertionError(reason);
    }

    private static String call(String path, String token, int status, int code) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create(base + path + "?q=" + CANARY))
                .header("X-Request-Id", CANARY);
        if (token != null) builder.header("Authorization", "Bearer " + token);
        if (path.endsWith("/login")) builder.POST(HttpRequest.BodyPublishers.ofString(CANARY));
        var res = CLIENT.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        check(res.statusCode() == status, "HTTP " + res.statusCode() + " expected " + status);
        if (code > 0) check(res.body().contains("\"code\":" + code), "业务码变化");
        return UUID.fromString(res.headers().firstValue("X-Request-Id").orElseThrow()).toString();
    }

    private static String row(String text, String id) {
        return text.lines().filter(l -> l.contains("rid=" + id)).findFirst().orElseThrow();
    }

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory(Path.of("."), "log-audit-").toAbsolutePath();
        System.setProperty("YINJIA_LOG_DIR", dir.toString());
        System.setProperty("YINJIA_LOG_FILE_SIZE", "16KB");
        try (var ctx = (ServletWebServerApplicationContext) SpringApplication.run(BackendLogAudit.class,
                "--server.address=127.0.0.1", "--server.port=0", "--server.tomcat.threads.max=1",
                "--server.tomcat.threads.min-spare=1", "--spring.config.name=log-audit-only",
                "--YINJIA_LOG_SLOW_MS=60", "--yinjia.jwt.secret=" + UUID.randomUUID())) {
            base = "http://127.0.0.1:" + ctx.getWebServer().getPort();
            String token = ctx.getBean(JwtUtil.class).generate("demo", "YJ_TEST");
            String error = call("/api/probe/" + CANARY, token, 500, 500);
            String lock = call("/api/locked", token, 503, 503);
            String forbidden = call("/api/denied", token, 200, 403);
            String anonymous = call("/api/denied", null, 403, 0);
            String login = call("/api/auth/login", null, 409, 409);
            String ok = call("/api/locale/list", null, 200, 200);
            CLIENT.send(HttpRequest.newBuilder(URI.create(base + "/favicon.ico")).build(),
                    HttpResponse.BodyHandlers.discarding());
            String access = Files.readString(dir.resolve("access.log"));
            String alerts = Files.readString(dir.resolve("alerts.log"));
            String backend = Files.readString(dir.resolve("backend.log"));
            for (String file : new String[]{access, alerts, backend}) {
                check(!file.contains(CANARY) && !file.contains(token), "敏感数据泄漏");
            }
            check(access.lines().count() == 6 && !backend.contains("mes.access"), "访问日志重复或混入静态资源");
            check(row(access, error).contains("factory=YJ_TEST user=demo")
                    && row(access, error).contains("op=DEMO/审批通过")
                    && row(access, error).contains("/api/probe/{value}"), "身份或路由错误");
            check(row(alerts, error).contains("sqlCode=207") && backend.contains(error), "异常链丢失");
            check(row(alerts, lock).contains("sqlCode=1222") && alerts.contains("[锁等待]"), "锁超时丢失");
            check(row(access, forbidden).contains("status=200 code=403"), "业务拒绝漏记");
            check(row(access, anonymous).contains("user=-") && row(access, anonymous).contains("status=403"), "安全链漏记");
            check(row(access, login).contains("factory=YJ_TEST user=-") && row(access, login).contains("status=409"), "登录失败漏记");
            check(row(access, ok).contains("factory=YJ user=- op=-") && row(access, ok).contains("code=200"), "线程上下文污染");
            check(alerts.lines().anyMatch(l -> l.contains(ok) && l.contains("[慢请求]")), "慢请求丢失");
            check(alerts.contains("使用记录写入失败") && !alerts.contains(" INFO "), "告警分流错误");
            var accessLogger = LoggerFactory.getLogger("mes.access");
            for (int i = 0; i < 30; i++) accessLogger.info("rotation {}", "x".repeat(700));
        }
        // Logback 在上下文关闭时等待异步压缩完成。
        org.slf4j.ILoggerFactory factory = LoggerFactory.getILoggerFactory();
        ((ch.qos.logback.classic.LoggerContext) factory).stop();
        try (var files = Files.list(dir)) {
            Path archive = files.filter(p -> p.getFileName().toString().matches("access[.].*[.]log[.]gz"))
                    .findFirst().orElseThrow();
            try (var gzip = new GZIPInputStream(Files.newInputStream(archive))) {
                check(new String(gzip.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
                        .contains("/api/locked"), "滚动压缩日志内容缺失");
            }
            System.out.println("[PASS] BackendLogAudit " + dir);
        }
    }
}
