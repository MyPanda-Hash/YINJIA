import java.sql.*;

public class Q3 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            System.out.println("-- translations ref_key LIKE 签名/日期 --");
            try (ResultSet rs = st.executeQuery("SELECT scope, ref_key, locale, text FROM yj_translation WHERE ref_key LIKE N'%签名%' OR ref_key LIKE N'%日期%' ORDER BY ref_key, locale")) {
                while (rs.next()) System.out.println(n(rs.getString(1)) + " | " + n(rs.getString(2)) + " | " + n(rs.getString(3)) + " | " + n(rs.getString(4)));
            }
            System.out.println("-- total translations --");
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM yj_translation")) { rs.next(); System.out.println(rs.getInt(1)); }
        }
    }
    static String n(String s) { return s == null ? "" : s; }
}
