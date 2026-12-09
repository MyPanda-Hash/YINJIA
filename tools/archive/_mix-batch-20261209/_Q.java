import java.sql.*;

/** 混料批次改造的证据探针:看 wo_mixing_list 的批次号/锅次/重量/计划实投。 */
public class _Q {
  public static void main(String[] a) throws Exception {
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=10";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
      try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(
          "SELECT id,单据编号,配料批次号,混料批次,混料重量,物料编号,物料批次,计划用量,实际用量,标记,转速,物料水分,开始时间"
              + " FROM dbo.wo_mixing_list WHERE 工单号=N'GD-2026-12-0017' ORDER BY id")) {
        while (r.next()) {
          System.out.println(r.getLong(1) + " | " + r.getString(2) + " | " + r.getString(3) + " | " + r.getInt(4)
              + " | " + r.getBigDecimal(5) + " | " + r.getString(6) + " | " + r.getString(7) + " | "
              + r.getBigDecimal(8) + " | " + r.getBigDecimal(9) + " | " + r.getString(10) + " | "
              + r.getString(11) + " | " + r.getString(12) + " | " + r.getString(13));
        }
      }
    }
  }
}
