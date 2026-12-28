import java.nio.file.*;
import java.sql.*;
import java.util.*;
import javax.imageio.ImageIO;

// 只读统计本机两个账套的原生拍照附件，不导出文件名、图片或业务内容。
class PhotoSample {
    public static void main(String[] args) throws Exception {
        List<String> lines = Files.readAllLines(Path.of("backend/src/main/resources/application.yml"));
        List<String> users = values(lines, "username:");
        List<String> passwords = values(lines, "password:");
        int i = 0;
        for (String db : List.of("HSDZ_MES", "HSDZ_MES_TEST")) {
            String url = "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;loginTimeout=5;databaseName=" + db;
            try (Connection c = DriverManager.getConnection(url, users.get(i), passwords.get(i));
                 Statement st = c.createStatement();
                 ResultSet rs = st.executeQuery("SELECT file_name, stored_name, doc_no FROM yj_attachment WHERE panel_code='RD_SELFMADE' AND file_name LIKE 'yj[_]photo[_]%.jpg'")) {
                int old = 0, wide = 0, present = 0, sample = 0;
                while (rs.next()) {
                    if (!rs.getString(1).matches("(?i)yj_photo_[0-9]{13}\\.jpg")) continue;
                    old++;
                    if ("ZL-2026-12-0071".equals(rs.getString(3))) sample++;
                    String file = rs.getString(2);
                    if (!file.matches("(?i)[0-9a-f]{32}\\.jpg")) continue;
                    var p = Path.of("backend/uploads/attachments",file);
                    if (!Files.isRegularFile(p)) continue;
                    var img = ImageIO.read(p.toFile());
                    if (img == null) continue;
                    present++;
                    if (img.getWidth() > img.getHeight()) wide++;
                }
                System.out.printf("%s legacy=%d sample=%d files=%d landscape=%d%n", db,old,sample,present,wide);
            }
            i++;
        }
    }
    static List<String> values(List<String> lines, String key) {
        return lines.stream().map(String::trim).filter(s -> s.startsWith(key))
                .map(s -> s.substring(key.length()).trim().replaceAll("^[\\\"']|[\\\"']$", "")).toList();
    }
}
