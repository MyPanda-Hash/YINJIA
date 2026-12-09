import java.sql.*;

public class Q3 {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('yj_panel') ORDER BY column_id")) {
                System.out.println("== yj_panel cols ==");
                while (rs.next()) System.out.println(rs.getString(1));
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT h.单据编号, COUNT(DISTINCT d.物料编码) cnt FROM sl_recv h JOIN sl_recv_detail d ON d.单据编号=h.单据编号 GROUP BY h.单据编号")) {
                System.out.println("== recv 单→物料数 ==");
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getInt(2));
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT TOP 30 d.物料编码, d.批次号, h.单据编号, CONVERT(varchar(10),h.单据日期,120) FROM sl_recv_detail d JOIN sl_recv h ON h.单据编号=d.单据编号 ORDER BY h.id DESC")) {
                System.out.println("== recv 行 物料/批次号 ==");
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4));
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT TOP 20 h.单据编号, h.采购订单号, h.批次号, l.物料编码, l.打印数量, CONVERT(varchar(19),h.打印时间,120) t FROM bd_pu_label h JOIN bl_pu_label l ON l.单据编号=h.单据编号 ORDER BY h.id DESC")) {
                System.out.println("== 材料码打印 最近 ==");
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4) + " | " + rs.getString(5) + " | " + rs.getString(6));
            }
        }
    }
}
