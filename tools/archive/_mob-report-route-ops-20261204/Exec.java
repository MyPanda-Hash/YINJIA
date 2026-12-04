import java.sql.*;

/** 临时写库探针(仅测试账套的一次性夹具):按参数顺序执行多条语句,单事务提交/回滚 --rollback */
public class Exec {
    public static void main(String[] a) throws Exception {
        String db = "HSDZ_MES_TEST";
        boolean rollback = false;
        java.util.List<String> sqls = new java.util.ArrayList<>();
        for (String s : a) {
            if (s.equals("--rollback")) { rollback = true; continue; }
            if (s.startsWith("--db=")) { db = s.substring(5); continue; }
            sqls.add(s);
        }
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=8";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            c.setAutoCommit(false);
            try (Statement st = c.createStatement()) {
                for (String sql : sqls) {
                    boolean isRs = st.execute(sql);
                    if (isRs) {
                        try (ResultSet rs = st.getResultSet()) {
                            ResultSetMetaData m = rs.getMetaData();
                            int n = m.getColumnCount();
                            StringBuilder h = new StringBuilder();
                            for (int i = 1; i <= n; i++) { if (i > 1) h.append(" | "); h.append(m.getColumnLabel(i)); }
                            System.out.println(h);
                            while (rs.next()) {
                                StringBuilder b = new StringBuilder();
                                for (int i = 1; i <= n; i++) { if (i > 1) b.append(" | "); b.append(rs.getString(i)); }
                                System.out.println(b);
                            }
                        }
                    } else {
                        System.out.println("[" + st.getUpdateCount() + " rows] " + sql.replaceAll("\\s+", " ").substring(0, Math.min(120, sql.replaceAll("\\s+", " ").length())));
                    }
                }
            }
            if (rollback) { c.rollback(); System.out.println("-- ROLLBACK"); }
            else { c.commit(); System.out.println("-- COMMIT (" + sqls.size() + " statements)"); }
        }
    }
}
