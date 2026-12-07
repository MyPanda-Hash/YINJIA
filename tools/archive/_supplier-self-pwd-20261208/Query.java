import java.sql.*;

/** 探针:查两账套的供应商账号现状(账号/供应商/启停/是否有口令/建号人/最后更新)。 */
public class Query {
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=8";
            System.out.println("=== " + db);
            try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                        "SELECT a.id, a.username, a.supplier_code, ISNULL(g.mc,'') AS name, a.enabled,"
                                + " CASE WHEN ISNULL(a.password_hash,'') = '' THEN 'N' ELSE 'Y' END AS hasPwd,"
                                + " ISNULL(a.create_by,'') AS creator, CONVERT(varchar(19),a.create_at,120) AS created,"
                                + " ISNULL(a.update_by,'') AS updater, CONVERT(varchar(19),a.update_at,120) AS updated"
                                + " FROM yj_supplier_account a LEFT JOIN dm_gf g ON g.dm = a.supplier_code"
                                + " ORDER BY a.id")) {
                    int n = 0;
                    while (rs.next()) {
                        n++;
                        System.out.printf("id=%s user=%s sup=%s name=%s enabled=%s pwd=%s creator=%s at=%s upd=%s/%s%n",
                                rs.getObject(1), rs.getString(2), rs.getString(3), rs.getString(4),
                                rs.getObject(5), rs.getString(6), rs.getString(7), rs.getString(8),
                                rs.getString(9), rs.getString(10));
                    }
                    System.out.println("total=" + n);
                }
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                        "SELECT TOP 5 CONVERT(varchar(19),created_at,120) t, user_name, real_name, event_type,"
                                + " panel_name, action_name, doc_no FROM yj_usage_log"
                                + " WHERE user_name IN (SELECT username FROM yj_supplier_account) ORDER BY id DESC")) {
                    while (rs.next()) System.out.println("log " + rs.getString(1) + " " + rs.getString(2)
                            + " " + rs.getString(3) + " " + rs.getString(4) + " " + rs.getString(5));
                } catch (SQLException e) {
                    System.out.println("usage log fail: " + e.getMessage());
                }
            } catch (SQLException e) {
                System.out.println("FAIL " + e.getMessage());
            }
        }
    }
}
