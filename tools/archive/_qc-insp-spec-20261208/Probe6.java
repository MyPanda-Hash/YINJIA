import java.sql.*;

public class Probe6 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES_TEST";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        String[] qs = {
            "SELECT r.单据编号, r.物料编码, r.物料名称, r.规格型号, r.检验结论, r.来料检验单号, r.不合格品处理单号, d.status FROM qc_insp_rec r LEFT JOIN yj_doc_status d ON d.panel_code='QC_INSP_REC' AND d.doc_no=r.单据编号 WHERE ISNULL(r.asp_cancel,'N')<>'Y' ORDER BY r.id DESC",
            "SELECT t.单据编号, t.产品名称, t.规格型号, t.检验数据记录单号, t.检验单号, ISNULL(t.asp_cancel,'N') AS c FROM qc_tc_in t ORDER BY t.id DESC",
        };
        for (String sql : qs) {
            System.out.println("\n===== " + sql.substring(0, Math.min(40, sql.length())) + " =====");
            try (ResultSet r = s.executeQuery(sql)) {
                ResultSetMetaData m = r.getMetaData();
                StringBuilder h = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) h.append(m.getColumnLabel(i)).append(i < m.getColumnCount() ? " | " : "");
                System.out.println(h);
                while (r.next()) {
                    StringBuilder b = new StringBuilder();
                    for (int i = 1; i <= m.getColumnCount(); i++) { String v = r.getString(i); b.append(v == null ? "<NULL>" : v).append(i < m.getColumnCount() ? " | " : ""); }
                    System.out.println(b);
                }
            }
        }
        c.close();
    }
}
