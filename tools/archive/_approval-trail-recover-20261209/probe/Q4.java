import java.sql.*;

/** 只读探针:按单号 IJ-2026-12-0013 定位它在哪个库(本地两账套 + 远端两账套)。 */
public class Q4 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String[] hosts = { "127.0.0.1", "36.140.66.163" };
        String[] dbs = { "HSDZ_MES", "HSDZ_MES_TEST" };
        for (String h : hosts) {
            for (String db : dbs) {
                String url = "jdbc:sqlserver://" + h + ":1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
                try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery(
                             "SELECT COUNT(*) FROM dbo.qc_insp_head WHERE 单据编号 = N'IJ-2026-12-0013'")) {
                        rs.next();
                        int n = rs.getInt(1);
                        String extra = "";
                        if (n > 0) {
                            try (Statement s2 = c.createStatement();
                                 ResultSet r2 = s2.executeQuery(
                                     "SELECT TOP 3 单据编号, 来料日期, 检验结论, 单据状态 FROM dbo.qc_insp_head WHERE 单据编号 = N'IJ-2026-12-0013'")) {
                                while (r2.next()) extra += " | " + r2.getString(1) + " 来料日期=" + r2.getObject(2) + " 结论=" + r2.getString(3);
                            } catch (Exception e) { extra = " (查列失败:" + e.getMessage() + ")"; }
                        }
                        System.out.println(h + " / " + db + " : qc_insp_head 命中 " + n + extra);
                    }
                } catch (Exception e) {
                    System.out.println(h + " / " + db + " : [ERR] " + e.getMessage());
                }
            }
        }
    }
}
