import java.sql.*;

/** 只读探针:查「灌料/成型/混料」相关面板与字段,确认当前实现在库里的样子。2026-12-10 */
public class Probe {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT panel_code, panel_name, module_group FROM yj_panel "
                    + "WHERE panel_name LIKE N'%灌%' OR panel_name LIKE N'%成型%' OR panel_name LIKE N'%混料%' "
                    + "ORDER BY panel_code");
            p(c, "SELECT panel_code, label, col_name, place, visible, editable FROM yj_field "
                    + "WHERE label LIKE N'%灌%' OR col_name LIKE N'%灌%' ORDER BY panel_code, seq");
            p(c, "SELECT TOP 5 panel_code, panel_name FROM yj_panel WHERE panel_code LIKE '%DAY%' OR panel_name LIKE N'%日报%'");
            p(c, "SELECT COUNT(*) AS day_report_rows FROM day_report");
            p(c, "SELECT COUNT(*) AS day_report_detail_rows FROM day_report_detail");
            p(c, "SELECT TOP 5 [单据编号],[产品编码],[数量],[灌料重每支],[物料总用量],[工序内容] FROM day_report_detail ORDER BY id DESC");
            p(c, "SELECT COUNT(*) AS mix_list_rows FROM wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'");
            p(c, "SELECT TOP 3 [单据编号],[工单号],[配料批次号],[混料重量],[混料批次] FROM wo_mixing_list ORDER BY id DESC");
        }
    }

    static void p(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (r.next() && rows < 40) {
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
