import java.sql.*;

public class Q4 {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("== yj_field 批次号 (四单) ==");
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT panel_code, label, col_name, place, seq, visible, hidden, editable, data_type"
                         + " FROM yj_field WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN','PU_ORDER') AND label LIKE N'%批次%' ORDER BY panel_code, place, seq")) {
                while (rs.next()) {
                    System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4)
                            + " | seq=" + rs.getString(5) + " | vis=" + rs.getString(6) + " | hid=" + rs.getString(7)
                            + " | edit=" + rs.getString(8) + " | " + rs.getString(9));
                }
            }
            System.out.println("== 行表 批次号列是否存在 ==");
            for (String t : new String[]{"sl_recv_detail", "qc_insp_detail", "qc_return_detail", "bl_purchase_in", "bl_pu_order"}) {
                try (Statement st = c.createStatement();
                     ResultSet rs = st.executeQuery("SELECT COL_LENGTH('dbo." + t + "','批次号')")) {
                    rs.next();
                    System.out.println(t + " -> " + rs.getString(1));
                }
            }
            System.out.println("== 头表 ==(");
            for (String t : new String[]{"sl_recv", "qc_insp", "qc_return", "bd_purchase_in"}) {
                try (Statement st = c.createStatement();
                     ResultSet rs = st.executeQuery("SELECT COL_LENGTH('dbo." + t + "','批次号')")) {
                    rs.next();
                    System.out.println(t + " -> " + rs.getString(1));
                }
            }
            System.out.println("== sl_recv_detail 批次号抽样(与头对比) ==");
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT TOP 12 h.单据编号, h.批次号 AS headBatch, d.物料编码, d.批次号 AS lineBatch"
                         + " FROM sl_recv h JOIN sl_recv_detail d ON d.单据编号=h.单据编号 WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.id DESC")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | head=" + rs.getString(2) + " | " + rs.getString(3) + " | line=" + rs.getString(4));
            }
            System.out.println("== 四单表名 ==");
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT panel_code, panel_name, head_table, line_table, group_col FROM yj_panel WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN','PU_ORDER')")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4) + " | " + rs.getString(5));
            }
            System.out.println("== form_flow_link 样例 ==");
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT TOP 10 source_panel_code, source_form_no, source_line_key, target_panel_code, target_form_no, batch_no, batch_id FROM form_flow_link ORDER BY id DESC")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4) + " | " + rs.getString(5) + " | batch=" + rs.getString(6) + " | key=" + rs.getString(7));
            }
        }
    }
}
