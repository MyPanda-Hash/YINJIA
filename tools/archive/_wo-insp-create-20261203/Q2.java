import java.sql.*;

/** 只读探针:工艺路线/工序现状(2026-12-03) —— 首件/功能出单与看板提示的「第一个工序」判定依据。 */
public class Q2 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① 路线清单", "SELECT 工艺路线编码, COUNT(*) 工序数 FROM bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 工艺路线编码 ORDER BY 工艺路线编码");
        q(c, "② 每条路线的工序顺序", "SELECT 工艺路线编码, 工序名称, ISNULL(换算率,1) 换算率, ISNULL(工序序,0) 工序序 FROM bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY 工艺路线编码, ISNULL(工序序,0), id");
        q(c, "③ bs_op 工序字典", "SELECT 工序名称 FROM bs_op ORDER BY id");
        q(c, "④ 近30天工单的路线", "SELECT ISNULL(p.[工艺路线],N'') 路线, COUNT(*) 行数 FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_date>=DATEADD(day,-30,GETDATE()) GROUP BY ISNULL(p.[工艺路线],N'') ORDER BY 行数 DESC");
        q(c, "⑤ 工单台账里的首个工序(工序序最小)", "SELECT TOP 30 w.工单号, w.工单行id, w.工序, ISNULL(w.工序序,0) 序, ISNULL(w.状态,N'') 状态 FROM wo_process_line w WHERE ISNULL(w.asp_cancel,'N')<>'Y' AND ISNULL(w.工序序,0)=(SELECT MIN(ISNULL(w2.工序序,0)) FROM wo_process_line w2 WHERE w2.工单号=w.工单号 AND ISNULL(w2.asp_cancel,'N')<>'Y' AND ISNULL(w2.工单行id,0)=ISNULL(w.工单行id,0)) ORDER BY w.id DESC");
        q(c, "⑥ 有成型工艺清单/出让计划的产品", "SELECT TOP 20 h.产品编号 FROM rd_mold_proc_head h WHERE ISNULL(h.asp_cancel,'N')<>'Y' GROUP BY h.产品编号");
        q(c, "⑦ 出货检验计划产品/频率", "SELECT h.产品编号, h.单据编号, d.检测频率, d.检验项目 FROM rd_insp_plan_head h LEFT JOIN rd_insp_plan_detail d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y' WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.产品编号");
        q(c, "⑧ yj_panel 里 RD_MOLD_PROC 名称", "SELECT panel_code, panel_name FROM yj_panel WHERE panel_code IN (N'RD_MOLD_PROC',N'RD_X_SINTER',N'RD_INSP_PLAN')");
        q(c, "⑨ 最近工单(任意日期)", "SELECT TOP 10 p.pl_no, p.pl_xc, CONVERT(varchar(19),p.pl_date,120) pl_date, ISNULL(p.[工艺路线],N'') 路线, p.dm, ISNULL(p.scx,N'') 线 FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' ORDER BY p.id DESC");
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
            while (rs.next() && n++ < 80) {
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
