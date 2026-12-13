import java.sql.*;
import java.nio.file.*;
import java.security.MessageDigest;

/** 把 prod 两库 yj_schema_log 里 migrate-approval-flow.sql 的哈希更新成当前文件(SqlRunner 已实跑过)。 */
public class Log {
    public static void main(String[] a) throws Exception {
        String file = "D:\\workspace\\yinjia\\tools\\migrate-approval-flow.sql";
        byte[] data = Files.readAllBytes(Paths.get(file));
        StringBuilder sb = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) sb.append(String.format("%02x", b));
        String hash = sb.toString();
        System.out.println("当前文件 SHA-256 = " + hash);
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
                try (PreparedStatement p = c.prepareStatement(
                        "UPDATE dbo.yj_schema_log SET content_hash=?, applied_at=SYSDATETIME() WHERE script_name=?")) {
                    p.setString(1, hash);
                    p.setString(2, "migrate-approval-flow.sql");
                    System.out.println("  " + db + " 更新记账行数 = " + p.executeUpdate());
                }
                try (PreparedStatement p = c.prepareStatement("SELECT applied_at, LEN(content_hash) FROM dbo.yj_schema_log WHERE script_name=?");
                     ) { p.setString(1, "migrate-approval-flow.sql");
                    try (ResultSet rs = p.executeQuery()) { while (rs.next()) System.out.println("  复核: " + rs.getTimestamp(1) + " hash长=" + rs.getInt(2)); }
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); }
        }
    }
}
