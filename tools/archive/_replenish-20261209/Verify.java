import java.sql.*;

/** 补工单迁移取证(2026-12-09):plang 三列 + 过滤索引 + WORK_ORDER_LIST 的 replenish 授权。 */
public class Verify {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("== " + db);
            for (String col : new String[]{"是否补工单", "补工单来源工单号", "补工单来源行id"}) {
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT COL_LENGTH('plang', ?), (SELECT TOP 1 ep.value FROM sys.extended_properties ep"
                                + " WHERE ep.major_id=OBJECT_ID('dbo.plang') AND ep.minor_id=COLUMNPROPERTY(OBJECT_ID('dbo.plang'),?, 'ColumnId')"
                                + " AND ep.name='MS_Description')")) {
                    ps.setString(1, col);
                    ps.setString(2, col);
                    try (ResultSet rs = ps.executeQuery()) {
                        rs.next();
                        System.out.println("  col " + col + " => len=" + rs.getObject(1) + ", desc=" + rs.getObject(2));
                    }
                }
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM sys.indexes WHERE name='ix_plang_replenish_src'"
                         + " AND object_id=OBJECT_ID('dbo.plang')")) {
                rs.next();
                System.out.println("  index ix_plang_replenish_src => " + rs.getInt(1));
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM yj_role_panel WHERE panel_code='WORK_ORDER_LIST'"
                         + " AND ISNULL(perms,'') LIKE '%split%' AND ISNULL(perms,'') NOT LIKE '%replenish%'")) {
                rs.next();
                System.out.println("  WORK_ORDER_LIST split 行缺 replenish => " + rs.getInt(1) + " (应为 0)");
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM yj_role_panel WHERE panel_code='WORK_ORDER_LIST'"
                         + " AND ISNULL(perms,'') LIKE '%replenish%'")) {
                rs.next();
                System.out.println("  已授 replenish 的角色行 => " + rs.getInt(1));
            }
            try (Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.plang')")) {
                rs.next();
                System.out.println("  plang 列数 => " + rs.getInt(1));
            }
        }
    }
}
