import java.sql.*;

/** 测试库清理:撤销本次「审批通过」造成的 NG 草稿 + 状态变更。仅 HSDZ_MES_TEST。 */
public class Cleanup {
    public static void main(String[] a) throws Exception {
        String db = "HSDZ_MES_TEST";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        c.setAutoCommit(false);
        Statement s = c.createStatement();

        String ng = "TCI-2026-12-0002";
        String rec = "JYSJ-2026-11-0002";
        // 先打印 rec 行现状(非破坏性)
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 物料编码, 规格型号, 不合格品处理单号, asp_user1, asp_time1, asp_user2, asp_time2 FROM qc_insp_rec WHERE 单据编号='" + rec + "'")) {
            ResultSetMetaData m = r.getMetaData();
            if (r.next()) { for (int i = 1; i <= m.getColumnCount(); i++) System.out.println("before " + m.getColumnLabel(i) + " = " + r.getString(i)); }
        }
        // 删 NG 草稿与其状态
        int n1 = s.executeUpdate("DELETE FROM qc_tc_in WHERE 单据编号='" + ng + "'");
        int n2 = s.executeUpdate("DELETE FROM yj_doc_status WHERE panel_code='QC_TC_IN' AND doc_no='" + ng + "'");
        int n3 = s.executeUpdate("DELETE FROM form_flow_link WHERE source_form_no='" + rec + "' AND target_form_no='" + ng + "'");
        int n4 = s.executeUpdate("DELETE FROM yj_form_approval WHERE form_no='" + rec + "' AND action='APPROVE'");
        int n5 = s.executeUpdate("UPDATE qc_insp_rec SET 不合格品处理单号=NULL WHERE 单据编号='" + rec + "'");
        // 恢复记录状态到「审批中」的提交后原值
        int n6 = s.executeUpdate("UPDATE yj_doc_status SET shr=NULL, shsj=NULL, pending='Y', pending_by='admin', "
                + "pending_at='2026-11-30 04:05:07.14', update_at='2026-11-30 04:05:07.14', saved='Y', archived='N', "
                + "canceled='N', approve_node=1 WHERE panel_code='QC_INSP_REC' AND doc_no='" + rec + "'");
        System.out.println("deleted qc_tc_in=" + n1 + " status=" + n2 + " link=" + n3 + " approval=" + n4
                + " cleared=" + n5 + " restored=" + n6);
        c.commit();
        // 复核
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 不合格品处理单号, asp_user1, asp_time1, asp_user2, asp_time2 FROM qc_insp_rec WHERE 单据编号='" + rec + "'")) {
            ResultSetMetaData m = r.getMetaData();
            if (r.next()) { for (int i = 1; i <= m.getColumnCount(); i++) System.out.println("after " + m.getColumnLabel(i) + " = " + r.getString(i)); }
        }
        try (ResultSet r = s.executeQuery("SELECT COUNT(*) FROM qc_tc_in WHERE 单据编号='" + ng + "'")) { r.next(); System.out.println("ng rows left = " + r.getInt(1)); }
        try (ResultSet r = s.executeQuery("SELECT pending, shr FROM yj_doc_status WHERE panel_code='QC_INSP_REC' AND doc_no='" + rec + "'")) { r.next(); System.out.println("status pending=" + r.getString(1) + " shr=" + r.getString(2)); }
        c.close();
    }
}
