import java.sql.*;
public class _SchemaCheck {
  public static void main(String[] a) throws Exception {
    Class.forName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
    String db = a.length > 0 ? a[0] : "HSDZ_MES";
    String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;loginTimeout=15";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026"); Statement s = c.createStatement()) {
      System.out.println("== " + db + " ==");
      String q1 = "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_mixing_list') AND name IN (N'开始时间',N'结束时间',N'转速',N'物料水分',N'确认人',N'配方版本') ORDER BY name";
      try (ResultSet r = s.executeQuery(q1)) { while (r.next()) System.out.println("  wo_mixing_list." + r.getString(1)); }
      String q2 = "SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.bs_mix_bom') AND name=N'版本号'";
      try (ResultSet r = s.executeQuery(q2)) { System.out.println("  bs_mix_bom.版本号 = " + (r.next() ? "有" : "无")); }
      try (ResultSet r = s.executeQuery("SELECT COUNT(*) FROM yj_schema_log")) { r.next(); System.out.println("  yj_schema_log = " + r.getInt(1)); }
    }
  }
}
