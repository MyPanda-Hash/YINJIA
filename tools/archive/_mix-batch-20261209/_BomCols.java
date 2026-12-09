import java.sql.*;
public class _BomCols {
  public static void main(String[] a) throws Exception {
    String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
    try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026");
        Statement s=c.createStatement();
        ResultSet r=s.executeQuery("SELECT c.name, TYPE_NAME(c.user_type_id) t, c.max_length FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.bs_mix_bom') ORDER BY c.column_id")){
      while(r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getInt(3));
    }
  }
}
