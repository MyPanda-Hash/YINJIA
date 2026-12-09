import java.sql.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** 导出 12-08 快照的 用户→角色 映射到 TSV(给 PowerShell 驱动 API 用)。 */
public class DumpRoleMap {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        String out = a.length > 0 ? a[0] : "D:\\workspace\\yinjia\\_scratch\\role-map.tsv";
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026");
             Statement s = c.createStatement();
             ResultSet rs = s.executeQuery(
                 "SELECT u.id, u.username, u.real_name, u.is_admin, u.role_id, ISNULL(r.role_name,''), ISNULL(r.role_code,''), u.dept_id, u.enabled " +
                 "FROM dbo.yj_user u LEFT JOIN dbo.yj_role r ON r.id = u.role_id ORDER BY u.id");
             BufferedWriter w = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(out), StandardCharsets.UTF_8))) {
            w.write("id\tusername\treal_name\tis_admin\trole_id\trole_name\trole_code\tdept_id\tenabled\n");
            int n = 0;
            while (rs.next()) {
                w.write(rs.getInt(1) + "\t" + rs.getString(2) + "\t" + nz(rs.getString(3)) + "\t" + nz(rs.getString(4)) + "\t"
                        + nz(String.valueOf(rs.getObject(5))) + "\t" + rs.getString(6) + "\t" + rs.getString(7) + "\t"
                        + nz(String.valueOf(rs.getObject(8))) + "\t" + nz(rs.getString(9)) + "\n");
                n++;
            }
            w.flush();
            System.out.println("写出 " + n + " 行 -> " + out);
        }
    }
    static String nz(String s) { return s == null ? "" : s; }
}
