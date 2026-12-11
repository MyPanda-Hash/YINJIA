import java.sql.*;

/**
 * 一次性探针:跑一条 SQL 并打印结果(工单物料表取数核对用,2026-12-11)。
 * 用法:java -cp ../../lib/mssql-jdbc.jar Q.java "SELECT ..."   (在 tools/archive/_wo-bom-sheet-20261211 下)
 * 库名可用 -DYINJIA_SQL_DB 覆盖(默认 HSDZ_MES)。
 */
public class Q {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10";
        String sql = a.length > 0 ? a[0] : "SELECT 1 AS x";
        try (Connection c = DriverManager.getConnection(url, "yinjia",
                System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
             Statement st = c.createStatement()) {
            boolean has = st.execute(sql);
            if (!has) { System.out.println("(no result set)"); return; }
            try (ResultSet rs = st.getResultSet()) {
                ResultSetMetaData m = rs.getMetaData();
                int n = m.getColumnCount();
                StringBuilder h = new StringBuilder();
                for (int i = 1; i <= n; i++) h.append(i > 1 ? " | " : "").append(m.getColumnLabel(i));
                System.out.println(h);
                System.out.println("-".repeat(Math.min(120, h.length())));
                int rows = 0;
                while (rs.next()) {
                    StringBuilder b = new StringBuilder();
                    for (int i = 1; i <= n; i++) {
                        Object v = rs.getObject(i);
                        String s = v == null ? "NULL" : String.valueOf(v);
                        if (s.length() > 70) s = s.substring(0, 70) + "…";
                        b.append(i > 1 ? " | " : "").append(s);
                    }
                    System.out.println(b);
                    rows++;
                    if (rows >= 200) { System.out.println("…(截断 200 行)"); break; }
                }
                System.out.println("(" + rows + " rows)  db=" + db);
            }
        }
    }
}
