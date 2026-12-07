import java.sql.*;

/** 只读探针:查两个账套里 不合格品处理单(来料) QC_TC_IN 的单据与「特采理由日期」空值情况。 */
public class Q {
    static final String PW = System.getenv("YINJIA_SQL_PASS") != null ? System.getenv("YINJIA_SQL_PASS") : "Yinjia@2026";

    public static void main(String[] a) throws Exception {
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
            try (Connection c = DriverManager.getConnection(url, "yinjia", PW)) {
                System.out.println("=== " + db + " ===");
                try (Statement s = c.createStatement();
                     ResultSet r = s.executeQuery(
                         "SELECT TOP 12 t.单据编号, ISNULL(t.特采理由日期,N'<NULL>') AS 特采理由日期,"
                       + " ISNULL(t.编制人,N'') AS 编制人,"
                       + " CONVERT(nvarchar(19), t.asp_time1, 120) AS 建立时间"
                       + " FROM qc_tc_in t"
                       + " ORDER BY t.id DESC")) {
                    while (r.next()) {
                        System.out.println(r.getString(1) + " | 日期=" + r.getString(2) + " | 编制=" + r.getString(3)
                                + " | 建=" + r.getString(4));
                    }
                }
                try (Statement s = c.createStatement();
                     ResultSet r = s.executeQuery("SELECT COUNT(*) FROM qc_tc_in")) {
                    if (r.next()) System.out.println("合计 " + r.getInt(1) + " 张");
                }
            } catch (Exception e) {
                System.out.println("[" + db + "] " + e.getMessage());
            }
        }
    }
}
