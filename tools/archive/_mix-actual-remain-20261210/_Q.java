import java.sql.*;
import java.util.*;

/** 一次性探针:看 HSDZ_MES_TEST 里扫码混料的数据现状(工单行 + 已提交单的实投/计划)。只读。 */
public class _Q {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;"
                + "trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("-- 混料行按工单行汇总(标记/单号/实投 vs 计划) --");
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery(
                         "SELECT 工单号, 工单行号, 标记, COUNT(*) AS 行数, SUM(计划用量) AS 计划,"
                                 + " SUM(实际用量) AS 实投, MAX(单据编号) AS 单号"
                                 + " FROM dbo.wo_mixing_list WHERE ISNULL(asp_cancel,'N') <> 'Y'"
                                 + " GROUP BY 工单号, 工单行号, 标记 ORDER BY MAX(id) DESC")) {
                while (r.next()) {
                    System.out.printf("  %s #%d 标记=%s 行=%d 计划=%s 实投=%s 单号=%s%n",
                            r.getString(1), r.getInt(2), r.getString(3), r.getInt(4),
                            r.getBigDecimal(5), r.getBigDecimal(6), r.getString(7));
                }
            }
            System.out.println("-- 有混料清单(bs_mix_bom)的产品 × 在制工单行 --");
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery(
                         "SELECT TOP 10 p.pl_no, p.pl_xc, p.dm, p.mc, p.pl_sl,"
                                 + " (SELECT COUNT(*) FROM dbo.bs_mix_bom b WHERE b.物料编号 = p.dm) AS bom行"
                                 + " FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N') <> 'Y'"
                                 + " AND EXISTS (SELECT 1 FROM dbo.bs_mix_bom b WHERE b.物料编号 = p.dm)"
                                 + " ORDER BY p.id DESC")) {
                while (r.next()) {
                    System.out.printf("  %s #%d %s %s 排产=%s BOM=%d%n", r.getString(1), r.getInt(2),
                            r.getString(3), r.getString(4), r.getBigDecimal(5), r.getInt(6));
                }
            }
            System.out.println("-- bs_mix_bom 按产品的行数(前 5) --");
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery(
                         "SELECT TOP 5 物料编号, COUNT(*) AS n FROM dbo.bs_mix_bom"
                                 + " GROUP BY 物料编号 ORDER BY COUNT(*) DESC")) {
                while (r.next()) System.out.printf("  %s → %d 行%n", r.getString(1), r.getInt(2));
            }
        }
    }
}
