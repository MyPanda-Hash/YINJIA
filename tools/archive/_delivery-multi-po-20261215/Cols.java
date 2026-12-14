import java.sql.*; import java.io.*;
public class Cols { public static void main(String[] a) throws Exception {
  System.setOut(new PrintStream(System.out, true, "UTF-8"));
  String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";
  try (Connection c=DriverManager.getConnection(url, System.getenv("YINJIA_SQL_USER"), System.getenv("YINJIA_SQL_PASS"));
       Statement s=c.createStatement(); ResultSet r=s.executeQuery("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bd_pu_print' ORDER BY ORDINAL_POSITION")) {
    StringBuilder b=new StringBuilder(); while(r.next()) b.append(r.getString(1)).append(" | "); System.out.println(b);
  } } }
