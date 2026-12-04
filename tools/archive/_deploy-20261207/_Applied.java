import java.sql.*;
public class _Applied {
  static final String[] WANT = {
    "migrate-qc-sign-per-section-20261201.sql","migrate-qc-catalog-result-stdlib-20261202.sql",
    "migrate-qc-tcin-paper-slim-20261203.sql","migrate-qc-gift-qty-20261204.sql",
    "migrate-semi-print-pick-selfmade-photo-20261205.sql","migrate-mix-record-params-20261206.sql",
    "migrate-mix-bom-single-per-product-20261207.sql","migrate-mix-bom-version-20261206.sql",
    "migrate-org-from-server-20261111.sql"
  };
  public static void main(String[] a) throws Exception {
    Class.forName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
    String db = a.length > 0 ? a[0] : "HSDZ_MES";
    String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;loginTimeout=15";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026"); Statement s = c.createStatement()) {
      System.out.println("== " + db + " ==");
      for (String w : WANT) {
        try (PreparedStatement ps = c.prepareStatement("SELECT applied_at FROM yj_schema_log WHERE script_name = ?")) {
          ps.setString(1, w);
          try (ResultSet r = ps.executeQuery()) {
            System.out.println((r.next() ? "  [已执行 " + r.getString(1) + "] " : "  [未执行]            ") + w);
          }
        }
      }
      try (ResultSet r = s.executeQuery("SELECT COUNT(*) FROM yj_schema_log")) { r.next(); System.out.println("  yj_schema_log 总行数 = " + r.getInt(1)); }
    }
  }
}