package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 探针:供应商采购打印「送货单/材料码最高超额比例」(2026-12-15)。
 *
 * <p>不启 Spring,直接在 HSDZ_MES_TEST 上手动开一个事务,用真实服务对象跑:
 * <ul>
 *   <li>供应商账号比例:账号覆盖 → 全局默认(0.2);内部账号也取全局默认;</li>
 *   <li>送货单(无金额)限额:超出可打印量被拒,允许范围内成功(所有账号);</li>
 *   <li>材料码弹窗/打印按配置比例;超出被拒(所有账号);</li>
 *   <li>按历史送货单打材料码:超出被拒、正常成功、别人的送货单被拒;</li>
 *   <li>内部账号:送货单与材料码同样按全局默认比例封顶(2026-12-15 第二轮口径)。</li>
 * </ul>
 * 全部写入在最后 rollback —— 测试库不留任何数据。
 *
 * <p>运行(在仓库根):
 * <pre>
 *   javac -parameters -encoding UTF-8 -cp "backend/target/classes;$(cat deps.cp)" -d &lt;out&gt; OverRatioProbe.java
 *   java -cp "&lt;out&gt;;backend/target/classes;$(cat deps.cp)" com.yinjia.mes.service.OverRatioProbe
 * </pre>
 */
public class OverRatioProbe {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String detail) {
        if (ok) { pass++; System.out.println("  [PASS] " + name + (detail == null ? "" : " — " + detail)); }
        else { fail++; System.out.println("  [FAIL] " + name + (detail == null ? "" : " — " + detail)); }
    }

    static void expectThrow(String name, Runnable r, String msgPart) {
        try {
            r.run();
            check(name, false, "没有抛异常(预期拒绝:" + msgPart + ")");
        } catch (RuntimeException e) {
            String m = e.getMessage() == null ? "" : e.getMessage();
            check(name, m.contains(msgPart), "实际: " + e.getClass().getSimpleName() + " / " + m);
        }
    }

    static Map<String, Object> lineOf(List<Map<String, Object>> lines, int lineId, String idKey, String remainKey) {
        for (Map<String, Object> r : lines) {
            Object id = r.get(idKey);
            if (id != null && ((Number) id).intValue() == lineId) return r;
        }
        return null;
    }

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String orderNo = args.length > 1 ? args[1] : "YJ-20261012-11";
        int lineMain = args.length > 2 ? Integer.parseInt(args[2]) : 4827;   // 5000 个(20% => 6000)
        int lineDn = args.length > 3 ? Integer.parseInt(args[3]) : 4828;     // 4000 个(20% => 4800)
        String otherOrder = "YJ-20261012-09";
        int otherLine = 4834;
        String user = "zz_over_probe";

        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
        c.setAutoCommit(false);
        try {
            DataSourceRouter.use("YJ_TEST");
            SingleConnectionDataSource ds = new SingleConnectionDataSource(c, true);
            JdbcTemplate jdbc = new JdbcTemplate(ds);
            PanelRegistry registry = new PanelRegistry(jdbc);
            BatchService batch = new BatchService(jdbc, registry);
            FormNoService formNo = new FormNoService(jdbc, registry);
            SupplierPortalService portal = new SupplierPortalService(jdbc, new BCryptPasswordEncoder(), batch);
            PuLabelService label = new PuLabelService(jdbc, formNo, batch, portal);
            PuPrintService print = new PuPrintService(jdbc, formNo, batch, portal);

            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(user, null, List.of()));

            // 临时供应商账号:绑定 YJ-KBL,无覆盖 ⇒ 跟随全局默认 0.2
            jdbc.update("DELETE FROM yj_supplier_account WHERE username = ?", user);
            jdbc.update("INSERT INTO yj_supplier_account (username, supplier_code, enabled, real_name, password_hash,"
                            + " create_by, asp_user1, asp_time1) VALUES (?,?, '1', ?, 'x', ?, ?, SYSDATETIME())",
                    user, "YJ-KBL", "探针", "probe", "probe");

            System.out.println("== 1. 比例真源 ==");
            check("供应商账号默认 20%", Math.abs(portal.currentPrintOverRatio() - 0.2) < 1e-9,
                    String.valueOf(portal.currentPrintOverRatio()));
            check("全局默认 20%", Math.abs(portal.globalPrintOverRatio() - 0.2) < 1e-9,
                    String.valueOf(portal.globalPrintOverRatio()));

            System.out.println("== 2. 送货单(无金额)限额 ==");
            Map<String, Object> q = print.quotas(orderNo, "无金额");
            check("quotas 限额=true", Boolean.TRUE.equals(q.get("限额")), String.valueOf(q.get("限额")));
            check("quotas 超送比例=0.2", Math.abs(((Number) q.get("超送比例")).doubleValue() - 0.2) < 1e-9,
                    String.valueOf(q.get("超送比例")));
            @SuppressWarnings("unchecked")
            Map<String, Object> qRow = lineOf((List<Map<String, Object>>) q.get("lines"), lineMain, "采购订单行id", "剩余可打");
            double qRemain = qRow == null ? -1 : ((Number) qRow.get("剩余可打")).doubleValue();
            check("行可打印量 > 0", qRemain > 0, "剩余可打=" + qRemain);
            expectThrow("送货单超出可打印量被拒",
                    () -> {
                        Map<String, Object> row = new LinkedHashMap<>();
                        row.put("采购订单行id", lineMain);
                        row.put("打印数量", qRemain + 1);
                        print.print(orderNo, "无金额", List.of(row), user);
                    }, "超出可打印量");
            Map<String, Object> okDn = print.print(orderNo, "无金额", List.of(
                    new LinkedHashMap<>(Map.of("采购订单行id", lineMain, "打印数量", 1))), user);
            check("送货单限额内打印成功", okDn.get("单据编号") != null, String.valueOf(okDn.get("单据编号")));
            Map<String, Object> qAfter = print.quotas(orderNo, "无金额");
            @SuppressWarnings("unchecked")
            Map<String, Object> qRowAfter = lineOf((List<Map<String, Object>>) qAfter.get("lines"), lineMain, "采购订单行id", "剩余可打");
            double qRemainAfter = qRowAfter == null ? -1 : ((Number) qRowAfter.get("剩余可打")).doubleValue();
            check("已打印量计入下一次剩余可打", Math.abs(qRemainAfter - (qRemain - 1)) < 1e-6,
                    qRemain + " → " + qRemainAfter);

            System.out.println("== 3. 材料码限额 ==");
            Map<String, Object> dlg = label.dialog(orderNo);
            check("材料码弹窗标记限额", Boolean.TRUE.equals(dlg.get("限额")), String.valueOf(dlg.get("限额")));
            check("材料码弹窗比例=0.2", Math.abs(((Number) dlg.get("overRatio")).doubleValue() - 0.2) < 1e-9,
                    String.valueOf(dlg.get("overRatio")));
            @SuppressWarnings("unchecked")
            Map<String, Object> lRow = lineOf((List<Map<String, Object>>) dlg.get("lines"), lineMain, "id", "剩余可打");
            double lRemain = lRow == null ? -1 : ((Number) lRow.get("剩余可打")).doubleValue();
            check("材料码行剩余可打 > 0", lRemain > 0, "剩余可打=" + lRemain);
            expectThrow("材料码超出可打印量被拒",
                    () -> {
                        Map<String, Object> row = new LinkedHashMap<>();
                        row.put("采购订单行id", lineMain);
                        row.put("打印数量", lRemain + 1);
                        row.put("每箱数量", 1);
                        label.print(orderNo, "PROBE-BATCH-REJECT", "", List.of(row), user);
                    }, "超出可打印量");
            Map<String, Object> okLabel = label.print(orderNo, "PROBE-BATCH-OK", "",
                    List.of(new LinkedHashMap<>(Map.of("采购订单行id", lineMain, "打印数量", 1, "每箱数量", 1))), user);
            check("材料码限额内打印成功", okLabel.get("单据编号") != null, String.valueOf(okLabel.get("单据编号")));

            System.out.println("== 4. 按历史送货单打材料码 ==");
            String badDoc = "MP-PROBE-BAD-" + System.currentTimeMillis();
            insertDeliveryNote(jdbc, badDoc, orderNo, "YJ-KBL", lineDn, 999999);
            expectThrow("历史送货单超量被拒",
                    () -> label.printFromDeliveries(List.of(badDoc), "",
                            List.of(new LinkedHashMap<>(Map.of("送货单号", badDoc, "采购订单行id", lineDn, "每箱数量", 1))), user),
                    "超出可打印材料码数量");
            String goodDoc = "MP-PROBE-OK-" + System.currentTimeMillis();
            insertDeliveryNote(jdbc, goodDoc, orderNo, "YJ-KBL", lineDn, 1);
            Map<String, Object> okFromDn = label.printFromDeliveries(List.of(goodDoc), "",
                    List.of(new LinkedHashMap<>(Map.of("送货单号", goodDoc, "采购订单行id", lineDn, "每箱数量", 1))), user);
            check("历史送货单限额内打码成功", okFromDn.get("单据编号") != null, String.valueOf(okFromDn.get("单据编号")));
            String otherDoc = "MP-PROBE-OTHER-" + System.currentTimeMillis();
            insertDeliveryNote(jdbc, otherDoc, otherOrder, "YJ-AJ", otherLine, 1);
            expectThrow("历史送货单不属于本供应商被拒",
                    () -> label.printFromDeliveries(List.of(otherDoc), "",
                            List.of(new LinkedHashMap<>(Map.of("送货单号", otherDoc, "采购订单行id", otherLine, "每箱数量", 1))), user),
                    "该送货单不属于当前供应商");

            System.out.println("== 5. 账号覆盖 / 全局默认 / 内部账号 ==");
            jdbc.update("UPDATE yj_supplier_account SET print_over_ratio = 0.1 WHERE username = ?", user);
            check("账号覆盖 10% 生效", Math.abs(portal.currentPrintOverRatio() - 0.1) < 1e-9,
                    String.valueOf(portal.currentPrintOverRatio()));
            Map<String, Object> q10 = print.quotas(orderNo, "无金额");
            check("quotas 跟随账号覆盖 0.1", Math.abs(((Number) q10.get("超送比例")).doubleValue() - 0.1) < 1e-9,
                    String.valueOf(q10.get("超送比例")));
            jdbc.update("UPDATE yj_supplier_account SET print_over_ratio = NULL WHERE username = ?", user);
            jdbc.update("UPDATE yj_app_setting SET setting_value = N'0.3' WHERE setting_key = N'supplier_portal.print_over_ratio'");
            check("全局默认改 30% 生效", Math.abs(portal.currentPrintOverRatio() - 0.3) < 1e-9,
                    String.valueOf(portal.currentPrintOverRatio()));
            jdbc.update("UPDATE yj_app_setting SET setting_value = N'0.2' WHERE setting_key = N'supplier_portal.print_over_ratio'");
            check("恢复全局默认 20%", Math.abs(portal.currentPrintOverRatio() - 0.2) < 1e-9,
                    String.valueOf(portal.currentPrintOverRatio()));

            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken("admin", null, List.of()));
            check("内部账号同样取得全局比例 20%", Math.abs(portal.currentPrintOverRatio() - 0.2) < 1e-9,
                    String.valueOf(portal.currentPrintOverRatio()));
            Map<String, Object> qInternal = print.quotas(orderNo, "无金额");
            check("内部账号送货单同样限额", Boolean.TRUE.equals(qInternal.get("限额")), String.valueOf(qInternal.get("限额")));
            @SuppressWarnings("unchecked")
            Map<String, Object> qInternalRow = lineOf((List<Map<String, Object>>) qInternal.get("lines"), lineMain, "采购订单行id", "剩余可打");
            double internalRemain = qInternalRow == null ? -1 : ((Number) qInternalRow.get("剩余可打")).doubleValue();
            expectThrow("内部账号送货单超出可打印量同样被拒",
                    () -> {
                        Map<String, Object> row = new LinkedHashMap<>();
                        row.put("采购订单行id", lineMain);
                        row.put("打印数量", internalRemain + 1);
                        print.print(orderNo, "无金额", List.of(row), "admin");
                    }, "超出可打印量");
            Map<String, Object> internalDlg = label.dialog(orderNo);
            check("内部账号材料码弹窗同样限额", Boolean.TRUE.equals(internalDlg.get("限额"))
                    && Math.abs(((Number) internalDlg.get("overRatio")).doubleValue() - 0.2) < 1e-9,
                    "限额=" + internalDlg.get("限额") + " 比例=" + internalDlg.get("overRatio"));

            System.out.println("== 结果: PASS=" + pass + " FAIL=" + fail + " ==");
            c.rollback();
            if (fail > 0) System.exit(1);
        } catch (Throwable t) {
            try { c.rollback(); } catch (Exception ignore) { }
            t.printStackTrace();
            System.exit(1);
        } finally {
            try { c.close(); } catch (Exception ignore) { }
        }
    }

    private static void insertDeliveryNote(JdbcTemplate jdbc, String docNo, String orderNo, String supplierCode,
                                           int lineId, double qty) {
        Map<String, Object> ol = jdbc.queryForMap(
                "SELECT [行号] AS [lineNo], [物料编码] AS code, [物料名称] AS name, [规格型号] AS spec,"
                        + " [单位] AS unit, ISNULL([数量],0) AS qty FROM bl_pu_order WHERE id = ? AND [单据编号] = ?",
                lineId, orderNo);
        jdbc.update("INSERT INTO bd_pu_print ([单据编号],[单据日期],[采购订单号],[供应商编码],[打印版式],"
                        + " [打印人],[打印时间],[打印次数],[行数],[数量合计],[asp_user1],[asp_time1],[asp_cancel])"
                        + " VALUES (?,?,?,?,?,?,SYSDATETIME(),1,1,?,?,SYSDATETIME(),'N')",
                docNo, java.time.LocalDate.now(), orderNo, supplierCode, "无金额", "probe", qty, "probe");
        jdbc.update("INSERT INTO bl_pu_print ([单据编号],[采购订单行id],[行号],[物料编码],[物料名称],[规格型号],"
                        + " [单位],[订单数量],[打印数量],[asp_user1],[asp_time1],[asp_cancel])"
                        + " VALUES (?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                docNo, lineId, str(ol.get("lineNo")), str(ol.get("code")), str(ol.get("name")), str(ol.get("spec")),
                str(ol.get("unit")), ol.get("qty"), qty, "probe");
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }
}
