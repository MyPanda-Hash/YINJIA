import java.sql.*;
public class Q12 {
  public static void main(String[] a) throws Exception {
    Connection c = DriverManager.getConnection("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true","yinjia","Yinjia@2026");
    try (Statement s=c.createStatement(); ResultSet r=s.executeQuery("SELECT 单据编号, 工单号, 工单行号, ISNULL(asp_cancel,'N') 作废, ISNULL(asp_user2,'') 人 FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0004'")) {
      while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+"#"+r.getString(3)+" | 作废="+r.getString(4)+" | "+r.getString(5));
    }
    try (Statement s=c.createStatement(); ResultSet r=s.executeQuery("SELECT id, pl_no, pl_xc, ISNULL(asp_cancel,'N') 作废 FROM plang WHERE id=5216")) {
      while (r.next()) System.out.println("plang "+r.getString(1)+" "+r.getString(2)+"#"+r.getString(3)+" 作废="+r.getString(4));
    }
    c.close();
  }
}
