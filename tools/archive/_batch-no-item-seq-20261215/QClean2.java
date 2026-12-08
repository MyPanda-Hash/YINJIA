import java.sql.*;

/** 清理 2026-12-15 批次号探针造的数据(只允许 HSDZ_MES_TEST)。 */
public class QClean2 {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT DB_NAME()")) {
                rs.next();
                if (!"HSDZ_MES_TEST".equals(rs.getString(1))) throw new IllegalStateException("只允许测试账套");
                System.out.println("DB = " + rs.getString(1));
            }
            String[] recv = {"SL-2026-12-0007", "SL-2026-12-0008", "SL-2026-12-0009"};
            String[] pin = {"PI-2026-12-0003", "PI-2026-12-0004"};
            String[] mq = {"MQ-2026-12-0006"};
            for (String no : recv) {
                p(c, "DELETE FROM form_flow_link WHERE target_form_no=?", no);
                p(c, "DELETE FROM form_flow_link WHERE source_form_no=?", no);
                p(c, "DELETE FROM yj_doc_batch WHERE source_form_no=? OR target_form_no=?", no, no);
                p(c, "DELETE FROM yj_doc_status WHERE doc_no=?", no);
                p(c, "DELETE FROM sl_recv_detail WHERE 单据编号=?", no);
                p(c, "DELETE FROM sl_recv WHERE 单据编号=?", no);
            }
            for (String no : pin) {
                p(c, "DELETE FROM form_flow_link WHERE target_form_no=?", no);
                p(c, "DELETE FROM form_flow_link WHERE source_form_no=?", no);
                p(c, "DELETE FROM yj_doc_status WHERE doc_no=?", no);
                p(c, "DELETE FROM bl_purchase_in WHERE 单据编号=?", no);
                p(c, "DELETE FROM bd_purchase_in WHERE 单据编号=?", no);
            }
            for (String no : mq) {
                p(c, "DELETE FROM bl_pu_label WHERE 单据编号=?", no);
                p(c, "DELETE FROM bd_pu_label WHERE 单据编号=?", no);
            }
            try (Statement st = c.createStatement()) {
                int n = st.executeUpdate("DELETE FROM yj_batch_no_seq WHERE 日期 = CAST(GETDATE() AS date)"
                        + " AND 物料编码 IN ('YJ-JPL-04','YJ-JPL-25','YJ-JPL-56')");
                System.out.println("  " + n + " 行 ← yj_batch_no_seq");
            }
            System.out.println("[OK] 清理完成");
        }
    }

    static void p(Connection c, String sql, String... args) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) ps.setString(i + 1, args[i]);
            int n = ps.executeUpdate();
            if (n > 0) System.out.println("  " + n + " 行 ← " + sql);
        }
    }
}
