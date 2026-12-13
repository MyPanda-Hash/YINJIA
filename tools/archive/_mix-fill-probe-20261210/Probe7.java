import java.sql.*;
public class Probe7 {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            q(c, "SELECT COUNT(*) AS n, SUM(CASE WHEN ISNULL([zl],0)<>0 THEN 1 ELSE 0 END) AS zl非零 FROM scjl WHERE gxdm=N'成型' AND ISNULL(asp_cancel,'N')<>'Y'");
            q(c, "SELECT TOP 5 gldh, gxdm, sl, zl, [批次号], wgsj FROM scjl WHERE gxdm=N'成型' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
        }
    }
    static void q(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData(); int n = m.getColumnCount(); int rows = 0;
            while (r.next() && rows < 10) {
                StringBuilder b = new StringBuilder("   ");
                for (int i = 1; i <= n; i++) b.append(m.getColumnLabel(i)).append("=").append(r.getString(i)).append(" | ");
                System.out.println(b); rows++;
            }
            if (rows == 0) System.out.println("   (0 rows)");
        } catch (Exception e) { System.out.println("   [ERR] " + e.getMessage()); }
    }
}
