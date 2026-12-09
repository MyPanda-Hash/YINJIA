import java.sql.*;

public class Q5 {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            String sql = "SELECT t.name AS tbl, col.name AS col, ty.name AS typ, col.max_length, col.is_nullable"
                    + " FROM sys.columns col JOIN sys.tables t ON t.object_id = col.object_id"
                    + " JOIN sys.types ty ON ty.user_type_id = col.user_type_id"
                    + " WHERE col.name IN (N'物料编码', N'存货编码') AND t.name IN ('bs_inv','bl_pu_order','sl_recv_detail','qc_insp_detail','bl_purchase_in','bl_pu_label','qc_return_detail')"
                    + " ORDER BY tbl, col";
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                while (rs.next()) System.out.println(rs.getString(1) + "." + rs.getString(2) + " " + rs.getString(3) + "(" + rs.getInt(4) / 2 + ") null=" + rs.getString(5));
            }
            System.out.println("== 是否已有 yj_batch_no_seq ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM sys.tables WHERE name='yj_batch_no_seq'")) {
                rs.next(); System.out.println(rs.getInt(1));
            }
            System.out.println("== 今天已有后四单批次号(格式抽样) ==");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT TOP 10 单据编号, 批次号 FROM sl_recv WHERE 单据日期 >= DATEADD(day,-3,CAST(GETDATE() AS date)) ORDER BY id DESC")) {
                while (rs.next()) System.out.println(rs.getString(1) + " | " + rs.getString(2));
            }
        }
    }
}
