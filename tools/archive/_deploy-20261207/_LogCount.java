import java.sql.*;
public class _LogCount {
  public static void main(String[] a) throws Exception {
    Class.forName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
    String db = a.length > 0 ? a[0] : "HSDZ_MES";
    String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;loginTimeout=15";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement()) {
      try (ResultSet r = s.executeQuery("SELECT COUNT(*) FROM yj_schema_log")) { r.next(); System.out.println(db + " yj_schema_log = " + r.getInt(1)); }
      try (ResultSet r = s.executeQuery("SELECT TOP 6 script_name, applied_at FROM yj_schema_log ORDER BY applied_at DESC")) {
        while (r.next()) System.out.println("  " + r.getString(1) + "  @" + r.getString(2));
      }
    }
  }
}