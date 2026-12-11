import java.sql.*;

/**
 * 2026-12-11「物料水分改到称重提交」取证探针(两账套)。
 *
 * 只看四件事:
 *   ① wo_mixing_list 有没有「物料水分」列(代码依赖它;缺列称重会明确报迁移名);
 *   ② 最近提交的混料单里,水分是空还是有值(区分"提交时填的"与"称重时填的");
 *   ③ 测试库挑一张「已提交、还没称件、水分空」的单,做 e2e(称重页必填 + 写回);
 *   ④ 已有件的单里水分分布(2026-12-11 之前称的必然空 —— 历史数据不改)。
 */
public class _Q {
  public static void main(String[] a) throws Exception {
    for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
      String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10";
      System.out.println("===== " + db + " =====");
      try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery(
                 "SELECT COL_LENGTH(N'dbo.wo_mixing_list', N'物料水分') AS w")) {
          r.next();
          System.out.println("物料水分列宽 = " + r.getObject(1));
        }
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery(
                 "SELECT COUNT(*) AS docs,"
                     + " SUM(CASE WHEN LTRIM(RTRIM(ISNULL(物料水分,N''))) = N'' THEN 1 ELSE 0 END) AS emptyMoisture"
                     + " FROM dbo.wo_mixing_list WHERE 标记='Y' AND ISNULL(asp_cancel,'N') <> 'Y'")) {
          r.next();
          System.out.println("已提交行 = " + r.getInt(1) + " · 物料水分为空的行 = " + r.getInt(2));
        }
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery(
                 "SELECT TOP 8 m.单据编号, MIN(m.工单号) AS wo, MIN(m.工单行号) AS wl,"
                     + " SUM(ISNULL(m.实际用量,0)) AS realSum, MAX(ISNULL(m.物料水分,N'')) AS moisture,"
                     + " (SELECT COUNT(*) FROM dbo.wo_semi_print p WHERE p.混料单号 = m.单据编号"
                     + "     AND ISNULL(p.asp_cancel,'N') <> 'Y') AS pieces"
                     + " FROM dbo.wo_mixing_list m"
                     + " WHERE m.标记='Y' AND ISNULL(m.asp_cancel,'N') <> 'Y'"
                     + "   AND LTRIM(RTRIM(ISNULL(m.单据编号,N''))) <> N''"
                     + " GROUP BY m.单据编号 ORDER BY MIN(m.asp_time2) DESC, m.单据编号 DESC")) {
          System.out.println("-- 最近混料单(单据编号 | 工单#行 | 投料合计 | 水分 | 已称件数) --");
          while (r.next()) {
            System.out.println(r.getString(1) + " | " + r.getString(2) + "#" + r.getInt(3) + " | "
                + r.getBigDecimal(4) + " | [" + r.getString(5) + "] | " + r.getInt(6));
          }
        }
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery(
                 "SELECT TOP 5 m.单据编号 FROM dbo.wo_mixing_list m"
                     + " WHERE m.标记='Y' AND ISNULL(m.asp_cancel,'N') <> 'Y'"
                     + "   AND LTRIM(RTRIM(ISNULL(m.物料水分,N''))) = N''"
                     + "   AND NOT EXISTS (SELECT 1 FROM dbo.wo_semi_print p WHERE p.混料单号 = m.单据编号"
                     + "        AND ISNULL(p.asp_cancel,'N') <> 'Y')"
                     + " GROUP BY m.单据编号 ORDER BY MAX(m.asp_time2) DESC")) {
          System.out.println("-- 可做 e2e 的单(已提交/无件/水分空) --");
          while (r.next()) System.out.println(r.getString(1));
        }
      }
      System.out.println();
    }
  }
}
