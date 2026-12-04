import java.sql.*;
import java.util.*;

/**
 * 2026-12-07 一次性探针:自制料制程拍照「可拍照的单据」为什么列出一堆空单。
 *
 * 跑法(在 tools 目录下):
 *   java -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar archive\_selfmade-photo-empty-20261207\_Q.java [HSDZ_MES|HSDZ_MES_TEST]
 *
 * 口令取 YINJIA_SQL_PASS(默认 Yinjia@2026,与 DbSync 一致)。
 */
public class _Q {

    static final String USER = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES";
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db
                + ";encrypt=false;trustServerCertificate=true;loginTimeout=8";
        try (Connection c = DriverManager.getConnection(url, USER, PASS)) {
            System.out.println("=== 库 " + db + " ===");

            dump(c, "① 头表总数 / 作废数",
                    "SELECT COUNT(*) AS 头行数,"
                            + " SUM(CASE WHEN ISNULL(asp_cancel,'N')='Y' THEN 1 ELSE 0 END) AS 作废行数"
                            + " FROM dbo.rd_selfmade_head");

            dump(c, "② 头表逐张(近 30 条):明细行数 / 有无材料名 / 有无主批次 / 状态",
                    "SELECT TOP 30 h.单据编号, CONVERT(nvarchar(19), h.asp_time1, 120) AS 建立时间,"
                            + " ISNULL(h.asp_cancel,'') AS 作废,"
                            + " LEN(ISNULL(h.材料名,N'')) AS 材料名长, LEN(ISNULL(h.主批次,N'')) AS 主批次长,"
                            + " ISNULL(h.录入人,N'') AS 录入人,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号 = h.单据编号"
                            + "    AND ISNULL(d.asp_cancel,'N') <> 'Y') AS 明细行数,"
                            + " (SELECT COUNT(*) FROM dbo.rd_selfmade_detail d WHERE d.单据编号 = h.单据编号) AS 明细行数含作废,"
                            + " (SELECT COUNT(*) FROM dbo.yj_doc_status s WHERE s.panel_code='RD_SELFMADE'"
                            + "    AND s.doc_no = h.单据编号) AS 状态行"
                            + " FROM dbo.rd_selfmade_head h ORDER BY h.asp_time1 DESC");

            dump(c, "③ 明细表逐单:行数 / 有子批次的行数 / 有照片的行数",
                    "SELECT d.单据编号, COUNT(*) AS 行数,"
                            + " SUM(CASE WHEN LEN(ISNULL(d.子批次,N''))>0 THEN 1 ELSE 0 END) AS 有子批次,"
                            + " SUM(CASE WHEN LEN(ISNULL(d.正面照片,N''))>0 OR LEN(ISNULL(d.反面照片,N''))>0 THEN 1 ELSE 0 END) AS 有照片"
                            + " FROM dbo.rd_selfmade_detail d GROUP BY d.单据编号 ORDER BY d.单据编号 DESC");

            dump(c, "④ 当前接口口径(与 SelfmadePhotoService.docs 完全一致)会列出几张",
                    "SELECT COUNT(*) AS 会列出的单据数 FROM ("
                            + "  SELECT h.单据编号 FROM dbo.rd_selfmade_head h"
                            + "  LEFT JOIN dbo.rd_selfmade_detail d ON d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,'N') <> 'Y'"
                            + "  WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                            + "  GROUP BY h.单据编号, h.单据日期, h.材料名, h.主批次, h.录入人, h.asp_time1) t");

            dump(c, "⑤ 只看「有材料名或有主批次」的(电脑端保存过的样子)会列出几张",
                    "SELECT COUNT(*) AS 有内容单据数 FROM ("
                            + "  SELECT h.单据编号 FROM dbo.rd_selfmade_head h"
                            + "  LEFT JOIN dbo.rd_selfmade_detail d ON d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,'N') <> 'Y'"
                            + "  WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                            + "    AND (LEN(ISNULL(h.材料名,N''))>0 OR LEN(ISNULL(h.主批次,N''))>0)"
                            + "  GROUP BY h.单据编号) t");

            dump(c, "⑥ 号池 s_allno 里 ZL-2026-12 的当前号",
                    "SELECT TOP 10 * FROM dbo.s_allno WHERE 单号 LIKE '%ZL-2026-12%' OR 单号 LIKE '%2026-12%'");
        }
    }

    static void dump(Connection c, String title, String sql) {
        System.out.println();
        System.out.println("---- " + title + " ----");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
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
        } catch (SQLException e) {
            System.out.println("[跳过] " + e.getMessage());
        }
    }
}
