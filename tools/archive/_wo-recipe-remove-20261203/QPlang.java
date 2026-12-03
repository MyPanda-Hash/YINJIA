import java.sql.*;

/** 只读探针:plang 行数 + pl_date 分布,确认生产工单默认 15 天窗口 0 条是否属实。 */
public class QPlang {
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;loginTimeout=10", USER, PASS)) {
            for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
                System.out.println("=== " + db + " ===");
                try (Statement st = c.createStatement()) {
                    st.execute("USE [" + db + "]");
                    ResultSet rs = st.executeQuery(
                        "SELECT COUNT(*) total, SUM(CASE WHEN pl_date >= '2026-11-19' AND pl_date < '2026-12-04' THEN 1 ELSE 0 END) in_window, " +
                        "MIN(pl_date) minp, MAX(pl_date) maxp FROM plang WHERE ISNULL(asp_cancel,'N') <> 'Y'");
                    rs.next();
                    System.out.println("total=" + rs.getInt(1) + " in 11-19..12-03 = " + rs.getInt(2)
                        + " min=" + rs.getString(3) + " max=" + rs.getString(4));
                    rs.close();
                    rs = st.executeQuery(
                        "SELECT TOP 5 pl_no, pl_xc, CONVERT(varchar(19), pl_date, 120) pd, scx FROM plang " +
                        "WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY pl_date DESC");
                    while (rs.next()) {
                        System.out.println("no=" + rs.getString(1) + " xc=" + rs.getString(2) + " pl_date=" + rs.getString(3) + " line=" + rs.getString(4));
                    }
                    rs.close();
                }
            }
        }
    }
}
