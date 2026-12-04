import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.sql.*;
import java.util.*;

/** 只读:算出「本地迁移链 vs 服务器 yj_schema_log」的待执行清单(不改任何东西)。 */
public class _PendingLocal {
  static String sha256(Path p) throws Exception {
    byte[] d = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p));
    StringBuilder sb = new StringBuilder();
    for (byte b : d) sb.append(String.format("%02x", b));
    return sb.toString();
  }
  public static void main(String[] a) throws Exception {
    Class.forName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
    String db = a.length > 0 ? a[0] : "HSDZ_MES";
    Path base = Path.of(System.getProperty("user.dir"));   // 在 tools/ 下运行
    Path manifest = base.resolve("db-migrations.txt");
    List<String> names = new ArrayList<>();
    for (String line : Files.readAllLines(manifest, StandardCharsets.UTF_8)) {
      String t = line.trim();
      if (t.isEmpty() || t.startsWith("#") || t.startsWith("--")) continue;
      if (t.endsWith(".sql")) names.add(t);
    }
    Map<String, String> applied = new HashMap<>();
    String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=15";
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026");
         Statement s = c.createStatement();
         ResultSet r = s.executeQuery("SELECT script_name, content_hash FROM yj_schema_log")) {
      while (r.next()) applied.put(r.getString(1), String.valueOf(r.getString(2)).toLowerCase());
    }
    int missing = 0, changed = 0;
    System.out.println("清单脚本数 = " + names.size() + ";服务器已登记 = " + applied.size() + "  (" + db + ")");
    for (String n : names) {
      Path f = base.resolve(n);
      if (!Files.exists(f)) { System.out.println("  [缺文件] " + n); continue; }
      String h = sha256(f);
      String got = applied.get(n);
      if (got == null) { missing++; System.out.println("  [未执行] " + n); }
      else if (!got.equals(h)) { changed++; System.out.println("  [内容变了·会重跑] " + n); }
    }
    System.out.println("待执行 = " + missing + ",内容变化 = " + changed + "  (" + db + ")");
  }
}