import java.sql.*;

/** 只读探针:看某张领料单 + 该工单行的请领/已领账,判断"同一张单还能不能再领"。 */
public class Q {
    public static void main(String[] a) throws Exception {
        String url = a.length > 0 && a[0].startsWith("jdbc:")
                ? a[0] : "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false";
        String no = a.length > 1 ? a[1] : (a.length > 0 && !a[0].startsWith("jdbc:") ? a[0] : "LL-2026-11-0024");
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            q(c, "台账", "SELECT id,领料单号,工单号,工单行号,领料类型,批次号,状态,领料单号,完成方式,生产数量,领料部门名称"
                    + " FROM dbo.wo_pick_doc WHERE 领料单号=?", no);
            q(c, "明细", "SELECT x.id,x.物料编码,x.需求数量,x.实领数量,x.已提交数量,x.仓库,x.批号"
                    + " FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id=x.单头id WHERE d.领料单号=?", no);
            q(c, "该工单行全部台账", "SELECT 领料单号,领料类型,批次号,状态,完成方式,生产数量 FROM dbo.wo_pick_doc"
                    + " WHERE 工单号='GD-2026-10-0228' AND 工单行号=2 ORDER BY id");
            q(c, "工单行", "SELECT pl_no,pl_xc,pl_sl,mc,gg FROM dbo.plang WHERE pl_no='GD-2026-10-0228' AND pl_xc=2");
            q(c, "该工单行 请领/实领 汇总(未作废批次)", "SELECT ISNULL(x.物料编码,'') 编码, SUM(ISNULL(x.需求数量,0)) 请领, SUM(ISNULL(x.实领数量,0)) 实领"
                    + " FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id=x.单头id"
                    + " WHERE d.工单号='GD-2026-10-0228' AND d.工单行号=2 AND d.状态<>'已作废'"
                    + " GROUP BY ISNULL(x.物料编码,'')");
        }
    }

    static void q(Connection c, String title, String sql) throws Exception { q(c, title, sql, null); }

    static void q(Connection c, String title, String sql, String arg) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            if (arg != null) ps.setString(1, arg);
            try (ResultSet rs = ps.executeQuery()) { dump(rs); }
        }
    }

    static void dump(ResultSet rs) throws Exception {
        ResultSetMetaData m = rs.getMetaData();
        int n = m.getColumnCount();
        StringBuilder h = new StringBuilder();
        for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
        System.out.println(h);
        int rows = 0;
        while (rs.next() && rows++ < 60) {
            StringBuilder s = new StringBuilder();
            for (int i = 1; i <= n; i++) s.append(rs.getObject(i)).append(i < n ? " | " : "");
            System.out.println(s);
        }
        System.out.println("(rows=" + rows + ")");
    }
}
