// QWhMeta.java —— 服务器/本地版本与 yj_role_panel 结构(只读)
import java.sql.*;
public class QWhMeta {
    public static void main(String[] a) throws Exception {
        for (String spec : a) {
            String[] p = spec.split("\\|");
            String url = "jdbc:sqlserver://" + p[0] + ":1433;databaseName=" + p[1] + ";encrypt=false;loginTimeout=15";
            System.out.println("==== " + spec + " ====");
            try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
                 Statement s = c.createStatement()) {
                q(s, "SELECT @@VERSION AS v");
                q(s, "SELECT name, compatibility_level, collation_name FROM sys.databases WHERE name IN (DB_NAME(),'HSDZ_MES','HSDZ_MES_TEST')");
                q(s, "SELECT c.name, t.name ty, c.max_length, c.is_nullable FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_role_panel')");
                q(s, "SELECT i.name, i.is_primary_key FROM sys.indexes i WHERE i.object_id=OBJECT_ID('yj_role_panel')");
                q(s, "SELECT definition FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('yj_role_panel')");
            }
        }
    }
    static void q(Statement s, String sql) {
        try (ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = 0;
            while (r.next()) {
                StringBuilder sb = new StringBuilder("  ");
                for (int i = 1; i <= m.getColumnCount(); i++) sb.append(m.getColumnLabel(i)).append("=").append(r.getString(i)).append(" | ");
                System.out.println(sb);
                n++;
            }
            if (n == 0) System.out.println("  (0 rows)");
        } catch (SQLException e) { System.out.println("  (err) " + e.getMessage()); }
    }
}
