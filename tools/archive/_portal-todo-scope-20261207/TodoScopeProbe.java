import java.sql.*;
import java.util.*;

/** 只读探针:核对「待办」下拉的分发口径 = 全局共享 还是 按账号权限。 */
public class TodoScopeProbe {
    static String URL = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";
    static final String USER = "yinjia";
    static final String PASS = "Yinjia@2026";

    public static void main(String[] a) throws Exception {
        if (a.length > 0) URL = URL.replace("databaseName=HSDZ_MES;", "databaseName=" + a[0] + ";");
        System.out.println("### 连接库: " + URL);
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("== 1) 账号与角色 ==");
            q(c, "SELECT username, real_name, is_admin, role_id FROM yj_user ORDER BY is_admin DESC, username");
            for (String u : new String[]{"user", "admin"}) {
                System.out.println("\n== 2) 账号 " + u + " 的审批权面板 (can_approve='Y') ==");
                List<String> mine = strList(c,
                    "SELECT rp.panel_code FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id "
                  + "WHERE u.username=? AND rp.can_approve='Y'", u);
                System.out.println("  数量=" + mine.size() + "  " + mine);
                List<String> view = strList(c,
                    "SELECT rp.panel_code FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id "
                  + "WHERE u.username=? AND rp.perms LIKE '%view%'", u);
                System.out.println("  可见(view)面板数=" + view.size());
            }

            System.out.println("\n== 3) 全库待审单据(不分账号) ==");
            q(c, "SELECT 'pending' k, COUNT(*) n FROM yj_doc_status WHERE ISNULL(pending,'N')='Y' AND ISNULL(canceled,'N')<>'Y' "
               + "UNION ALL SELECT 'modify', COUNT(*) FROM yj_doc_status WHERE ISNULL(modify_state,'')='R' AND ISNULL(canceled,'N')<>'Y' "
               + "UNION ALL SELECT 'delete', COUNT(*) FROM yj_doc_status WHERE ISNULL(deleting,'N')='Y' AND ISNULL(canceled,'N')<>'Y'");
            q(c, "SELECT panel_code, COUNT(*) n FROM yj_doc_status WHERE ISNULL(pending,'N')='Y' AND ISNULL(canceled,'N')<>'Y' GROUP BY panel_code ORDER BY n DESC");

            System.out.println("\n== 4) 按账号口径复算(与 PortalNotificationService.todos 同 SQL) ==");
            for (String u : new String[]{"user", "admin"}) {
                Boolean admin = isAdmin(c, u);
                List<String> panels = admin ? List.of("*") : approverPanels(c, u);
                StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM yj_doc_status WHERE (ISNULL(pending,'N')='Y' OR ISNULL(modify_state,'')='R' OR ISNULL(deleting,'N')='Y') AND ISNULL(canceled,'N')<>'Y'");
                List<Object> args = new ArrayList<>();
                if (!panels.contains("*")) {
                    if (panels.isEmpty()) { System.out.println("  " + u + ": 0(无审批权面板,方法直接返回空)"); continue; }
                    sql.append(" AND panel_code IN (").append(String.join(",", panels.stream().map(p -> "?").toList())).append(")");
                    args.addAll(panels);
                }
                int n = count(c, sql.toString(), args);
                System.out.println("  " + u + " (admin=" + admin + "): 应看到 " + n + " 项");
                if (!panels.contains("*")) {
                    q(c, "SELECT panel_code, doc_no, pending, modify_state, deleting FROM yj_doc_status WHERE (ISNULL(pending,'N')='Y' OR ISNULL(modify_state,'')='R' OR ISNULL(deleting,'N')='Y') AND ISNULL(canceled,'N')<>'Y' AND panel_code IN ("
                        + String.join(",", panels.stream().map(p -> "'" + p.replace("'", "''") + "'").toList()) + ") ORDER BY update_at DESC");
                }
            }

            System.out.println("\n== 5) 待审单据 谁提交/谁该审(看是否按人分发) ==");
            q(c, "SELECT TOP 20 panel_code, doc_no, pending_by, pending_at, approve_node, l2_approver FROM yj_doc_status WHERE ISNULL(pending,'N')='Y' AND ISNULL(canceled,'N')<>'Y' ORDER BY pending_at DESC");

            System.out.println("\n== 6) 面板 approvalNotify 配置(只影响消息,不影响待办) ==");
            q(c, "SELECT panel_code, panel_name FROM yj_panel WHERE config LIKE '%approvalNotify%'");

            System.out.println("\n== 7) 角色-面板审批权分布(谁和谁看到同一批) ==");
            q(c, "SELECT role_id, COUNT(*) panels, MIN(panel_code) sample FROM yj_role_panel WHERE can_approve='Y' GROUP BY role_id ORDER BY role_id");

            System.out.println("\n== 8) 每条待办单据「会被几个账号看到」(管理员恒见 + 该面板 can_approve 账号) ==");
            q(c, "SELECT d.panel_code, d.doc_no, d.pending_at, "
               + " (SELECT COUNT(*) FROM yj_user WHERE is_admin='Y') "
               + " + (SELECT COUNT(DISTINCT u.username) FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id "
               + "     WHERE rp.panel_code=d.panel_code AND rp.can_approve='Y') AS 可见账号数 "
               + "FROM yj_doc_status d WHERE ISNULL(d.pending,'N')='Y' AND ISNULL(d.canceled,'N')<>'Y' ORDER BY d.pending_at DESC");

            System.out.println("\n== 9) 产品信息表(RD_PROD_INFO)谁能审批 ==");
            q(c, "SELECT u.username, u.real_name, u.is_admin FROM yj_user u LEFT JOIN yj_role_panel rp "
               + "ON rp.role_id=u.role_id AND rp.panel_code='RD_PROD_INFO' AND rp.can_approve='Y' "
               + "WHERE u.is_admin='Y' OR rp.panel_code IS NOT NULL ORDER BY u.is_admin DESC, u.username");
            System.out.println("  -- 截图里那几张 PI 单现在的状态 --");
            q(c, "SELECT panel_code, doc_no, pending, modify_state, deleting, canceled, update_at FROM yj_doc_status WHERE doc_no IN ('PI-2026-12-0027','PI-2026-11-0148','PI-2026-11-0150','PI-2026-11-0048','PI-2026-12-0014') ORDER BY doc_no");
        }
    }

    static boolean isAdmin(Connection c, String u) throws SQLException {
        try (PreparedStatement p = c.prepareStatement("SELECT CASE WHEN is_admin='Y' THEN 1 ELSE 0 END FROM yj_user WHERE username=?")) {
            p.setString(1, u);
            try (ResultSet r = p.executeQuery()) { return r.next() && r.getInt(1) == 1; }
        }
    }

    static List<String> approverPanels(Connection c, String u) throws SQLException {
        return strList(c, "SELECT rp.panel_code FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id WHERE u.username=? AND rp.can_approve='Y'", u);
    }

    static List<String> strList(Connection c, String sql, String arg) throws SQLException {
        List<String> out = new ArrayList<>();
        try (PreparedStatement p = c.prepareStatement(sql)) {
            p.setString(1, arg);
            try (ResultSet r = p.executeQuery()) { while (r.next()) out.add(r.getString(1)); }
        }
        return out;
    }

    static int count(Connection c, String sql, List<Object> args) throws SQLException {
        try (PreparedStatement p = c.prepareStatement(sql)) {
            for (int i = 0; i < args.size(); i++) p.setObject(i + 1, args.get(i));
            try (ResultSet r = p.executeQuery()) { return r.next() ? r.getInt(1) : 0; }
        }
    }

    static void q(Connection c, String sql) {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            while (r.next()) {
                StringBuilder b = new StringBuilder("  ");
                for (int i = 1; i <= n; i++) b.append(m.getColumnLabel(i)).append('=').append(r.getString(i)).append(i < n ? " | " : "");
                System.out.println(b);
            }
        } catch (SQLException e) {
            System.out.println("  [SQLERR] " + e.getMessage());
        }
    }
}
