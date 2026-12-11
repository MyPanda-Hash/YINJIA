import java.sql.*;

/** 只读:按工单行看领料台账(含空号台账)与出库单;* 全列输出,避免猜列名。 */
public class E {
    public static void main(String[] a) throws Exception {
        String url = a[0];
        String wo = a.length > 1 ? a[1] : "GD-2026-10-0228";
        int line = a.length > 2 ? Integer.parseInt(a[2]) : 2;
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("\n##### " + c.getCatalog() + " / " + wo + " #" + line + " #####");
            tap(c, "台账(按工单行)", "SELECT id,领料单号,领料类型,批次号,状态,完成方式,生产数量,提交人,提交时间"
                    + " FROM dbo.wo_pick_doc WHERE 工单号=? AND 工单行号=? ORDER BY id", wo, line);
            tap(c, "台账明细", "SELECT d.id 台账id,x.物料编码,x.需求数量,x.实领数量,x.已提交数量,x.仓库"
                    + " FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id=x.单头id"
                    + " WHERE d.工单号=? AND d.工单行号=? ORDER BY d.id,x.行号", wo, line);
            one(c, "出库单头", "SELECT TOP 8 * FROM dbo.bd_material_out WHERE 单据编号 LIKE 'LL-%' ORDER BY 单据编号 DESC");
            one(c, "出库单明细", "SELECT TOP 12 * FROM dbo.bl_material_out WHERE 单据编号 LIKE 'LL-%' ORDER BY 单据编号 DESC");
        }
    }

    static void tap(Connection c, String title, String sql, String wo, int line) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, wo);
            ps.setInt(2, line);
            dump(ps.executeQuery());
        }
    }

    static void one(Connection c, String title, String sql) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql)) { dump(ps.executeQuery()); }
    }

    static void dump(ResultSet rs) throws Exception {
        ResultSetMetaData m = rs.getMetaData();
        int n = m.getColumnCount();
        StringBuilder h = new StringBuilder();
        for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? "," : "");
        System.out.println("COLS: " + h);
        int rows = 0;
        while (rs.next() && rows++ < 40) {
            StringBuilder s = new StringBuilder();
            for (int i = 1; i <= n; i++) s.append(rs.getObject(i)).append(i < n ? " | " : "");
            System.out.println(s);
        }
        System.out.println("(rows=" + rows + ")");
    }
}
