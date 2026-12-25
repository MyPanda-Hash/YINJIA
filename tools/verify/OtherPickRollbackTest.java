import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.WoPickDraftGuard;
import com.yinjia.mes.service.OtherPickService;
import com.yinjia.mes.service.OtherPickService.*;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.*;

/** 与 WoPickRollbackTest 一起编译。只在本机测试账套的强制回滚事务中生成申请和待审出库单。 */
@SuppressWarnings("unchecked")
public class OtherPickRollbackTest extends WoPickRollbackTest {
    public static void main(String[] args) {
        var db = new JdbcTemplate(new WoPickRollbackTest().dataSource());
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅允许测试账套");
        var before = otherCounts(db);
        try {
            run(OtherPickRollbackTest::verify);
        } finally {
            var after = otherCounts(db);
            check(before.equals(after), "其他领料回滚有残留 " + before + " -> " + after);
            System.out.println("OTHER PICK ROLLBACK OK " + after);
        }
    }

    static Map<String, Object> otherCounts(JdbcTemplate db) {
        return db.queryForMap("""
                SELECT (SELECT COUNT(*) FROM dbo.bd_other_pick) requests,
                       (SELECT COUNT(*) FROM dbo.bl_other_pick) request_lines,
                       (SELECT COUNT(*) FROM dbo.wo_other_pick_issue) issues,
                       (SELECT COUNT(*) FROM dbo.bd_other_out) other_out,
                       (SELECT COUNT(*) FROM dbo.bl_other_out) other_lines
                """);
    }

    static long id(Map<String,Object> row) { return ((Number) row.get("id")).longValue(); }
    static String version(Map<String,Object> doc) { return Objects.toString(doc.get("版本"), ""); }
    static String token() { return UUID.randomUUID().toString(); }

    static Map<String,Object> line(Map<String,Object> doc, String code) {
        return ((List<Map<String,Object>>) doc.get("明细")).stream()
                .filter(item -> code.equals(item.get("物料编码"))).findFirst().orElseThrow();
    }

    static void balance(Map<String,Object> doc, String code, int requested, int issued, int withdrawn, int pending) {
        var item = line(doc, code);
        check(value(item, "申请数量") == requested && value(item, "已发数量") == issued
                && value(item, "撤回数量") == withdrawn && value(item, "待发数量") == pending,
                "申请、发料、撤回、待发不平 " + item);
    }

    static Optional<Map<String,Object>> find(OtherPickService service, String no, boolean warehouse, boolean pending) {
        var page = service.list(warehouse, pending, 1, no);
        return ((List<Map<String,Object>>) page.get("列表")).stream()
                .filter(item -> no.equals(item.get("申请单号"))).findFirst();
    }

    static Optional<Map<String,Object>> scanned(OtherPickService service, String code, long request) {
        var page = service.pendingByMaterial(code, 1);
        return ((List<Map<String,Object>>) page.get("列表")).stream()
                .filter(doc -> id(doc) == request).findFirst();
    }

    static void refused(Runnable action, String reason) {
        try {
            action.run();
            throw new AssertionError("未拒绝" + reason);
        } catch (IllegalArgumentException | IllegalStateException e) {
            check(e.getMessage() != null && !e.getMessage().isBlank(), reason + "缺少错误说明");
            System.out.println("REJECT " + reason + " " + e.getMessage());
        }
    }

    static void otherAccount(OtherPickService service, JdbcTemplate db, Map<String,Object> doc, long item) {
        // 同名不同账号。仅在回滚事务中临时改本轮申请的归属，不依赖测试库还有第二个获授权的账号。
        String no = doc.get("申请单号").toString();
        String peer = "other-" + token();
        db.execute("SAVE TRANSACTION beforePeer");
        try {
            check(db.update("UPDATE dbo.bd_other_pick SET asp_user1=? WHERE id=? AND 申请单号=? AND asp_user1=N'admin'",
                    peer, id(doc), no) == 1, "未命中本次申请");
            check(find(service, no, false, false).isEmpty(), "本人申请混入他人记录");
            String code = ((List<Map<String,Object>>)doc.get("明细")).getFirst().get("物料编码").toString();
            check(scanned(service, code, id(doc)).isPresent(), "仓库扫码未查到他人的申请");
            String current = version(find(service, no, true, true).orElseThrow());
            refused(() -> service.change(new Change(id(doc), current, item, BigDecimal.ONE), false), "他人追加");
            refused(() -> service.change(new Change(id(doc), current, item, null), true), "他人撤回");
        } finally {
            db.execute("ROLLBACK TRANSACTION beforePeer");
        }
    }

    static void verifyOut(JdbcTemplate db, String no, String a, int qtyA, String b, int qtyB) {
        check(db.queryForObject("""
                SELECT COUNT(*) FROM dbo.bd_other_out h
                JOIN dbo.yj_doc_status s ON s.panel_code='OTHER_OUT' AND s.doc_no=h.单据编号
                WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                  AND ISNULL(s.shr,N'')=N''
                """, Integer.class, no) == 1, "未生成唯一的待审其他出库单 " + no);
        var amounts = db.queryForMap("""
                SELECT SUM(CASE WHEN 存货编码=? THEN 数量 ELSE 0 END) a,
                       SUM(CASE WHEN 存货编码=? THEN 数量 ELSE 0 END) b, SUM(数量) qty
                FROM dbo.bl_other_out WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, a, b, no);
        check(value(amounts, "a") == qtyA && value(amounts, "b") == qtyB
                && value(amounts, "qty") == qtyA + qtyB, "出库明细数量不匹配 " + no + " " + amounts);
    }

    static void verify(AnnotationConfigApplicationContext ctx, JdbcTemplate db) {
        var service = ctx.getBean(OtherPickService.class);
        var materials = db.queryForList("""
                SELECT TOP 2 i.存货编码 FROM dbo.bs_inv i
                WHERE ISNULL(i.asp_cancel,'N')<>'Y' AND ISNULL(i.停用,0)=0 AND i.状态=N'启用'
                  AND LEN(i.计量单位)>0 AND LEN(i.存货编码) BETWEEN 3 AND 50 AND LEN(i.存货名称) BETWEEN 1 AND 60
                  AND i.存货编码 NOT LIKE '%**TB%' AND LEN(ISNULL(i.规格型号,N''))<=100
                  AND (SELECT COUNT(*) FROM dbo.bs_inv b WHERE b.存货编码=i.存货编码)=1
                ORDER BY i.id
                """, String.class);
        check(materials.size() == 2, "测试库缺少两个已启用且有计量单位的物料");
        String a = materials.getFirst().trim(), b = materials.getLast().trim();
        for (String code : List.of(a, b)) {
            check(code.equals(service.material(code).get("物料编码")), "扫码查询未精确匹配物料");
        }
        var depts = ctx.getBean(MobilePickController.class).depts().getData();
        long dept = id(depts.stream().filter(r -> !Objects.toString(r.get("编码"), "").isBlank())
                .findFirst().orElseGet(depts::getFirst));
        var before = otherCounts(db);
        var body = new Create(token(), dept, List.of(new Item(a, BigDecimal.TEN), new Item(b, BigDecimal.valueOf(3))));
        var created = service.create(body);
        long request = id(created), left = id(line(created, a)), right = id(line(created, b));
        String no = created.get("申请单号").toString();
        check(!version(created).isBlank() && !no.isBlank(), "缺少申请版本或单号");
        check(id(service.create(body)) == request, "相同请求重复创建申请");
        refused(() -> service.create(new Create(body.请求标识(),dept,List.of(new Item(a,BigDecimal.ONE)))),
                "旧请求标识换内容");
        refused(() -> service.create(new Create(token(),dept,List.of(new Item(a,BigDecimal.ZERO)))), "申请零数量");
        refused(() -> service.create(new Create(token(),dept,List.of(new Item(a,new BigDecimal("0.00001"))))),
                "五位小数");
        refused(() -> service.create(new Create(token(),dept,List.of(new Item(a,BigDecimal.ONE),
                new Item(a,BigDecimal.ONE)))), "重复物料");
        var applied = otherCounts(db);
        check(value(applied, "requests") == value(before, "requests") + 1
                && value(applied, "request_lines") == value(before, "request_lines") + 2
                && applied.get("other_out").equals(before.get("other_out")), "重复申请或申请提前出库");
        balance(find(service, no, false, false).orElseThrow(), a, 10, 0, 0, 10);
        balance(find(service, no, true, true).orElseThrow(), b, 3, 0, 0, 3);
        refused(() -> service.pendingByMaterial("  ", 1), "空编码查全部待发申请");
        check(scanned(service, a.substring(0, 1), request).isEmpty(), "物料前缀误命中");
        check(scanned(service, no, request).isEmpty(), "扫码按申请单号误命中");
        var hit = scanned(service, " " + a + " ", request).orElseThrow();
        check(version(hit).equals(version(created)), "扫码申请不能沿用整单版本");
        balance(hit, b, 3, 0, 0, 3);
        otherAccount(service, db, created, left);

        var increase = new Change(request, version(created), left, BigDecimal.valueOf(2));
        var added = service.change(increase, false);
        balance(added, a, 12, 0, 0, 12);
        refused(() -> service.change(increase, false), "旧版本重复追加");
        var warehouse = service.warehouses().stream().map(row -> Objects.toString(row.get("仓库编码"), ""))
                .filter(code -> !code.isBlank()).findFirst().orElseThrow();
        check(service.stock(request, a).stream().allMatch(row -> a.equals(row.get("存货编码"))), "库存串料");
        var excess = List.of(new Part(left, BigDecimal.TEN, warehouse, "LOT-A"),
                new Part(left, BigDecimal.valueOf(3), warehouse, "LOT-B"));
        refused(() -> service.issue(new Issue(request, version(added), token(), excess)), "分批合计超待发");
        refused(() -> service.issue(new Issue(request, version(added), token(),
                List.of(new Part(left,BigDecimal.ONE,warehouse,"A".repeat(51))))), "超长批号");
        refused(() -> service.issue(new Issue(request, version(added), token(),
                List.of(new Part(left,BigDecimal.ONE,"", "")))), "缺少仓库");
        var first = List.of(new Part(left, BigDecimal.valueOf(3), warehouse, "LOT-A"),
                new Part(left, BigDecimal.valueOf(2), warehouse, "LOT-B"), new Part(right, BigDecimal.ONE, warehouse, ""));
        refused(() -> service.issue(new Issue(request, version(created), token(), first)), "追加前旧版本发料");
        check(otherCounts(db).equals(applied), "拒绝的操作产生了单据或发料记录");
        var payload = new Issue(request, version(added), token(), first);
        var issued = service.issue(payload);
        String out1 = issued.get("出库单号").toString();
        var firstCounts = otherCounts(db);
        check(out1.equals(service.issue(payload).get("出库单号")) && firstCounts.equals(otherCounts(db)), "重试生成重复出库单");
        verifyOut(db, out1, a, 5, b, 1);
        var head = db.queryForMap("SELECT 部门,部门编码 FROM dbo.bd_other_out WHERE 单据编号=?",out1);
        check(created.get("部门").equals(head.get("部门")), "发料部门没有沿用申请");
        String mapped = depts.stream().filter(d -> id(d)==dept).findFirst().orElseThrow().get("编码").toString();
        check(mapped.equals(Objects.toString(head.get("部门编码"),"")), "未按申请部门匹配部门编码");
        check(db.queryForObject("""
                SELECT COUNT(DISTINCT 批号) FROM dbo.bl_other_out WHERE 单据编号=? AND 存货编码=?
                    AND 仓库编码=? AND 批号 IN (N'LOT-A',N'LOT-B')
                """,Integer.class,out1,a,warehouse)==2,"实发两批未按仓库批号拆行");
        var guard = ctx.getBean(WoPickDraftGuard.class);
        Runnable compare = guard.beforeSave("OTHER_OUT",out1,List.of());
        compare.run();
        db.execute("SAVE TRANSACTION beforeDept");
        try {
            db.update("UPDATE dbo.bd_other_out SET 部门编码=? WHERE 单据编号=?", mapped.equals("X") ? "Y" : "X", out1);
            refused(compare, "电脑端只修改发料部门编码");
        } finally {
            db.execute("ROLLBACK TRANSACTION beforeDept");
        }
        compare.run();
        db.execute("SAVE TRANSACTION beforeDraft");
        try {
            db.update("UPDATE dbo.bl_other_out SET 数量=数量+1 WHERE 单据编号=?",out1);
            refused(compare, "电脑端修改已发数量");
            long row = db.queryForObject("SELECT MIN(id) FROM dbo.bl_other_out WHERE 单据编号=?",Long.class,out1);
            refused(() -> guard.beforeSave("OTHER_OUT","OTHER-TEST",List.of(Map.of("id",row))), "挪用手机发料明细");
        } finally {
            db.execute("ROLLBACK TRANSACTION beforeDraft");
        }
        var partial = (Map<String,Object>) issued.get("申请");
        balance(partial, a, 12, 5, 0, 7);
        balance(partial, b, 3, 1, 0, 2);
        balance(scanned(service, a, request).orElseThrow(), a, 12, 5, 0, 7);
        refused(() -> service.change(new Change(request, version(added), left, null), true), "发料前旧版本撤回");

        var second = List.of(new Part(left, BigDecimal.valueOf(2), warehouse, ""),
                new Part(right, BigDecimal.valueOf(2), warehouse, "PC0000"));
        var again = service.issue(new Issue(request, version(partial), token(), second));
        String out2 = again.get("出库单号").toString();
        check(!out1.equals(out2), "两轮发料单号相同");
        verifyOut(db, out2, a, 2, b, 2);
        var current = find(service, no, true, true).orElseThrow();
        balance(current, a, 12, 7, 0, 5);
        balance(current, b, 3, 3, 0, 0);
        check(scanned(service, b, request).isEmpty(), "同单其他物料待发导致已发完的物料误命中");
        balance(scanned(service, a, request).orElseThrow(), a, 12, 7, 0, 5);
        var withdrawn = service.change(new Change(request, version(current), left, null), true);
        balance(withdrawn, a, 12, 7, 5, 0);
        balance(withdrawn, b, 3, 3, 0, 0);
        check(find(service, no, true, true).isEmpty(), "已无待发量却还在待发队列");
        check(scanned(service, a, request).isEmpty(), "已撤回的物料仍在扫码候选中");
        balance(find(service, no, true, false).orElseThrow(), a, 12, 7, 5, 0);

        refused(() -> service.change(new Change(request,version(withdrawn),left,null),true),"撤回已无待发量的明细");
        refused(() -> service.issue(new Issue(request,version(current),token(),second)),"待发已撤回后按旧版本发料");
        // 调用实际删除入口作废本轮第二张草稿。第一轮与申请人已撤回的数量必须保留。
        ctx.getBean(ButtonService.class).callButton("OTHER_OUT","删除",new HashMap<>(Map.of("编号",out2)),null);
        var restored = find(service, no, true, true).orElseThrow();
        balance(restored, a, 12, 5, 5, 2);
        balance(restored, b, 3, 1, 0, 2);
        balance(scanned(service, b, request).orElseThrow(), b, 3, 1, 0, 2);
        refused(() -> service.change(new Change(request,version(withdrawn),right,null),true), "作废前的旧版本撤回");
        var secondWithdraw = service.change(new Change(request,version(restored),right,null),true);
        balance(secondWithdraw, b, 3, 1, 2, 0);
        balance(secondWithdraw, a, 12, 5, 5, 2);
        check(scanned(service, b, request).isEmpty(), "撤回后被同单其他物料的余量误命中");
        var appliedAgain = service.change(new Change(request,version(secondWithdraw),right,BigDecimal.ONE),false);
        balance(appliedAgain, b, 4, 1, 2, 1);
        balance(scanned(service, b, request).orElseThrow(), b, 4, 1, 2, 1);
        var another = service.create(new Create(token(), dept, List.of(new Item(a, BigDecimal.TEN))));
        var matches = (List<Map<String,Object>>)service.pendingByMaterial(a, 1).get("列表");
        check(matches.stream().anyMatch(doc -> id(doc) == request)
                && matches.stream().anyMatch(doc -> id(doc) == id(another)), "同一物料的两张申请未分别列出");
        check(scanned(service, b, id(another)).isEmpty(), "扫码混入了其他物料的申请");
        verifyOut(db, out1, a, 5, b, 1);
        System.out.println("OTHER PICK " + no + " -> " + out1 + ", " + out2 + " (canceled), pending 2 + 1");
    }
}
