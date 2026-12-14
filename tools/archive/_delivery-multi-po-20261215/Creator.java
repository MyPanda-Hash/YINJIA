import java.sql.*;

/** 造一张「两张采购订单合并打印」的送货单(无金额),用于验证送货单分页的多订单显示。
 *  测试造数:单号 MP-T26121599,验完删除。 */
public class Creator {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";
    String user = System.getenv().getOrDefault("YINJIA_SQL_USER", "yinjia");
    String pass = System.getenv("YINJIA_SQL_PASS");
    String docNo = "MP-T26121599";
    try (Connection c = DriverManager.getConnection(url, user, pass)) {
      c.setAutoCommit(false);
      try {
        String sup = null, supCode = null;
        try (PreparedStatement p = c.prepareStatement(
            "SELECT TOP 1 ISNULL([供应商],N''), ISNULL([供应商编码],N'') FROM bd_pu_order WHERE [单据编号]=?")) {
          p.setString(1, "YJ-20261121-10");
          try (ResultSet r = p.executeQuery()) { if (r.next()) { sup = r.getString(1); supCode = r.getString(2); } }
        }
        System.out.println("[供应商] " + sup + " / " + supCode);

        java.util.List<String> pos = new java.util.ArrayList<>();
        try (PreparedStatement p = c.prepareStatement(
            "SELECT DISTINCT TOP 6 o.[单据编号] FROM bd_pu_order o JOIN bl_pu_order l ON l.[单据编号]=o.[单据编号] "
          + "WHERE ISNULL(o.asp_cancel,'N')<>'Y' AND o.[供应商]=? AND ISNULL(o.[单据状态],N'')=N'已审核' "
          + "ORDER BY o.[单据编号] DESC")) {
          p.setString(1, sup);
          try (ResultSet r = p.executeQuery()) { while (r.next()) pos.add(r.getString(1)); }
        }
        System.out.println("[候选订单] " + pos);
        if (pos.size() < 2) throw new IllegalStateException("同供应商订单不足两张");
        String po1 = pos.get(0), po2 = pos.get(1);

        for (String t : new String[] { "bl_pu_print", "bd_pu_print" }) {
          try (PreparedStatement p = c.prepareStatement("DELETE FROM " + t + " WHERE [单据编号]=?")) {
            p.setString(1, docNo); System.out.println("[清理]" + t + " " + p.executeUpdate());
          }
        }

        try (PreparedStatement p = c.prepareStatement(
            "INSERT INTO bd_pu_print([单据编号],[单据日期],[采购订单号],[供应商编码],[打印版式],"
          + "[打印人],[打印时间],[打印次数],[行数],[数量合计],[金额合计],[备注],[asp_user1],[asp_time1]) "
          + "VALUES(?,CAST(GETDATE() AS date),?,?,N'无金额',N'admin',SYSDATETIME(),1,0,0,0,?,N'admin',SYSDATETIME())")) {
          p.setString(1, docNo);
          p.setString(2, po1 + "、" + po2);
          p.setString(3, supCode);
          p.setString(4, "测试造数:两单合并打印(验完删除)");
          System.out.println("[表头] " + p.executeUpdate());
        }

        java.math.BigDecimal sum = java.math.BigDecimal.ZERO;
        int seq = 1;
        for (String po : new String[] { po1, po2 }) {
          long lineId = 0;
          String code = "", name = "", spec = "", unit = "", lineNo = "";
          java.math.BigDecimal qty = java.math.BigDecimal.ZERO;
          try (PreparedStatement p = c.prepareStatement(
              "SELECT TOP 1 l.id, ISNULL(l.[行号],N''), ISNULL(l.[物料编码],N''), ISNULL(l.[物料名称],N''),"
            + " ISNULL(l.[规格型号],N''), ISNULL(l.[单位],N''), ISNULL(l.[数量],0) "
            + "FROM bl_pu_order l WHERE l.[单据编号]=? ORDER BY l.id")) {
            p.setString(1, po);
            try (ResultSet r = p.executeQuery()) {
              if (!r.next()) { System.out.println("[跳过] " + po + " 无明细行"); continue; }
              lineId = r.getLong(1);
              lineNo = r.getString(2);
              code = r.getString(3);
              name = r.getString(4);
              spec = r.getString(5);
              unit = r.getString(6);
              qty = r.getBigDecimal(7);
            }
          }
          sum = sum.add(qty);
          try (PreparedStatement ins = c.prepareStatement(
              "INSERT INTO bl_pu_print([单据编号],[采购订单行id],[行号],[物料编码],[物料名称],[规格型号],[单位],"
            + "[打印数量],[asp_user1],[asp_time1]) "
            + "VALUES(?,?,?,?,?,?,?,?,N'admin',SYSDATETIME())")) {
            ins.setString(1, docNo);
            ins.setInt(2, (int) lineId);
            ins.setString(3, String.valueOf(seq));
            ins.setString(4, code);
            ins.setString(5, name);
            ins.setString(6, spec);
            ins.setString(7, unit);
            ins.setBigDecimal(8, qty);
            System.out.println("[明细] " + p0(po) + " 行id=" + lineId + " " + code + " " + name + " 数量=" + qty
                + " => " + ins.executeUpdate());
          }
          seq++;
        }
        try (PreparedStatement p = c.prepareStatement(
            "UPDATE bd_pu_print SET [行数]=?, [数量合计]=? WHERE [单据编号]=?")) {
          p.setInt(1, seq - 1); p.setBigDecimal(2, sum); p.setString(3, docNo);
          System.out.println("[回填] " + p.executeUpdate());
        }
        c.commit();
        System.out.println("[OK] " + docNo + " = " + po1 + " + " + po2);
      } catch (Exception e) {
        c.rollback();
        throw e;
      }
    }
  }
  static String p0(String s) { return s; }
}
