import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;

/**
 * Q —— 只读探针:执行一个 .sql 文件(可多条语句),每个结果集按 TSV 打到 stdout。
 * 用法(在 tools 目录下):
 *   java -cp lib/mssql-jdbc.jar archive/_qc-proc-insp-detail-207-20261207/Q.java <sql文件> [库名]
 */
public class Q {
    public static void main(String[] args) throws Exception {
        if (args.length < 1) {
            System.err.println("用法: Q <sql文件> [库名]");
            System.exit(2);
        }
        String db = args.length > 1 ? args[1]
                : System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
        String host = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
        String port = System.getenv().getOrDefault("YINJIA_SQL_PORT", "1433");
        String url = "jdbc:sqlserver://" + host + ":" + port + ";databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        String user = "yinjia";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        String sql = new String(Files.readAllBytes(Path.of(args[0])), StandardCharsets.UTF_8);
        System.out.println("[db] " + db);
        try (Connection c = DriverManager.getConnection(url, user, pass);
             Statement st = c.createStatement()) {
            boolean has = st.execute(sql);
            int set = 0;
            while (true) {
                if (has) {
                    try (ResultSet rs = st.getResultSet()) {
                        set++;
                        ResultSetMetaData m = rs.getMetaData();
                        int n = m.getColumnCount();
                        System.out.println("--- result " + set);
                        StringBuilder head = new StringBuilder();
                        for (int i = 1; i <= n; i++) {
                            if (i > 1) head.append('\t');
                            head.append(m.getColumnLabel(i));
                        }
                        System.out.println(head);
                        int rows = 0;
                        while (rs.next()) {
                            StringBuilder sb = new StringBuilder();
                            for (int i = 1; i <= n; i++) {
                                if (i > 1) sb.append('\t');
                                String v = rs.getString(i);
                                sb.append(v == null ? "" : v.replace("\t", " ").replace("\r", " ").replace("\n", " "));
                            }
                            System.out.println(sb);
                            rows++;
                        }
                        System.err.println("[result " + set + " rows] " + rows);
                    }
                } else {
                    System.err.println("[update count] " + st.getUpdateCount());
                }
                has = st.getMoreResults();
                if (!has && st.getUpdateCount() == -1) break;
            }
        }
    }
}
