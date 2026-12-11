import java.sql.*;

/** 只读:列名清单(避免猜中文列名)。 */
public class C {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
             PreparedStatement ps = c.prepareStatement(
                     "SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS"
                             + " WHERE TABLE_NAME IN ('wo_pick_doc','wo_pick_line','wo_pick_round') ORDER BY TABLE_NAME, ORDINAL_POSITION")) {
            try (ResultSet rs = ps.executeQuery()) {
                String t = "";
                while (rs.next()) {
                    if (!t.equals(rs.getString(1))) { t = rs.getString(1); System.out.println("\n[" + t + "]"); }
                    System.out.print(rs.getString(2) + " ");
                }
                System.out.println();
            }
        }
    }
}
