package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 测试库直接走打印服务，事务回滚，不发起打印机任务。 */
public class DeliveryHeaderRollbackTest {
    private static final String FIRST = "广东省惠州市大亚湾西区龙海二路303号";
    private static final String SECOND = "广东省惠州市同安路6号华北工控科技园二期B栋8楼";
    private static final String COUNTS = """
        SELECT (SELECT COUNT(*) FROM bd_pu_print) heads, (SELECT COUNT(*) FROM bl_pu_print) details,
               (SELECT COUNT(*) FROM s_allno) num, (SELECT SUM(打印次数) FROM bd_pu_print) prints
        """;

    public static void main(String[] args) {
        if (!List.of(args).equals(List.of("--rollback-test-db"))) throw new IllegalArgumentException("--rollback-test-db");
        System.setProperty("kingdee.push.warmup", "false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        actor("admin");
        try (var ctx = new AnnotationConfigApplicationContext()) {
            ctx.register(MoldInspectionRollbackTest.class);
            ctx.registerBean(org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder.class);
            ctx.refresh();
            var db = ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "只允许本机测试库");
            var before = db.queryForMap(COUNTS);
            var tx = new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            var service = ctx.getBean(PuPrintService.class);
            try {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    exerciseDelivery(db, service);
                });
            } finally {
                check(before.equals(db.queryForMap(COUNTS)), "回滚后打印头、行、次数与号池无残留");
            }
        } finally {
            DataSourceRouter.clear();
            SecurityContextHolder.clearContext();
        }
    }

    private static void exerciseDelivery(JdbcTemplate db, PuPrintService service) {
        var rows = db.queryForList("""
            WITH candidates AS (
              SELECT h.[供应商编码] supplier,h.[单据编号] doc,MIN(l.id) lineId
              FROM bd_pu_order h JOIN bl_pu_order l ON h.[单据编号]=l.[单据编号]
              WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
                AND h.[供应商编码]<>'' AND l.[数量]>=20
                AND NOT EXISTS (SELECT 1 FROM bd_pu_print p WHERE p.[采购订单号]=h.[单据编号])
              GROUP BY h.[供应商编码],h.[单据编号])
            SELECT TOP 2 doc,lineId FROM candidates WHERE supplier=(
                SELECT TOP 1 supplier FROM candidates GROUP BY supplier HAVING COUNT(*)>=2 ORDER BY COUNT(*) DESC)
            ORDER BY doc DESC
            """);
        check(rows.size()==2, "有两张未打印的同供应商采购订单");
        String user = "admin", order = rows.getFirst().get("doc").toString();
        var groups = rows.stream().map(r -> Map.<String,Object>of("orderNo", r.get("doc"), "lines",
            List.of(Map.of("采购订单行id", r.get("lineId"), "打印数量", 1, "赠品数量", 1)))).toList();
        var lines = List.of(Map.<String,Object>of("采购订单行id", rows.getFirst().get("lineId"), "打印数量", 1));
        var h1 = Map.<String,Object>of("送货日期", "2027-01-15", "送货地址", FIRST);
        var h2 = Map.<String,Object>of("送货日期", "2027-01-16", "送货地址", SECOND);
        var single = service.print(order, "无金额", lines, user, h1);
        expectHeader(single, h1);
        var merge = service.printMerged(groups, user, h2);
        expectHeader(merge, h2);
        check(((Number) merge.get("赠品合计")).intValue()==2, "合单两行赠品一致");
        var numbers = (List<?>) merge.get("单据编号s");
        check(numbers.size()==2, "合单每个订单独立快照");
        for (var n : numbers) expectHeader(service.reprint(n.toString(), user), h2);
        expectHeader(service.reprint(single.get("单据编号").toString(), user), h1);
        var amount = service.print(order, "有金额", lines, user, h2);
        check(!amount.containsKey("送货地址"), "有金额订单不写入送货信息");
        var twin = service.twinPrint(amount.get("单据编号").toString(), user, h1);
        expectHeader(service.reprint(twin.get("单据编号").toString(), user), h1);
        blocked(IllegalArgumentException.class, () -> service.print(order, "无金额", lines, user,
            Map.of("送货地址", "不在名单", "送货日期", "2027-01-15")), "越界地址拒绝");
        blocked(IllegalArgumentException.class, () -> service.printMerged(groups, user,
            Map.of("送货地址", SECOND, "送货日期", "2027-02-29")), "无效日期拒绝");
    }

    private static void expectHeader(Map<String,Object> snapshot, Map<String,Object> expected) {
        check(expected.entrySet().stream().allMatch(e -> Objects.equals(e.getValue(), snapshot.get(e.getKey()))),
            "送货日期与地址一致");
    }
}
