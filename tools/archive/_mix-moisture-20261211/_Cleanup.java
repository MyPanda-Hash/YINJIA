import java.sql.*;

/**
 * 2026-12-11 e2e 清理 + 复核 + 找下一轮截图用的工单行。
 *
 * e2e 只动了测试账套 HSDZ_MES_TEST 的 PL2610210002:
 *   ① 第 5 轮:不带水分称重 → 400,**不应落任何行**;
 *   ② 第 6 轮:带 8.5% 称重 → 落 1 件 + 写回 wo_mixing_list.物料水分;
 * 现在把这两样还原(删件、水分置回 NULL),并复核正式库一点没动。
 */
public class _Cleanup {
  public static void main(String[] a) throws Exception {
    String test = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
    String prod = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10";

    try (Connection c = DriverManager.getConnection(test, "yinjia", "Yinjia@2026")) {
      try (PreparedStatement p = c.prepareStatement(
          "DELETE FROM dbo.wo_semi_print WHERE 混料单号 = ? AND ISNULL(领料单号,N'') = N''")) {
        p.setString(1, "PL2610210002");
        System.out.println("清理:删除 wo_semi_print 行数 = " + p.executeUpdate());
      }
      try (PreparedStatement p = c.prepareStatement(
          "UPDATE dbo.wo_mixing_list SET 物料水分 = NULL WHERE 单据编号 = ?")) {
        p.setString(1, "PL2610210002");
        System.out.println("清理:水分置回 NULL 的行数 = " + p.executeUpdate());
      }
      report(c, "HSDZ_MES_TEST(清理后)");
      candidates(c);
    }
    try (Connection c = DriverManager.getConnection(prod, "yinjia", "Yinjia@2026")) {
      report(c, "HSDZ_MES(确认没被碰)");
    }
  }

  static void report(Connection c, String title) throws Exception {
    System.out.println("===== " + title + " =====");
    try (Statement s = c.createStatement();
         ResultSet r = s.executeQuery(
             "SELECT (SELECT COUNT(*) FROM dbo.wo_semi_print WHERE 混料单号 = N'PL2610210002'),"
                 + " ISNULL(MAX(ISNULL(物料水分,N'<NULL>')), N'<无行>')"
                 + " FROM dbo.wo_mixing_list WHERE 单据编号 = N'PL2610210002'")) {
      r.next();
      System.out.println("  PL2610210002: 件数 = " + r.getInt(1) + " · 物料水分 = " + r.getString(2));
    }
  }

  /** 找「工单行能打开混料明细页」的候选(plang.dm 在混料物料清单里) */
  static void candidates(Connection c) throws Exception {
    System.out.println("-- 可打开「扫码混料明细」的工单行候选(测试库) --");
    try (Statement s = c.createStatement();
         ResultSet r = s.executeQuery(
             "SELECT TOP 6 p.pl_no, p.pl_xc, p.dm, p.scx FROM dbo.plang p"
                 + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y'"
                 + "   AND EXISTS (SELECT 1 FROM dbo.bs_mix_bom b WHERE b.产品编号 = p.dm"
                 + "       AND ISNULL(b.asp_cancel,'N') <> 'Y')"
                 + " ORDER BY p.id DESC")) {
      while (r.next()) {
        System.out.println("  wo=" + r.getString(1) + "&line=" + r.getInt(2)
            + " | " + r.getString(3) + " | " + r.getString(4));
      }
    }
  }
}
