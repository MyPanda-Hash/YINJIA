import java.sql.*;

/** 只读探针 6:半成品领料件数 + 混料记录最新 5 行 + DAY_REPORT 单头。2026-12-10 */
public class Probe6 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT COUNT(*) AS 半成品领料行数 FROM wo_semi_pick WHERE ISNULL(asp_cancel,'N')<>'Y'");
            p(c, "SELECT TOP 5 [单据编号],[工单号],[工单行号],[物料编号],[计划用量],[实际用量],[物料批次],[配料批次号],[混料重量],[混料批次],[确认人] "
                    + "FROM wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
            p(c, "SELECT TOP 3 * FROM day_report");
        }
    }

    static void p(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (r.next() && rows < 20) {
                StringBuilder b = new StringBuilder("   ");
                for (int i = 1; i <= n; i++) {
                    String v = r.getString(i);
                    if (v == null || v.isEmpty()) continue;
                    b.append(m.getColumnLabel(i)).append("=").append(v).append(" | ");
                }
                System.out.println(b);
                rows++;
            }
            if (rows == 0) System.out.println("   (0 rows)");
        } catch (Exception e) {
            System.out.println("   [ERR] " + e.getMessage());
        }
    }
}
