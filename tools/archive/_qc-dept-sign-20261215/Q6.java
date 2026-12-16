import java.sql.*;

public class Q6 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            System.out.println("== " + c.getCatalog() + " ==");
            try (ResultSet rs = st.executeQuery("SELECT TOP 5 单据编号, 单据日期, 研发部签名, 研发部日期, 产品开发部签名, 产品开发部日期, 品质部签名, 品质部日期, 责任人, 编制人, asp_user1, CONVERT(varchar(19), asp_time1, 120) FROM qc_scp ORDER BY id DESC")) {
                while (rs.next()) {
                    StringBuilder sb = new StringBuilder();
                    for (int i = 1; i <= 12; i++) sb.append(i > 1 ? " | " : "").append(rs.getString(i));
                    System.out.println(sb);
                }
            }
        }
    }
}
