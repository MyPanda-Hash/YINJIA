import java.sql.*;

/** 只读探针 2:逐行对照 目录/检验单明细(规格型号 vs 型号)/商品档案/暂收行。 */
public class Probe2 {
    static Statement s;

    static void q(String title, String sql) throws Exception {
        System.out.println("\n===== " + title + " =====");
        try (ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            int n = m.getColumnCount();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= n; i++) h.append(m.getColumnLabel(i)).append(i < n ? " | " : "");
            System.out.println(h);
            int rows = 0;
            while (r.next() && rows < 100) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= n; i++) {
                    String v = r.getString(i);
                    b.append(v == null ? "<NULL>" : v).append(i < n ? " | " : "");
                }
                System.out.println(b);
                rows++;
            }
            if (rows == 0) System.out.println("(0 行)");
        } catch (SQLException e) {
            System.out.println("[SQLERR] " + e.getMessage());
        }
    }

    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        s = c.createStatement();
        q("目录逐行来源对照", "SELECT c.检验单号, c.物料编码, c.物料名称, ISNULL(c.规格型号,N'') AS 目录规格, "
                + "ISNULL(d.规格型号,N'') AS 检验明细规格, ISNULL(d.型号,N'') AS 检验明细型号, "
                + "ISNULL(v.规格型号,N'') AS 商品档案规格, ISNULL(sr.规格型号,N'') AS 暂收规格, c.检验状态, CONVERT(nvarchar(19),c.asp_time1,120) AS 建行时间 "
                + "FROM qc_catalog_detail c "
                + "OUTER APPLY (SELECT TOP 1 g.规格型号,g.型号 FROM qc_insp_detail g WHERE g.单据编号=c.检验单号 AND g.物料编码=c.物料编码 AND ISNULL(g.asp_cancel,N'N')<>N'Y' ORDER BY g.id DESC) d "
                + "OUTER APPLY (SELECT TOP 1 b.规格型号 FROM bs_inv b WHERE b.存货编码=c.物料编码 ORDER BY b.id) v "
                + "OUTER APPLY (SELECT TOP 1 r.规格型号 FROM sl_recv_detail r JOIN qc_insp h ON h.单据编号=c.检验单号 JOIN sl_recv hr ON hr.采购订单号=h.采购订单号 WHERE r.单据编号=hr.单据编号 AND r.物料编码=c.物料编码 ORDER BY r.id DESC) sr "
                + "WHERE ISNULL(c.asp_cancel,N'N')<>N'Y' ORDER BY c.id DESC");
        q("检验单明细 型号 vs 规格型号", "SELECT 单据编号, 物料编码, 物料名称, 规格型号, 型号, 批次号, 批号 FROM qc_insp_detail WHERE ISNULL(asp_cancel,N'N')<>N'Y' ORDER BY id DESC");
        q("目录表列结构", "SELECT name, TYPE_NAME(user_type_id) AS typ, max_length FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_catalog_detail') ORDER BY column_id");
        q("qc_insp_rec 列结构", "SELECT name, TYPE_NAME(user_type_id) AS typ, max_length FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_insp_rec') ORDER BY column_id");
        q("qc_tc_in 列结构", "SELECT name, TYPE_NAME(user_type_id) AS typ, max_length FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_tc_in') ORDER BY column_id");
        q("qc_insp_detail 列结构", "SELECT name, TYPE_NAME(user_type_id) AS typ, max_length, is_nullable FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_insp_detail') ORDER BY column_id");
        q("目录索引/约束", "SELECT i.name, i.is_unique, c.name AS col FROM sys.indexes i JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id WHERE i.object_id=OBJECT_ID(N'dbo.qc_catalog_detail') ORDER BY i.index_id, ic.key_ordinal");
        c.close();
    }
}
