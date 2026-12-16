import java.sql.*;

public class Q4 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            System.out.println("-- qc_bhc_cp columns --");
            try (ResultSet rs = st.executeQuery("SELECT c.name, ty.name, c.max_length FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name='qc_bhc_cp' ORDER BY c.column_id")) {
                while (rs.next()) System.out.println(n(rs.getString(1)) + " | " + n(rs.getString(2)) + " | " + rs.getInt(3));
            }
            System.out.println("-- QC_BHCP yj_field --");
            try (ResultSet rs = st.executeQuery("SELECT col_name, label, editable, hidden, place, seq FROM yj_field WHERE panel_code='QC_BHCP' ORDER BY seq, id")) {
                while (rs.next()) System.out.println(n(rs.getString(1)) + " | " + n(rs.getString(2)) + " | " + n(rs.getString(3)) + " | " + n(rs.getString(4)) + " | " + n(rs.getString(5)) + " | " + n(rs.getString(6)));
            }
        }
    }
    static String n(String s) { return s == null ? "" : s; }
}
