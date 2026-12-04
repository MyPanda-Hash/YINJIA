// QDumpWh.java —— 导出某角色(默认 ckgl)的 yj_role_panel 全量行,并生成可回滚 SQL
// 用法: java -cp lib/mssql-jdbc.jar archive/_wh-role-align-20261202/QDumpWh.java <db> <host> <roleCode> <outPrefix>
import java.sql.*;
import java.nio.file.*;
import java.util.*;

public class QDumpWh {
    public static void main(String[] a) throws Exception {
        String db = a[0], host = a[1], role = a.length > 2 ? a[2] : "ckgl", prefix = a.length > 3 ? a[3] : "_wh";
        String url = "jdbc:sqlserver://" + host + ":1433;databaseName=" + db + ";encrypt=false;loginTimeout=15";
        StringBuilder tsv = new StringBuilder("role_id\tpanel_code\tperms\tcan_approve\n");
        List<String[]> rows = new ArrayList<>();
        try (Connection c = DriverManager.getConnection(url, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
             PreparedStatement ps = c.prepareStatement(
                     "SELECT role_id, RTRIM(panel_code), ISNULL(perms,''), can_approve FROM dbo.yj_role_panel rp "
                     + "WHERE rp.role_id=(SELECT id FROM dbo.yj_role WHERE role_code=?) ORDER BY RTRIM(panel_code)")) {
            ps.setString(1, role);
            try (ResultSet r = ps.executeQuery()) {
                while (r.next()) {
                    String[] row = {r.getString(1), r.getString(2), r.getString(3), r.getString(4)};
                    rows.add(row);
                    tsv.append(row[0]).append('\t').append(row[1]).append('\t').append(row[2]).append('\t').append(row[3]).append('\n');
                }
            }
        }
        StringBuilder rb = new StringBuilder();
        rb.append("/* 回滚:").append(db).append(" 角色 ").append(role).append(" 的 yj_role_panel 复原为 ")
          .append(rows.size()).append(" 行(2026-12-02 对齐仓库审核之前的快照) */\n");
        rb.append("SET NOCOUNT ON;\nDECLARE @r int = (SELECT id FROM dbo.yj_role WHERE role_code=N'").append(role).append("');\n");
        rb.append("DELETE FROM dbo.yj_role_panel WHERE role_id = @r;\n");
        for (String[] row : rows) {
            rb.append("INSERT INTO dbo.yj_role_panel (role_id, panel_code, perms, can_approve) VALUES (@r, N'")
              .append(row[1].replace("'", "''")).append("', N'")
              .append(row[2].replace("'", "''")).append("', N'")
              .append(row[3]).append("');\n");
        }
        rb.append("GO\n");
        Path dir = Paths.get("archive/_wh-role-align-20261202");
        Files.createDirectories(dir);
        Files.writeString(dir.resolve(prefix + "-" + role + "-before.tsv"), tsv.toString());
        Files.writeString(dir.resolve(prefix + "-" + role + "-rollback.sql"), rb.toString());
        System.out.println("rows=" + rows.size() + " -> " + dir.resolve(prefix + "-" + role + "-before.tsv"));
    }
}
