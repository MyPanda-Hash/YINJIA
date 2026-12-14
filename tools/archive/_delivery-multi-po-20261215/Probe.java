import java.sql.*;

/** 探针:打印单/明细表结构 + 同供应商两张未送完的采购订单行(造「多订单合单打印」送货单用) */
public class Probe {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";
    String user = System.getenv().getOrDefault("YINJIA_SQL_USER", "sa");
    String pass = System.getenv("YINJIA_SQL_PASS");
    try (Connection c = DriverManager.getConnection(url, user, pass)) {
      System.out.println("[COLS bd_pu_print]");
      try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(
          "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bd_pu_print' ORDER BY ORDINAL_POSITION")) {
        while (r.next()) System.out.print(r.getString(1) + ":" + r.getString(2) + " ");
      }
      System.out.println("\n[COLS bl_pu_print]");
      try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(
          "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bl_pu_print' ORDER BY ORDINAL_POSITION")) {
        while (r.next()) System.out.print(r.getString(1) + ":" + r.getString(2) + " ");
      }
      System.out.println("\n[SAME SUPPLIER PO LINES]");
      try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(
          "SELECT TOP 6 o.[单据编号], bl.id, bl.[行号], bl.[物料编码], bl.[数量], bl.[未执行数量], o.[供应商] "
        + "FROM bd_pu_order o JOIN bl_pu_order bl ON bl.[单据编号]=o.[单据编号] "
        + "WHERE ISNULL(o.asp_cancel,'N')<>'Y' AND o.[单据状态]=N'已审核' "
        + "AND o.[供应商] IN (SELECT [供应商] FROM bd_pu_order WHERE [单据编号]='YJ-20261121-10') "
        + "AND ISNULL(bl.[未执行数量],0) > 0 ORDER BY o.[单据编号] DESC")) {
        while (r.next()) System.out.println(r.getString(1) + " | id=" + r.getLong(2) + " | 行" + r.getString(3)
            + " " + r.getString(4) + " 数量" + r.getBigDecimal(5) + " 未执行" + r.getBigDecimal(6) + " | " + r.getString(7));
      }
    }
  }
}
