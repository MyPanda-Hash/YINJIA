import java.sql.*;

public class Q8 {
    public static void main(String[] a) throws Exception {
        String no = a.length > 0 ? a[0] : "SL-2026-12-0006";
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 单据编号, ISNULL(批次号,N'<null>') AS hb, 批次键 FROM sl_recv WHERE 单据编号=?")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) System.out.println("HEAD " + rs.getString(1) + " batch=" + rs.getString(2) + " key=" + rs.getString(3));
                }
            }
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 行号, 物料编码, ISNULL(批次号,N'<null>') AS lb, 数量 FROM sl_recv_detail WHERE 单据编号=? ORDER BY id")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) System.out.println("LINE " + rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4));
                }
            }
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT ISNULL(batch_no,N'<null>') b, COUNT(*) n FROM form_flow_link WHERE target_form_no=? GROUP BY batch_no")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) System.out.println("LINK batch=" + rs.getString(1) + " n=" + rs.getInt(2));
                }
            }
        }
    }
}
