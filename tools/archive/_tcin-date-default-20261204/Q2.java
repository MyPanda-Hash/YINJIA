import java.sql.*;

/** 只读探针:yj_doc_status 列名 + QC_TC_IN 各单状态。 */
public class Q2 {
    public static void main(String[] a) throws Exception {
        String pw = "Yinjia@2026";
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
            try (Connection c = DriverManager.getConnection(url, "yinjia", pw)) {
                System.out.println("=== " + db + " ===");
                StringBuilder cols = new StringBuilder();
                try (Statement s = c.createStatement();
                     ResultSet r = s.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('yj_doc_status') ORDER BY column_id")) {
                    while (r.next()) cols.append(r.getString(1)).append(',');
                }
                System.out.println("cols: " + cols);
                try (Statement s = c.createStatement();
                     ResultSet r = s.executeQuery(
                         "SELECT doc_no, ISNULL([state],N'') , ISNULL([status],N'') FROM yj_doc_status WHERE panel_code='QC_TC_IN'")) {
                    while (r.next()) System.out.println(r.getString(1) + " | " + r.getString(2) + " | " + r.getString(3));
                } catch (Exception e) {
                    System.out.println("state/status query failed: " + e.getMessage());
                }
            } catch (Exception e) {
                System.out.println("[" + db + "] " + e.getMessage());
            }
        }
    }
}
