import java.sql.*;
public class _Q3 {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT TOP 5 p.pl_no, p.pl_xc, p.dm, p.mc, p.scx FROM plang p WHERE ISNULL(p.asp_cancel,N'') <> N'Y' AND EXISTS (SELECT 1 FROM bs_mix_bom b WHERE b.产品编号 = p.dm AND ISNULL(b.asp_cancel,N'') <> N'Y') ORDER BY p.id DESC")) {
      while (r.next()) System.out.println("wo=" + r.getString(1) + "&line=" + r.getInt(2) + " | " + r.getString(3) + " | " + r.getString(4) + " | " + r.getString(5));
    }
  }
}
