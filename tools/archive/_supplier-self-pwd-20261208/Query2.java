import java.sql.*;

/** 探针:两账套里名字带「供应商」的面板 / 菜单覆盖行。 */
public class Query2 {
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=8";
            System.out.println("=== " + db);
            try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
                dump(c, "SELECT panel_code, panel_name, module_group FROM yj_panel WHERE panel_name LIKE N'%供应商%'"
                        + " OR panel_code LIKE '%SUPPLIER%' ORDER BY panel_code", "panel");
                dump(c, "SELECT node_key, title, parent_key, sort_no FROM yj_menu_node WHERE title LIKE N'%供应商%'"
                        + " ORDER BY sort_no", "menu");
                dump(c, "SELECT scope, ref_key, locale, text FROM yj_translation WHERE ref_key LIKE N'%供应商%'"
                        + " AND scope='panel' ORDER BY ref_key, locale", "i18n");
            } catch (SQLException e) {
                System.out.println("FAIL " + e.getMessage());
            }
        }
    }

    static void dump(Connection c, String sql, String tag) {
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            int n = 0;
            while (rs.next()) {
                n++;
                int cols = rs.getMetaData().getColumnCount();
                StringBuilder sb = new StringBuilder("  ").append(tag).append(" |");
                for (int i = 1; i <= cols; i++) sb.append(' ').append(rs.getString(i));
                System.out.println(sb);
            }
            System.out.println("  (" + tag + " rows=" + n + ")");
        } catch (SQLException e) {
            System.out.println("  " + tag + " FAIL: " + e.getMessage());
        }
    }
}
