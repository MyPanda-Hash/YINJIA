import java.sql.*;

/** 只读:核还原出来的临时库是不是服务器 12-08 快照(对比行数/时间/结构)。 */
public class InspectRecover {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026")) {
            String[][] q = {
                { "yj_form_approval 行数", "SELECT COUNT(*) FROM dbo.yj_form_approval" },
                { "yj_form_approval 时间范围", "SELECT CONVERT(varchar(19),MIN(create_time),120) + ' ~ ' + CONVERT(varchar(19),MAX(create_time),120) FROM dbo.yj_form_approval" },
                { "self_audit 列", "SELECT CAST(COL_LENGTH('dbo.yj_form_approval','self_audit') AS varchar(10))" },
                { "yj_schema_log 行数", "SELECT COUNT(*) FROM dbo.yj_schema_log" },
                { "yj_panel 行数", "SELECT COUNT(*) FROM dbo.yj_panel" },
                { "yj_field 行数", "SELECT COUNT(*) FROM dbo.yj_field" },
                { "plang 行数", "SELECT COUNT(*) FROM dbo.plang" },
                { "yj_doc_status 行数", "SELECT COUNT(*) FROM dbo.yj_doc_status" },
                { "yj_user 行数", "SELECT COUNT(*) FROM dbo.yj_user" },
                { "最后一条留痕", "SELECT TOP 3 form_no + ' / ' + action + ' / ' + ISNULL(operator,'') + ' / ' + CONVERT(varchar(19),create_time,120) FROM dbo.yj_form_approval ORDER BY id DESC" },
                { "按面板 Top8", "SELECT TOP 8 panel_code + ' = ' + CAST(COUNT(*) AS varchar(10)) FROM dbo.yj_form_approval GROUP BY panel_code ORDER BY COUNT(*) DESC" },
            };
            for (String[] x : q) {
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(x[1])) {
                    System.out.print("  " + x[0] + " : ");
                    boolean first = true;
                    while (rs.next()) {
                        System.out.print((first ? "" : " | ") + rs.getString(1));
                        first = false;
                    }
                    System.out.println();
                } catch (Exception e) {
                    System.out.println("  " + x[0] + " : [ERR] " + e.getMessage());
                }
            }
        }
    }
}
