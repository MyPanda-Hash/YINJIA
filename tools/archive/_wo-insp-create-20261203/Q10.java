import java.sql.*;
public class Q10 {
  public static void main(String[] a) throws Exception {
    Connection c = DriverManager.getConnection("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true","yinjia","Yinjia@2026");
    try (Statement s=c.createStatement(); ResultSet r=s.executeQuery("SELECT 单据编号, ISNULL(asp_cancel,'N') 作废, ISNULL(asp_user2,'') 作废人, CONVERT(varchar(19),asp_time2,120) 作废时间 FROM qc_first_insp_head WHERE 单据编号=N'SJ-2026-12-0001' UNION ALL SELECT 单据编号, ISNULL(asp_cancel,'N'), ISNULL(asp_user2,''), CONVERT(varchar(19),asp_time2,120) FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0003'")) {
      while (r.next()) System.out.println(r.getString(1)+" | 作废="+r.getString(2)+" | 人="+r.getString(3)+" | 时间="+r.getString(4));
    }
    c.close();
  }
}
