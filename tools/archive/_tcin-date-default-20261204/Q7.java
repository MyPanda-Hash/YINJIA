import java.sql.*;
public class Q7 {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT COUNT(*) FROM qc_tc_in_detail WHERE 单据编号 = N'TCI-2026-12-0001'")) {
      if (r.next()) System.out.println("detail rows = " + r.getInt(1));
    }
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT COUNT(*) FROM qc_tc_in WHERE 单据编号 = N'TCI-2026-12-0001'")) {
      if (r.next()) System.out.println("head rows = " + r.getInt(1));
    }
  }
}
