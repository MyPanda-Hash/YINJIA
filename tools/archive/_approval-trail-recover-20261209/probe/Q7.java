import java.sql.*;

/** 只读:定位面板物理表 + 检查单据 IJ-2026-12-0013 在 4 个目标库的存在情况。 */
public class Q7 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String[][] targets = { { "127.0.0.1", "HSDZ_MES" }, { "127.0.0.1", "HSDZ_MES_TEST" },
                               { "36.140.66.163", "HSDZ_MES" }, { "36.140.66.163", "HSDZ_MES_TEST" } };
        for (String[] t : targets) {
            String url = "jdbc:sqlserver://" + t[0] + ":1433;databaseName=" + t[1] + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            System.out.println("=== " + t[0] + " / " + t[1] + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT panel_code, panel_name, head_table, line_table FROM dbo.yj_panel WHERE panel_code IN (N'QC_INSP_REC', N'QC_INSP_LOC')")) {
                    while (rs.next()) System.out.println("  panel " + rs.getString(1) + " " + rs.getString(2) + " head=" + rs.getString(3) + " line=" + rs.getString(4));
                }
                for (String tb : new String[] { "qc_insp_rec", "qc_insp_loc", "qc_insp" }) {
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo." + tb + " WHERE 单据编号 = N'IJ-2026-12-0013'")) {
                        rs.next();
                        if (rs.getInt(1) > 0) System.out.println("  ** " + tb + " 命中 " + rs.getInt(1));
                    } catch (Exception ignore) { }
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
