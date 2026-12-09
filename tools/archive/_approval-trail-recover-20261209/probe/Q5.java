import java.sql.*;

/** 只读探针:找 QC_INSP 面板的物理表 + 该单号在各库的存在情况。 */
public class Q5 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String[][] targets = { { "127.0.0.1", "HSDZ_MES" }, { "127.0.0.1", "HSDZ_MES_TEST" },
                               { "36.140.66.163", "HSDZ_MES" }, { "36.140.66.163", "HSDZ_MES_TEST" } };
        for (String[] t : targets) {
            String url = "jdbc:sqlserver://" + t[0] + ":1433;databaseName=" + t[1] + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                String table = null;
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT TOP 3 code, panel_name, table_name, view_name FROM dbo.yj_panel WHERE code LIKE N'%INSP%REC%' OR panel_name LIKE N'%检验数据记录%'")) {
                    while (rs.next()) System.out.println("  " + t[0] + "/" + t[1] + " panel " + rs.getString(1) + " = " + rs.getString(2) + " table=" + rs.getString(3) + " view=" + rs.getString(4));
                } catch (Exception e) { System.out.println("  panel query err: " + e.getMessage()); }
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT name FROM sys.tables WHERE name LIKE 'qc%insp%'")) {
                    while (rs.next()) System.out.println("    table: " + rs.getString(1));
                }
                // 直接查所有含该单号的候选表
                for (String tb : new String[] { "qc_insp_req", "qc_insp", "qc_insp_rec", "qc_insp_rec_head", "qc_insp_record" }) {
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo." + tb + " WHERE 单据编号 = N'IJ-2026-12-0013'")) {
                        rs.next();
                        System.out.println("    " + t[0] + "/" + t[1] + " " + tb + " -> " + rs.getInt(1));
                    } catch (Exception ignore) { }
                }
            } catch (Exception e) { System.out.println(t[0] + "/" + t[1] + " [ERR] " + e.getMessage()); }
        }
    }
}
