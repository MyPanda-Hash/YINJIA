import java.sql.*;

/** 只读:找 QC_INSP_REC 的纸面字段与「IJ-2026-12-0013」对应的检验数据记录单号。 */
public class Q14 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT panel_code, group_col, code_col, pk_col, head_table, line_table FROM dbo.yj_panel WHERE panel_code='QC_INSP_REC'")) {
                while (rs.next())
                    System.out.println("panel QC_INSP_REC group=" + rs.getString(2) + " code=" + rs.getString(3) + " pk=" + rs.getString(4)
                        + " head=" + rs.getString(5) + " line=" + rs.getString(6));
            }
            System.out.println("qc_insp_rec 列:");
            StringBuilder sb = new StringBuilder();
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_insp_rec') ORDER BY column_id")) {
                while (rs.next()) sb.append(rs.getString(1)).append(" | ");
            }
            System.out.println("  " + sb);
            // 找引用来料检验单号的重点列
            for (String col : new String[] { "检验单号", "来源单号", "来料检验单号", "单据编号", "单号" }) {
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT TOP 5 [" + col + "] , 物料名称 FROM dbo.qc_insp_rec WHERE [" + col + "] = N'IJ-2026-12-0013'")) {
                    int n = 0;
                    while (rs.next()) { n++; System.out.println("    [" + col + "] -> " + rs.getString(1) + " / " + rs.getString(2)); }
                    if (n > 0) System.out.println("    命中 " + n + " 行 (" + col + ")");
                } catch (Exception ignore) { }
            }
        }
    }
}
