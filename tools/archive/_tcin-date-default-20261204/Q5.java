import java.sql.*;

/** 只读:找出存有 TCI-2026-12-0001 的表,便于造数清理。 */
public class Q5 {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("--- 含 单据编号 列且命中该单号的表 ---");
            String sql = "SELECT t.name AS tb, col.name AS col FROM sys.tables t"
                    + " JOIN sys.columns col ON col.object_id = t.object_id"
                    + " JOIN sys.types ty ON ty.user_type_id = col.user_type_id"
                    + " WHERE col.name IN (N'单据编号', N'doc_no') AND ty.name IN ('nvarchar','varchar')";
            try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
                while (r.next()) {
                    String tb = r.getString("tb");
                    String col = r.getString("col");
                    try (Statement s2 = c.createStatement();
                         ResultSet r2 = s2.executeQuery("SELECT COUNT(*) FROM [" + tb + "] WHERE [" + col + "] = N'TCI-2026-12-0001'")) {
                        if (r2.next() && r2.getInt(1) > 0) System.out.println(tb + "." + col + " = " + r2.getInt(1));
                    } catch (Exception e) { /* 跳过无法过滤的表 */ }
                }
            }
            System.out.println("--- form_flow_link ---");
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery("SELECT COUNT(*) FROM form_flow_link WHERE source_form_no='TCI-2026-12-0001' OR target_form_no='TCI-2026-12-0001'")) {
                if (r.next()) System.out.println("form_flow_link = " + r.getInt(1));
            } catch (Exception e) { System.out.println("form_flow_link: " + e.getMessage()); }
        }
    }
}
