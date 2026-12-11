import java.sql.*;

/** 只读:在目标库找这张领料单与工单行(两个账套各跑一次)。 */
public class F {
    public static void main(String[] a) throws Exception {
        String url = a[0];
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("\n##### " + c.getCatalog() + " #####");
            one(c, "wo_pick_doc 行数", "SELECT COUNT(*) n FROM dbo.wo_pick_doc");
            one(c, "plang 行数", "SELECT COUNT(*) n FROM dbo.plang");
            one(c, "LL-2026-11-0024 台账", "SELECT id,领料单号,工单号,工单行号,领料类型,批次号,状态,完成方式,生产数量"
                    + " FROM dbo.wo_pick_doc WHERE 领料单号 LIKE '%2026-11-0024%'");
            one(c, "GD-2026-10-0228 台账", "SELECT id,领料单号,工单号,工单行号,领料类型,批次号,状态,完成方式,生产数量"
                    + " FROM dbo.wo_pick_doc WHERE 工单号='GD-2026-10-0228' ORDER BY id");
            one(c, "GD-2026-10-0228 工单行", "SELECT pl_no,pl_xc,pl_sl,mc,gg FROM dbo.plang WHERE pl_no='GD-2026-10-0228'");
        }
    }

    static void one(Connection c, String title, String sql) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            int rows = 0;
            while (rs.next() && rows++ < 40) {
                StringBuilder s = new StringBuilder();
                for (int i = 1; i <= n; i++) s.append(rs.getObject(i)).append(i < n ? " | " : "");
                System.out.println(s);
            }
            System.out.println("(rows=" + rows + ")");
        }
    }
}
