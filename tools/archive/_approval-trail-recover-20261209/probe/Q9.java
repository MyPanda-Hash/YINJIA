import java.sql.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/** 只读:列出服务器 yj_schema_log 在 2026-12-09 12:00~16:30 的记账,并把哈希换成本机脚本名。 */
public class Q9 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final Path TOOLS = Paths.get(System.getenv().getOrDefault("YINJIA_TOOLS", "D:\\workspace\\yinjia\\tools"));

    static String sha(String s) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] b = md.digest(s.getBytes("UTF-8"));
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    public static void main(String[] a) throws Exception {
        // 本机脚本: 归一换行后算哈希 -> 文件名
        Map<String, String> byHash = new HashMap<>();
        if (Files.isDirectory(TOOLS)) {
            try (DirectoryStream<Path> ds = Files.newDirectoryStream(TOOLS, "*.sql")) {
                for (Path p : ds) {
                    String t = new String(Files.readAllBytes(p), "UTF-8").replace("\r\n", "\n").replace("\r", "\n");
                    byHash.put(sha(t), p.getFileName().toString());
                }
            } catch (Exception e) { System.out.println("扫描本机脚本失败: " + e.getMessage()); }
        }
        String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + DB + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            System.out.println("HOST=" + HOST + " DB=" + DB + " 本机脚本数=" + byHash.size());
            try (PreparedStatement p = c.prepareStatement(
                    "SELECT script_name, content_hash, applied_at FROM dbo.yj_schema_log WHERE applied_at >= '2026-12-09 12:00' ORDER BY applied_at")) {
                try (ResultSet rs = p.executeQuery()) {
                    while (rs.next()) {
                        String hash = rs.getString(2) == null ? "" : rs.getString(2).trim();
                        String local = byHash.get(hash);
                        System.out.println("  " + rs.getTimestamp(3) + "  " + rs.getString(1) + (local != null ? "   [= " + local + "]" : "   [hash 本机无匹配]"));
                    }
                }
            }
        }
    }
}
