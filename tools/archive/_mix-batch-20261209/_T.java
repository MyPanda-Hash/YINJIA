import java.sql.*;
public class _T {
  public static void main(String[] a) throws Exception {
    String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
    try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026"); Statement s=c.createStatement(); ResultSet r=s.executeQuery(
      "SELECT id, CONVERT(varchar(19),开始时间,120), CONVERT(varchar(19),结束时间,120), CONVERT(varchar(19),asp_time1,120), CONVERT(varchar(19),GETDATE(),120) FROM dbo.wo_mixing_list WHERE 工单号=N'GD-2026-12-0017' ORDER BY id")){
      while(r.next()) System.out.println(r.getLong(1)+" | start="+r.getString(2)+" | end="+r.getString(3)+" | asp_time1="+r.getString(4)+" | now="+r.getString(5));
    }
  }
}
