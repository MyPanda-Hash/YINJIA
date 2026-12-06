import java.sql.*;

/** 复验用的只读探针:测试账套工艺路线现状(2026-12-06)。 */
public class RouteStateProbe {
    static final String URL = "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
    static final String NOT_CLOSED = "NOT ((ISNULL(p.ja,'N') IN (N'T',N'Y')"
            + " AND ((ISNULL(p.pl_sl,0) > 0 AND ISNULL(p.rk_sl,0) >= ISNULL(p.pl_sl,0))"
            + "      OR p.pl_no LIKE N'GD2608%')))";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", "Yinjia@2026")) {
            System.out.println("== bs_route 有效行数");
            try (ResultSet r = c.createStatement().executeQuery(
                    "SELECT 工艺路线编码, COUNT(*) FROM dbo.bs_route WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 工艺路线编码 ORDER BY 1")) {
                while (r.next()) System.out.printf("  %-18s %s 行%n", r.getString(1), r.getString(2));
            }
            System.out.println("== yj_doc_status(panel_code=ROUTE)");
            try (ResultSet r = c.createStatement().executeQuery(
                    "SELECT doc_no, ISNULL(shr,'') , ISNULL(canceled,'N'), ISNULL(stopped,'N'), ISNULL(deleting,'N')"
                            + " FROM dbo.yj_doc_status WHERE panel_code=N'ROUTE' ORDER BY doc_no")) {
                while (r.next()) System.out.printf("  %-18s 审核人=%-8s 作废=%s 停用=%s 删除中=%s%n",
                        r.getString(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5));
            }
            System.out.println("== 在用张数(RouteUsage 同源)");
            try (ResultSet r = c.createStatement().executeQuery(
                    "SELECT p.[工艺路线], COUNT(*) FROM dbo.plang p"
                            + " WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.[完工状态],N'')<>N'生产完工'"
                            + "   AND " + NOT_CLOSED
                            + " GROUP BY p.[工艺路线] ORDER BY 2 DESC")) {
                while (r.next()) System.out.printf("  %-18s %s 张%n", r.getString(1), r.getString(2));
            }
        }
    }
}
