import java.sql.*;
public class Q6 {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT name FROM sys.tables WHERE name LIKE 'qc_tc%' ORDER BY name")) {
      while (r.next()) System.out.println(r.getString(1));
    }
  }
}
