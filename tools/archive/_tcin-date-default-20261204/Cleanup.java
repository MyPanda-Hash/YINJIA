import java.sql.*;

/**
 * 造数清理:删掉本轮在**测试账套**新建的 TCI-2026-12-0001(head / status / usage_log)。
 * 硬闸门:库名必须是 HSDZ_MES_TEST,正式库一律拒跑。
 */
public class Cleanup {
    public static void main(String[] a) throws Exception {
        String db = "HSDZ_MES_TEST";
        if (!"HSDZ_MES_TEST".equals(db)) throw new IllegalStateException("只允许测试账套");
        String no = a.length > 0 ? a[0] : "TCI-2026-12-0001";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            c.setAutoCommit(false);
            int head = exec(c, "DELETE FROM qc_tc_in WHERE 单据编号 = ?", no);
            int st = exec(c, "DELETE FROM yj_doc_status WHERE doc_no = ? AND panel_code='QC_TC_IN'", no);
            int log = exec(c, "DELETE FROM yj_usage_log WHERE doc_no = ?", no);
            c.commit();
            System.out.println("deleted head=" + head + " status=" + st + " usage_log=" + log);
            try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM qc_tc_in WHERE 单据编号 = ?")) {
                ps.setString(1, no);
                try (ResultSet r = ps.executeQuery()) { if (r.next()) System.out.println("残留 qc_tc_in = " + r.getInt(1)); }
            }
        }
    }

    private static int exec(Connection c, String sql, String no) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, no);
            return ps.executeUpdate();
        }
    }
}
