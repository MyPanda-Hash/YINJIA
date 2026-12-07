import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;

/**
 * 只读探针(2026-12-03):「出货检验(功能)+首件检验改为建工单即出单」前的现状摸底。
 * 只 SELECT,不写任何业务数据。
 */
public class Q {
    static Connection c;

    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q("① 四张面板", "SELECT panel_code, panel_name, module_group FROM yj_panel WHERE panel_code IN (N'WO_ORDER',N'QC_FIRST_INSP',N'QC_PROC_INSP',N'QC_ASM_INSP') ORDER BY panel_code");
        q("② 首件头列", "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='qc_first_insp_head' ORDER BY ORDINAL_POSITION");
        q("③ 功能头列", "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='qc_proc_insp_head' ORDER BY ORDINAL_POSITION");
        q("④ 近7天新建工单 + 每行检验单数", ""
                + "SELECT TOP 40 p.pl_no, p.pl_xc, CONVERT(varchar(10),p.pl_date,120) 建单日, p.dm, p.pl_sl,"
                + " ISNULL(p.scx,N'') 线, ISNULL(p.[批次号],N'') 批次,"
                + " (SELECT COUNT(*) FROM qc_first_insp_head h WHERE h.工单号=p.pl_no AND ISNULL(h.工单行号,0)=ISNULL(p.pl_xc,0) AND ISNULL(h.asp_cancel,'N')<>'Y') 首件单,"
                + " (SELECT COUNT(*) FROM qc_proc_insp_head h WHERE h.工单号=p.pl_no AND ISNULL(h.工单行号,0)=ISNULL(p.pl_xc,0) AND ISNULL(h.asp_cancel,'N')<>'Y') 功能单"
                + " FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_date >= DATEADD(day,-7,GETDATE())"
                + " ORDER BY p.pl_date DESC, p.pl_no, p.pl_xc");
        q("⑤ 首件/功能单按天分布(近30天出单)", ""
                + "SELECT CONVERT(varchar(10),h.单据日期,120) 单据日期, COUNT(*) 首件数"
                + " FROM qc_first_insp_head h WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND h.单据日期 >= DATEADD(day,-30,GETDATE())"
                + " GROUP BY CONVERT(varchar(10),h.单据日期,120) ORDER BY 1 DESC");
        q("⑥ 同一工单行存在多张首件单的行数", ""
                + "SELECT COUNT(*) 行数 FROM (SELECT h.工单号, ISNULL(h.工单行号,0) xc, COUNT(*) n"
                + " FROM qc_first_insp_head h WHERE ISNULL(h.asp_cancel,'N')<>'Y' GROUP BY h.工单号, ISNULL(h.工单行号,0) HAVING COUNT(*)>1) t");
        q("⑦ 出货检验计划/成型工艺清单覆盖(近30天工单产品)", ""
                + "SELECT TOP 20 p.dm, COUNT(*) 工单行,"
                + " (SELECT COUNT(*) FROM rd_mold_proc_head h WHERE h.产品编号=p.dm AND ISNULL(h.asp_cancel,'N')<>'Y') 成型清单,"
                + " (SELECT COUNT(*) FROM rd_insp_plan_head h WHERE h.[产品编号]=p.dm AND ISNULL(h.asp_cancel,'N')<>'Y') 出货计划"
                + " FROM plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_date >= DATEADD(day,-30,GETDATE())"
                + " GROUP BY p.dm ORDER BY 工单行 DESC");
        q("⑧ form_flow_link 里 QC 相关来源", ""
                + "SELECT source_panel_code, target_panel_code, COUNT(*) n FROM form_flow_link"
                + " WHERE target_panel_code IN (N'QC_FIRST_INSP',N'QC_PROC_INSP',N'QC_ASM_INSP')"
                + " GROUP BY source_panel_code, target_panel_code ORDER BY n DESC");
        c.close();
    }

    static void q(String title, String sql) {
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
