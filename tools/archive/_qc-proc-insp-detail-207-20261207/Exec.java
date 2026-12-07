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

/**
 * Exec —— 按 GO 分批执行一个迁移脚本(与 tools/DbSync.java 同口径),用于把已存在的脚本
 * 直接补跑/回正到远端服务器库(开发机 DbSync 只连 127.0.0.1)。
 *
 * 用法(在 tools 目录下):
 *   set YINJIA_SQL_HOST=36.140.66.163
 *   java -cp lib/mssql-jdbc.jar archive/_qc-proc-insp-detail-207-20261207/Exec.java <sql文件> <库名> [--apply]
 * 不带 --apply 时只预演(打印批数,不执行)。
 */
public class Exec {
    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("用法: Exec <sql文件> <库名> [--apply]");
            System.exit(2);
        }
        boolean apply = args.length > 2 && "--apply".equals(args[2]);
        String db = args[1];
        String host = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
        String port = System.getenv().getOrDefault("YINJIA_SQL_PORT", "1433");
        String url = "jdbc:sqlserver://" + host + ":" + port + ";databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=15";
        String user = "yinjia";
        String pass = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
        String text = new String(Files.readAllBytes(Path.of(args[0])), StandardCharsets.UTF_8);
        List<String> batches = splitGo(text);
        System.out.println("[db] " + db + " @ " + host + "  batches=" + batches.size() + "  apply=" + apply);
        if (!apply) {
            for (int i = 0; i < batches.size(); i++) {
                String b = batches.get(i).trim();
                System.out.println("  batch " + (i + 1) + ": " + b.substring(0, Math.min(80, b.length())).replace('\n', ' '));
            }
            return;
        }
        try (Connection c = DriverManager.getConnection(url, user, pass)) {
            c.setAutoCommit(true);
            int n = 0;
            for (String b : batches) {
                if (b.trim().isEmpty()) continue;
                n++;
                try (Statement st = c.createStatement()) {
                    boolean has = st.execute(b);
                    while (true) {
                        if (has) {
                            try (ResultSet rs = st.getResultSet()) {
                                ResultSetMetaData m = rs.getMetaData();
                                int cols = m.getColumnCount();
                                while (rs.next()) {
                                    StringBuilder sb = new StringBuilder("  [行] ");
                                    for (int i = 1; i <= cols; i++) {
                                        if (i > 1) sb.append(" | ");
                                        sb.append(rs.getString(i));
                                    }
                                    System.out.println(sb);
                                }
                            }
                        }
                        has = st.getMoreResults();
                        if (!has && st.getUpdateCount() == -1) break;
                    }
                } catch (SQLException e) {
                    System.out.println("[batch " + n + " 失败] " + e.getMessage());
                    System.exit(1);
                }
            }
            System.out.println("[OK] 全部 " + n + " 批执行完成");
        }
    }

    static List<String> splitGo(String text) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (String line : text.split("\r?\n", -1)) {
            if (line.trim().equalsIgnoreCase("GO")) {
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
