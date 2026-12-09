import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 一次性 SQL 执行器（数据清理专用，比 tools/SqlRunner.java 多打印每个结果集）。
 * 用法: java -cp lib/mssql-jdbc.jar RunScript.java <url> <user> <pass> <file.sql>
 * 特性: UTF-8、按 GO 分批、同一连接（#临时表跨批保留）、逐结果集打印、遇错中止。
 */
public class RunScript {
    public static void main(String[] args) throws Exception {
        String url = args[0], user = args[1], pass = args[2];
        Path file = Path.of(args[3]);
        String raw = Files.readString(file, StandardCharsets.UTF_8);
        if (raw.startsWith("\uFEFF")) raw = raw.substring(1);
        List<String> batches = splitGo(raw);
        try (Connection c = DriverManager.getConnection(url, user, pass)) {
            System.out.println("[connected] " + c.getMetaData().getDatabaseProductName() + " "
                    + c.getMetaData().getDatabaseProductVersion() + " db=" + c.getCatalog());
            try (Statement st = c.createStatement()) {
                st.setQueryTimeout(600);
                for (String b : batches) {
                    String sql = b.trim();
                    if (sql.isEmpty()) continue;
                    System.out.println("---- batch ----");
                    boolean isRs = st.execute(sql);
                    int guard = 0;
                    while (true) {
                        if (isRs) {
                            try (ResultSet rs = st.getResultSet()) {
                                ResultSetMetaData md = rs.getMetaData();
                                int cols = md.getColumnCount();
                                int n = 0;
                                while (rs.next()) {
                                    StringBuilder sb = new StringBuilder("  | ");
                                    for (int i = 1; i <= cols; i++) {
                                        String v = rs.getString(i);
                                        sb.append(v == null ? "" : v).append(" | ");
                                    }
                                    System.out.println(sb);
                                    n++;
                                }
                                if (n == 0) System.out.println("  (0 rows)");
                            }
                        } else {
                            int cnt = st.getUpdateCount();
                            if (cnt >= 0) System.out.println("  (" + cnt + " rows affected)");
                        }
                        isRs = st.getMoreResults();
                        if (!isRs && st.getUpdateCount() == -1) break;
                        if (++guard > 10000) break;
                    }
                }
            }
            System.out.println("[OK] " + file.getFileName() + " (" + batches.size() + " batches)");
        } catch (SQLException e) {
            System.out.println("[SQL FAIL] " + e.getMessage());
            System.exit(1);
        }
    }

    static List<String> splitGo(String sql) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (String line : sql.split("\r?\n", -1)) {
            String t = line.trim();
            if (t.matches("(?i)GO(\\s+\\d+)?")) {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(line).append('\n');
            }
        }
        out.add(cur.toString());
        return out;
    }
}
