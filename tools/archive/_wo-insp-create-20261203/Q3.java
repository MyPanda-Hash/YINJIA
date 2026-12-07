import java.sql.*;

/** 只读探针:路线列/明细列(2026-12-03)。 */
public class Q3 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① bs_route 列", "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bs_route' ORDER BY ORDINAL_POSITION");
        q(c, "② 路线行", "SELECT * FROM bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' AND 工艺路线编码 IN (N'GY-CB-STD',N'GY-2026-11-0001',N'GY-2026-11-0003',N'GY-2026-11-0004',N'GY-2026-11-0005') ORDER BY 工艺路线编码, id");
        q(c, "③ rd_insp_plan_detail 列", "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='rd_insp_plan_detail' ORDER BY ORDINAL_POSITION");
        q(c, "④ 计划明细", "SELECT TOP 40 h.产品编号, h.单据编号, d.* FROM rd_insp_plan_head h LEFT JOIN rd_insp_plan_detail d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y' WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.产品编号, d.id");
        q(c, "⑤ 首件单样例(最近5张)", "SELECT TOP 5 单据编号, CONVERT(varchar(10),单据日期,120) 日期, 工单号, 工单行号, 工序, 报工数量, 检验员, 总结论 FROM qc_first_insp_head WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
        q(c, "⑥ 功能单样例(最近5张)", "SELECT TOP 5 单据编号, CONVERT(varchar(10),单据日期,120) 日期, 工单号, 工单行号, 工序, 报工数量, 检验类别, 检验员, 总结论 FROM qc_proc_insp_head WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
        q(c, "⑦ 表观单样例(最近5张)", "SELECT TOP 5 单据编号, CONVERT(varchar(10),单据日期,120) 日期, 工单号, 工单行号, 工序, 报工数量, 检验员, 总结论 FROM qc_asm_insp_head WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
        q(c, "⑧ 单据状态(三张检验单已审核数)", "SELECT panel_code, CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止' WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END 状态, COUNT(*) n FROM yj_doc_status s WHERE s.panel_code IN (N'QC_FIRST_INSP',N'QC_PROC_INSP',N'QC_ASM_INSP') GROUP BY s.panel_code, CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止' WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END ORDER BY 1,2");
        c.close();
    }

    static void q(Connection c, String title, String sql) {
        System.out.println("\n===== " + title + " =====");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= m.getColumnCount(); i++) h.append(m.getColumnLabel(i)).append(i < m.getColumnCount() ? " | " : "");
            System.out.println(h);
            int n = 0;
            while (rs.next() && n++ < 60) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) {
                    String v = rs.getString(i);
                    b.append(v == null ? "" : v.trim().replace("\n", "¶")).append(i < m.getColumnCount() ? " | " : "");
                }
                System.out.println(b);
            }
            if (n == 0) System.out.println("(空)");
        } catch (Exception e) {
            System.out.println("[SKIP] " + e.getMessage());
        }
    }
}
