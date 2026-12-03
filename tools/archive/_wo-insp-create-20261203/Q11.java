import java.sql.*;

/** 订单结转后:新工单行 + 该行的检验单(测试账套,只读)。参数:工单号 */
public class Q11 {
    public static void main(String[] a) throws Exception {
        String wo = a.length > 0 ? a[0] : "GD-2026-10-0228";
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① 工单行(最近建)", "SELECT TOP 6 id, pl_no, pl_xc, CONVERT(varchar(19),pl_date,120) pl_date, dm, pl_sl, ISNULL(od_no,N'') od_no, ISNULL(工艺路线,N'') 路线, ISNULL(asp_user1,N'') 建单人 FROM plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC", wo);
        q(c, "② 首件单", "SELECT 单据编号, 工单号, 工单行号, ISNULL(检验员,N'(空)') 检验员, ISNULL(工艺清单单号,N'') 清单, 产品编码 FROM qc_first_insp_head WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC", wo);
        q(c, "③ 功能单", "SELECT 单据编号, 工单号, 工单行号, ISNULL(检验员,N'(空)') 检验员, 产品编码, ISNULL(检验方案,N'') 方案 FROM qc_proc_insp_head WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC", wo);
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
                while (rs.next() && n++ < 20) {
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
