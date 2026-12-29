package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/** 只缓存全厂共用的汇总，不保存个人任务、审核流水、权限或完整响应。 */
final class DashboardChartCache {
    record Snapshot(Map<String, Object> charts, Map<String, Object> kpis) {}
    private record Key(String factory, DashboardStatsService.Range range) {}
    private static final long TTL = Duration.ofSeconds(10).toNanos();
    private final LinkedHashMap<Key, Slot> slots = new LinkedHashMap<>(16, 0.75f, true);
    private final LongSupplier clock;

    private static final class Slot {
        Snapshot value;
        long loaded;
        boolean degraded;
    }

    private static final ScopedValue<Slot> CURRENT = ScopedValue.newInstance();

    DashboardChartCache() {
        this(System::nanoTime);
    }

    DashboardChartCache(LongSupplier clock) {
        this.clock = clock;
    }

    // 保留旧版单图失败时降级的约定，不能把错误导致的空图或零数留给后续请求。
    static void failed() {
        if (CURRENT.isBound()) CURRENT.get().degraded = true;
    }

    Snapshot load(DashboardStatsService.Range range, Supplier<Snapshot> read) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) return read.get();
        Slot slot;
        // 只在选择槽位时持有全局锁，跨账套或跨区间的查询不互相阻塞。
        synchronized (slots) {
            slot = slots.computeIfAbsent(new Key(DataSourceRouter.current(), range), k -> new Slot());
            if (slots.size() > 16) slots.pollFirstEntry();
        }
        synchronized (slot) {
            if (slot.value != null && clock.getAsLong() - slot.loaded < TTL) return slot.value;
            slot.degraded = false;
            var result = ScopedValue.where(CURRENT, slot).call(read::get);
            if (!slot.degraded) {
                slot.value = result;
                slot.loaded = clock.getAsLong();
            }
            return result;
        }
    }
}
