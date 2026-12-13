import java.nio.file.*;
import java.util.*;
import java.util.regex.*;

/** 只读:本机迁移链里含 DROP TABLE 的脚本,及其目标表是否在册(tools/db-inuse-tables.txt)。 */
public class Q17 {
    public static void main(String[] a) throws Exception {
        Path tools = Paths.get("D:\\workspace\\yinjia\\tools");
        Set<String> inuse = new HashSet<>();
        for (String line : Files.readAllLines(tools.resolve("db-inuse-tables.txt"))) {
            String t = line.trim();
            if (t.startsWith("table:")) inuse.add(t.substring(6).split("\\s")[0].trim());
        }
        List<String> chain = new ArrayList<>();
        for (String line : Files.readAllLines(tools.resolve("db-migrations.txt"))) {
            String t = line.trim();
            if (!t.isEmpty() && !t.startsWith("#")) chain.add(t);
        }
        Pattern p = Pattern.compile("(?i)DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?\\[?(?:dbo\\.)?\\[?([A-Za-z0-9_\\u4e00-\\u9fa5]+)");
        int total = 0, hits = 0;
        Map<String, List<String>> byTable = new TreeMap<>();
        for (String s : chain) {
            Path f = tools.resolve(s);
            if (!Files.exists(f)) continue;
            String sql = new String(Files.readAllBytes(f), "UTF-8");
            Matcher m = p.matcher(sql);
            boolean any = false;
            while (m.find()) {
                String tb = m.group(1);
                if (inuse.contains(tb)) { byTable.computeIfAbsent(tb, k -> new ArrayList<>()).add(s); any = true; }
            }
            if (any) hits++;
            total++;
        }
        System.out.println("链上脚本 " + total + " 个,其中含「DROP 在册表」的脚本 " + hits + " 个:");
        byTable.forEach((tb, scripts) -> System.out.println("  " + tb + " ← " + scripts.size() + " 个脚本: " + scripts));
    }
}
