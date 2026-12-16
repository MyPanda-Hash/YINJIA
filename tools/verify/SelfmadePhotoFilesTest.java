import com.yinjia.mes.service.AttachmentService;
import com.yinjia.mes.service.PanelRegistry;
import com.yinjia.mes.service.SelfmadePhotoFiles;
import com.yinjia.mes.service.SelfmadePhotoFiles.Target;
import com.yinjia.mes.service.SelfmadePhotoService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** 用后端 classpath 运行。仅操作独立临时目录，模拟 JDBC 和事务结果，不连接账套。 */
public class SelfmadePhotoFilesTest {
    private static int checks;
    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        checks++;
    }

    record Photo(byte[] bytes) implements MultipartFile {
        public String getName() { return "file"; }
        public String getOriginalFilename() { return "photo.jpg"; }
        public String getContentType() { return "image/jpeg"; }
        public boolean isEmpty() { return bytes.length == 0; }
        public long getSize() { return bytes.length; }
        public byte[] getBytes() { return bytes; }
        public InputStream getInputStream() { return new ByteArrayInputStream(bytes); }
        public void transferTo(File to) throws IOException { Files.write(to.toPath(), bytes); }
    }

    static class FakeJdbc extends JdbcTemplate {
        String stored;
        String field = "正面照片-9";
        int writes, reads;
        boolean failSync;

        @Override public Map<String, Object> queryForMap(String sql, Object... args) {
            return new HashMap<>(Map.of("panelCode", "RD_SELFMADE", "fieldKey", field, "storedName", "old.jpg"));
        }
        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            check(sql.contains("UPDLOCK,HOLDLOCK") && sql.contains("[正面照片]")
                    && sql.contains("s.canceled='Y'")
                    && List.of(args).equals(List.of("D", 9L)), "锁定单号 + 明细 + 面");
            return List.of(type.cast("old.jpg"));
        }
        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            reads++;
            if (sql.contains("rd_selfmade_head")) return List.of(Map.of("单据编号", "D"));
            if (sql.contains("rd_selfmade_detail")) return List.of(
                    Map.of("id", 9, "正面照片", "old.jpg"), Map.of("id", 10, "反面照片", "back.jpg"));
            if (sql.startsWith("SELECT field_key")) return List.of(
                    Map.of("field_key", "正面照片-9", "id", 17),
                    Map.of("field_key", "反面照片-10", "id", 19));
            check(sql.contains("UPDLOCK,HOLDLOCK") && List.of(args).equals(List.of("RD_SELFMADE", "D", "正面照片-9")),
                    "锁定对应手机端锚点");
            return List.of(Map.of("id", 17, "stored_name", "old.jpg"));
        }
        @Override public int update(String sql, Object... args) {
            writes++;
            if (sql.startsWith("DELETE")) {
                check(List.of(args).equals(List.of("RD_SELFMADE", "D", "正面照片-9")), "只删同一面");
            } else {
                check(sql.contains("SET [正面照片]=?") && args[2].equals("D") && args[3].equals(9L), "回填目标");
                if (failSync) return 0;
            }
            return 1;
        }
        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.startsWith("INSERT INTO yj_attachment") && sql.contains("OUTPUT INSERTED.id"),
                    "直接取新附件 ID");
            check(args[2].equals("正面照片-9"), "新照锚点");
            stored = (String) args[4];
            writes++;
            return type.cast(21L);
        }
    }

    static void finish(int status) {
        var callbacks = TransactionSynchronizationManager.getSynchronizations();
        TransactionSynchronizationManager.clearSynchronization();
        for (var hook : callbacks) hook.afterCompletion(status);
    }

    interface Action { void run() throws IOException; }
    static void reject(Action action, String reason) throws IOException {
        TransactionSynchronizationManager.initSynchronization();
        try {
            action.run();
            throw new AssertionError("未拒绝 " + reason);
        } catch (IllegalArgumentException | IllegalStateException ex) {
            check(ex.getMessage().contains(reason), ex.getMessage());
        } finally {
            finish(TransactionSynchronization.STATUS_ROLLED_BACK);
        }
    }

    public static void main(String[] args) throws Exception {
        var jdbc = new FakeJdbc();
        var panels = new PanelRegistry(jdbc) {
            @Override public PanelDef panel(String code) {
                FieldDef front = new FieldDef("正面照片", "正面照片", null, "附件", null, null, null, null,
                        null, "detail", 1, true, false, false, null, null, true, null, null);
                return new PanelDef(code, code, null, null, "doc", null, null, null, null, null, null, null,
                        null, null, null, null, List.of(front));
            }
        };
        Path dir = Files.createTempDirectory("yj-selfmade-photo-");
        Path old = dir.resolve("old.jpg");
        var files = new SelfmadePhotoFiles(new AttachmentService(jdbc, dir.toString(), 20), jdbc, panels);
        var t = new Target("D", 9, "正面照片", "17");
        try {
            ImageIO.write(new BufferedImage(960, 720, BufferedImage.TYPE_INT_RGB), "jpg", old.toFile());
            var image = new Photo(Files.readAllBytes(old));
            var rows = (List<?>) new SelfmadePhotoService(jdbc).docOf("D").get("明细");
            check(jdbc.reads == 3 && rows.size() == 2, "头、明细、批量附件各一次");
            check(((Map<?, ?>) rows.get(0)).get("正面附件ID").equals(List.of(17L))
                    && ((Map<?, ?>) rows.get(0)).get("反面附件ID").equals(List.of()), "第一行正面");
            check(((Map<?, ?>) rows.get(1)).get("反面附件ID").equals(List.of(19L)), "第二行反面");
            var thumb = ImageIO.read(new ByteArrayInputStream(files.thumbnail(17)));
            check(thumb.getWidth() == 240 && thumb.getHeight() == 180, "缩略图等比例且最长边不超过 256");
            jdbc.field = "流程卡-9";
            reject(() -> files.thumbnail(17), "无效的自制料照片");
            reject(() -> new Target("D", 9, "流程卡", "17"), "参数不完整");
            reject(() -> files.upload(t, new Photo(new byte[]{1,2}), "user"), "无法读取照片");
            reject(() -> files.upload(new Target("D", 9, "正面照片", "16"), image, "user"), "照片已变化");
            check(jdbc.writes == 0, "坏图、跨面和过期版本写入零次");
            jdbc.failSync = true;
            reject(() -> files.upload(t, image, "user"), "子批次已变化");
            try (var paths = Files.list(dir)) {
                check(paths.toList().equals(List.of(old)), "回填失败回滚只保留旧照片");
            }
            jdbc.failSync = false;
            TransactionSynchronizationManager.initSynchronization();
            var result = files.upload(t, image, "user");
            check(result.equals(Map.of("uploadedId", 21L, "names", "photo.jpg")), "返回精确 ID");
            check(Files.exists(old) && Files.exists(dir.resolve(jdbc.stored)), "提交前双图均在");
            finish(TransactionSynchronization.STATUS_COMMITTED);
            check(Files.notExists(old) && Files.exists(dir.resolve(jdbc.stored)), "提交后只清理旧图");
            Files.write(old, image.bytes());
            TransactionSynchronizationManager.initSynchronization();
            check(files.delete(t, "user").equals(Map.of("uploadedId", 0L, "names", "")), "明确删除");
            finish(TransactionSynchronization.STATUS_ROLLED_BACK);
            check(Files.exists(old), "删除事务回滚保留照片");
            System.out.println("PASS " + checks);
        } finally {
            try (var paths = Files.list(dir)) {
                for (Path file : paths.toList()) Files.delete(file);
            }
            Files.delete(dir);
        }
    }
}
