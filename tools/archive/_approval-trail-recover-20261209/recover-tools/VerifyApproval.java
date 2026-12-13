import java.sql.*;

/** 只读验收:生产库审批留痕回灌后的行数 / 时间范围 / 面板分布 / 报障单的留痕。 */
public class VerifyApproval {
    static final String PROD = "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(PROD, "yinjia", "Yinjia@2026")) {
            String[][] q = {
                { "总行数", "SELECT COUNT(*) FROM dbo.yj_form_approval" },
                { "时间范围", "SELECT CONVERT(varchar(19),MIN(create_time),120) + ' ~ ' + CONVERT(varchar(19),MAX(create_time),120) FROM dbo.yj_form_approval" },
                { "自审标记行数", "SELECT COUNT(*) FROM dbo.yj_form_approval WHERE self_audit = 'Y'" },
                { "按面板 Top8", "SELECT TOP 8 panel_code + ' = ' + CAST(COUNT(*) AS varchar(10)) FROM dbo.yj_form_approval GROUP BY panel_code ORDER BY COUNT(*) DESC" },
                { "报障单 JYSJ-2026-12-0022", "SELECT action + '/' + ISNULL(result,'') + '/' + ISNULL(operator,'') + '/' + CONVERT(varchar(19),create_time,120) FROM dbo.yj_form_approval WHERE form_no = N'JYSJ-2026-12-0022' ORDER BY id" },
                { "报障单 IJ-2026-12-0013", "SELECT TOP 5 panel_code + ' ' + action + '/' + ISNULL(result,'') + '/' + ISNULL(operator,'') + '/' + CONVERT(varchar(19),create_time,120) FROM dbo.yj_form_approval WHERE form_no = N'IJ-2026-12-0013' ORDER BY id" },
                { "近 3 天新增(今天写入的)", "SELECT COUNT(*) FROM dbo.yj_form_approval WHERE create_time >= '2026-12-08 13:06:17'" },
            };
            for (String[] x : q) {
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(x[1])) {
                    System.out.print("  " + x[0] + " : ");
                    boolean first = true;
                    while (rs.next()) { System.out.print((first ? "" : " | ") + rs.getString(1)); first = false; }
                    System.out.println();
                } catch (Exception e) { System.out.println("  " + x[0] + " : [ERR] " + e.getMessage()); }
            }
        }
    }
}
