import java.sql.*;

/** 只读探针 4:烧结工艺清单 灌料三值 填充率 + 混料记录列 + 半成品件数。2026-12-10 */
public class Probe4 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== DB: " + db + " ==");
            p(c, "SELECT COUNT(*) AS 总单数, SUM(CASE WHEN ISNULL(理论最高灌料重量g,N'')<>N'' THEN 1 ELSE 0 END) AS 有最高灌料重量,"
                    + " SUM(CASE WHEN ISNULL(理论水分,N'')<>N'' THEN 1 ELSE 0 END) AS 有理论水分"
                    + " FROM rd_mold_proc_head WHERE ISNULL(asp_cancel,'N')<>'Y'");
            p(c, "SELECT TOP 5 [单据编号],[产品编号],[理论最低灌料重量g],[理论灌料中间值g],[理论最高灌料重量g],[理论水分] "
                    + "FROM rd_mold_proc_head WHERE ISNULL(理论最高灌料重量g,N'')<>N'' ORDER BY id DESC");
            p(c, "SELECT TOP 5 单据编号,产品编号,行序,物料编号,添加比例,单支含量g,理论最高灌料重量g,超额数量 "
                    + "FROM bs_mix_bom WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
            p(c, "SELECT COUNT(*) AS 半成品件数 FROM wo_semi_print WHERE ISNULL(asp_cancel,'N')<>'Y'");
            p(c, "SELECT TOP 5 混料单号,序号,重量,批次号,物料编码 FROM wo_semi_print ORDER BY id DESC");
            p(c, "SELECT COUNT(*) AS 成型报工行数 FROM scjl WHERE gxdm=N'成型' AND ISNULL(asp_cancel,'N')<>'Y'");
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
