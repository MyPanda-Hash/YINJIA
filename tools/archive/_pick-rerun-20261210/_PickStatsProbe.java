import java.sql.*;

/**
 * 只读探针(2026-12-10):生产领料台账的**分布证据** —— 是不是每工单行只能有一张单、
 * 有多少已完成单其实没领够、有没有作废行占着唯一键。
 *
 * 用法(在 tools 目录下):
 *   java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_pick-rerun-20261210/_PickStatsProbe.java
 */
public class _PickStatsProbe {

    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + DB + ";encrypt=false;loginTimeout=10";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("== DB = " + c.getCatalog());

            q(c, "① 最近 12 条台账(看状态与进度)",
                    "SELECT TOP 12 id, 工单号, 工单行号, ISNULL(领料类型,'组装') AS 类型, 状态, 领料单号,"
                            + " 物料项数 AS 项数, 已领项数 AS 已领, CONVERT(varchar(19),创建时间,120) AS 创建,"
                            + " CONVERT(varchar(19),提交时间,120) AS 提交"
                            + " FROM dbo.wo_pick_doc ORDER BY id DESC");

            q(c, "② 同一(工单号,工单行号,领料类型)有几条台账行(分布)",
                    "SELECT 行数, COUNT(*) AS 组合数 FROM ("
                            + "  SELECT 工单号, 工单行号, ISNULL(领料类型,'组装') AS 类型, COUNT(*) AS 行数"
                            + "  FROM dbo.wo_pick_doc GROUP BY 工单号, 工单行号, ISNULL(领料类型,'组装')"
                            + ") t GROUP BY 行数 ORDER BY 行数");

            q(c, "③ 状态分布",
                    "SELECT 状态, COUNT(*) AS 张数 FROM dbo.wo_pick_doc GROUP BY 状态");

            q(c, "④ 已完成、但明细合计 实领 < 需求 的单(领不够也算完成)",
                    "SELECT COUNT(*) AS 张数, SUM(CASE WHEN x.差额 > 0 THEN 1 ELSE 0 END) AS 有差额的物料行数"
                            + " FROM ("
                            + "   SELECT d.id, SUM(l.需求数量) - SUM(l.实领数量) AS 差额"
                            + "   FROM dbo.wo_pick_doc d JOIN dbo.wo_pick_line l ON l.单头id = d.id"
                            + "   WHERE d.状态 = N'已完成' AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + "   GROUP BY d.id HAVING SUM(l.实领数量) < SUM(l.需求数量)"
                            + " ) x");

            q(c, "⑤ 已作废的台账行(无筛选唯一索引下仍占着工单行+类型)",
                    "SELECT COUNT(*) AS 作废行数 FROM dbo.wo_pick_doc WHERE 状态 = N'已作废'");

            q(c, "⑥ 生产领料单(bd_material_out)同一工单行有几张(业务类型=生产领料)",
                    "SELECT 张数, COUNT(*) AS 工单行数 FROM ("
                            + "  SELECT 加工单号, 工单行号, COUNT(*) AS 张数 FROM dbo.bd_material_out"
                            + "  WHERE 业务类型 = N'生产领料' AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + "  GROUP BY 加工单号, 工单行号"
                            + ") t GROUP BY 张数 ORDER BY 张数");
        }
    }

    static void q(Connection c, String title, String sql) {
        System.out.println();
        System.out.println("── " + title + " ──");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            int n = m.getColumnCount();
            StringBuilder head = new StringBuilder();
            for (int i = 1; i <= n; i++) head.append(i > 1 ? " | " : "").append(m.getColumnLabel(i));
            System.out.println(head);
            int rows = 0;
            while (rs.next()) {
                StringBuilder line = new StringBuilder();
                for (int i = 1; i <= n; i++) line.append(i > 1 ? " | " : "").append(rs.getString(i));
                System.out.println(line);
                rows++;
            }
            System.out.println("(" + rows + " 行)");
        } catch (SQLException e) {
            System.out.println("[查询失败] " + e.getMessage());
        }
    }
}
