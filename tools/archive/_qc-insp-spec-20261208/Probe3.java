import java.sql.*;

/** 只读探针 3:空规格物料的档案/采购订单/暂收来源。 */
public class Probe3 {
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
            while (r.next() && rows < 120) {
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
        q("bs_inv 这些物料的所有行", "SELECT id, 存货编码, 存货名称, 规格型号, 所属类别, 助记码, 备注 FROM bs_inv WHERE 存货编码 IN (N'YJ-YPS-002',N'YJ-XH-001',N'YJ-XH-002',N'YJ-HSM-004',N'YJ-YKRS-014') ORDER BY 存货编码, id");
        q("bs_inv 同编码多行(全库)", "SELECT 存货编码, COUNT(*) AS 行数, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS 有规格行 FROM bs_inv GROUP BY 存货编码 HAVING COUNT(*)>1 ORDER BY 行数 DESC");
        q("bs_inv 规格全空行按类别统计", "SELECT 所属类别, COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')=N'' THEN 1 ELSE 0 END) AS 空规格 FROM bs_inv GROUP BY 所属类别 ORDER BY total DESC");
        q("采购订单行 这些物料", "SELECT 单据编号, 物料编码, 物料名称, 规格型号, 数量 FROM bl_pu_order WHERE 物料编码 IN (N'YJ-YPS-002',N'YJ-XH-001',N'YJ-XH-002',N'YJ-HSM-004',N'YJ-YKRS-014') ORDER BY 单据编号 DESC");
        q("暂收行 这些物料", "SELECT 单据编号, 物料编码, 物料名称, 规格型号, 数量 FROM sl_recv_detail WHERE 物料编码 IN (N'YJ-YPS-002',N'YJ-XH-001',N'YJ-XH-002',N'YJ-HSM-004',N'YJ-YKRS-014') ORDER BY 单据编号 DESC");
        q("目录空规格行的检验单头", "SELECT h.单据编号, h.供应商, h.采购订单号, h.批次号, h.单据日期 FROM qc_insp h WHERE h.单据编号 IN (SELECT 检验单号 FROM qc_catalog_detail WHERE ISNULL(asp_cancel,N'N')<>N'Y' AND ISNULL(规格型号,N'')=N'') ORDER BY h.单据编号 DESC");
        q("检验单明细空规格行的来源字段", "SELECT d.单据编号, d.物料编码, d.规格型号, d.型号, d.物料描述, d.备注, d.采购单号 FROM qc_insp_detail d WHERE ISNULL(d.规格型号,N'')=N'' ORDER BY d.单据编号 DESC");
        q("qc_catalog_detail 最近建行时间分布", "SELECT CONVERT(nvarchar(10),asp_time1,120) AS d, COUNT(*) AS n FROM qc_catalog_detail GROUP BY CONVERT(nvarchar(10),asp_time1,120) ORDER BY d DESC");
        c.close();
    }
}
