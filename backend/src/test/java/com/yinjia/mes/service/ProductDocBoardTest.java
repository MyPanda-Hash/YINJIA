package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

/** 直接运行 main。35 产品只查一次 BOM、四次文件和一次附加信息，另加一次根查询。 */
public final class ProductDocBoardTest {
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    static class Db extends JdbcTemplate {
        int count;
        int size;

        @Override public List<Map<String,Object>> queryForList(String sql) {
            check(sql.contains("FROM rd_dev_task t"));
            count++;
            return IntStream.range(0, size).mapToObj(i -> Map.<String,Object>of("产品编号", "P" + i)).toList();
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            count++;
            check(args.length < 2100 && sql.chars().filter(c -> c == '?').count() == args.length);
            if (sql.contains("WITH rods AS")) {
                check(sql.contains("GROUP BY rod HAVING") && sql.contains("COUNT(DISTINCT product)"));
                check(!sql.contains("SELECT rod FROM rods") && sql.contains("OR rod IN"));
                return List.of();
            }
            if (sql.contains("WITH ranked AS")) {
                check(sql.contains("ISNULL(s.canceled") && sql.contains("r.lvl DESC, h.id DESC"));
                if (!args[args.length - 1].equals("RD_SPEC_DOC")) return List.of();
                return List.of(Map.of("idx", args[0], "docNo", "S1", "lvl", 3, "id", 42L));
            }
            check(sql.contains("info.editor"));
            return IntStream.range(0, args.length / 3).mapToObj(i -> Map.<String,Object>of(
                    "idx", i, "editor", " 张 ", "ownerName", "李", "approved", "签名")).toList();
        }
    }

    private static void concurrentBoard() throws Exception {
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var db = new Db() {
            @Override public List<Map<String,Object>> queryForList(String sql) {
                started.countDown();
                InFlightReadTest.await(release);
                return super.queryForList(sql);
            }
        };
        db.size = 35;
        var service = new DevTaskService(db, null);
        var a = new FutureTask<>(service::board);
        var b = new FutureTask<>(service::board);
        Thread.ofPlatform().start(a);
        try {
            InFlightReadTest.await(started);
            InFlightReadTest.startWaiter(b);
        } finally {
            release.countDown();
        }
        var first = a.get(5, TimeUnit.SECONDS).getFirst();
        var second = b.get(5, TimeUnit.SECONDS).getFirst();
        check(db.count == 7 && first.equals(second));
        first.put("是否受控", "是");
        check(!second.containsKey("是否受控") && first.get("cells") != second.get("cells")
                && first.get("docNos") != second.get("docNos"));
        db.size = 0;
        check(service.board().isEmpty() && db.count == 8);
    }

    public static void main(String[] args) throws Exception {
        concurrentBoard();
        var db = new Db();
        var service = new DevTaskService(db, null);
        check(service.board().isEmpty() && db.count == 1);
        for (int n : new int[]{1, 35, 601}) {
            db.size = n;
            db.count = 0;
            var rows = service.board();
            check(rows.size() == n && db.count == (n == 601 ? 17 : 7));
            var first = rows.getFirst();
            check(Map.of("RD_SPEC_DOC","S1").equals(first.get("docNos")));
            check("张".equals(first.get("填写人")) && "李".equals(first.get("产品负责人")));
            check("签名".equals(first.get("批准日期")) && Integer.valueOf(1).equals(first.get("doneCount")));
            if (n > 1) check(Map.of().equals(rows.get(1).get("docNos")));
        }
        check("姓名".equals(ProductDocBoard.filler(Map.of("editor"," ", "creator","a","creatorName","姓名"))));
        check("a".equals(ProductDocBoard.filler(Map.of("creator"," a "))));
        var done = new ProductDocBoard.Hit(3, 1, "A");
        check(ProductDocBoard.Hit.better(done, new ProductDocBoard.Hit(2, 11, "B")) == done);
        check(ProductDocBoard.Hit.better(new ProductDocBoard.Hit(3, 0, "B"), done) == done);
        System.out.println("ProductDocBoardTest PASS");
    }
}
