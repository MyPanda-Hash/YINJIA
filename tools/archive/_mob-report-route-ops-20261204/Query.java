import java.sql.*;

/** 临时只读探针:执行一条 SELECT 并打印结果(不属仓库工具,放 _scratch) */
public class Query {
    public static void main(String[] a) throws Exception {
        String sql = a[0];
        String db = a.length > 1 ? a[1] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=8";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) { if (i > 1) h.append(" | "); h.append(m.getColumnLabel(i)); }
            System.out.println(h);
            int rows = 0;
            while (rs.next()) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= n; i++) {
                    if (i > 1) b.append(" | ");
                    String v = rs.getString(i);
                    b.append(v == null ? "<null>" : v);
                }
                System.out.println(b);
                rows++;
            }
            System.out.println("-- rows: " + rows);
        }
    }
}
