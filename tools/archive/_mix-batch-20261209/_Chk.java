import java.sql.*;
public class _Chk {
  public static void main(String[] a) throws Exception {
    for (String db : new String[]{"HSDZ_MES","HSDZ_MES_TEST"}) {
      String url="jdbc:sqlserver://127.0.0.1:1433;databaseName="+db+";encrypt=false;loginTimeout=10";
      try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026");
          Statement s=c.createStatement()){
        try(ResultSet r=s.executeQuery("SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.plang') AND name=N'混料最大重量'")){
          r.next(); System.out.println(db+" plang.混料最大重量 列数="+r.getInt(1));
        }
        try(ResultSet r=s.executeQuery("SELECT COUNT(*) FROM dbo.yj_schema_log WHERE script_name=N'migrate-drop-mix-max-weight-20261209.sql'")){
          r.next(); System.out.println(db+" 已记账="+r.getInt(1));
        }
      }
    }
  }
}
