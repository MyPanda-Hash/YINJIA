import java.sql.*;
public class _Q2 {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT TOP 3 pl_no, pl_xc, dm, mc, scx, (SELECT COUNT(*) FROM bs_mix_bom b WHERE b.产品编号 = p.dm AND ISNULL(b.asp_cancel,N'') <> N'Y') AS bom FROM plang p WHERE pl_no=N'GD-2026-10-0089' AND ISNULL(asp_cancel,N'') <> N'Y'")) {
      while (r.next()) System.out.println(r.getString(1) + " #" + r.getInt(2) + " | " + r.getString(3) + " | " + r.getString(4) + " | " + r.getString(5) + " | mixBom=" + r.getInt(6));
    }
  }
}
