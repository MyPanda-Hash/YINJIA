import java.sql.*;

/** 找一个「工单行 + 混料物料清单 + 有排产数量」的可验证数据(测试账套优先)。 */
public class _Pick {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("-- plang 最近 12 行(未作废) --");
            q(c, "SELECT TOP 12 id, pl_no, pl_xc, dm, mc, scx, pl_sl, 混料最大重量 FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
            System.out.println("-- 这些产品有混料清单吗 --");
            q(c, "SELECT b.产品编号, COUNT(*) AS 行数, MAX(ISNULL(b.版本号,N'')) AS 版本 FROM dbo.bs_mix_bom b WHERE ISNULL(b.asp_cancel,'N')<>'Y' GROUP BY b.产品编号");
            System.out.println("-- 最近工单行 + BOM 行数 --");
            q(c, "SELECT TOP 12 p.id, p.pl_no, p.pl_xc, p.dm, p.pl_sl,"
                    + " (SELECT COUNT(*) FROM dbo.bs_mix_bom b WHERE b.产品编号 = p.dm AND ISNULL(b.asp_cancel,'N')<>'Y') AS bom"
                    + " FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.pl_sl,0) > 0 ORDER BY p.id DESC");
            System.out.println("-- 混料记录 --");
            q(c, "SELECT COUNT(*) AS 行数 FROM dbo.wo_mixing_list");
        }
    }
    static void q(Connection c, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            StringBuilder h = new StringBuilder("  ");
            for (int i = 1; i <= m.getColumnCount(); i++) h.append(m.getColumnLabel(i)).append(" | ");
            System.out.println(h);
            while (r.next()) {
                StringBuilder l = new StringBuilder("  ");
                for (int i = 1; i <= m.getColumnCount(); i++) l.append(r.getString(i)).append(" | ");
                System.out.println(l);
            }
        }
    }
}
