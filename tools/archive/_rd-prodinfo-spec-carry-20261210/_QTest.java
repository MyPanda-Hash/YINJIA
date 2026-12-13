import java.sql.*;

/** 只读取证：测试账套里这两个物料的规格型号（2026-12-10）。 */
public class _QTest {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            q(c, "SELECT [存货编码],[存货名称],[规格型号],[所属类别] FROM bs_inv WHERE [存货编码] IN (N'YJ-KBL-012',N'C-78-10',N'YJ-KG-D09')");
            q(c, "SELECT TOP 5 d.[单据编号], d.[序号], d.[物料编号], d.[物料名称], d.[尺寸规格] FROM rd_prod_info_detail d ORDER BY d.id DESC");
            q(c, "SELECT COUNT(*) AS 商品数, SUM(CASE WHEN ISNULL([规格型号],N'')=N'' THEN 1 ELSE 0 END) AS 无规格 FROM bs_inv");
        }
    }
    static void q(Connection c, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData(); int n = m.getColumnCount();
            for (int i = 1; i <= n; i++) System.out.print(m.getColumnLabel(i) + (i < n ? " | " : "\n"));
            int rows = 0;
            while (r.next() && rows < 40) {
                for (int i = 1; i <= n; i++) System.out.print((r.getString(i) == null ? "NULL" : r.getString(i)) + (i < n ? " | " : "\n"));
                rows++;
            }
            System.out.println("[" + rows + " rows]\n");
        } catch (Exception e) { System.out.println("!! " + e.getMessage() + "\n"); }
    }
}
