import java.sql.*;

/** 只读探针:看远端某库的健康度(关键表行数 + yj_form_approval 列清单)。 */
public class Q3 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + DB + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            System.out.println("HOST=" + HOST + " DB=" + DB);
            String[][] t = { { "yj_panel", "面板" }, { "yj_field", "字段" }, { "yj_user", "用户" },
                             { "yj_form_approval", "审批留痕" }, { "yj_doc_status", "单据状态" },
                             { "plang", "工单" }, { "bl_pu_order", "采购订单行" }, { "yj_schema_log", "迁移台账" } };
            for (String[] x : t) {
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo." + x[0])) {
                    rs.next();
                    System.out.printf("  %-28s %s = %d%n", x[1], x[0], rs.getLong(1));
                } catch (Exception e) { System.out.printf("  %-28s %s = [ERR] %s%n", x[1], x[0], e.getMessage()); }
            }
            System.out.println("  --- yj_form_approval 列 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT c.name, t.name, c.max_length FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id " +
                     "WHERE c.object_id=OBJECT_ID('dbo.yj_form_approval') ORDER BY c.column_id")) {
                while (rs.next()) System.out.println("    " + rs.getString(1) + " " + rs.getString(2) + "(" + rs.getInt(3) + ")");
            }
            System.out.println("  --- MAX(yj_schema_log.id) 及最后 5 条 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT TOP 5 id, script_name, applied_at FROM (SELECT id, script AS script_name, applied_at FROM dbo.yj_schema_log) x ORDER BY id DESC")) {
                while (rs.next()) System.out.println("    #" + rs.getInt(1) + " " + rs.getString(2) + " @ " + rs.getObject(3));
            } catch (Exception e) {
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT TOP 5 * FROM dbo.yj_schema_log ORDER BY 1 DESC")) {
                    ResultSetMetaData m = rs.getMetaData();
                    while (rs.next()) {
                        StringBuilder sb = new StringBuilder("    ");
                        for (int i = 1; i <= Math.min(4, m.getColumnCount()); i++) sb.append(rs.getString(i)).append(" | ");
                        System.out.println(sb);
                    }
                }
            }
        }
    }
}
