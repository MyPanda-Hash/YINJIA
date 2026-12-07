import java.sql.*;

/** 只读探针:QC_TC_IN 各单的 pending/saved/canceled/archived/deleting。 */
public class Q3 {
    public static void main(String[] a) throws Exception {
        String pw = "Yinjia@2026";
        for (String db : new String[] { "HSDZ_MES_TEST", "HSDZ_MES" }) {
            String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
            try (Connection c = DriverManager.getConnection(url, "yinjia", pw)) {
                System.out.println("=== " + db + " ===");
                try (Statement s = c.createStatement();
                     ResultSet r = s.executeQuery(
                         "SELECT doc_no, ISNULL(pending,'') AS pending, ISNULL(saved,'') AS saved,"
                       + " ISNULL(canceled,'') AS canceled, ISNULL(archived,'') AS archived,"
                       + " ISNULL(deleting,'') AS deleting, ISNULL(pending_by,N'') AS pending_by"
                       + " FROM yj_doc_status WHERE panel_code='QC_TC_IN' ORDER BY doc_no")) {
                    while (r.next()) {
                        System.out.println(r.getString("doc_no") + " | pending=" + r.getString("pending")
                                + " saved=" + r.getString("saved") + " canceled=" + r.getString("canceled")
                                + " archived=" + r.getString("archived") + " deleting=" + r.getString("deleting")
                                + " by=" + r.getString("pending_by"));
                    }
                }
            } catch (Exception e) {
                System.out.println("[" + db + "] " + e.getMessage());
            }
        }
    }
}
