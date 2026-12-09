import java.sql.*;

/** 只读探针:列出实例上所有库,并对有 yj_form_approval 的库报告 self_audit 列是否存在。 */
public class Q2 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");

    public static void main(String[] a) throws Exception {
        String base = "jdbc:sqlserver://" + HOST + ":1433;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(base, "yinjia", PASS)) {
            java.util.List<String> dbs = new java.util.ArrayList<>();
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT name FROM sys.databases WHERE state=0 ORDER BY name")) {
                while (rs.next()) dbs.add(rs.getString(1));
            }
            System.out.println("库清单: " + dbs);
            for (String db : dbs) {
                String url = base + ";databaseName=" + db;
                try (Connection d = DriverManager.getConnection(url, "yinjia", PASS)) {
                    try (Statement s = d.createStatement();
                         ResultSet rs = s.executeQuery(
                             "SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.yj_form_approval') AND name='self_audit'")) {
                        rs.next();
                        int has = rs.getInt(1);
                        long exists;
                        try (Statement s2 = d.createStatement(); ResultSet r2 = s2.executeQuery("SELECT COUNT(*) FROM dbo.yj_form_approval")) {
                            r2.next(); exists = r2.getLong(1);
                        } catch (Exception ignored) { exists = -1; }
                        if (exists >= 0)
                            System.out.println("  " + db + " : self_audit=" + (has > 0 ? "[有]" : "**[缺]**")
                                + "  yj_form_approval 行数=" + exists);
                    }
                } catch (Exception ignored) { }
            }
        }
    }
}
