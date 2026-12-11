import java.sql.*;

/** 只读:找出「作废回退后残留了本次数量」的台账(状态=未完成 且 领料单号为空 且 有实领>0)。 */
public class R {
    public static void main(String[] a) throws Exception {
        String url = a[0];
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("\n##### " + c.getCatalog() + " #####");
            one(c, "残留台账", "SELECT d.id,d.工单号,d.工单行号,d.领料类型,d.状态,d.领料单号,"
                    + " (SELECT COUNT(*) FROM dbo.wo_pick_line x WHERE x.单头id=d.id AND ISNULL(x.实领数量,0)>0) 有本次行数"
                    + " FROM dbo.wo_pick_doc d"
                    + " WHERE d.状态=N'未完成' AND (d.领料单号 IS NULL OR d.领料单号='')"
                    + "   AND EXISTS (SELECT 1 FROM dbo.wo_pick_line x WHERE x.单头id=d.id AND ISNULL(x.实领数量,0)>0)");
            one(c, "对照:未完成且有号有本次", "SELECT TOP 5 d.id,d.工单号,d.工单行号,d.领料类型,d.领料单号"
                    + " FROM dbo.wo_pick_doc d WHERE d.状态=N'未完成' AND ISNULL(d.领料单号,'')<>''"
                    + "   AND EXISTS (SELECT 1 FROM dbo.wo_pick_line x WHERE x.单头id=d.id AND ISNULL(x.实领数量,0)>0)");
        }
    }

    static void one(Connection c, String title, String sql) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (rs.next() && rows++ < 30) {
                StringBuilder s = new StringBuilder();
                for (int i = 1; i <= n; i++) s.append(rs.getObject(i)).append(i < n ? " | " : "");
                System.out.println(s);
            }
            System.out.println("(rows=" + rows + ")");
        }
    }
}
