import java.sql.*;
import java.util.*;

/**
 * 只读排查(服务器 36.140.66.163):打印站点 ckdy 什么时候掉的。
 * 口径:站点在线与否由 yj_app_setting.print.last_heartbeat / 站点配置 + yj_print_task 回执推断。
 */
public class _qs {
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "36.140.66.163");
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final String URL = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + DB
            + ";encrypt=false;trustServerCertificate=true;loginTimeout=15";
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a)throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", PASS)) {
            System.out.println("=== HOST=" + HOST + " DB=" + DB + " now=" + scalar(c, "SELECT CONVERT(varchar(19),SYSDATETIME(),120)"));
            p(c, "A) yj_app_setting 里所有打印相关键",
                    "SELECT setting_key + ' = ' + LEFT(ISNULL(setting_value,'(null)'),400)"
                  + " + '   [upd=' + ISNULL(CONVERT(varchar(19),asp_time2,120),ISNULL(CONVERT(varchar(19),asp_time1,120),'-')) + ']'"
                  + " FROM yj_app_setting WHERE setting_key LIKE 'print%' ORDER BY setting_key");
            p(c, "B) yj_print_task 状态分布",
                    "SELECT state + ' : ' + CAST(COUNT(*) AS varchar(10)) FROM yj_print_task GROUP BY state");
            p(c, "C) yj_print_task 总览(最老~最新入队)",
                    "SELECT 'min=' + ISNULL(CONVERT(varchar(19),MIN(created_at),120),'-')"
                  + " + ' max=' + ISNULL(CONVERT(varchar(19),MAX(created_at),120),'-')"
                  + " + ' rows=' + CAST(COUNT(*) AS varchar(10)) FROM yj_print_task");
            p(c, "D) 投递给 ckdy 的任务:最后入队 / 最后回执",
                    "SELECT 'lastCreated=' + ISNULL(CONVERT(varchar(19),MAX(created_at),120),'(无)')"
                  + " + ' lastDone=' + ISNULL(CONVERT(varchar(19),MAX(done_at),120),'(无)')"
                  + " + ' n=' + CAST(COUNT(*) AS varchar(10))"
                  + " FROM yj_print_task WHERE delivered LIKE '%ckdy%'");
            p(c, "E) ckdy 最近 25 条任务(入队 | 状态 | 投递 | 回执 | 失败原因)",
                    "SELECT TOP 25 CONVERT(varchar(19),created_at,120) + ' | ' + state"
                  + " + ' | deliv=[' + ISNULL(delivered,'') + '] | done=' + ISNULL(CONVERT(varchar(19),done_at,120),'-')"
                  + " + ' | fail=' + ISNULL(fail_reason,'-')"
                  + " FROM yj_print_task WHERE delivered LIKE '%ckdy%' OR targets LIKE '%ckdy%' ORDER BY id DESC");
            p(c, "F) 按天:任务数与 ckdy 命中数(最近 20 天)",
                    "SELECT TOP 20 CONVERT(varchar(10),created_at,120)"
                  + " + '  total=' + CAST(COUNT(*) AS varchar(10))"
                  + " + '  ckdyTgt=' + CAST(SUM(CASE WHEN targets LIKE '%ckdy%' THEN 1 ELSE 0 END) AS varchar(10))"
                  + " + '  ckdyDeliv=' + CAST(SUM(CASE WHEN delivered LIKE '%ckdy%' THEN 1 ELSE 0 END) AS varchar(10))"
                  + " FROM yj_print_task GROUP BY CONVERT(varchar(10),created_at,120) ORDER BY 1 DESC");
            p(c, "G) 每种打印类型最后一次入队(看哪类业务先停)",
                    "SELECT task_type + ' : n=' + CAST(COUNT(*) AS varchar(10))"
                  + " + ' lastCreated=' + CONVERT(varchar(19),MAX(created_at),120)"
                  + " + ' lastCkdyDelivered=' + ISNULL(CONVERT(varchar(19),MAX(CASE WHEN delivered LIKE '%ckdy%' THEN created_at END),120),'(从未)')"
                  + " FROM yj_print_task GROUP BY task_type ORDER BY task_type");
        }
    }

    static void p(Connection c, String t, String sql) {
        System.out.println("\n--- " + t);
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            int n = 0;
            while (rs.next()) { n++; System.out.println("    " + rs.getString(1)); }
            if (n == 0) System.out.println("    (0 rows)");
        } catch (SQLException e) { System.out.println("    [ERR] " + e.getMessage()); }
    }
    static String scalar(Connection c, String sql) throws SQLException {
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }
}
