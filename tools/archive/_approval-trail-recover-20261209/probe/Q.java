import java.sql.*;

/** 只读探针:两账套 yj_form_approval 是否已有 self_audit 列 + 表/列注释 + 近 5 条留痕。 */
public class Q {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10";
            System.out.println("=== " + db + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                try (PreparedStatement p = c.prepareStatement(
                        "SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.yj_form_approval') AND name='self_audit'")) {
                    try (ResultSet rs = p.executeQuery()) {
                        rs.next();
                        System.out.println("  self_audit 列: " + (rs.getInt(1) > 0 ? "[有]" : "[缺]"));
                    }
                }
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery(
                         "SELECT COL_LENGTH('dbo.yj_form_approval','self_audit') AS len, " +
                         " (SELECT COUNT(*) FROM dbo.yj_form_approval) AS rows")) {
                    while (rs.next()) System.out.println("  COL_LENGTH=" + rs.getObject(1) + "  行数=" + rs.getInt(2));
                }
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery(
                         "SELECT ISNULL(CAST(ep.value AS nvarchar(200)),'') FROM sys.extended_properties ep " +
                         " WHERE ep.major_id=OBJECT_ID('dbo.yj_form_approval') AND ep.minor_id=0 AND ep.name='MS_Description'")) {
                    System.out.println("  表注释: " + (rs.next() ? rs.getString(1) : "(无)"));
                }
            } catch (Exception e) {
                System.out.println("  [ERR] " + e.getMessage());
            }
        }
    }
}
