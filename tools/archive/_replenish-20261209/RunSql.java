import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;

/** 按 UTF-8 SQL 文件逐条执行(以 ; 分隔,支持 -- 行注释),用于验收造数/清理。 */
public class RunSql {
    public static void main(String[] a) throws Exception {
        String db = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES_TEST");
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false";
        String raw = Files.readString(Path.of(a[0]), StandardCharsets.UTF_8);
        StringBuilder cleaned = new StringBuilder();
        for (String line : raw.split("\\R")) {
            String t = line.trim();
            if (t.isEmpty() || t.startsWith("--")) continue;
            cleaned.append(line).append('\n');
        }
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            c.setAutoCommit(false);
            int n = 0;
            for (String stmt : cleaned.toString().split(";")) {
                String s = stmt.trim();
                if (s.isEmpty()) continue;
                try (Statement st = c.createStatement()) {
                    int r = st.executeUpdate(s);
                    System.out.println("[ok] " + r + "  " + s.substring(0, Math.min(70, s.length())).replaceAll("\\s+", " "));
                    n++;
                }
            }
            c.commit();
            System.out.println("== " + db + " 执行 " + n + " 条");
        }
    }
}
