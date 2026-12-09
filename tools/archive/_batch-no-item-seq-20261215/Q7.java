import java.sql.*;

public class Q7 {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("== 已审核采购订单 + 行 ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT TOP 6 h.单据编号, h.单据状态, l.id, l.行号, l.物料编码, l.数量, l.行未执行数量"
                            + " FROM bd_pu_order h JOIN bl_pu_order l ON l.单据编号 = h.单据编号"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + "   AND h.单据状态 IN (N'已审核') ORDER BY h.id DESC, l.id")) {
                while (rs.next()) {
                    System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | lineId=" + rs.getInt(3)
                            + " | 行" + rs.getString(4) + " | " + rs.getString(5) + " | " + rs.getString(6) + " | 未执行 " + rs.getString(7));
                }
            }
            System.out.println("== 号池现状 ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT * FROM yj_batch_no_seq")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getInt(3));
            }
            System.out.println("== 近 3 天材料码打印 ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT TOP 6 单据编号, 采购订单号, 批次号, 打印人 FROM bd_pu_label ORDER BY id DESC")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4));
            }
        }
    }
}
