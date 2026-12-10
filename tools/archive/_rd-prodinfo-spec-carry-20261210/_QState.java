import java.sql.*;

/** 查测试账套里产品信息表草稿的现状（2026-12-10 取证/清理判断）。 */
public class _QState {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("--- 表头最近 8 张 ---");
            q(c, "SELECT TOP 8 [单据编号],[单据日期],[产品编号],[客户料号],[asp_user1],[asp_time1],[asp_user2],[asp_time2] "
                    + "FROM rd_prod_info_head ORDER BY ISNULL([asp_time2],[asp_time1]) DESC");
            System.out.println("--- 明细(最近 10 行) ---");
            q(c, "SELECT TOP 10 d.id,d.[单据编号],d.[序号],d.[物料编号],d.[物料名称],d.[尺寸规格],d.[数量],d.[asp_time1],d.[asp_time2] "
                    + "FROM rd_prod_info_detail d ORDER BY d.id DESC");
            System.out.println("--- 单据状态 ---");
            try { q(c, "SELECT TOP 8 * FROM yj_doc_status WHERE panel_code=N'RD_PROD_INFO' ORDER BY 1 DESC"); } catch (Exception e) { System.out.println("skip " + e.getMessage()); }
        }
    }
    static void q(Connection c, String sql) {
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
