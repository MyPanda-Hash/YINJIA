import java.sql.*;
import java.nio.file.*;
import java.util.*;

/**
 * 一次性探针:只读打印 SQL 查询结果(UTF-8 输出)。
 * 用法:java -cp lib/mssql-jdbc.jar archive/_mixbom-status-20261210/Q.java <库名> <sql文件>
 * ⚠ 只读:拒绝任何 INSERT/UPDATE/DELETE/MERGE/DROP/TRUNCATE/ALTER/CREATE 关键字。
 */
public class Q {
    public static void main(String[] a) throws Exception {
        String db = a[0];
        String sql = Files.readString(Path.of(a[1]), java.nio.charset.StandardCharsets.UTF_8);
        String upper = sql.toUpperCase(Locale.ROOT);
        for (String bad : new String[]{"INSERT ", "UPDATE ", "DELETE ", "MERGE ", "DROP ", "TRUNCATE", "ALTER ", "CREATE "}) {
            if (upper.contains(bad)) throw new IllegalStateException("只读探针拒绝执行含 " + bad + " 的脚本");
        }
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", System.getenv("YINJIA_SQL_PASS"));
             Statement st = c.createStatement()) {
            boolean has = st.execute(sql);
            int set = 1;
            while (true) {
                if (has) {
                    try (ResultSet rs = st.getResultSet()) {
                        ResultSetMetaData m = rs.getMetaData();
                        StringBuilder h = new StringBuilder();
                        for (int i = 1; i <= m.getColumnCount(); i++) h.append(i > 1 ? " | " : "").append(m.getColumnLabel(i));
                        System.out.println(h);
                        System.out.println("-".repeat(Math.max(10, h.length())));
                        int n = 0;
                        while (rs.next()) {
                            StringBuilder r = new StringBuilder();
                            for (int i = 1; i <= m.getColumnCount(); i++) r.append(i > 1 ? " | " : "").append(rs.getString(i));
                            System.out.println(r);
                            n++;
                        }
                        System.out.println("(" + n + " 行)");
                    }
                } else if (st.getUpdateCount() == -1) break;
                has = st.getMoreResults();
                set++;
            }
        }
    }
}
