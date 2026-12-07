import java.sql.*;

/**
 * 2026-12-08 一次性探针:**给「自制料制程拍照」列表种 5 种形态的单据**,验证
 *   ① 只显示已保存的单据(垃圾单被挡掉);
 *   ② 三段分组 + 「已拍照完成(照片数量完整)」单独一段排最下方、可收缩。
 *
 * 跑法(在 tools 目录下):
 *   java -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar archive\_selfmade-photo-saved-list-20261208\_Seed.java HSDZ_MES_TEST seed
 *   java -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar archive\_selfmade-photo-saved-list-20261208\_Seed.java HSDZ_MES_TEST clean
 *
 * 口令取 YINJIA_SQL_PASS(默认 Yinjia@2026,与 DbSync 一致)。
 *
 * ⚠ 单号一律带 `_PROBE_20261208_` 前缀,清理只按这个前缀删(状态行 / 明细 / 头 / 附件四张),
 *   不会碰到真实单据。**只允许在测试账套种**,正式账套只跑 clean。
 */
public class _Seed {

    static final String USER = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String PANEL = "RD_SELFMADE";
    static final String TAG = "_PROBE_20261208_";

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String mode = args.length > 1 ? args[1] : "seed";
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=8";
        try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
            System.out.println("=== 库 " + db + " / 模式 " + mode + " ===");
            if (!"seed".equals(mode)) {
                cleanup(c);
                dump(c, "残留检查(应为 0)",
                        "SELECT COUNT(*) AS 残留 FROM dbo.rd_selfmade_head WHERE 单据编号 LIKE ?", TAG + "%");
                return;
            }
            if (db.contains("TEST") == false) throw new IllegalStateException("seed 只允许在测试账套执行");
            cleanup(c);

            // ① 垃圾单:只有单号 + 材料名,**一行子批次都没录**(截图里那堆"未拍 0/0")—— 必须被挡掉
            head(c, TAG + "JUNK", "HP-12", "261104");
            line(c, TAG + "JUNK", "1", "", "", "");
            line(c, TAG + "JUNK", "2", "", "", "");

            // ② 已保存、全部没拍(待拍照段)
            head(c, TAG + "SHOOT", "HP-12", "261104");
            line(c, TAG + "SHOOT", "1", "261104-1", "", "");
            line(c, TAG + "SHOOT", "2", "261104-2", "", "");
            line(c, TAG + "SHOOT", "3", "261104-3", "", "");
            saved(c, TAG + "SHOOT", "Y");

            // ③ 已保存、拍了一半(待拍照段)
            head(c, TAG + "HALF", "HP-12", "261105");
            line(c, TAG + "HALF", "1", "261105-1", "a.jpg", "b.jpg");
            line(c, TAG + "HALF", "2", "261105-2", "c.jpg", "");
            saved(c, TAG + "HALF", "Y");

            // ④ 已保存、照片数量完整(已完成段、排最下方)
            head(c, TAG + "DONE", "HP-12", "261106");
            line(c, TAG + "DONE", "1", "261106-1", "d.jpg", "e.jpg");
            line(c, TAG + "DONE", "2", "261106-2", "f.jpg", "g.jpg");
            saved(c, TAG + "DONE", "Y");

            // ⑤ 没点保存、但录了子批次 + 拍过照片(现场拍了一半的活草稿)—— 不许消失
            head(c, TAG + "DRAFT", "HP-12", "261107");
            line(c, TAG + "DRAFT", "1", "261107-1", "h.jpg", "");
            saved(c, TAG + "DRAFT", "N");

            dump(c, "种好后:头表里的探针单",
                    "SELECT h.单据编号, ISNULL(h.材料名,N'') AS 材料名, ISNULL(h.主批次,N'') AS 主批次,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号=h.单据编号"
                            + "    AND ISNULL(d.asp_cancel,'N') <> 'Y') AS 行数,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号=h.单据编号"
                            + "    AND LTRIM(RTRIM(ISNULL(d.子批次,N''))) <> N'') AS 有子批次,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号=h.单据编号"
                            + "    AND ISNULL(d.正面照片,N'') <> N'') AS 有流程卡,"
                            + " ISNULL((SELECT TOP 1 s.saved FROM dbo.yj_doc_status s"
                            + "         WHERE s.panel_code=? AND s.doc_no=h.单据编号),'<无行>') AS saved"
                            + " FROM dbo.rd_selfmade_head h WHERE h.单据编号 LIKE ? ORDER BY h.单据编号", PANEL, TAG + "%");
        }
    }

    static void head(Connection c, String no, String mat, String batch) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO dbo.rd_selfmade_head(单据编号, 单据日期, 材料名, 主批次, 录入人)"
                        + " VALUES (?, CONVERT(date,GETDATE(),120), ?, ?, N'probe')")) {
            ps.setString(1, no);
            ps.setString(2, mat);
            ps.setString(3, batch);
            ps.executeUpdate();
        }
    }

    static void line(Connection c, String no, String seq, String sub, String front, String back) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO dbo.rd_selfmade_detail(单据编号, 序号, 子批次, 正面照片, 反面照片, asp_user1)"
                        + " VALUES (?, ?, ?, ?, ?, N'probe')")) {
            ps.setString(1, no);
            ps.setString(2, seq);
            ps.setString(3, sub);
            ps.setString(4, front);
            ps.setString(5, back);
            ps.executeUpdate();
        }
    }

    static void saved(Connection c, String no, String flag) throws SQLException {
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

    /** 只按探针前缀删:附件 / 状态行 / 明细 / 头 */
    static void cleanup(Connection c) throws SQLException {
        int att = c.prepareStatement("DELETE FROM dbo.yj_attachment WHERE doc_no LIKE N'" + TAG + "%'").executeUpdate();
        int st = c.prepareStatement("DELETE FROM dbo.yj_doc_status WHERE panel_code='RD_SELFMADE' AND doc_no LIKE N'"
                + TAG + "%'").executeUpdate();
        int d = c.prepareStatement("DELETE FROM dbo.rd_selfmade_detail WHERE 单据编号 LIKE N'" + TAG + "%'").executeUpdate();
        int h = c.prepareStatement("DELETE FROM dbo.rd_selfmade_head WHERE 单据编号 LIKE N'" + TAG + "%'").executeUpdate();
        System.out.println("已清理 附件=" + att + " 状态行=" + st + " 明细=" + d + " 头=" + h);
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
