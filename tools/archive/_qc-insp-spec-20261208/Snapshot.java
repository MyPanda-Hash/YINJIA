import java.sql.*;

public class Snapshot {
    public static void main(String[] a) throws Exception {
        String db = "HSDZ_MES_TEST";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        System.out.println("===== yj_doc_status JYSJ-2026-11-0002 =====");
        try (ResultSet r = s.executeQuery("SELECT * FROM yj_doc_status WHERE panel_code='QC_INSP_REC' AND doc_no='JYSJ-2026-11-0002'")) {
            ResultSetMetaData m = r.getMetaData();
            if (r.next()) for (int i = 1; i <= m.getColumnCount(); i++) System.out.println(m.getColumnLabel(i) + " = " + r.getString(i));
        }
        System.out.println("\n===== yj_form_approval JYSJ-2026-11-0002 =====");
        try (ResultSet r = s.executeQuery("SELECT id, panel_code, form_no, action, result, node_no, operator, create_time FROM yj_form_approval WHERE form_no='JYSJ-2026-11-0002' ORDER BY id")) {
            while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4)+" | "+r.getString(5)+" | "+r.getString(6)+" | "+r.getString(7)+" | "+r.getString(8));
        }
        System.out.println("\n===== form_flow_link source JYSJ-2026-11-0002 =====");
        try (ResultSet r = s.executeQuery("SELECT id, target_panel_code, target_form_no, link_status FROM form_flow_link WHERE source_form_no='JYSJ-2026-11-0002' ORDER BY id")) {
            while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4));
        }
        System.out.println("\n===== qc_tc_in max id =====");
        try (ResultSet r = s.executeQuery("SELECT MAX(id) AS maxid FROM qc_tc_in")) { r.next(); System.out.println(r.getInt(1)); }
        System.out.println("\n===== qc_insp_rec 不合格品处理单号 =====");
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 不合格品处理单号 FROM qc_insp_rec WHERE 单据编号='JYSJ-2026-11-0002'")) { r.next(); System.out.println(r.getString(1)+" | "+r.getString(2)); }
        c.close();
    }
}
