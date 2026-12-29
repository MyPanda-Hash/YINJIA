package com.yinjia.mes.service;

import org.slf4j.LoggerFactory;

import java.util.StringJoiner;
import java.util.concurrent.TimeUnit;

/** 同一请求号下仅慢读输出各阶段墙钟耗时。只传常量阶段名，不采集账号、单号或报文。 */
public final class PortalReadTrace implements AutoCloseable {
    private static final long SLOW_MS = 1500;
    private final long start = System.nanoTime();
    private long previous = start;
    private final String operation;
    private final StringJoiner parts = new StringJoiner(" ");
    private String phase;

    public PortalReadTrace(String operation, String first) {
        this.operation = operation;
        phase = first;
    }

    public void next(String name) {
        long now = System.nanoTime();
        parts.add(phase + "=" + TimeUnit.NANOSECONDS.toMillis(now - previous));
        previous = now;
        phase = name;
    }

    @Override public void close() {
        long total = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
        if (total < SLOW_MS) return;
        next("done");
        LoggerFactory.getLogger(PortalReadTrace.class).warn("[门户慢读] {} totalMs={} stagesMs=[{}]",
                operation, total, parts);
    }
}
