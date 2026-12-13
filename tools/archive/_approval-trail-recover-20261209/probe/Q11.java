import java.sql.*;

/** 只读:看服务器上的备份历史(能否找回被 DROP 的审批留痕)。 */
public class Q11 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=msdb;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT TOP 20 bs.database_name, bs.type, bs.backup_start_date, bs.backup_finish_date, " +
                     " bmf.physical_device_name, bs.backup_size " +
                     "FROM msdb.dbo.backupset bs JOIN msdb.dbo.backupmediafamily bmf ON bmf.media_set_id=bs.media_set_id " +
                     "WHERE bs.database_name IN ('HSDZ_MES','HSDZ_MES_TEST') ORDER BY bs.backup_start_date DESC")) {
                while (rs.next())
                    System.out.printf("%-16s %s  %s  %s  %.1f MB%n", rs.getString(1), rs.getString(2),
                        rs.getTimestamp(3), rs.getString(5), rs.getLong(6) / 1048576.0);
            }
        } catch (Exception e) { System.out.println("[ERR] " + e.getMessage()); }
    }
}
