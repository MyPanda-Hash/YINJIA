package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 探针:供应商打印「不允许超送,必须等于订单数量,赠品保留」(2026-12-22)。
 * 不启 Spring,在 HSDZ_MES_TEST 上开事务 + 真实 Service 对象跑,最后 rollback。
 * 验证:
 *   ① 比例入口固定 0(即使库里旧参数/账号覆盖被写成 0.5);
 *   ② 送货单(无金额)额度=订单数量,超 1 个被拒,赠品数量不计入上限且原样落库;
 *   ③ 材料码弹窗 overRatio=0/限额=true,超量被拒;
 *   ④ 全局默认保存忽略 overRatio(传 0.5 仍回 0/库里写 0)。
 */
public class NoOverRatioProbe {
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

    static double num(Object o) { return o instanceof Number n ? n.doubleValue() : 0d; }

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String user = "zz_no_over_probe";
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

            System.out.println("== 1. 比例固定 0(旧参数/账号覆盖写成 0.5 也不生效) ==");
            jdbc.update("UPDATE yj_app_setting SET setting_value = N'0.5' WHERE setting_key = N'supplier_portal.print_over_ratio'");
            jdbc.update("INSERT INTO yj_supplier_account (username, supplier_code, enabled, real_name, password_hash,"
                            + " print_over_ratio, create_by, asp_user1, asp_time1)"
                            + " VALUES (?,?, '1', ?, 'x', 0.5, ?, ?, SYSDATETIME())",
                    user, "YJ-KBL", "探针", "probe", "probe");
            check("globalPrintOverRatio()==0", portal.globalPrintOverRatio() == 0d, String.valueOf(portal.globalPrintOverRatio()));
            check("printOverRatioOf(账号覆盖 0.5)==0", portal.printOverRatioOf(user) == 0d, String.valueOf(portal.printOverRatioOf(user)));
            check("currentPrintOverRatio()==0", portal.currentPrintOverRatio() == 0d, String.valueOf(portal.currentPrintOverRatio()));

            System.out.println("== 2. 送货单(无金额):上限=订单数量,赠品保留 ==");
            String orderNo = null;
            Map<String, Object> qRow = null;
            Map<String, Object> q = null;
            for (Map<String, Object> h : jdbc.queryForList(
                    "SELECT TOP 200 [单据编号] AS no FROM bd_pu_order WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC")) {
                String no = String.valueOf(h.get("no"));
                Map<String, Object> qq = print.quotas(no, "无金额");
                for (Object o : (List<?>) qq.get("lines")) {
                    if (o instanceof Map<?, ?> m) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> mm = (Map<String, Object>) m;
                        if (num(mm.get("剩余可打")) > 0d) { orderNo = no; qRow = mm; q = qq; break; }
                    }
                }
                if (orderNo != null) break;
            }
            if (orderNo == null) throw new IllegalStateException("测试库找不到剩余可打>0的采购订单行,探针无法继续");
            final String orderNoF = orderNo;
            int lineId = (int) num(qRow.get("采购订单行id"));
            double remain = num(qRow.get("剩余可打"));
            double orderQty = num(qRow.get("订单数量"));
            double used = num(qRow.get("已送数量"));
            double ret = num(qRow.get("已退回数量"));
            double printed = num(qRow.get("已打印数量"));
            int nd = (int) num(qRow.get("小数位数"));
            double expectRemain = UnitPrecision.floorTo(Math.max(0d,
                    BatchService.overAllowance(orderQty, used, ret, 0d, nd) - printed), nd);
            check("quotas 超送比例=0", num(q.get("超送比例")) == 0d, String.valueOf(q.get("超送比例")));
            check("quotas 限额=true", Boolean.TRUE.equals(q.get("限额")), String.valueOf(q.get("限额")));
            check("剩余可打=订单数量−已送+已退回−已打印(不乘 1+比例)",
                    Math.abs(remain - expectRemain) < 1e-9, remain + " vs " + expectRemain);
            expectThrow("送货单多打 1 被拒", () -> {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("采购订单行id", lineId);
                row.put("打印数量", remain + 1d);
                print.print(orderNoF, "无金额", List.of(row), user);
            }, "不允许超送");
            Map<String, Object> okReq = new LinkedHashMap<>();
            okReq.put("采购订单行id", lineId);
            okReq.put("打印数量", remain);
            okReq.put("赠品数量", 2);
            Map<String, Object> ok = print.print(orderNoF, "无金额", List.of(okReq), user);
            @SuppressWarnings("unchecked")
            Map<String, Object> okLine = (Map<String, Object>) ((List<?>) ok.get("lines")).get(0);
            check("上限内打印成功(赠品 2 不影响额度)", ok.get("单据编号") != null
                            && Math.abs(num(okLine.get("数量")) - remain) < 1e-9
                            && Math.abs(num(okLine.get("赠品数量")) - 2d) < 1e-9,
                    "数量=" + okLine.get("数量") + " 赠品=" + okLine.get("赠品数量"));

            System.out.println("== 3. 材料码:overRatio=0 / 限额=true / 超量被拒 ==");
            Map<String, Object> dlg = label.dialog(orderNo);
            check("材料码弹窗 overRatio=0", num(dlg.get("overRatio")) == 0d, String.valueOf(dlg.get("overRatio")));
            check("材料码弹窗 限额=true", Boolean.TRUE.equals(dlg.get("限额")), String.valueOf(dlg.get("限额")));
            Map<String, Object> lRow = null;
            for (Object o : (List<?>) dlg.get("lines")) {
                if (o instanceof Map<?, ?> m) {
                    @SuppressWarnings("unchecked")
                    Map<String, Object> mm = (Map<String, Object>) m;
                    if ((int) num(mm.get("id")) == lineId) { lRow = mm; break; }
                }
            }
            if (lRow == null) throw new IllegalStateException("材料码弹窗找不到订单行 " + lineId);
            final double lCap = num(lRow.get("剩余可打"));
            final double overQty = lCap + 1d;
            final double box = Math.min(1d, overQty) > 0 ? Math.min(1d, overQty) : overQty;
            expectThrow("材料码超量被拒", () -> {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("采购订单行id", lineId);
                row.put("打印数量", overQty);
                row.put("每箱数量", box);
                label.print(orderNoF, "PROBE-NOOVER", "", List.of(row), user);
            }, "不允许超送");

            System.out.println("== 4. 全局默认保存忽略 overRatio ==");
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken("admin", null, List.of()));
            portal.saveGlobalDateDefaults("2026-01-01", "", 0.5d);
            Map<String, Object> def = portal.globalDateDefaults();
            check("globalDateDefaults.overRatio=0", num(def.get("overRatio")) == 0d, String.valueOf(def.get("overRatio")));
            String saved = jdbc.queryForObject(
                    "SELECT ISNULL(setting_value,N'') FROM yj_app_setting WHERE setting_key = N'supplier_portal.print_over_ratio'",
                    String.class);
            check("库里旧参数被写回 0", "0".equals(saved == null ? "" : saved.trim()), saved);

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
}
