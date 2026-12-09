import java.sql.*;

/** 收尾:删掉本机临时库 HSDZ_MES_APPROVAL_RECOVER。 */
public class DropTemp {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=master;encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "sa", "Yinjia@2026"); Statement s = c.createStatement()) {
            s.execute("IF DB_ID('HSDZ_MES_APPROVAL_RECOVER') IS NOT NULL BEGIN ALTER DATABASE HSDZ_MES_APPROVAL_RECOVER SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE HSDZ_MES_APPROVAL_RECOVER; END");
            System.out.println("临时库已删除");
            try (ResultSet rs = s.executeQuery("SELECT CASE WHEN DB_ID('HSDZ_MES_APPROVAL_RECOVER') IS NULL THEN 'DB 不存在(已清理)' ELSE '仍存在' END")) {
                rs.next(); System.out.println("  复核: " + rs.getString(1));
            }
        }
    }
}
