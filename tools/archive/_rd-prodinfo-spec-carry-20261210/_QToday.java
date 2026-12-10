import java.sql.*;

/** 查正式账套里产品信息表今天的单据（用户自己测试留下的痕迹）。 */
public class _QToday {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("--- 表头今天有活动的 ---");
            q(c, "SELECT [单据编号],[产品编号],[客户料号],[asp_user1],[asp_time1],[asp_user2],[asp_time2] FROM rd_prod_info_head "
                    + "WHERE CONVERT(date,ISNULL([asp_time2],[asp_time1]))=CONVERT(date,GETDATE()) ORDER BY ISNULL([asp_time2],[asp_time1]) DESC");
            System.out.println("--- 全部明细 ---");
            q(c, "SELECT d.[单据编号],d.[序号],d.[物料编号],d.[物料名称],d.[尺寸规格],d.[数量],d.[asp_time1] "
                    + "FROM rd_prod_info_detail d ORDER BY d.id DESC");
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
