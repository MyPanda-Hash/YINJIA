package com.yinjia.mes.config;

import org.slf4j.Logger;

import java.sql.SQLException;

/** 异常原文可能包含整段 SQL、第三方响应或用户输入。只保留类型、数据库错误码和调用位置。 */
public final class DiagnosticLog {
    private DiagnosticLog() {}

    public static void failure(Logger logger, String operation, Throwable error) {
        logger.error("{} {}", operation, trace(error));
    }

    public static String trace(Throwable error) {
        StringBuilder out = new StringBuilder();
        for (int depth = 0; error != null && depth < 6; depth++, error = error.getCause()) {
            if (depth > 0) out.append(" causedBy=");
            out.append(error.getClass().getName());
            if (error instanceof SQLException sql) {
                out.append(" sqlCode=").append(sql.getErrorCode()).append(" state=").append(sql.getSQLState());
            }
            int count = 0;
            for (StackTraceElement frame : error.getStackTrace()) {
                if (count >= 3 && !frame.getClassName().startsWith("com.yinjia.mes.")) continue;
                out.append(" at ").append(frame);
                if (++count >= 12) break;
            }
        }
        return out.toString();
    }
}
