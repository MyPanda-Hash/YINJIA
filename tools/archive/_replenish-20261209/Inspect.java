import java.sql.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

/** 列出 GD-2026-12-0018 在库里的派生数据(清理前核对)。 */
public class Inspect {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false";
        String no = "GD-2026-12-0018";
        StringBuilder sb = new StringBuilder();
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            String[][] q = {
                    {"plang", "SELECT COUNT(*) FROM plang WHERE pl_no=?"},
                    {"wo_process_line", "SELECT COUNT(*) FROM wo_process_line WHERE 工单号=?"},
                    {"wo_bom", "SELECT COUNT(*) FROM wo_bom WHERE 工单号=?"},
                    {"plang_pc", "SELECT COUNT(*) FROM plang_pc WHERE pl_no=?"},
                    {"qc_first_insp_head", "SELECT COUNT(*) FROM qc_first_insp_head WHERE 工单号=?"},
                    {"qc_proc_insp_head", "SELECT COUNT(*) FROM qc_proc_insp_head WHERE 工单号=?"},
                    {"yj_usage_log", "SELECT COUNT(*) FROM yj_usage_log WHERE doc_no=?"},
                    {"form_flow_link", "SELECT COUNT(*) FROM form_flow_link WHERE target_form_no=? OR source_form_no=?"},
            };
            for (String[] pair : q) {
                try (PreparedStatement ps = c.prepareStatement(pair[1])) {
                    ps.setString(1, no);
                    if (pair[0].equals("form_flow_link")) ps.setString(2, no);
                    try (ResultSet rs = ps.executeQuery()) {
                        rs.next();
                        sb.append(pair[0]).append(" = ").append(rs.getInt(1)).append('\n');
                    }
                } catch (SQLException e) {
                    sb.append(pair[0]).append(" ! ").append(e.getMessage()).append('\n');
                }
            }
            // 首件/功能单号
            try (PreparedStatement ps = c.prepareStatement("SELECT 单据编号 FROM qc_first_insp_head WHERE 工单号=?")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) sb.append("首件单 = ").append(rs.getString(1)).append('\n');
                }
            }
            try (PreparedStatement ps = c.prepareStatement("SELECT 单据编号 FROM qc_proc_insp_head WHERE 工单号=?")) {
                ps.setString(1, no);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) sb.append("功能单 = ").append(rs.getString(1)).append('\n');
                }
            }
        }
        Files.writeString(Path.of("inspect.txt"), sb.toString(), StandardCharsets.UTF_8);
    }
}
