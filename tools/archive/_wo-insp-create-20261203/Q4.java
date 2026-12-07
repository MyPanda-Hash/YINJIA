import java.sql.*;

/** 只读探针(测试账套):建单即出检验单验证前的数据前提。 */
public class Q4 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① 烧结工艺清单产品", "SELECT h.产品编号, h.单据编号 FROM rd_mold_proc_head h WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.id DESC");
        q(c, "② 出货检验计划 1PCS 产品", "SELECT h.产品编号, h.单据编号, d.控制项目, d.检测频率 FROM rd_insp_plan_head h JOIN rd_insp_plan_detail d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y' WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND CHARINDEX('1PCS', UPPER(ISNULL(d.检测频率,N'')))>0 ORDER BY h.产品编号");
        q(c, "③ 路线审核状态", "SELECT r.工艺路线编码, r.工序名称, r.加工顺序, CASE WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'未审核' END 审核 FROM bs_route r LEFT JOIN yj_doc_status s ON s.panel_code='ROUTE' AND s.doc_no=r.工艺路线编码 WHERE r.工艺路线编码 IN (N'GY-CB-STD',N'GY-2026-11-0001') AND ISNULL(r.asp_cancel,'N')<>'Y' ORDER BY r.工艺路线编码, r.加工顺序");
        q(c, "④ 用户", "SELECT username, real_name, is_admin FROM yj_user WHERE username=N'admin'");
        q(c, "⑤ 产品档案(A-32-32/C-23-11)", "SELECT 存货编码, 存货名称, ISNULL(工艺路线,N'') 路线 FROM bs_inv WHERE 存货编码 IN (N'A-32-32',N'C-23-11',N'A-32-32-tb')");
        q(c, "⑥ 当前测试库工单数", "SELECT COUNT(*) n FROM plang WHERE ISNULL(asp_cancel,'N')<>'Y'");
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
            while (rs.next() && n++ < 40) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) {
                    String v = rs.getString(i);
                    b.append(v == null ? "" : v.trim()).append(i < m.getColumnCount() ? " | " : "");
                }
                System.out.println(b);
            }
            if (n == 0) System.out.println("(空)");
        } catch (Exception e) {
            System.out.println("[SKIP] " + e.getMessage());
        }
    }
}
