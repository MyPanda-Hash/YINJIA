import java.sql.*;
public class Q13 {
  public static void main(String[] a) throws Exception {
    Connection c = DriverManager.getConnection("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true","yinjia","Yinjia@2026");
    try (Statement s=c.createStatement(); ResultSet r=s.executeQuery("SELECT N'plang' 表, 1 n, CASE WHEN ISNULL(asp_cancel,'N')='Y' THEN N'已作废' ELSE N'存活' END 状态 FROM plang WHERE id IN (5215,5216,5217) UNION ALL SELECT N'首件SJ-0001', 1, ISNULL(asp_cancel,'N') FROM qc_first_insp_head WHERE 单据编号=N'SJ-2026-12-0001' UNION ALL SELECT N'功能ZC-0003', 1, ISNULL(asp_cancel,'N') FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0003' UNION ALL SELECT N'首件SJ-0002', 1, ISNULL(asp_cancel,'N') FROM qc_first_insp_head WHERE 单据编号=N'SJ-2026-12-0002' UNION ALL SELECT N'功能ZC-0005', 1, ISNULL(asp_cancel,'N') FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0005' UNION ALL SELECT N'功能ZC-0004', 1, ISNULL(asp_cancel,'N') FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0004' UNION ALL SELECT N'验证scjl', 1, CAST(COUNT(*) AS nvarchar(10)) FROM scjl WHERE [备用1]=N'__verify20261203'")) {
      while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(3));
    }
    c.close();
  }
}
