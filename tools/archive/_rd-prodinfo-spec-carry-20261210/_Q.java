import java.sql.*;

/** 只读取证：产品信息表 BOM 行的 尺寸规格 为何没带出（2026-12-10）。 */
public class _Q {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("=== DB " + db + " ===");

            System.out.println("\n--- 1) 商品档案里的这两个物料 ---");
            q(c, "SELECT [存货编码],[存货名称],[规格型号],[所属类别],[计量单位] FROM bs_inv "
                    + "WHERE [存货编码] IN (N'YJ-KBL-012',N'C-78-10')");

            System.out.println("\n--- 2) 建库以来 BOM 明细(rd_prod_info_detail) 的 尺寸规格 填充情况 ---");
            q(c, "SELECT COUNT(*) AS 行数, "
                    + "SUM(CASE WHEN ISNULL([尺寸规格],N'')=N'' THEN 1 ELSE 0 END) AS 空规格, "
                    + "SUM(CASE WHEN ISNULL([物料编号],N'')<>N'' AND ISNULL([尺寸规格],N'')=N'' THEN 1 ELSE 0 END) AS 有编码无规格 "
                    + "FROM rd_prod_info_detail");

            System.out.println("\n--- 3) 最近 15 行 BOM 明细 ---");
            q(c, "SELECT TOP 15 d.[单据编号], d.[序号], d.[物料编号], d.[物料名称], "
                    + "LEFT(ISNULL(d.[尺寸规格],N''),40) AS 尺寸规格 "
                    + "FROM rd_prod_info_detail d ORDER BY d.[单据编号] DESC, d.[序号]");

            System.out.println("\n--- 4) 该单(客户料号 633000096)的 BOM 明细 ---");
            q(c, "SELECT d.[单据编号], d.[序号], d.[物料编号], d.[物料名称], d.[尺寸规格], d.[数量] "
                    + "FROM rd_prod_info_detail d WHERE d.[单据编号] IN "
                    + "(SELECT [单据编号] FROM rd_prod_info_head WHERE [客户料号]=N'633000096') "
                    + "ORDER BY d.[序号]");

            System.out.println("\n--- 5) 面板字段元数据(RD_PROD_INFO, detail) ---");
            q(c, "SELECT label, col_name, data_type, ref_panel, ref_field, place, seq, visible, hidden "
                    + "FROM yj_field WHERE panel_code=N'RD_PROD_INFO' AND place LIKE N'%detail%' ORDER BY seq");
        }
    }

    static void q(Connection c, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
            System.out.println(h);
            int rows = 0;
            while (r.next() && rows < 60) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= n; i++) {
                    String v = r.getString(i);
                    b.append(v == null ? "NULL" : v).append(i < n ? " | " : "");
                }
                System.out.println(b);
                rows++;
            }
            if (rows == 0) System.out.println("(no rows)");
            System.out.println("[" + rows + " rows]");
        } catch (Exception e) {
            System.out.println("!! " + e.getMessage());
        }
    }
}
