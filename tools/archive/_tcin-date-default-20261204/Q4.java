import java.sql.*;

/** 只读/核对:看测试账套新建的 TCI-2026-12-0001 是否把「特采理由日期」存成当天。 */
public class Q4 {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT 单据编号, ISNULL(特采理由日期, N'<NULL>'), ISNULL(编制人, N''), ISNULL(备注, N'')"
                            + " FROM qc_tc_in WHERE 单据编号 = ?")) {
                ps.setString(1, a.length > 0 ? a[0] : "TCI-2026-12-0001");
                try (ResultSet r = ps.executeQuery()) {
                    while (r.next()) {
                        System.out.println("DB: " + r.getString(1) + " | 特采理由日期=" + r.getString(2)
                                + " | 编制人=" + r.getString(3));
                    }
                }
            }
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery("SELECT doc_no, ISNULL(saved,''), ISNULL(pending,'') FROM yj_doc_status"
                         + " WHERE panel_code='QC_TC_IN' AND doc_no LIKE 'TCI-2026-12%'")) {
                while (r.next()) System.out.println("status: " + r.getString(1) + " saved=" + r.getString(2) + " pending=" + r.getString(3));
            }
        }
    }
}
