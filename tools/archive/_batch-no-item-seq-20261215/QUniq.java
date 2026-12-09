import java.sql.*;

/** 查两账套:有没有唯一约束/唯一索引压在「批次号」上(不同物料同号会被它挡死)。 */
public class QUniq {
    public static void main(String[] a) throws Exception {
        String sql =
            "SELECT t.name AS tbl, i.name AS idx, i.is_unique, c.name AS col, ic.key_ordinal\n" +
            "FROM sys.indexes i\n" +
            "JOIN sys.tables t ON t.object_id = i.object_id\n" +
            "JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id\n" +
            "JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id\n" +
            "WHERE i.is_unique = 1 AND i.is_primary_key = 0\n" +
            "  AND t.name IN ('bd_pu_label','bl_pu_label','sl_recv','sl_recv_detail','qc_insp','qc_insp_detail',\n" +
            "                 'qc_return','qc_return_detail','bd_purchase_in','bl_purchase_in','kucun','yj_doc_batch','form_flow_link')\n" +
            "ORDER BY t.name, i.name, ic.key_ordinal";
        String sql2 =
            "SELECT t.name AS tbl, kc.name AS cons, c.name AS col, ic.key_ordinal\n" +
            "FROM sys.key_constraints kc\n" +
            "JOIN sys.tables t ON t.object_id = kc.parent_object_id\n" +
            "JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id\n" +
            "JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id\n" +
            "WHERE kc.type = 'UQ' AND t.name IN ('bd_pu_label','bl_pu_label','sl_recv_detail','qc_insp_detail',\n" +
            "      'qc_return_detail','bl_purchase_in','kucun')\n" +
            "ORDER BY t.name, kc.name, ic.key_ordinal";
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            try (Connection c = DriverManager.getConnection(
                    "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true",
                    "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
                System.out.println("========== " + db + " ==========");
                System.out.println("-- 唯一索引(非主键) --");
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
                    while (rs.next()) System.out.println("  " + rs.getString("tbl") + "." + rs.getString("idx")
                            + " [" + rs.getString("col") + " #" + rs.getInt("key_ordinal") + "]");
                }
                System.out.println("-- 唯一约束 --");
                try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql2)) {
                    while (rs.next()) System.out.println("  " + rs.getString("tbl") + "." + rs.getString("cons")
                            + " [" + rs.getString("col") + " #" + rs.getInt("key_ordinal") + "]");
                }
            }
        }
    }
}
