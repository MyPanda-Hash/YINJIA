import java.sql.*;

/**
 * _X.java — 一次性**造数/清理**探针(混料记录纸面 20261206 任务)。
 *
 * 用法(在 tools/archive/_mix-paper-20261206 下):
 *   java -cp ..\..\lib\mssql-jdbc.jar _X.java "INSERT/UPDATE/DELETE ..." [数据库名]
 * 数据库名默认 HSDZ_MES_TEST(**默认打测试库,避免误写正式账**);
 * 传 HSDZ_MES 才会写正式库,本任务用不到。
 */
public class _X {
    public static void main(String[] args) throws Exception {
        if (args.length == 0) { System.out.println("need sql"); return; }
        String db = args.length > 1 ? args[1] : "HSDZ_MES_TEST";
        if (!db.startsWith("HSDZ_MES_TEST")) {
            System.out.println("[REFUSED] 本探针只允许打测试库(收到 " + db + ")");
            return;
        }
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        try (Connection c = DriverManager.getConnection(url, "yinjia", pass);
             Statement st = c.createStatement()) {
            boolean hasRs = st.execute(args[0]);
            if (hasRs) {
                try (ResultSet rs = st.getResultSet()) {
                    ResultSetMetaData md = rs.getMetaData();
                    while (rs.next()) {
                        StringBuilder sb = new StringBuilder();
                        for (int i = 1; i <= md.getColumnCount(); i++) {
                            if (i > 1) sb.append(" | ");
                            sb.append(rs.getObject(i));
                        }
                        System.out.println(sb);
                    }
                }
            } else {
                System.out.println("[updated] " + st.getUpdateCount());
            }
        }
    }
}
