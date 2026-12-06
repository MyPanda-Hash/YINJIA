import java.sql.*;

/** 迁移后核对:两列/两字段/回填计数。 */
public class Verify {
    static void q(Statement s, String title, String sql) throws Exception {
        System.out.println("\n===== " + title + " =====");
        try (ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
            System.out.println(h);
            int rows = 0;
            while (r.next() && rows < 50) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= n; i++) { String v = r.getString(i); b.append(v == null ? "<NULL>" : v).append(i < n ? " | " : ""); }
                System.out.println(b);
                rows++;
            }
            if (rows == 0) System.out.println("(0 行)");
        }
    }
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        q(s, "列", "SELECT t.name AS tbl, c.name AS col, TYPE_NAME(c.user_type_id) AS typ, c.max_length FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id WHERE c.name=N'规格型号' AND t.name IN (N'qc_insp_rec',N'qc_tc_in')");
        q(s, "字段", "SELECT panel_code, col_name, label, place, seq, width, editable, required, visible, hidden FROM yj_field WHERE panel_code IN (N'QC_INSP_REC',N'QC_TC_IN') AND col_name=N'规格型号'");
        q(s, "检验数据记录计数", "SELECT COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM qc_insp_rec WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q(s, "不合格品处理单计数", "SELECT COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM qc_tc_in WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q(s, "检验数据记录样本", "SELECT TOP 12 单据编号, 物料编码, 物料名称, 规格型号, 来料检验单号 FROM qc_insp_rec WHERE ISNULL(asp_cancel,N'N')<>N'Y' ORDER BY id DESC");
        q(s, "不合格品处理单样本", "SELECT TOP 12 单据编号, 产品名称, 规格型号, 检验单号, 检验数据记录单号 FROM qc_tc_in WHERE ISNULL(asp_cancel,N'N')<>N'Y' ORDER BY id DESC");
        c.close();
    }
}
