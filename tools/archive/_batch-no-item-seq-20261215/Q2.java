import java.sql.*;
import java.util.*;

public class Q2 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES")
            + ";encrypt=false;trustServerCertificate=true";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            q(c, "yj_lot_seq 列", "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('yj_lot_seq') ORDER BY column_id");
            q(c, "yj_lot_seq 行", "SELECT TOP 20 * FROM yj_lot_seq");
            q(c, "sl_recv 相关表", "SELECT name FROM sys.tables WHERE name LIKE 'sl_recv%' OR name LIKE '%recv%' ORDER BY name");
            q(c, "面板→表 四单", "SELECT code, panel_name, head_table, line_table FROM yj_panel WHERE code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN','PU_ORDER')");
        }
    }

    static void q(Connection c, String title, String sql) {
        System.out.println("\n== " + title + " ==");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
            System.out.println(h);
            int r = 0;
            while (rs.next() && r++ < 60) {
                StringBuilder s = new StringBuilder();
                for (int i = 1; i <= n; i++) s.append(rs.getString(i)).append(i < n ? " | " : "");
                System.out.println(s);
            }
        } catch (Exception e) {
            System.out.println("[ERR] " + e.getMessage());
        }
    }
}
