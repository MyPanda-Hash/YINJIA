import java.sql.*;

/** 只读:确认单号 IJ-2026-12-0013 到底在哪个库(用真实列名)。 */
public class Q10 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String[][] targets = { { "127.0.0.1", "HSDZ_MES" }, { "127.0.0.1", "HSDZ_MES_TEST" },
                               { "36.140.66.163", "HSDZ_MES" }, { "36.140.66.163", "HSDZ_MES_TEST" } };
        for (String[] t : targets) {
            String url = "jdbc:sqlserver://" + t[0] + ":1433;databaseName=" + t[1] + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            System.out.println("=== " + t[0] + " / " + t[1] + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                for (String tb : new String[] { "qc_insp_rec", "qc_insp", "qc_insp_rec_detail" }) {
                    String keyCol = null;
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo." + tb + "') AND (name LIKE N'%编号%' OR name LIKE N'%单号%')")) {
                        while (rs.next()) keyCol = rs.getString(1);
                    }
                    if (keyCol == null) continue;
                    long total = -1, hit = -1;
                    try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo." + tb)) { rs.next(); total = rs.getLong(1); }
                    try (PreparedStatement p = c.prepareStatement("SELECT COUNT(*) FROM dbo." + tb + " WHERE [" + keyCol + "] = ?")) {
                        p.setString(1, "IJ-2026-12-0013");
                        try (ResultSet rs = p.executeQuery()) { rs.next(); hit = rs.getLong(1); }
                    }
                    System.out.println("  " + tb + " 列[" + keyCol + "] 总行=" + total + " 命中单号=" + hit);
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
