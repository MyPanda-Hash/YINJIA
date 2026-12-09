import java.sql.*;
import java.util.*;

public class Q {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES")
            + ";encrypt=false;trustServerCertificate=true";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("== DB " + c.getCatalog() + " ==");
            q(c, "送料暂收单:每单不同物料数分布",
              "SELECT cnt AS 物料数, COUNT(*) AS 单数 FROM (SELECT h.单据编号, COUNT(DISTINCT l.物料编码) AS cnt FROM sl_recv h JOIN sl_recv_b l ON l.单据编号 = h.单据编号 GROUP BY h.单据编号) t GROUP BY cnt ORDER BY cnt");
            q(c, "sl_recv 头批次号分布(前15)", "SELECT TOP 15 批次号, COUNT(*) AS n FROM sl_recv GROUP BY 批次号 ORDER BY n DESC");
            q(c, "bd_pu_label 批次号分布(前15)", "SELECT TOP 15 批次号, COUNT(*) AS n FROM bd_pu_label GROUP BY 批次号 ORDER BY n DESC");
            q(c, "qr_batch_registry 行数", "SELECT COUNT(*) AS n FROM qr_batch_registry");
            q(c, "qw 表名含 batch/seq", "SELECT name FROM sys.tables WHERE name LIKE '%batch%' OR name LIKE '%seq%' ORDER BY name");
            q(c, "bl_pu_label 列", "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('bl_pu_label') ORDER BY column_id");
            q(c, "bd_pu_label 列", "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('bd_pu_label') ORDER BY column_id");
            q(c, "yj_doc_batch 列", "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('yj_doc_batch') ORDER BY column_id");
            q(c, "sl_recv 头列", "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('sl_recv') ORDER BY column_id");
        }
    }

    static void q(Connection c, String title, String sql) {
        System.out.println("\n== " + title + " ==");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
            System.out.println(h);
            int r = 0;
            while (rs.next() && r++ < 60) {
                StringBuilder s = new StringBuilder();
                for (int i = 1; i <= n; i++) s.append(rs.getString(i)).append(i < n ? " | " : "");
                System.out.println(s);
            }
        } catch (Exception e) {
            System.out.println("[ERR] " + e.getMessage());
        }
    }
}
