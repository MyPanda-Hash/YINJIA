import java.sql.*;

/** 只读:找截图里那批 PI 单落在哪(产品信息表 vs 采购入库)。 */
public class PiDocProbe {
    static String URL = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        if (a.length > 0) URL = URL.replace("databaseName=HSDZ_MES;", "databaseName=" + a[0] + ";");
        System.out.println("### " + a[0]);
        try (Connection c = DriverManager.getConnection(URL, "yinjia", "Yinjia@2026")) {
            q(c, "SELECT panel_code, doc_no, pending, modify_state, update_at FROM yj_doc_status WHERE doc_no LIKE 'PI-2026-12-%' OR doc_no LIKE 'PI-2026-11-01%' OR doc_no LIKE 'PI-2026-11-0048' ORDER BY doc_no");
            System.out.println("-- 面板 ==");
            q(c, "SELECT panel_code, panel_name, head_table FROM yj_panel WHERE panel_name LIKE N'%产品信息表%' OR panel_code='RD_PROD_INFO'");
            System.out.println("-- 产品信息表头表里的单号 ==");
            q(c, "SELECT TOP 12 单据编号, 备用1, asp_time1 FROM rd_prod_info ORDER BY asp_time1 DESC");
            System.out.println("-- 待审 16 项可能的来源:12-02 当天有更新的 doc_status ==");
            q(c, "SELECT panel_code, doc_no, pending, modify_state, deleting, update_at FROM yj_doc_status WHERE update_at >= '2026-12-01' ORDER BY update_at DESC");
        }
    }

    static void q(Connection c, String sql) {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount(), rows = 0;
            while (r.next()) {
                rows++;
                StringBuilder b = new StringBuilder("  ");
                for (int i = 1; i <= n; i++) b.append(m.getColumnLabel(i)).append('=').append(r.getString(i)).append(i < n ? " | " : "");
                System.out.println(b);
            }
            if (rows == 0) System.out.println("  (0 行)");
        } catch (SQLException e) {
            System.out.println("  [SQLERR] " + e.getMessage());
        }
    }
}
