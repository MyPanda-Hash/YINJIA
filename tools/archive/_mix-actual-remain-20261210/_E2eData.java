import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;

/**
 * 端到端验证的**造数 / 清场**(只动 HSDZ_MES_TEST)。
 *
 * <p>给工单行 {@code GD-2026-12-0017 #1}(产品 A-32-32,排产 100)造一张 3 行《混料物料清单》,
 * 让「扫码混料」能扫料/提交;验证完把混料单与该 BOM 删干净。
 *
 * <p>用法:{@code java -cp "tools\lib\mssql-jdbc.jar" _E2eData.java seed|clean}
 */
public class _E2eData {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;"
            + "encrypt=false;trustServerCertificate=true;loginTimeout=10";
    static final String WO = "GD-2026-12-0017";
    static final String BOM = "MB-T2901";

    public static void main(String[] args) throws Exception {
        String mode = args.length == 0 ? "seed" : args[0];
        try (Connection c = DriverManager.getConnection(URL, "yinjia", "Yinjia@2026")) {
            if (!"HSDZ_MES_TEST".equalsIgnoreCase(c.getCatalog())) {
                throw new IllegalStateException("只允许在 HSDZ_MES_TEST 造数/清场,当前库=" + c.getCatalog());
            }
            wipe(c);
            if ("seed".equals(mode)) {
                insertBom(c);
                System.out.println("[seed] BOM=" + count(c, "bs_mix_bom", BOM)
                        + " 行,混料行=" + count(c, "wo_mixing_list", WO) + " 行");
            } else {
                System.out.println("[clean] 残留 BOM=" + count(c, "bs_mix_bom", BOM)
                        + " 行,残留混料行=" + count(c, "wo_mixing_list", WO) + " 行");
            }
        }
    }

    static void wipe(Connection c) throws Exception {
        try (PreparedStatement ps = c.prepareStatement("DELETE FROM dbo.wo_mixing_list WHERE 工单号 = ?")) {
            ps.setString(1, WO);
            ps.executeUpdate();
        }
        try (PreparedStatement ps = c.prepareStatement("DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = ?")) {
            ps.setString(1, BOM);
            ps.executeUpdate();
        }
    }

    static void insertBom(Connection c) throws Exception {
        String sql = "INSERT INTO dbo.bs_mix_bom (单据编号, 产品编号, 产品名称, 烧结类型, 来源单号, 版本号, 状态, 行序,"
                + " 物料种类, 物料编号, 物料名称, 添加比例, 单支含量g, 设计添加量, 行备注,"
                + " 理论最高灌料重量g, 超额数量, asp_user1, asp_time1, asp_cancel)"
                + " VALUES (?, N'A-32-32', N'PP复合阻垢抑菌炭棒/滤芯', N'烧结工艺清单', N'TEST-20261210', N'VTEST-001', N'启用', ?,"
                + " N'粉料', ?, ?, ?, ?, '0', N'', N'200', N'3', N'verify', SYSDATETIME(), 'N')";
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            row(ps, 1, "A-32-26", "载银颗粒碳", "50%", "100");
            row(ps, 2, "AGC-2040", "颗粒载银炭", "30%", "60");
            row(ps, 3, "A-57-01", "压电抑菌陶瓷球", "20%", "40");
        }
    }

    static void row(PreparedStatement ps, int seq, String code, String name, String pct, String g)
            throws Exception {
        ps.setString(1, BOM);
        ps.setInt(2, seq);
        ps.setString(3, code);
        ps.setString(4, name);
        ps.setString(5, pct);
        ps.setString(6, g);
        ps.executeUpdate();
    }

    static int count(Connection c, String table, String key) throws Exception {
        String col = table.equals("bs_mix_bom") ? "单据编号" : "工单号";
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT COUNT(*) FROM dbo." + table + " WHERE " + col + " = N'" + key + "'")) {
            r.next();
            return r.getInt(1);
        }
    }
}
