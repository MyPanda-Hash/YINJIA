import java.sql.*;

public class QLeft {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            String[][] checks = {
                    {"sl_recv", "SELECT COUNT(*) FROM sl_recv WHERE 单据编号 IN ('SL-2026-12-0007','SL-2026-12-0008','SL-2026-12-0009')"},
                    {"bd_purchase_in", "SELECT COUNT(*) FROM bd_purchase_in WHERE 单据编号 IN ('PI-2026-12-0003','PI-2026-12-0004')"},
                    {"bd_pu_label", "SELECT COUNT(*) FROM bd_pu_label WHERE 单据编号 LIKE 'MQ-2026-12-%'"},
                    {"yj_batch_no_seq(今日)", "SELECT COUNT(*) FROM yj_batch_no_seq WHERE 日期=CAST(GETDATE() AS date)"},
                    {"yj_doc_batch(探针)", "SELECT COUNT(*) FROM yj_doc_batch WHERE source_form_no IN ('YJ-20260901-03') AND create_time >= CAST(GETDATE() AS date)"},
            };
            for (String[] ch : checks) {
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(ch[1])) {
                    rs.next();
                    System.out.println((rs.getInt(1) == 0 ? "[OK] " : "[残] ") + ch[0] + " = " + rs.getInt(1));
                }
            }
        }
    }
}
