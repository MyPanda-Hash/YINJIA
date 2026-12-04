import java.sql.*;

/** 只读探针:把 wo_mixing_list 的真实形状打出来(单据式列表改造前的取证)。 */
public class Q {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=10";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia",
                System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("[db] " + c.getCatalog());
            dump(c, "SELECT COUNT(*) AS 行数, COUNT(DISTINCT 单据编号) AS 单据数,"
                    + " SUM(CASE WHEN 单据编号 IS NULL OR LTRIM(RTRIM(单据编号))='' THEN 1 ELSE 0 END) AS 无单号行,"
                    + " MIN(asp_time1) AS 最早, MAX(asp_time1) AS 最晚 FROM dbo.wo_mixing_list"
                    + " WHERE ISNULL(asp_cancel,'N')<>'Y'");
            dump(c, "SELECT TOP 6 单据编号, 工单号, 工单行号, COUNT(*) AS 物料行数,"
                    + " SUM(ISNULL(计划用量,0)) AS 应投合计, SUM(ISNULL(实际用量,0)) AS 实投合计,"
                    + " MIN(asp_time1) AS 创建时间, MAX(标记) AS 标记"
                    + " FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'"
                    + " GROUP BY 单据编号, 工单号, 工单行号 ORDER BY MIN(asp_time1) DESC");
            dump(c, "SELECT TOP 12 单据编号, 序号, 物料编号, 物料名称, 计划用量, 实际用量, 物料批次, 标记"
                    + " FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY asp_time1 DESC, id DESC");
            dump(c, "SELECT COUNT(*) AS 无效计量单位行, COUNT(DISTINCT 物料编号) AS 物料数 FROM dbo.wo_mixing_list");
            dump(c, "SELECT TOP 5 i.存货编码, i.存货名称, i.规格型号, i.计量单位 FROM dbo.bs_inv i"
                    + " WHERE EXISTS (SELECT 1 FROM dbo.wo_mixing_list l WHERE l.物料编号 = i.存货编码)");
        }
    }

    static void dump(Connection c, String sql) throws SQLException {
        System.out.println("── " + sql.replaceAll("\\s+", " ").substring(0, Math.min(120, sql.replaceAll("\\s+", " ").length())));
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            StringBuilder head = new StringBuilder();
            for (int i = 1; i <= m.getColumnCount(); i++) head.append(m.getColumnLabel(i)).append(" | ");
            System.out.println(head);
            int n = 0;
            while (r.next() && n++ < 30) {
                StringBuilder line = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) line.append(r.getString(i)).append(" | ");
                System.out.println(line);
            }
        }
    }
}
