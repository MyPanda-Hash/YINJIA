import java.sql.*;
import java.util.*;

/**
 * 通用只读探针:执行给定 SQL 并竖向打印结果。
 * 用法: java -cp lib/mssql-jdbc.jar archive/_wo-skip-report-20261202/Q.java <db> "<sql>"
 */
public class Q {
    static final String USER = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String sql = a.length > 1 ? a[1] : "SELECT 1 AS ok";
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                ResultSetMetaData md = rs.getMetaData();
                int n = md.getColumnCount();
                int row = 0;
                while (rs.next()) {
                    row++;
                    StringBuilder sb = new StringBuilder();
                    for (int i = 1; i <= n; i++) {
                        sb.append(" | ").append(md.getColumnLabel(i)).append('=')
                          .append(String.valueOf(rs.getObject(i)));
                    }
                    System.out.println("ROW" + row + sb);
                }
                System.out.println("ROWS=" + row);
            }
        }
    }
}
