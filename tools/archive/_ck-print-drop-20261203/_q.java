import java.sql.*;
import java.util.*;

/**
 * 只读排查:打印代理站点 ckdy 什么时候掉的。
 * 取证来源:
 *   1) yj_print_task —— 每条打印任务的目标站点/投递站点/回执时间/状态
 *   2) yj_app_setting —— print.station_name / print.last_heartbeat / print.stations 配置
 *   3) print station 配置表(如果存在)
 * 口令取 YINJIA_SQL_PASS,库取 YINJIA_SQL_DB(默认 HSDZ_MES)。
 */
public class _q {
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + DB + ";encrypt=false;loginTimeout=10";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", PASS)) {
            System.out.println("=== DB = " + DB + "  now = " + scalar(c, "SELECT CONVERT(varchar(19),SYSDATETIME(),120)"));
            p(c, "1) yj_print_task 表是否存在",
                    "SELECT CASE WHEN OBJECT_ID('yj_print_task') IS NULL THEN 'NO' ELSE 'YES' END");
            p(c, "2) 任务总数/状态分布",
                    "SELECT state + '=' + CAST(COUNT(*) AS varchar) FROM yj_print_task GROUP BY state");
            p(c, "3) 目标含 ckdy 的任务:最晚入队时间",
                    "SELECT CONVERT(varchar(19),MAX(created_at),120) FROM yj_print_task WHERE targets LIKE '%ckdy%'");
            p(c, "4) 投递给 ckdy 的任务:最晚(入队/回执)",
                    "SELECT CONVERT(varchar(19),MAX(created_at),120) + ' / ' + ISNULL(CONVERT(varchar(19),MAX(done_at),120),'(无回执)')"
                            + " FROM yj_print_task WHERE delivered LIKE '%ckdy%'");
            p(c, "5) ckdy 最近 20 条任务(入队/投递/回执/状态)",
                    "SELECT TOP 20 CONVERT(varchar(19),created_at,120) + ' | exp=' + CONVERT(varchar(19),expires_at,120)"
                            + " | ' + state + ' | deliv=[' + ISNULL(delivered,'') + '] | tgt=[' + targets + ']"
                            + " | done=' + ISNULL(CONVERT(varchar(19),done_at,120),'-') + ' | fail=' + ISNULL(fail_reason,'-')"
                            + " FROM yj_print_task WHERE targets LIKE '%ckdy%' OR delivered LIKE '%ckdy%' ORDER BY id DESC");
            p(c, "6) 全部任务按天:最后有记录的日期",
                    "SELECT TOP 15 CONVERT(varchar(10),created_at,120) + ' n=' + CAST(COUNT(*) AS varchar)"
                            + " + ' ckdy=' + CAST(SUM(CASE WHEN targets LIKE '%ckdy%' THEN 1 ELSE 0 END) AS varchar)"
                            + " FROM yj_print_task GROUP BY CONVERT(varchar(10),created_at,120) ORDER BY 1 DESC");
            System.out.println();
            p(c, "7) yj_app_setting 里的打印键",
                    "SELECT [key] + ' = ' + LEFT(ISNULL([value],'(null)'),300) FROM yj_app_setting"
                            + " WHERE [key] LIKE 'print%' ORDER BY [key]");
            p(c, "8) 打印站点配置表(可能是 yj_print_station 或 print_station)",
                    "SELECT name FROM sys.tables WHERE name LIKE '%print%' ORDER BY name");
        }
    }

    static void p(Connection c, String title, String sql) {
        System.out.println("\n--- " + title);
        System.out.println("    SQL: " + sql.replaceAll("\\s+", " "));
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            int n = 0;
            while (rs.next()) {
                n++;
                System.out.println("    " + rs.getString(1));
            }
            if (n == 0) System.out.println("    (0 rows)");
        } catch (SQLException e) {
            System.out.println("    [ERR] " + e.getMessage());
        }
    }

    static String scalar(Connection c, String sql) throws SQLException {
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }
}
