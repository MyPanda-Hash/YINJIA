import java.sql.*;

/**
 * 只读探针(2026-12-10):查清「生产领料只能领一次」的库侧事实。
 *
 * 用法(在 tools 目录下):
 *   java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_pick-rerun-20261210/_PickDocProbe.java [领料单号]
 *
 * 只 SELECT,不写库。
 */
public class _PickDocProbe {

    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + DB + ";encrypt=false;loginTimeout=10";
    static final String USER = "yinjia";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] args) throws Exception {
        String outNo = args.length > 0 ? args[0].trim() : "LL-2026-12-0003";
        try (Connection c = DriverManager.getConnection(URL, USER, PASS)) {
            System.out.println("== DB = " + c.getCatalog());

            section(c, "① wo_pick_doc 的唯一索引(是否带筛选条件)",
                    "SELECT i.name, i.is_unique, ISNULL(i.filter_definition, N'(无筛选:整表唯一)') AS 筛选,"
                            + " (SELECT STRING_AGG(COL_NAME(ic.object_id, ic.column_id), ',')"
                            + "    FROM sys.index_columns ic"
                            + "   WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id"
                            + "     AND ic.key_ordinal > 0) AS 键列"
                            + " FROM sys.indexes i"
                            + " WHERE i.object_id = OBJECT_ID('dbo.wo_pick_doc') AND i.is_unique = 1");

            section(c, "② 这张领料单的台账行",
                    "SELECT id, 工单号, 工单行号, 领料类型, 状态, 领料单号, 退料单号, 物料项数, 已领项数,"
                            + " 创建人, 创建时间, 提交人, 提交时间"
                            + " FROM dbo.wo_pick_doc WHERE 领料单号 = ?", outNo);

            section(c, "③ 同一工单行 + 同类型 的**所有**台账行(含已作废)",
                    "SELECT d.id, d.工单号, d.工单行号, ISNULL(d.领料类型,'组装') AS 领料类型, d.状态, d.领料单号,"
                            + " d.物料项数, d.已领项数, d.创建时间, d.提交时间"
                            + " FROM dbo.wo_pick_doc d"
                            + " WHERE EXISTS (SELECT 1 FROM dbo.wo_pick_doc x WHERE x.领料单号 = ?"
                            + "                AND x.工单号 = d.工单号 AND x.工单行号 = d.工单行号"
                            + "                AND ISNULL(x.领料类型,'组装') = ISNULL(d.领料类型,'组装'))"
                            + " ORDER BY d.id", outNo);

            section(c, "④ wo_pick_line 明细(需求 vs 实领)",
                    "SELECT l.行号, l.物料编码, l.物料名称, l.计量单位, l.需求数量, l.实领数量, l.仓库, l.批号"
                            + " FROM dbo.wo_pick_line l"
                            + " JOIN dbo.wo_pick_doc d ON d.id = l.单头id"
                            + " WHERE d.领料单号 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST(l.行号 AS int), l.id", outNo);

            section(c, "⑤ 生成的《生产领料单》单据头(bd_material_out)",
                    "SELECT 单据编号, 单据日期, 业务类型, 加工单号, 工单行号, 领用人, 部门编码, 审核人, 单据状态"
                            + " FROM dbo.bd_material_out WHERE 单据编号 = ?", outNo);

            section(c, "⑥ 生成的《生产领料单》明细(bl_material_out)",
                    "SELECT 单据编号, 行号, 材料编码, 材料名称, 数量, 仓库, 批号"
                            + " FROM dbo.bl_material_out WHERE 单据编号 = ? ORDER BY TRY_CAST(行号 AS int), id", outNo);

            section(c, "⑦ 同一工单行下 MES 的所有领料单(看有没有第二次)",
                    "SELECT 单据编号, 单据日期, 业务类型, 加工单号, 工单行号, 单据状态, 审核人"
                            + " FROM dbo.bd_material_out"
                            + " WHERE 加工单号 = (SELECT TOP 1 工单号 FROM dbo.wo_pick_doc WHERE 领料单号 = ?)"
                            + " ORDER BY 单据编号", outNo);
        }
    }

    static void section(Connection c, String title, String sql, Object... args) {
        System.out.println();
        System.out.println("── " + title + " ──");
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            try (ResultSet rs = ps.executeQuery()) {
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
            }
        } catch (SQLException e) {
            System.out.println("[查询失败] " + e.getMessage());
        }
    }
}
