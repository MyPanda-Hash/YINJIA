package com.yinjia.mes.config;

import ch.qos.logback.classic.PatternLayout;
import ch.qos.logback.classic.spi.ILoggingEvent;

import java.util.regex.Pattern;

/** 对已有日志文本和异常堆栈做最后一道脱敏。业务代码仍需避免输出原始请求和凭据。 */
public final class SafeLogLayout extends PatternLayout {
    private static final Pattern SECRET = Pattern.compile(
            "(?i)((?:\\b(?:password(?:_hash)?|passwd|pwd|(?:app|client)?[_-]?secret|"
            + "(?:access|refresh|app|id)?[_-]?token|access[_-]?key(?:id|secret)?|api[_-]?key|"
            + "authorization|x-dc-key|cookie|set-cookie)\\b|密码|口令)[\"']?\\s*[:：=]\\s*"
            + "|\\bBearer\\s+|Using generated security password:\\s*)"
            + "(?:\"(?:[^\"\\\\]++|\\\\.)*+\"|'[^']*+'|[^,;\\r\\n&}]+)");
    private static final Pattern JWT = Pattern.compile("\\beyJ[\\w-]+\\.[\\w-]+\\.[\\w-]+");

    @Override
    public String doLayout(ILoggingEvent event) {
        String line = super.doLayout(event);
        return JWT.matcher(SECRET.matcher(line).replaceAll("$1***")).replaceAll("***");
    }
}
