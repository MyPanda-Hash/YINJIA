import java.sql.*;

/** 只读探针:核对两个账套 yj_role_panel 的 recipe 清洗结果与顺序。 */
public class QRecipePerms {
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;loginTimeout=10", USER, PASS)) {
            for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
                System.out.println("=== " + db + " ===");
                try (Statement st = c.createStatement()) {
                    st.execute("USE [" + db + "]");
                    ResultSet rs = st.executeQuery(
                        "SELECT COUNT(*) FROM yj_role_panel " +
                        "WHERE ',' + ISNULL(perms,'') + ',' LIKE '%,recipe,%'");
                    rs.next();
                    System.out.println("rows containing recipe (all panels) = " + rs.getInt(1));
                    rs.close();

                    rs = st.executeQuery(
                        "SELECT id, role_id, panel_code, perms FROM yj_role_panel " +
                        "WHERE id IN (6282,7398,9143,9512,11024) ORDER BY id");
                    while (rs.next()) {
                        System.out.printf("id=%d role_id=%s panel=%s perms=%s%n",
                            rs.getInt(1), rs.getString(2), rs.getString(3), rs.getString(4));
                    }
                    rs.close();

                    rs = st.executeQuery(
                        "SELECT COUNT(*) FROM yj_role_panel rp " +
                        "WHERE OBJECT_ID('yj_role_panel') IS NOT NULL AND ISNULL(rp.perms,'') = N''");
                    rs.next();
                    System.out.println("empty perms rows = " + rs.getInt(1));
                    rs.close();
                }
            }
        }
    }
}
