import java.sql.*;

/** 本机:把 12-08 全备再还原一份成 HSDZ_MES_REC_AUDIT(repair 脚本的"源库")。 */
public class RestoreAudit {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=master;encrypt=false;trustServerCertificate=true";
        try (Connection c = DriverManager.getConnection(url, "sa", "Yinjia@2026"); Statement s = c.createStatement()) {
            s.setQueryTimeout(1800);
            s.execute("IF DB_ID('HSDZ_MES_REC_AUDIT') IS NOT NULL BEGIN ALTER DATABASE HSDZ_MES_REC_AUDIT SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE HSDZ_MES_REC_AUDIT; END");
            s.execute("RESTORE DATABASE HSDZ_MES_REC_AUDIT FROM DISK = N'/var/opt/mssql/data/recover-1208.bak' " +
                      "WITH MOVE N'ASPSMT' TO N'/var/opt/mssql/data/HSDZ_MES_REC_AUDIT.mdf', " +
                      "MOVE N'ASPSMT_log' TO N'/var/opt/mssql/data/HSDZ_MES_REC_AUDIT_log.ldf', REPLACE, RECOVERY");
            try (ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM HSDZ_MES_REC_AUDIT.dbo.yj_translation")) {
                rs.next(); System.out.println("[OK] 源库还原完成, yj_translation = " + rs.getInt(1));
            }
        }
    }
}
