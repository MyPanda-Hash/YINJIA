import java.sql.*;

/** 只读:12-08 快照里的 用户→角色 映射(用于恢复被打回「普通用户」的角色分配)。 */
public class OrgBackup {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026")) {
            System.out.println("  --- 角色 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT id, role_code, role_name, is_admin FROM dbo.yj_role ORDER BY id")) {
                while (rs.next())
                    System.out.printf("    %-5d %-18s %-12s admin=%s%n", rs.getInt(1), rs.getString(2), nz(rs.getString(3)), nz(rs.getString(4)));
            }
            System.out.println("  --- 用户 → 角色 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT u.id, u.username, u.real_name, u.is_admin, u.role_id, ISNULL(r.role_name, ''), u.dept_id, u.enabled " +
                     "FROM dbo.yj_user u LEFT JOIN dbo.yj_role r ON r.id = u.role_id ORDER BY u.id")) {
                while (rs.next())
                    System.out.printf("    %-4d %-16s %-10s admin=%-2s role=%-5s %-12s dept=%-4s en=%s%n",
                        rs.getInt(1), rs.getString(2), nz(rs.getString(3)), nz(rs.getString(4)),
                        String.valueOf(rs.getObject(5)), rs.getString(6), String.valueOf(rs.getObject(7)), nz(rs.getString(8)));
            }
        }
    }
    static String nz(String s) { return s == null ? "" : s; }
}
