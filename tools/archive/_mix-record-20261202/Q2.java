import java.sql.*;

/** 只读取证:PL2610210002 到底有几行、几个工单行(核对"按单据编号分组"与行数口径) */
public class Q2 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST") + ";encrypt=false;loginTimeout=10";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia",
                System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("[db] " + c.getCatalog());
            dump(c, "SELECT 单据编号, 工单号, 工单行号, 序号, 物料编号, 计划用量, 实际用量, 标记"
                    + " FROM dbo.wo_mixing_list WHERE 单据编号 = 'PL2610210002' ORDER BY 工单行号, 序号");
            dump(c, "SELECT 单据编号, 工单行号, COUNT(*) AS 行数, SUM(ISNULL(计划用量,0)) AS 应投"
                    + " FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'"
                    + " GROUP BY 单据编号, 工单行号 ORDER BY 单据编号, 工单行号");
        }
    }

    static void dump(Connection c, String sql) throws SQLException {
        System.out.println("── " + sql);
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            ResultSetMetaData m = r.getMetaData();
            while (r.next()) {
                StringBuilder line = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) line.append(r.getString(i)).append(" | ");
                System.out.println(line);
            }
        }
    }
}
