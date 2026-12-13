import java.sql.*;

/** 只读:12-08 快照里 yj_role_panel 每个角色的授权行数(对比生产现状用)。 */
public class RolePanelBackup {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026");
             Statement s = c.createStatement();
             ResultSet rs = s.executeQuery(
                 "SELECT role_id, COUNT(*) AS n, SUM(CASE WHEN can_approve='Y' THEN 1 ELSE 0 END) AS appr, SUM(CASE WHEN perms IS NULL THEN 1 ELSE 0 END) AS nullPerms " +
                 "FROM dbo.yj_role_panel GROUP BY role_id ORDER BY role_id")) {
            System.out.println("role_id\trows\tapprove\tnullPerms");
            while (rs.next()) System.out.println(rs.getInt(1) + "\t" + rs.getInt(2) + "\t" + rs.getInt(3) + "\t" + rs.getInt(4));
        }
    }
}
