import java.sql.*;

/** 冒烟:在事务里按后端同样列顺序 INSERT 一行(含 self_audit),读回后整体回滚,不留数据。 */
public class S {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            System.out.println("=== " + db + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                c.setAutoCommit(false);
                try {
                    int n = 0;
                    try (PreparedStatement p = c.prepareStatement(
                            "INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, self_audit, create_time) " +
                            "VALUES (?,?,?,?,?,?,?,?,SYSDATETIME())")) {
                        p.setString(1, "QC_INSP_REC"); p.setString(2, "SMOKE-SELF-AUDIT"); p.setString(3, "APPROVE");
                        p.setString(4, "APPROVED"); p.setInt(5, 1); p.setString(6, "smoke"); p.setString(7, "自审冒烟");
                        p.setString(8, "Y");
                        n = p.executeUpdate();
                    }
                    try (Statement s = c.createStatement();
                         ResultSet rs = s.executeQuery("SELECT panel_code, form_no, action, result, self_audit FROM yj_form_approval WHERE form_no='SMOKE-SELF-AUDIT'")) {
                        while (rs.next())
                            System.out.println("  回读: " + rs.getString(1) + " / " + rs.getString(2) + " / " + rs.getString(3)
                                + " / " + rs.getString(4) + " / self_audit=" + rs.getString(5));
                    }
                    System.out.println("  INSERT 行数=" + n + " ⇒ 通过");
                } finally {
                    c.rollback();
                }
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM yj_form_approval")) {
                    rs.next(); System.out.println("  回滚后行数 = " + rs.getLong(1) + "(应仍为 0,无残留)");
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
