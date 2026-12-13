import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;

/**
 * 一次性、只读探针(2026-12-11 扫码领料分批方案取证)。
 *
 * <p>用法:{@code java Q.java <db> <sqlFile>},SQL 文件里多条语句用 {@code ;} 分隔。
 * 结果按「列名 | 列名 …」竖线表格打印。**只用于取证**,不写库。
 */
public class Q {
    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES";
        String sqlFile = args.length > 1 ? args[1] : "";
        String user = "yinjia";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10";
        String sql = Files.readString(Path.of(sqlFile), StandardCharsets.UTF_8);
        try (Connection c = DriverManager.getConnection(url, user, pass);
             Statement st = c.createStatement()) {
            System.out.println("== " + db + " ==");
            for (String raw : sql.split("(?m)^\\s*GO\\s*$|;\\s*(?=\\S)")) {
                String s = raw.trim();
                if (s.isEmpty()) continue;
                System.out.println("\n--- " + s.replaceAll("\\s+", " ").trim().substring(0, Math.min(120, s.replaceAll("\\s+", " ").trim().length())) + " ---");
                boolean hasRs = st.execute(s);
                if (!hasRs) { System.out.println("(no result set)"); continue; }
                try (ResultSet rs = st.getResultSet()) {
                    ResultSetMetaData md = rs.getMetaData();
                    int n = md.getColumnCount();
                    StringBuilder head = new StringBuilder();
                    for (int i = 1; i <= n; i++) head.append(i > 1 ? " | " : "").append(md.getColumnLabel(i));
                    System.out.println(head);
                    int rows = 0;
                    while (rs.next() && rows < 200) {
                        StringBuilder line = new StringBuilder();
                        for (int i = 1; i <= n; i++) line.append(i > 1 ? " | " : "").append(rs.getString(i));
                        System.out.println(line);
                        rows++;
                    }
                    if (rows == 0) System.out.println("(0 rows)");
                }
            }
        }
    }
}
