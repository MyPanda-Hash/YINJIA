import java.sql.*;

/** 验证:建单即出的两张检验单 + 看板提示(测试账套,只读)。参数:工单号 */
public class Q5 {
    public static void main(String[] a) throws Exception {
        String wo = a.length > 0 ? a[0] : "GD-2026-12-0001";
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① 工单行", "SELECT id, pl_no, pl_xc, CONVERT(varchar(19),pl_date,120) pl_date, dm, pl_sl, ISNULL(scx,N'') 线, ISNULL(工艺路线,N'') 路线, ISNULL(批次号,N'') 批次 FROM plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", wo);
        q(c, "② 首件单", "SELECT 单据编号, CONVERT(varchar(10),单据日期,120) 单据日期, 工单号, 工单行号, ISNULL(工序,N'') 工序, ISNULL(报工数量,0) 报工数量, ISNULL(检验员,N'(空)') 检验员, ISNULL(工艺清单单号,N'') 清单, ISNULL(批次号,N'') 批次, 产品编码 FROM qc_first_insp_head WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y'", wo);
        q(c, "③ 首件明细", "SELECT h.单据编号, COUNT(d.id) 明细行数 FROM qc_first_insp_head h LEFT JOIN qc_first_insp_detail d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y' WHERE h.工单号=? GROUP BY h.单据编号", wo);
        q(c, "④ 功能单", "SELECT 单据编号, CONVERT(varchar(10),单据日期,120) 单据日期, 工单号, 工单行号, ISNULL(工序,N'') 工序, ISNULL(报工数量,0) 报工数量, ISNULL(检验员,N'(空)') 检验员, ISNULL(检验类别,N'') 类别, ISNULL(检验方案,N'') 方案, 产品编码, ISNULL(客户名称,N'') 客户 FROM qc_proc_insp_head WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y'", wo);
        q(c, "⑤ 功能明细", "SELECT h.单据编号, COUNT(d.id) 明细行数 FROM qc_proc_insp_head h LEFT JOIN qc_proc_insp_detail d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y' WHERE h.工单号=? GROUP BY h.单据编号", wo);
        q(c, "⑥ 单据状态", "SELECT panel_code, doc_no, CASE WHEN ISNULL(canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(stopped,'N')='Y' THEN N'已中止' WHEN ISNULL(pending,'N')='Y' THEN N'审批中' WHEN shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END 状态 FROM yj_doc_status WHERE doc_no IN (SELECT 单据编号 FROM qc_first_insp_head WHERE 工单号=?) OR doc_no IN (SELECT 单据编号 FROM qc_proc_insp_head WHERE 工单号=?)", wo, wo);
        c.close();
    }

    static void q(Connection c, String title, String sql, Object... args) {
        System.out.println("\n===== " + title + " =====");
        try (PreparedStatement st = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) st.setObject(i + 1, args[i]);
            try (ResultSet rs = st.executeQuery()) {
                ResultSetMetaData m = rs.getMetaData();
                StringBuilder h = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) h.append(m.getColumnLabel(i)).append(i < m.getColumnCount() ? " | " : "");
                System.out.println(h);
                int n = 0;
                while (rs.next() && n++ < 40) {
                    StringBuilder b = new StringBuilder();
                    for (int i = 1; i <= m.getColumnCount(); i++) {
                        String v = rs.getString(i);
                        b.append(v == null ? "" : v.trim()).append(i < m.getColumnCount() ? " | " : "");
                    }
                    System.out.println(b);
                }
                if (n == 0) System.out.println("(空)");
            }
        } catch (Exception e) {
            System.out.println("[SKIP] " + e.getMessage());
        }
    }
}
