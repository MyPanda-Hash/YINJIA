import java.sql.*;

/** 只读:导出服务器 yj_form_approval 的列/索引/注释 + 关键行数,作为修前证据。 */
public class Q13 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");

    public static void main(String[] a) throws Exception {
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            System.out.println("=== " + HOST + " / " + db + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery(
                         "SELECT c.name, t.name, c.max_length, c.is_nullable FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id " +
                         "WHERE c.object_id=OBJECT_ID('dbo.yj_form_approval') ORDER BY c.column_id")) {
                    while (rs.next())
                        System.out.printf("  %-12s %-12s maxlen=%-5d nullable=%s%n", rs.getString(1), rs.getString(2), rs.getInt(3), rs.getBoolean(4));
                }
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo.yj_form_approval")) {
                    rs.next(); System.out.println("  行数 = " + rs.getLong(1));
                }
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery(
                         "SELECT ep.name, CAST(ep.value AS nvarchar(200)) FROM sys.extended_properties ep WHERE ep.major_id=OBJECT_ID('dbo.yj_form_approval')")) {
                    while (rs.next()) System.out.println("  注释 " + rs.getString(1) + " = " + rs.getString(2));
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
