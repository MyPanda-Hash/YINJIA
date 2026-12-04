import java.sql.*;

/**
 * _Q.java — 一次性只读探针(混料记录纸面 20261206 任务):把 SQL 当参数跑,按 td;th 打印结果行。
 *
 * 用法(在 tools/archive/_mix-paper-20261206 下):
 *   java -cp ..\..\lib\mssql-jdbc.jar _Q.java "SELECT ..." [数据库名]
 * 数据库名默认 HSDZ_MES(可用第二个参数切 HSDZ_MES_TEST)。
 * 只读用途:本探针不做任何写操作。
 */
public class _Q {
    public static void main(String[] args) throws Exception {
        if (args.length == 0) {
            System.out.println("need sql");
            return;
        }
        String db = args.length > 1 ? args[1] : "HSDZ_MES";
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        try (Connection c = DriverManager.getConnection(url, "yinjia", pass);
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(args[0])) {
            ResultSetMetaData md = rs.getMetaData();
            int n = md.getColumnCount();
            StringBuilder head = new StringBuilder();
            for (int i = 1; i <= n; i++) {
                if (i > 1) head.append(" | ");
                head.append(md.getColumnLabel(i));
            }
            System.out.println(head);
            int rows = 0;
            while (rs.next()) {
                StringBuilder sb = new StringBuilder();
                for (int i = 1; i <= n; i++) {
                    if (i > 1) sb.append(" | ");
                    Object o = rs.getObject(i);
                    sb.append(o == null ? "" : String.valueOf(o));
                }
                System.out.println(sb);
                rows++;
            }
            System.out.println("[rows] " + rows);
        }
    }
}
