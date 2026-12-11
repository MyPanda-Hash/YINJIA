import java.sql.*;

/** 只读探针 5:scjl 列清单 + DAY_REPORT 面板是否还有其它引用。2026-12-10 */
public class Probe5 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.scjl') ORDER BY column_id");
            p(c, "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_semi_print') ORDER BY column_id");
            p(c, "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_mixing_list') ORDER BY column_id");
        }
    }

    static void p(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            StringBuilder b = new StringBuilder("   ");
            while (r.next()) {
                for (int i = 1; i <= n; i++) b.append(r.getString(i)).append(" / ");
                rows++;
            }
            System.out.println(b);
            if (rows == 0) System.out.println("   (0 rows)");
        } catch (Exception e) {
            System.out.println("   [ERR] " + e.getMessage());
        }
    }
}
