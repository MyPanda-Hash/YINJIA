import java.sql.*;

/** 只读探针:来料检验链上的「规格型号」现状(2026-12-08)。 */
public class Probe {
    static Connection c;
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
            while (r.next() && rows < 80) {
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
        c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        s = c.createStatement();
        q("面板", "SELECT panel_code, panel_name, module_group FROM yj_panel WHERE panel_code IN (N'QC_INSP',N'QC_INSP_REC',N'QC_TC_IN',N'QC_CATALOG',N'QC_RECV',N'QC_INSP_REC_DETAIL',N'QC_SELF_INSP_REC')");
        q("各物理表含「规格」的列", "SELECT t.name AS tbl, c.name AS col, ty.name AS typ, c.max_length FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name IN (N'qc_insp',N'qc_insp_detail',N'qc_insp_rec',N'qc_insp_rec_detail',N'qc_tc_in',N'qc_catalog_detail',N'sl_recv_detail',N'sl_recv') AND (c.name LIKE N'%规格%' OR c.name LIKE N'%型号%') ORDER BY t.name, c.column_id");
        q("质检相关 yj_field(规格/名称/编码/数量)", "SELECT panel_code, col_name, label, place, seq, data_type, visible, hidden, editable, required, width FROM yj_field WHERE panel_code IN (N'QC_INSP',N'QC_INSP_REC',N'QC_TC_IN',N'QC_CATALOG') AND (col_name LIKE N'%规格%' OR col_name IN (N'产品名称',N'物料名称',N'物料编码',N'产品编码',N'检验单号',N'检验数据记录单号',N'供应商',N'采购单号',N'总数量',N'不合格品数量')) ORDER BY panel_code, place, seq");
        q("QC_TC_IN 全部表头字段", "SELECT col_name, label, place, seq, data_type, visible, hidden, editable, required FROM yj_field WHERE panel_code=N'QC_TC_IN' ORDER BY place, seq");
        q("QC_INSP_REC 全部表头字段", "SELECT col_name, label, place, seq, data_type, visible, hidden, editable, required FROM yj_field WHERE panel_code=N'QC_INSP_REC' ORDER BY place, seq");
        q("QC_INSP 表头字段", "SELECT col_name, label, place, seq, data_type, visible, hidden FROM yj_field WHERE panel_code=N'QC_INSP' AND place<>N'detail' ORDER BY seq");
        q("待检验目录行(空规格)", "SELECT TOP 60 c.检验单号, c.物料编码, c.物料名称, c.规格型号, c.检验数据记录单号 FROM qc_catalog_detail c WHERE ISNULL(c.asp_cancel,N'N')<>N'Y' AND ISNULL(c.规格型号,N'')=N'' ORDER BY c.id DESC");
        q("待检验目录计数", "SELECT COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM qc_catalog_detail WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q("检验单明细 规格现状", "SELECT COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM qc_insp_detail WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q("检验单 规格(表头?)", "SELECT COUNT(*) AS total FROM qc_insp WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q("不合格品处理单 行数", "SELECT COUNT(*) AS total FROM qc_tc_in WHERE ISNULL(asp_cancel,N'N')<>N'Y'");
        q("商品档案 规格维护率", "SELECT COUNT(*) AS total, SUM(CASE WHEN ISNULL(规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS filled FROM bs_inv");
        q("空规格目录行的商品档案/检验单明细/暂收行是否有规格", "SELECT TOP 40 c.物料编码, c.物料名称, c.检验单号, " +
                "ISNULL(v.规格型号,N'') AS 商品规格, ISNULL(d.规格型号,N'') AS 检验明细规格, " +
                "ISNULL((SELECT TOP 1 r.规格型号 FROM sl_recv_detail r WHERE r.单据编号 = (SELECT TOP 1 i.来源暂收单号 FROM qc_insp i WHERE i.单据编号=c.检验单号) AND r.物料编码=c.物料编码 ORDER BY r.id DESC), N'') AS 暂收规格 " +
                "FROM qc_catalog_detail c OUTER APPLY (SELECT TOP 1 b.规格型号 FROM bs_inv b WHERE b.存货编码=c.物料编码 ORDER BY b.id) v " +
                "OUTER APPLY (SELECT TOP 1 g.规格型号 FROM qc_insp_detail g WHERE g.单据编号=c.检验单号 AND g.物料编码=c.物料编码 AND ISNULL(g.asp_cancel,N'N')<>N'Y' ORDER BY g.id DESC) d " +
                "WHERE ISNULL(c.asp_cancel,N'N')<>N'Y' AND ISNULL(c.规格型号,N'')=N'' ORDER BY c.id DESC");
        c.close();
    }
}
