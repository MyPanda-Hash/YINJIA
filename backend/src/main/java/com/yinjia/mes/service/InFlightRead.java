package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * 仅合并同一账套内同时执行的无参只读查询。每种视图独立实例，入口须先校验权限，
 * 结果不能依赖当前用户。共享结果只读，需要修改时由调用方复制。禁止用于审批判断。
 */
final class InFlightRead<T> {
    private final ConcurrentHashMap<String, CompletableFuture<T>> active = new ConcurrentHashMap<>();

    T load(Supplier<T> read) {
        // 事务必须能读到本连接尚未提交的变更，也不能向其他线程暴露它们。
        if (TransactionSynchronizationManager.isActualTransactionActive()) return read.get();
        String ledger = DataSourceRouter.current();
        var mine = new CompletableFuture<T>();
        var existing = active.putIfAbsent(ledger, mine);
        if (existing != null) {
            try {
                return existing.join();
            } catch (CompletionException e) {
                if (e.getCause() instanceof RuntimeException cause) throw cause;
                if (e.getCause() instanceof Error cause) throw cause;
                throw e;
            }
        }
        T value;
        try {
            // 在请求线程查询，保留账套上下文。先移除再唤醒，后续刷新始终启动新查询。
            value = read.get();
        } catch (RuntimeException | Error e) {
            active.remove(ledger, mine);
            mine.completeExceptionally(e);
            throw e;
        }
        active.remove(ledger, mine);
        mine.complete(value);
        return value;
    }
}
