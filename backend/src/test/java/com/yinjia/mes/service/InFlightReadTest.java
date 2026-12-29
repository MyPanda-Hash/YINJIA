package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/** 直接运行 main。并发时合并，事务、其他账套、完成后的刷新都独立读。 */
public final class InFlightReadTest {
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    static void await(CountDownLatch latch) {
        try {
            check(latch.await(5, TimeUnit.SECONDS));
        } catch (InterruptedException e) {
            throw new AssertionError(e);
        }
    }

    static void startWaiter(FutureTask<?> task) throws InterruptedException {
        Thread waiter = Thread.ofPlatform().start(task);
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
        while (waiter.getState() != Thread.State.WAITING) {
            check(waiter.isAlive() && System.nanoTime() < deadline);
            Thread.sleep(1);
        }
    }

    private static void exercise(boolean fail) throws Exception {
        var read = new InFlightRead<String>();
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var problem = new IllegalStateException("query failed");
        Supplier<String> query = () -> {
            started.countDown();
            await(release);
            if (fail) throw problem;
            return "first";
        };
        FutureTask<String> first = new FutureTask<>(() -> read.load(query));
        FutureTask<String> second = new FutureTask<>(() -> read.load(() -> "duplicate"));
        Thread.ofPlatform().start(first);
        try {
            await(started);
            startWaiter(second);
            DataSourceRouter.use(DataSourceRouter.TEST);
            check("test".equals(read.load(() -> "test")));
            DataSourceRouter.clear();
            TransactionSynchronizationManager.setActualTransactionActive(true);
            check("tx".equals(read.load(() -> "tx")));
        } finally {
            TransactionSynchronizationManager.clear();
            DataSourceRouter.clear();
            release.countDown();
        }
        for (var task : java.util.List.of(first, second)) {
            try {
                check("first".equals(task.get(5, TimeUnit.SECONDS)) && !fail);
            } catch (java.util.concurrent.ExecutionException e) {
                check(fail && e.getCause() == problem);
            }
        }
        check("refresh".equals(read.load(() -> "refresh")));
    }

    public static void main(String[] args) throws Exception {
        exercise(false);
        exercise(true);
        System.out.println("InFlightReadTest PASS");
    }
}
