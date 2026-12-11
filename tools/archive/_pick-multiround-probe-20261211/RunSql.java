import java.nio.file.*;
import java.sql.*;
import java.util.*;

/** 在指定库上按 GO 分批执行一条迁移脚本(简易 DbSync,给远程库用)。 */
public class RunSql {
    public static void main(String[] a) throws Exception {
        String url = a[0];
        String sql = Files.readString(Path.of(a[1]));
        List<String> batches = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        for (String line : sql.split("\\R")) {
            if (line.trim().equalsIgnoreCase("GO")) {
                if (!cur.toString().isBlank()) batches.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(line).append('\n');
            }
        }
        if (!cur.toString().isBlank()) batches.add(cur.toString());
        try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
            System.out.println("##### " + c.getCatalog() + " / " + a[1] + " / batches=" + batches.size());
            for (int i = 0; i < batches.size(); i++) {
                try (Statement st = c.createStatement()) {
                    boolean hasRs = st.execute(batches.get(i));
                    int n = hasRs ? 0 : st.getUpdateCount();
                    System.out.println("  batch " + (i + 1) + " ok, updateCount=" + n);
                }
            }
        }
    }
}
