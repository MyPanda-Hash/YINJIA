import java.sql.*;

public class Q8 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            try (ResultSet rs = st.executeQuery("SELECT panel_code, col_name, editable, hidden FROM yj_field WHERE panel_code IN ('QC_BHG','QC_LYB','QC_SCY','QC_BHC','QC_BHCP','QC_BHZ','QC_JJF','QC_SCP') AND col_name IN (N'填写人',N'编制人',N'审核人',N'审批人',N'异常描述签名',N'原因分析签名',N'改善对策签名',N'效果跟踪签名',N'品质部意见签名') ORDER BY panel_code, col_name")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | editable=" + rs.getString(3) + " | hidden=" + rs.getString(4));
            }
        }
    }
}
