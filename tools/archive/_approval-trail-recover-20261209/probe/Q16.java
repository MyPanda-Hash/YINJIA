import java.sql.*;

/** 只读:核 yj_schema_log 是否已登记 self_audit 迁移(登记过 ⇒ 不需要补记账)。 */
public class Q16 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo.yj_schema_log")) {
                    rs.next(); System.out.println(db + " 记账总行数 = " + rs.getLong(1));
                }
                try (PreparedStatement p = c.prepareStatement("SELECT applied_at, content_hash FROM dbo.yj_schema_log WHERE script_name LIKE N'%form-approval-self-audit%'");
                     ResultSet rs = p.executeQuery()) {
                    boolean any = false;
                    while (rs.next()) { any = true; System.out.println("  self_audit 迁移已登记: " + rs.getTimestamp(1) + "  " + rs.getString(2).substring(0, 12) + "…"); }
                    if (!any) System.out.println("  self_audit 迁移: [未登记] —— 需要补记一行");
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
