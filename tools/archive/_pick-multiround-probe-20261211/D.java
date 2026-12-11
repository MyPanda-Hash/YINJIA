import java.sql.*;

/** 只读:领料台账 vs 它生成的出库单(删除/作废后的残留)。 */
public class D {
    public static void main(String[] a) throws Exception {
        String url = a[0];
        String no = a.length > 1 ? a[1] : "LL-2026-11-0024";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("\n##### " + c.getCatalog() + " / " + no + " #####");
            one(c, "台账", "SELECT id,领料单号,工单号,工单行号,领料类型,批次号,状态,完成方式,生产数量,提交时间,领料部门名称"
                    + " FROM dbo.wo_pick_doc WHERE 领料单号=?", no);
            one(c, "台账明细", "SELECT x.id,x.物料编码,x.需求数量,x.实领数量,x.已提交数量,x.仓库,x.批号"
                    + " FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id=x.单头id WHERE d.领料单号=?", no);
            one(c, "该单号的单据状态", "SELECT 单据编号,单据类型,审核状态,单据状态,作废状态,制单人,制单时间"
                    + " FROM dbo.yj_doc_status WHERE 单据编号=?", no);
            one(c, "出库单头", "SELECT 单据编号,单据日期,业务类型,是否已转ERP,审核人,制单人 FROM dbo.bd_material_out WHERE 单据编号=?", no);
            one(c, "出库单明细", "SELECT 单据编号,行号,物料编码,物料名称,数量,仓库 FROM dbo.bl_material_out WHERE 单据编号=?", no);
            one(c, "轮次", "SELECT r.* FROM dbo.wo_pick_round r JOIN dbo.wo_pick_doc d ON d.id=r.台账id WHERE d.领料单号=?", no);
        }
    }

    static void one(Connection c, String title, String sql, String arg) throws Exception {
        System.out.println("\n=== " + title + " ===");
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, arg);
            try (ResultSet rs = ps.executeQuery()) {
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
}
