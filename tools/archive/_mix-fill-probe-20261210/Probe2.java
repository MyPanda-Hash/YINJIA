import java.sql.*;

/** 只读探针 2:工序档案/路线/报工字段,确认「灌料」是否作为工序存在。2026-12-10 */
public class Probe2 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT TOP 40 * FROM bs_op");
            p(c, "SELECT TOP 10 r.[路线编号], ISNULL(r.[路线名称],'') AS 路线名称, d.[工序序], d.[工序] "
                    + "FROM bs_route r LEFT JOIN bs_route_detail d ON d.[路线编号]=r.[路线编号] ORDER BY r.[路线编号], d.[工序序]");
            p(c, "SELECT TOP 20 panel_code, panel_name FROM yj_panel WHERE panel_name LIKE N'%报工%' OR panel_code LIKE '%REPORT%'");
            p(c, "SELECT panel_code, label, col_name, place FROM yj_field WHERE panel_code='WO_REPORT_LIST' ORDER BY seq");
        }
    }

    static void p(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (r.next() && rows < 80) {
                StringBuilder b = new StringBuilder("   ");
                for (int i = 1; i <= n; i++) b.append(m.getColumnLabel(i)).append("=").append(r.getString(i)).append(" | ");
                System.out.println(b);
                rows++;
            }
            if (rows == 0) System.out.println("   (0 rows)");
        } catch (Exception e) {
            System.out.println("   [ERR] " + e.getMessage());
        }
    }
}
