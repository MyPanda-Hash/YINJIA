import java.sql.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/** 只读:把服务器 yj_schema_log 与本机迁移链逐条比,给出 pending / changed 清单,并标出含 DROP TABLE 的危险脚本。 */
public class Q12 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");
    static final Path TOOLS = Paths.get(System.getenv().getOrDefault("YINJIA_TOOLS", "D:\\workspace\\yinjia\\tools"));

    static String sha(String s) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest(s.getBytes("UTF-8"))) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    public static void main(String[] a) throws Exception {
        List<String> chain = new ArrayList<>();
        for (String line : Files.readAllLines(Paths.get(TOOLS.toString(), "db-migrations.txt"))) {
            String s = line.trim();
            if (!s.isEmpty() && !s.startsWith("#")) chain.add(s);
        }
        Map<String, String> log = new HashMap<>();
        String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + DB + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS);
             Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT script_name, content_hash FROM dbo.yj_schema_log")) {
            while (rs.next()) {
                String n = rs.getString(1).replace('\\', '/');
                n = n.substring(n.lastIndexOf('/') + 1);
                log.put(n, rs.getString(2) == null ? "" : rs.getString(2).trim());
            }
        }
        int ok = 0, pending = 0, changed = 0, missing = 0, dangerous = 0;
        List<String> pend = new ArrayList<>(), chg = new ArrayList<>();
        for (String raw : chain) {
            String name = raw.replace('\\', '/');
            name = name.substring(name.lastIndexOf('/') + 1);
            Path p = TOOLS.resolve(name);
            if (!Files.exists(p)) { missing++; continue; }
            String text = new String(Files.readAllBytes(p), "UTF-8").replace("\r\n", "\n").replace("\r", "\n");
            String h = sha(text);
            boolean drop = text.toUpperCase().contains("DROP TABLE");
            String logged = log.get(name);
            if (logged == null) { pending++; pend.add(name + (drop ? "  [含 DROP TABLE]" : "")); if (drop) dangerous++; }
            else if (!logged.equals(h)) { changed++; chg.add(name + (drop ? "  [含 DROP TABLE]" : "")); if (drop) dangerous++; }
            else ok++;
        }
        System.out.println("库=" + HOST + "/" + DB + "  链=" + chain.size() + "  已对齐=" + ok
            + "  pending=" + pending + "  changed=" + changed + "  本机缺文件=" + missing);
        System.out.println("--- pending(从未记账 → DbSync sync 必跑)---");
        for (String x : pend) System.out.println("  " + x);
        System.out.println("--- changed(记账哈希≠当前文件 → sync 会重跑)— 只列前 40 ---");
        for (int i = 0; i < Math.min(40, chg.size()); i++) System.out.println("  " + chg.get(i));
        System.out.println("  ...共 " + chg.size());
    }
}
