import java.sql.*;

/**
 * 清理本轮批次号探针造的数据(只允许在 HSDZ_MES_TEST 执行):
 *  · 暂收单 SL-2026-12-0006(头/行/状态/批次台账/链路)
 *  · 材料码打印 MQ-2026-12-0003 / 0004 / 0005(头/行)
 *  · 今天这几支物料的号池行(探针占的号一并清掉,免得测试库号段往前跳)
 */
public class QClean {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT DB_NAME()")) {
                rs.next();
                String db = rs.getString(1);
                if (!"HSDZ_MES_TEST".equals(db)) throw new IllegalStateException("只允许在测试账套清理,当前=" + db);
                System.out.println("DB = " + db);
            }
            String[] recv = {"SL-2026-12-0006"};
            String[] labels = {"MQ-2026-12-0003", "MQ-2026-12-0004", "MQ-2026-12-0005"};
            for (String no : recv) {
                p(c, "DELETE FROM form_flow_link WHERE target_panel_code='QC_RECV' AND target_form_no=?", no);
                p(c, "DELETE FROM yj_doc_batch WHERE target_panel_code='QC_RECV' AND target_form_no=?", no);
                p(c, "DELETE FROM yj_doc_status WHERE panel_code='QC_RECV' AND doc_no=?", no);
                p(c, "DELETE FROM sl_recv_detail WHERE 单据编号=?", no);
                p(c, "DELETE FROM sl_recv WHERE 单据编号=?", no);
            }
            for (String no : labels) {
                p(c, "DELETE FROM bl_pu_label WHERE 单据编号=?", no);
                p(c, "DELETE FROM bd_pu_label WHERE 单据编号=?", no);
            }
            try (Statement st = c.createStatement()) {
                int n = st.executeUpdate("DELETE FROM yj_batch_no_seq WHERE 日期 = CAST(GETDATE() AS date) AND 物料编码 IN"
                        + " ('YJ-JPL-04','YJ-JPL-25','YJ-JPL-56','YJ-JPL-048','YJ-JPL-066','YJ-JPL-067')");
                System.out.println("  " + n + " 行 ← yj_batch_no_seq(今天这几支料)");
            }
            System.out.println("[OK] 清理完成");
        }
    }

    static void p(Connection c, String sql, String arg) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, arg);
            int n = ps.executeUpdate();
            if (n > 0) System.out.println("  " + n + " 行 ← " + sql.substring(0, Math.min(60, sql.length())));
        }
    }
}
