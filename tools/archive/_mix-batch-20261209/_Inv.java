import java.sql.*;
public class _Inv {
  public static void main(String[] a) throws Exception {
    String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
    try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026");
        Statement s=c.createStatement();
        ResultSet r=s.executeQuery("SELECT TOP 20 存货编码, 存货名称, 规格型号, 计量单位 FROM dbo.bs_inv WHERE ISNULL(asp_cancel,'N')<>'Y' AND 计量单位='kg' ORDER BY 存货编码")){
      while(r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4));
    }
  }
}
