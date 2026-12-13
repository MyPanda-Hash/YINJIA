import java.sql.*;

/** 只读探针 3:面板名 + 工单行上的成型配方列。2026-12-10 */
public class Probe3 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT panel_code, panel_name, module_group FROM yj_panel WHERE panel_code IN ('RD_MOLD_PROC','RD_X_SINTER','MIX_BOM','WO_MIXING_LIST','DAY_REPORT','SEMI_PRINT')");
            p(c, "SELECT TOP 3 [单据编号],[产品编号],[产品名称],[版本号],[理论最低灌料重量g],[理论灌料中间值g],[理论最高灌料重量g],[理论水分] FROM rd_mold_proc_head ORDER BY id DESC");
            p(c, "SELECT TOP 3 pl_no, pl_xc, dm, [成型配方单号], [成型配方版本] FROM plang WHERE ISNULL([成型配方单号],N'')<>N'' ORDER BY id DESC");
        }
    }

    static void p(Connection c, String sql) {
        System.out.println("-- " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (r.next() && rows < 30) {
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
