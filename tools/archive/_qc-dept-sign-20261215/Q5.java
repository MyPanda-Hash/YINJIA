import java.sql.*;

public class Q5 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            try (ResultSet rs = st.executeQuery("SELECT panel_code, col_name, data_type, place, seq, width, editable, required, hidden, visible FROM yj_field WHERE panel_code='QC_TC_IN' AND col_name IN (N'品质部签名',N'品质部日期',N'研发签名',N'研发日期',N'特采理由日期',N'申请人') ORDER BY seq, id")) {
                while (rs.next()) {
                    System.out.println(String.join(" | ", rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10)));
                }
            }
        }
    }
}
