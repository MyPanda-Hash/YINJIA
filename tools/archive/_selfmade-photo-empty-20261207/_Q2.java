import java.sql.*;
import java.util.*;

/**
 * 2026-12-07 一次性探针:**验证 SelfmadePhotoService.docs() 的新过滤口径**。
 *
 * 「自制料制程拍照」列表原来只认「没作废」,于是电脑端每点一次「新增」(directAdd 建空白草稿)
 * 就在手机多一条空记录。新口径 = 「电脑上真的存过内容」(四条任一):
 *   saved='Y' / 头表填过料名或主批次 / 明细有内容行 / 已拍过照片。
 *
 * 跑法(在 tools 目录下):
 *   java -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar archive\_selfmade-photo-empty-20261207\_Q2.java [HSDZ_MES]
 *
 * 口令取 YINJIA_SQL_PASS(默认 Yinjia@2026)。
 * ⚠ 本机 HSDZ_MES 的 rd_selfmade_* 是 0 行(现场数据在服务器),所以脚本会先**造 4 张临时单**
 *   覆盖四种形态 → 比对新旧口径 → 再把它们和 yj_doc_status 行一起删干净(四张表全清)。
 *   造的单号一律带 '_PROBE_20261207' 前缀,清理只按这个前缀删,不会碰到真实单据。
 */
public class _Q2 {

    static final String USER = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String PANEL = "RD_SELFMADE";
    static final String TAG = "_PROBE_20261207_";

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=8";
        try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
            System.out.println("=== 库 " + db + " ===");

            System.out.println();
            System.out.println("---- ⓪ 清理历史探针残留(幂等) ----");
            cleanup(c);

            System.out.println();
            System.out.println("---- ① 造 4 张临时单(四种形态) ----");
            // A:只有单号 + 日期(电脑端「新增」后就走人)—— 截图里 19 条的形态
            seed(c, TAG + "A", "", "", null, null, false);
            // B:头填了材料名/主批次、明细一行都没有 —— 列表里该出现,但卡片要提示"没录子批次"
            seed(c, TAG + "B", "X14折叠复合滤芯", "PL2611070001", null, null, true);
            // C:填了内容但**只保存为草稿**(saved='N'),有子批次行 —— 必须还能拍
            seed(c, TAG + "C", "X14折叠复合滤芯", "PL2611070002", "SB-01", "", false);
            // D:点过「保存」(saved='Y'),有子批次行 —— 用户的真单
            seed(c, TAG + "D", "X14折叠复合滤芯", "PL2611070003", "SB-02", "SB-03", true);
            markSaved(c, TAG + "D", "Y");
            markSaved(c, TAG + "B", "N");

            System.out.println();
            dump(c, "② 旧口径(只认没作废)会列出哪些(含真实单)",
                    "SELECT h.单据编号, ISNULL(h.材料名,N'') AS 材料名,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号=h.单据编号"
                            + "    AND ISNULL(d.asp_cancel,'N') <> 'Y') AS 行数"
                            + " FROM dbo.rd_selfmade_head h WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                            + " ORDER BY h.单据编号");

            dump(c, "③ 新口径会列出哪些(只应有 B/C/D,没有 A)",
                    "SELECT h.单据编号, ISNULL(h.材料名,N'') AS 材料名,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号=h.单据编号"
                            + "    AND ISNULL(d.asp_cancel,'N') <> 'Y') AS 行数"
                            + " FROM dbo.rd_selfmade_head h"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                            + "   AND ( EXISTS (SELECT 1 FROM dbo.yj_doc_status s"
                            + "                 WHERE s.panel_code = ? AND s.doc_no = h.单据编号 AND s.saved = 'Y')"
                            + "      OR EXISTS (SELECT 1 FROM dbo.rd_selfmade_detail dc"
                            + "                 WHERE dc.单据编号 = h.单据编号 AND ISNULL(dc.asp_cancel,'N') <> 'Y'"
                            + "                   AND (LTRIM(RTRIM(ISNULL(dc.子批次,N''))) <> N''"
                            + "                     OR LTRIM(RTRIM(ISNULL(dc.流程卡,N''))) <> N''"
                            + "                     OR LTRIM(RTRIM(ISNULL(dc.配料表,N''))) <> N''"
                            + "                     OR LTRIM(RTRIM(ISNULL(dc.异常情况描述,N''))) <> N''"
                            + "                     OR LTRIM(RTRIM(ISNULL(dc.正面照片,N''))) <> N''"
                            + "                     OR LTRIM(RTRIM(ISNULL(dc.反面照片,N''))) <> N''))"
                            + "      OR LTRIM(RTRIM(ISNULL(h.材料名,N''))) <> N''"
                            + "      OR LTRIM(RTRIM(ISNULL(h.主批次,N''))) <> N''"
                            + "      OR LTRIM(RTRIM(ISNULL(h.备注,N''))) <> N'')"
                            + " ORDER BY h.单据编号", PANEL);

            System.out.println();
            System.out.println("---- ④ 清理 ----");
            cleanup(c);
            dump(c, "⑤ 残留检查(应为 0)", "SELECT COUNT(*) AS 残留 FROM dbo.rd_selfmade_head WHERE 单据编号 LIKE ?", TAG + "%");
        }
    }

    static void seed(Connection c, String no, String mat, String batch, String sb1, String sb2, boolean withHead)
            throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO dbo.rd_selfmade_head(单据编号, 单据日期, 材料名, 主批次, 录入人)"
                        + " VALUES (?, CONVERT(date,'2026-12-07',120), ?, ?, N'probe')")) {
            ps.setString(1, no);
            ps.setString(2, withHead ? mat : null);
            ps.setString(3, withHead ? batch : null);
            ps.executeUpdate();
        }
        insertLine(c, no, "1", sb1);
        insertLine(c, no, "2", sb2);
        System.out.println("  已造 " + no + "(材料名=" + (withHead ? mat : "") + ", 明细行="
                + ((sb1 != null ? 1 : 0) + (sb2 != null ? 1 : 0)) + ")");
    }

    static void insertLine(Connection c, String no, String seq, String sub) throws SQLException {
        if (sub == null) return;
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO dbo.rd_selfmade_detail(单据编号, 序号, 子批次, asp_user1) VALUES (?, ?, ?, N'probe')")) {
            ps.setString(1, no);
            ps.setString(2, seq);
            ps.setString(3, sub);
            ps.executeUpdate();
        }
    }

    static void markSaved(Connection c, String no, String flag) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET saved = ?, update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, saved, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, ?, GETDATE());")) {
            ps.setString(1, PANEL);
            ps.setString(2, no);
            ps.setString(3, flag);
            ps.setString(4, flag);
            ps.executeUpdate();
        }
    }

    /** 只按探针前缀删:状态行 / 明细 / 头 */
    static void cleanup(Connection c) throws SQLException {
        int a = c.prepareStatement("DELETE FROM dbo.yj_doc_status WHERE panel_code='RD_SELFMADE' AND doc_no LIKE N'"
                + TAG + "%'").executeUpdate();
        int b = c.prepareStatement("DELETE FROM dbo.rd_selfmade_detail WHERE 单据编号 LIKE N'" + TAG + "%'").executeUpdate();
        int d = c.prepareStatement("DELETE FROM dbo.rd_selfmade_head WHERE 单据编号 LIKE N'" + TAG + "%'").executeUpdate();
        System.out.println("  已清理 状态行=" + a + " 明细=" + b + " 头=" + d);
    }

    static void dump(Connection c, String title, String sql, Object... args) {
        System.out.println();
        System.out.println("---- " + title + " ----");
        try (PreparedStatement st = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) st.setObject(i + 1, args[i]);
            try (ResultSet rs = st.executeQuery()) {
                ResultSetMetaData m = rs.getMetaData();
                StringBuilder h = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) h.append(i > 1 ? " | " : "").append(m.getColumnLabel(i));
                System.out.println(h);
                int n = 0;
                while (rs.next()) {
                    StringBuilder r = new StringBuilder();
                    for (int i = 1; i <= m.getColumnCount(); i++) {
                        String v = rs.getString(i);
                        r.append(i > 1 ? " | " : "").append(v == null ? "<null>" : v);
                    }
                    System.out.println(r);
                    n++;
                }
                System.out.println("(" + n + " 行)");
            }
        } catch (SQLException e) {
            System.out.println("[跳过] " + e.getMessage());
        }
    }
}
