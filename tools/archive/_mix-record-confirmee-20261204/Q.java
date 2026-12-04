import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.sql.*;

/**
 * 一次性只读探针:直连服务器/本地 SQL Server 跑一条 SELECT 并打印结果(UTF-8)。
 *
 * 用法(Windows):java -Dstdout.encoding=UTF-8 -cp tools\lib\mssql-jdbc.jar _scratch\q-mix-20261208\Q.java "<SQL>"
 * 环境变量:YJ_HOST / YJ_PORT / YJ_USER / YJ_PASS / YJ_DB(默认读 deploy/winrm/config.json 那套服务器账号)
 */
public class Q {
    public static void main(String[] a) throws Exception {
        String host = env("YJ_HOST", "36.140.66.163");
        String port = env("YJ_PORT", "1433");
        String user = env("YJ_USER", "yinjia");
        String pass = env("YJ_PASS", "Yinjia@2026");
        String db = env("YJ_DB", "HSDZ_MES");
        String sql = a.length > 0 ? a[0] : "SELECT 1 AS ok";
        String url = "jdbc:sqlserver://" + host + ":" + port + ";databaseName=" + db
                + ";encrypt=true;trustServerCertificate=true;loginTimeout=15";
        PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        try (Connection c = DriverManager.getConnection(url, user, pass);
             Statement st = c.createStatement()) {
            st.setQueryTimeout(60);
            boolean has = st.execute(sql);
            if (!has) {
                out.println("rows=" + st.getUpdateCount());
                return;
            }
            try (ResultSet rs = st.getResultSet()) {
                ResultSetMetaData m = rs.getMetaData();
                int n = m.getColumnCount();
                StringBuilder h = new StringBuilder();
                for (int i = 1; i <= n; i++) h.append(i > 1 ? " | " : "").append(m.getColumnLabel(i));
                out.println(h);
                out.println("-".repeat(Math.min(h.length(), 200)));
                int rows = 0;
                while (rs.next()) {
                    rows++;
                    StringBuilder b = new StringBuilder();
                    for (int i = 1; i <= n; i++) {
                        Object v = rs.getObject(i);
                        b.append(i > 1 ? " | " : "").append(v == null ? "<null>" : String.valueOf(v));
                    }
                    out.println(b);
                }
                out.println("(" + rows + " rows)");
            }
        }
    }

    private static String env(String k, String d) {
        String v = System.getenv(k);
        return v == null || v.isBlank() ? d : v;
    }
}
