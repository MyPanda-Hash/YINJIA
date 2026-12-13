import java.sql.*;

/** 只读:生产库当前 用户/角色/角色面板权限 状态。 */
public class OrgNow {
    static final String PROD = "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(PROD, "yinjia", "Yinjia@2026")) {
            String[][] q = {
                { "用户数/管理员数/角色空", "SELECT CAST(COUNT(*) AS varchar(10)) + ' / ' + CAST(SUM(CASE WHEN is_admin='Y' THEN 1 ELSE 0 END) AS varchar(10)) + ' / ' + CAST(SUM(CASE WHEN role_id IS NULL THEN 1 ELSE 0 END) AS varchar(10)) FROM dbo.yj_user" },
                { "角色数", "SELECT CAST(COUNT(*) AS varchar(10)) FROM dbo.yj_role" },
                { "角色面板行数", "SELECT CAST(COUNT(*) AS varchar(10)) FROM dbo.yj_role_panel" },
                { "部门数", "SELECT CAST(COUNT(*) AS varchar(10)) FROM dbo.yj_dept" },
            };
            for (String[] x : q) {
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(x[1])) {
                    rs.next(); System.out.println("  " + x[0] + " : " + rs.getString(1));
                }
            }
            System.out.println("  --- 用户(id/账号/姓名/管理员/角色/部门/启用) ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT id, username, real_name, is_admin, role_id, dept_id, enabled FROM dbo.yj_user ORDER BY id")) {
                while (rs.next())
                    System.out.printf("    %-4d %-16s %-10s admin=%-2s role=%-5s dept=%-4s en=%s%n",
                        rs.getInt(1), rs.getString(2), nz(rs.getString(3)), nz(rs.getString(4)),
                        String.valueOf(rs.getObject(5)), String.valueOf(rs.getObject(6)), nz(rs.getString(7)));
            }
            System.out.println("  --- 角色 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT id, role_code, role_name, is_admin FROM dbo.yj_role ORDER BY id")) {
                while (rs.next())
                    System.out.printf("    %-4d %-18s %-14s admin=%s%n", rs.getInt(1), rs.getString(2), nz(rs.getString(3)), nz(rs.getString(4)));
            }
            System.out.println("  --- 每个角色的面板授权行数 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT role_id, COUNT(*) AS n FROM dbo.yj_role_panel GROUP BY role_id ORDER BY role_id")) {
                boolean any = false;
                while (rs.next()) { any = true; System.out.println("    role " + rs.getInt(1) + " -> " + rs.getInt(2) + " 行"); }
                if (!any) System.out.println("    （空）");
            }
        }
    }
    static String nz(String s) { return s == null ? "" : s; }
}
