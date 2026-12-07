import java.sql.*;

/**
 * 验证用:在**测试账套**插/删一行成型报工(scjl),模拟「第一个工序完成」。
 * 不是产品代码,只用来复现看板提示;结束后必须 clean。
 *
 * 用法:
 *   java ... Q7.java insert GD-2026-12-0001 1 10
 *   java ... Q7.java clean
 */
public class Q7 {
    static final String MARK = "__verify20261203";

    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        String cmd = a.length > 0 ? a[0] : "clean";
        if ("insert".equals(cmd)) {
            String wo = a[1];
            int xc = Integer.parseInt(a[2]);
            double qty = Double.parseDouble(a[3]);
            try (PreparedStatement ps = c.prepareStatement(
                    "INSERT INTO dbo.scjl (comm, sc_no, gldh, gxdm, sl, wgzt, wgsj, gd_id, [工单行号], [批次号],"
                            + " [报工单号], asp_user1, asp_time1, asp_cancel, sc_date, [备用1])"
                            + " VALUES (N'0', ?, ?, N'成型', ?, N'Y', GETDATE(), 0, ?, N'', N'', ?, GETDATE(), N'N',"
                            + " CAST(GETDATE() AS date), ?)")) {
                ps.setString(1, MARK);
                ps.setString(2, wo);
                ps.setDouble(3, qty);
                ps.setInt(4, xc);
                ps.setString(5, MARK);
                ps.setString(6, MARK);
                System.out.println("inserted rows = " + ps.executeUpdate());
            }
        }
        if ("clean".equals(cmd)) {
            try (PreparedStatement ps = c.prepareStatement("DELETE FROM dbo.scjl WHERE [备用1]=?")) {
                ps.setString(1, MARK);
                System.out.println("deleted rows = " + ps.executeUpdate());
            }
            try (PreparedStatement ps = c.prepareStatement("DELETE FROM dbo.scjl WHERE [报工单号]=?")) {
                ps.setString(1, MARK);
                System.out.println("deleted rows(报工单号) = " + ps.executeUpdate());
            }
        }
        c.close();
    }
}
