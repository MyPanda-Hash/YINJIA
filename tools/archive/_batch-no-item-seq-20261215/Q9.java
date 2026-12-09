import java.sql.*;

public class Q9 {
    public static void main(String[] a) throws Exception {
        String no = a.length > 0 ? a[0] : "SL-2026-12-0006";
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("== cols ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('sl_recv_detail') ORDER BY column_id")) {
                StringBuilder b = new StringBuilder();
                while (rs.next()) b.append(rs.getString(1)).append(" | ");
                System.out.println(b);
            }
            System.out.println("== lines ==");
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT * FROM sl_recv_detail WHERE 单据编号=? ORDER BY id")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    ResultSetMetaData m = rs.getMetaData();
                    while (rs.next()) {
                        StringBuilder b = new StringBuilder("LINE ");
                        for (int i = 1; i <= m.getColumnCount(); i++) {
                            String n = m.getColumnLabel(i);
                            if (!n.contains("批次") && !n.contains("物料") && !n.equals("id") && !n.contains("数量")
                                    && !n.contains("行")) continue;
                            b.append(n).append("=").append(rs.getString(i)).append("  ");
                        }
                        System.out.println(b);
                    }
                }
            }
            System.out.println("== links ==");
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT ISNULL(batch_no,N'<null>') b, source_line_key, COUNT(*) OVER () n FROM form_flow_link WHERE target_form_no=?")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) System.out.println("LINK batch=" + rs.getString(1) + " key=" + rs.getString(2));
                }
            }
        }
    }
}
