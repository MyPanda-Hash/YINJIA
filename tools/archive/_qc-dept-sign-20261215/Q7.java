import java.sql.*;

public class Q7 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026")); Statement st = c.createStatement()) {
            System.out.println("== " + c.getCatalog() + " ==");
            String[][] qs = {
                {"qc_bhc", "SELECT TOP 3 单据编号, 产品开发部性能签名, 产品开发部性能日期, 产品开发部工艺签名, 产品开发部工艺日期, 销售部签名, 销售部日期, CONVERT(varchar(19), asp_time1, 120) FROM qc_bhc ORDER BY id DESC"},
                {"qc_bhc_cp", "SELECT TOP 3 单据编号, 产品开发部性能签名, 产品开发部性能日期, 产品开发部工艺签名, 产品开发部工艺日期, 销售部签名, 销售部日期, CONVERT(varchar(19), asp_time1, 120) FROM qc_bhc_cp ORDER BY id DESC"},
                {"qc_bhz", "SELECT TOP 3 单据编号, 研发部签名, 研发部日期, 产品开发部签名, 产品开发部日期, CONVERT(varchar(19), asp_time1, 120) FROM qc_bhz ORDER BY id DESC"},
                {"qc_jjf", "SELECT TOP 3 单据编号, 产品开发部性能签名, 产品开发部性能日期, 产品开发部工艺签名, 产品开发部工艺日期, 品质部签名, 品质部日期, CONVERT(varchar(19), asp_time1, 120) FROM qc_jjf ORDER BY id DESC"},
                {"qc_scp", "SELECT TOP 3 单据编号, 研发部签名, 研发部日期, 产品开发部签名, 产品开发部日期, 品质部签名, 品质部日期, CONVERT(varchar(19), asp_time1, 120) FROM qc_scp ORDER BY id DESC"},
            };
            for (String[] q : qs) {
                System.out.println("-- " + q[0] + " --");
                try (ResultSet rs = st.executeQuery(q[1])) {
                    int n = rs.getMetaData().getColumnCount();
                    while (rs.next()) {
                        StringBuilder sb = new StringBuilder();
                        for (int i = 1; i <= n; i++) sb.append(i > 1 ? " | " : "").append(rs.getString(i));
                        System.out.println(sb);
                    }
                } catch (SQLException e) { System.out.println("ERR " + e.getMessage()); }
            }
        }
    }
}
