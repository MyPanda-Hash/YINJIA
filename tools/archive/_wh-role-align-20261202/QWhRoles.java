// QWhRoles.java —— 仓库管理(ckgl) vs 仓库审核(cksh) 权限/面板盘点(只读)
// 用法(在 tools 目录): java -cp lib/mssql-jdbc.jar archive/_wh-role-align-20261202/QWhRoles.java HSDZ_MES
import java.sql.*;
import java.nio.file.*;
import java.util.*;

public class QWhRoles {
    static final String URL = "jdbc:sqlserver://%s:1433;databaseName=%s;encrypt=false;loginTimeout=15";

    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String host = a.length > 1 ? a[1] : "127.0.0.1";
        System.out.println("target " + host + " / " + db);
        StringBuilder sb = new StringBuilder("# host=" + host + " DB=" + db + "\n");
        try (Connection c = DriverManager.getConnection(String.format(URL, host, db),
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
             Statement s = c.createStatement()) {

            sb.append("\n== yj_role (ckgl/cksh) ==\n");
            rs(s, sb, "SELECT id, role_code, role_name, is_admin FROM yj_role WHERE role_code IN ('ckgl','cksh') ORDER BY id", 10);

            Map<String, Integer> ids = new LinkedHashMap<>();
            try (ResultSet r = s.executeQuery("SELECT id, role_code FROM yj_role WHERE role_code IN ('ckgl','cksh')")) {
                while (r.next()) ids.put(r.getString(2), r.getInt(1));
            }

            Map<Integer, Map<String, String[]>> grants = new LinkedHashMap<>();
            for (Map.Entry<String, Integer> e : ids.entrySet()) {
                Map<String, String[]> m = new TreeMap<>();
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT RTRIM(panel_code), ISNULL(perms,''), ISNULL(can_approve,'') FROM yj_role_panel WHERE role_id=?")) {
                    ps.setInt(1, e.getValue());
                    try (ResultSet r = ps.executeQuery()) {
                        while (r.next()) m.put(r.getString(1), new String[]{r.getString(2), r.getString(3)});
                    }
                }
                grants.put(e.getValue(), m);
                sb.append("\n== yj_role_panel ").append(e.getKey()).append(" (").append(e.getValue())
                        .append(") n=").append(m.size()).append(" ==\n");
                for (Map.Entry<String, String[]> g : m.entrySet()) {
                    sb.append("  ").append(g.getKey()).append(" | ").append(g.getValue()[0])
                            .append(" | approve=").append(g.getValue()[1]).append("\n");
                }
            }

            if (ids.size() == 2) {
                Map<String, String[]> A = grants.get(ids.get("ckgl"));
                Map<String, String[]> B = grants.get(ids.get("cksh"));
                sb.append("\n== 差异 ==\n");
                Set<String> all = new TreeSet<>();
                all.addAll(A.keySet()); all.addAll(B.keySet());
                for (String p : all) {
                    String[] x = A.get(p), y = B.get(p);
                    if (x == null) { sb.append("  仅 cksh 有: ").append(p).append(" | ").append(y[0]).append(" | approve=").append(y[1]).append("\n"); continue; }
                    if (y == null) { sb.append("  仅 ckgl 有: ").append(p).append(" | ").append(x[0]).append(" | approve=").append(x[1]).append("\n"); continue; }
                    if (!x[0].equals(y[0]) || !x[1].equals(y[1])) {
                        sb.append("  不同: ").append(p).append("  ckgl=[").append(x[0]).append("/").append(x[1])
                                .append("]  cksh=[").append(y[0]).append("/").append(y[1]).append("]\n");
                    }
                }
            }

            sb.append("\n== 角色下的账号 ==\n");
            rs(s, sb, "SELECT u.id, u.username, u.real_name, u.enabled, u.is_admin, r.role_code FROM yj_user u "
                    + "LEFT JOIN yj_role r ON r.id=u.role_id WHERE r.role_code IN ('ckgl','cksh') ORDER BY u.id", 50);

            sb.append("\n== 最近新增账号(id 最大 15 个) ==\n");
            rs(s, sb, "SELECT TOP 15 u.id, u.username, u.real_name, u.enabled, u.is_admin, r.role_code, r.role_name "
                    + "FROM yj_user u LEFT JOIN yj_role r ON r.id=u.role_id ORDER BY u.id DESC", 20);

            sb.append("\n== yj_user 行数 / 全部账号(按角色) ==\n");
            rs(s, sb, "SELECT r.role_code, r.role_name, COUNT(*) AS n FROM yj_user u LEFT JOIN yj_role r ON r.id=u.role_id GROUP BY r.role_code, r.role_name ORDER BY n DESC", 40);

            sb.append("\n== 手机端相关面板(panel_code like %MOBILE% / %SCAN%) ==\n");
            rs(s, sb, "SELECT panel_code, panel_name, module_group FROM yj_panel WHERE panel_code LIKE '%MOBILE%' OR panel_code LIKE '%SCAN%' ORDER BY panel_code", 30);
            sb.append("\n== 页面级虚拟面板 PagePanel 无表;查 yj_role_panel 里非 yj_panel 的码(仅两角色) ==\n");
            for (Map.Entry<String, Integer> e : ids.entrySet()) {
                rs(s, sb, "SELECT DISTINCT RTRIM(rp.panel_code) pc FROM yj_role_panel rp WHERE rp.role_id=" + e.getValue()
                        + " AND NOT EXISTS (SELECT 1 FROM yj_panel p WHERE RTRIM(p.panel_code)=RTRIM(rp.panel_code)) ORDER BY pc", 60);
            }
        }
        Files.createDirectories(Paths.get("archive/_wh-role-align-20261202"));
        Path out = Paths.get("archive/_wh-role-align-20261202/_q-"
                + (host.equals("127.0.0.1") ? "local" : host.replace('.', '_')) + "-" + db + ".txt");
        Files.writeString(out, sb.toString());
        System.out.println("written " + out);
    }

    static void rs(Statement s, StringBuilder sb, String sql, int max) {
        try (ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = 0;
            while (r.next()) {
                sb.append("  ");
                for (int i = 1; i <= m.getColumnCount(); i++) sb.append(m.getColumnLabel(i)).append("=").append(r.getString(i)).append(" | ");
                sb.append("\n");
                if (++n >= max) break;
            }
            if (n == 0) sb.append("  (0 rows)\n");
        } catch (SQLException e) {
            sb.append("  (err) ").append(e.getMessage()).append("\n");
        }
    }
}
