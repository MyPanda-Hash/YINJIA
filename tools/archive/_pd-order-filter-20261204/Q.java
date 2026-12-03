import java.sql.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

/** 一次性探针:执行一段 SQL(可多语句),按 TSV 打印全部结果集。用法: Q <db> <sqlFile|-> */
public class Q {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String sql = a.length < 2 || "-".equals(a[1]) ? new String(System.in.readAllBytes(), StandardCharsets.UTF_8)
                : Files.readString(Path.of(a[1]), StandardCharsets.UTF_8);
        if (!sql.isEmpty() && sql.charAt(0) == '\uFEFF') sql = sql.substring(1);
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        try (Connection c = DriverManager.getConnection(url, "yinjia", pass)) {
            for (String stmt : sql.split("(?m)^\\s*GO\\s*$")) {
                if (stmt.trim().isEmpty()) continue;
                try (Statement st = c.createStatement()) {
                    boolean hasRs = st.execute(stmt);
                    int n = 0;
                    while (true) {
                        if (hasRs) {
                            try (ResultSet rs = st.getResultSet()) {
                                ResultSetMetaData m = rs.getMetaData();
                                StringBuilder h = new StringBuilder();
                                for (int i = 1; i <= m.getColumnCount(); i++) h.append(i > 1 ? "\t" : "").append(m.getColumnLabel(i));
                                System.out.println(h);
                                while (rs.next()) {
                                    StringBuilder r = new StringBuilder();
                                    for (int i = 1; i <= m.getColumnCount(); i++) r.append(i > 1 ? "\t" : "").append(rs.getString(i));
                                    System.out.println(r);
                                    n++;
                                }
                            }
                        } else {
                            int u = st.getUpdateCount();
                            if (u == -1) break;
                            System.out.println("[update] " + u);
                        }
                        hasRs = st.getMoreResults();
                    }
                    if (n > 0) System.out.println("[rows] " + n);
                }
            }
        }
    }
}
