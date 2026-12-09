import java.sql.*;

/** 只读:试 sa 登录(本机/服务器),看能否用 sysadmin 做 RESTORE。 */
public class SaTest {
    public static void main(String[] a) throws Exception {
        String[] hosts = { "36.140.66.163", "127.0.0.1" };
        String[] pwds = { "Yinjia@2026" };
        for (String h : hosts) {
            for (String p : pwds) {
                String url = "jdbc:sqlserver://" + h + ":1433;databaseName=master;encrypt=false;trustServerCertificate=true;loginTimeout=10";
                try (Connection c = DriverManager.getConnection(url, "sa", p)) {
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery("SELECT SUSER_SNAME(), IS_SRVROLEMEMBER('sysadmin')")) {
                        rs.next();
                        System.out.println(h + " sa/" + p + " => login=" + rs.getString(1) + " sysadmin=" + rs.getObject(2));
                    }
                } catch (Exception e) {
                    System.out.println(h + " sa/" + p + " => [ERR] " + e.getMessage());
                }
            }
        }
    }
}
