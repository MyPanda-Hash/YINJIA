import java.sql.*;

/** 把本机 D:\sql\data\recover-1208.bak(服务器 2026-12-08 13:17 全备)在本机 SQL 还原成临时库。 */
public class RestoreTemp {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=master;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026")) {
            System.out.println("connected as " + c.getMetaData().getUserName());
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("RESTORE FILELISTONLY FROM DISK = N'/var/opt/mssql/data/recover-1208.bak'")) {
                System.out.println("--- FILELISTONLY ---");
                while (rs.next()) System.out.println("  LogicalName=" + rs.getString("LogicalName") + "  PhysicalName=" + rs.getString("PhysicalName"));
            }
            String sql =
                "RESTORE DATABASE HSDZ_MES_APPROVAL_RECOVER FROM DISK = N'/var/opt/mssql/data/recover-1208.bak' " +
                "WITH MOVE N'ASPSMT' TO N'/var/opt/mssql/data/HSDZ_MES_APPROVAL_RECOVER.mdf', " +
                "MOVE N'ASPSMT_log' TO N'/var/opt/mssql/data/HSDZ_MES_APPROVAL_RECOVER_log.ldf', " +
                "REPLACE, RECOVERY, STATS = 25";
            try (Statement s = c.createStatement()) {
                s.setQueryTimeout(1800);
                s.execute(sql);
            }
            System.out.println("[OK] 还原完成");
        }
    }
}

