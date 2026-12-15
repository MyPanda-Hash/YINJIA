import java.sql.*;

public class Q {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    static final String USER = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("== DB " + c.getCatalog() + " ==");
            String panels = "'QC_BHG','QC_BHC','QC_BHCP','QC_BHZ','QC_JJF','QC_SCP','QC_LYB','QC_SCY','QC_TC_IN'";
            System.out.println("-- yj_field (sign/date/resp/conclusion) --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT panel_code, col_name, label, editable, hidden, place, seq FROM yj_field WHERE panel_code IN (" + panels
                            + ") AND (col_name LIKE N'%签名%' OR col_name LIKE N'%日期%' OR col_name LIKE N'%责任%'"
                            + " OR col_name LIKE N'%结论%' OR label LIKE N'%签名%' OR label LIKE N'%日期%') ORDER BY panel_code, seq, id")) {
                while (rs.next()) {
                    System.out.println(String.join(" | ", n(rs.getString(1)), n(rs.getString(2)), n(rs.getString(3)),
                            n(rs.getString(4)), n(rs.getString(5)), n(rs.getString(6)), n(rs.getString(7))));
                }
            }
            System.out.println("-- physical cols (sign/date) --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT t.name, c.name, ty.name, c.max_length FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id"
                            + " JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name IN"
                            + " ('qc_bhg','qc_bhc','qc_bhcp','qc_bhz','qc_jjf','qc_scp','qc_lyb','qc_scy','qc_tc_in')"
                            + " AND (c.name LIKE N'%签名%' OR c.name LIKE N'%日期%') ORDER BY t.name, c.column_id")) {
                while (rs.next()) {
                    System.out.println(String.join(" | ", n(rs.getString(1)), n(rs.getString(2)), n(rs.getString(3)), String.valueOf(rs.getInt(4))));
                }
            }
            System.out.println("-- all yj_field cols for QC_SCP --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT col_name, label, editable, hidden, place, seq FROM yj_field WHERE panel_code='QC_SCP' ORDER BY seq, id")) {
                while (rs.next()) {
                    System.out.println(String.join(" | ", n(rs.getString(1)), n(rs.getString(2)), n(rs.getString(3)),
                            n(rs.getString(4)), n(rs.getString(5)), n(rs.getString(6))));
                }
            }
        }
    }
    static String n(String s) { return s == null ? "" : s; }
}
