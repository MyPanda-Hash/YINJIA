import java.sql.*;

/** _q-test-orders.java — 在**测试账套** HSDZ_MES_TEST 里挑几张「还没送过料」的采购订单行(造数/验证用,只读) */
public class _q_test_orders {
    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String url = "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            String sql = """
                SELECT TOP 8 o.[单据编号] AS doc, l.id AS lineId, l.[行号] AS lineNo,
                       l.[物料编码] AS code, l.[数量] AS qty, l.[单位] AS unit,
                       (SELECT COUNT(*) FROM form_flow_link f
                          WHERE f.source_form_no = o.[单据编号]
                            AND f.source_line_key = o.[单据编号] + N'#' + CAST(l.id AS nvarchar(20))
                            AND f.link_status = 'ACTIVE') AS links
                  FROM bd_pu_order o JOIN bl_pu_order l ON l.[单据编号] = o.[单据编号]
                 WHERE ISNULL(o.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'
                   AND ISNULL(l.[数量],0) > 50
                 ORDER BY o.id DESC, l.id
                """;
            int n = 0;
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                while (rs.next()) {
                    n++;
                    System.out.println("[ROW] " + rs.getString("doc") + " | line=" + rs.getInt("lineId")
                            + " | 行号=" + rs.getString("lineNo") + " | " + rs.getString("code")
                            + " | qty=" + rs.getBigDecimal("qty") + " | unit=" + rs.getString("unit")
                            + " | activeLinks=" + rs.getInt("links"));
                }
            }
            System.out.println("[COUNT] " + n + " rows in " + db);
        }
    }
}
