import java.sql.*;

public class QPI {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("== 入库单头 ==");
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 单据编号, ISNULL(批次号,N'<null>') FROM bd_purchase_in WHERE 单据编号=?")) {
                ps.setString(1, a[0]);
                try (ResultSet rs = ps.executeQuery()) { while (rs.next()) System.out.println(rs.getString(1) + " head=" + rs.getString(2)); }
            }
            System.out.println("== 入库单行 ==");
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 存货编码, ISNULL(批次号,N'<null>') b, 实收数量 FROM bl_purchase_in WHERE 单据编号=? ORDER BY id")) {
                ps.setString(1, a[0]);
                try (ResultSet rs = ps.executeQuery()) { while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3)); }
            }
            System.out.println("== 链路 batch_no ==");
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT source_line_key, target_panel_code, ISNULL(batch_no,N'<null>') b FROM form_flow_link WHERE target_form_no=? ORDER BY id")) {
                ps.setString(1, a[0]);
                try (ResultSet rs = ps.executeQuery()) { while (rs.next()) System.out.println(rs.getString(1) + " -> " + rs.getString(2) + " batch=" + rs.getString(3)); }
            }
        }
    }
}
