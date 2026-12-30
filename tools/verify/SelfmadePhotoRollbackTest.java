import com.yinjia.mes.config.DataSourceRouter;
import com.yinjia.mes.controller.SelfmadePhotoController;
import com.yinjia.mes.service.*;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.util.*;

/** 与 SelfmadePhotoFilesTest.java 一同编译。仅本地测试账套，独立临时目录，事务一律回滚。 */
public class SelfmadePhotoRollbackTest {
    static int checks;
    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        checks++;
    }

    static int count(JdbcTemplate jdbc, String no) {
        return jdbc.queryForObject("""
            SELECT (SELECT COUNT(*) FROM dbo.rd_selfmade_head WHERE 单据编号=?)
                 + (SELECT COUNT(*) FROM dbo.rd_selfmade_detail WHERE 单据编号=?)
                 + (SELECT COUNT(*) FROM dbo.yj_attachment WHERE panel_code='RD_SELFMADE' AND doc_no=?)
                 + (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='RD_SELFMADE' AND doc_no=?)
            """, Integer.class, no, no, no, no);
    }

    public static void main(String[] args) throws Exception {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var cfg = yaml.getObject();
        var ds = new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=5;lockTimeout=8000",
                cfg.getProperty("yinjia.test-datasource.username"), cfg.getProperty("yinjia.test-datasource.password"));
        var jdbc = new JdbcTemplate(ds);
        var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        var no = "T-PHOTO-" + UUID.randomUUID();
        check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "错误账套");
        check(count(jdbc, no) == 0, "测试单号冲突");
        var dir = Files.createTempDirectory("yj-sm-photo-tx-");
        DataSourceRouter.use(DataSourceRouter.TEST);
        var auth = UsernamePasswordAuthenticationToken.authenticated("admin", null, List.of());
        SecurityContextHolder.getContext().setAuthentication(auth);
        try {
            tx.executeWithoutResult(status -> {
                status.setRollbackOnly();
                check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()", String.class)), "禁止跨账套");
                try {
                    exercise(jdbc, dir, no, auth);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            });
        } finally {
            SecurityContextHolder.clearContext();
            DataSourceRouter.clear();
            long left;
            try (var stream = Files.list(dir)) { left = stream.count(); }
            try (var stream = Files.list(dir)) {
                for (var file : stream.toList()) Files.delete(file);
            }
            Files.delete(dir);
            int rows = count(jdbc, no);
            System.out.println("After rollback: rows=" + rows + ", files=" + left + ", directory=" + Files.exists(dir));
            check(rows == 0 && left == 0 && Files.notExists(dir), "回滚后有残留");
        }
        System.out.println("PASS " + checks);
    }

    static SelfmadePhotoFilesTest.Photo jpeg(int width, int height) throws IOException {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "jpg", out);
        return new SelfmadePhotoFilesTest.Photo(out.toByteArray());
    }

    static void verifyImage(SelfmadePhotoController controller, AttachmentService attachments,
                            long id, int width, int height) throws IOException {
        var response = controller.thumbnail(id);
        check(response.getStatusCode().value() == 200, "缩略图接口");
        var thumb = ImageIO.read(new ByteArrayInputStream(response.getBody()));
        check(thumb.getWidth() == width / 4 && thumb.getHeight() == height / 4, "缩略图尺寸");
        var path = (Path) attachments.loadForDownload(id).get("path");
        var full = ImageIO.read(path.toFile());
        check(full.getWidth() == width && full.getHeight() == height, "原图未缩小");
    }

    @SuppressWarnings("unchecked")
    static void exercise(JdbcTemplate jdbc, Path dir, String no, Authentication auth) throws IOException {
        var registry = new PanelRegistry(jdbc);
        var attachments = new AttachmentService(jdbc, dir.toString(), 20);
        var files = new SelfmadePhotoFiles(attachments, jdbc, registry);
        var service = new SelfmadePhotoService(jdbc);
        var c = new SelfmadePhotoController(service,
                new PanelPermissionService(jdbc, registry), files);
        jdbc.update("INSERT INTO dbo.rd_selfmade_head (单据编号,材料名,主批次) VALUES (?,N'回滚验证',?)", no, no);
        jdbc.update("INSERT INTO dbo.yj_doc_status(panel_code,doc_no,saved) VALUES ('RD_SELFMADE',?,'Y')", no);
        check(service.docs(no).isEmpty(), "已保存但没有明细的单不能拍照");
        long row = jdbc.queryForObject("INSERT INTO dbo.rd_selfmade_detail (单据编号,序号,子批次)"
                + " OUTPUT INSERTED.id VALUES (?,N'1',N'   ')", Long.class, no);
        check(service.docs(no).isEmpty(), "空白子批次不能单凭保存标志进入列表");
        jdbc.update("UPDATE dbo.rd_selfmade_detail SET 反面照片=N'old.jpg' WHERE id=?", row);
        check(service.docs(no).getFirst().get("已拍数").equals(1), "保留有照片的历史记录");
        jdbc.update("UPDATE dbo.rd_selfmade_detail SET 子批次=N'S1',asp_cancel='Y' WHERE id=?", row);
        check(service.docs(no).isEmpty(), "作废明细不计入子批次或照片");
        jdbc.update("UPDATE dbo.rd_selfmade_detail SET asp_cancel='N',反面照片=N'' WHERE id=?", row);
        jdbc.update("DELETE FROM dbo.yj_doc_status WHERE panel_code='RD_SELFMADE' AND doc_no=?", no);
        check(service.docs(no).getFirst().get("已填子批次行数").equals(1), "保留已录子批次的草稿");
        check(c.doc(no).getData().get("行数").equals(1), "一件记录");
        for (int i = 2; i <= 10; i++) {
            jdbc.update("INSERT INTO dbo.rd_selfmade_detail (单据编号,序号,子批次) VALUES (?,?,?)", no, "" + i, "S" + i);
        }
        var first = c.upload(no, row, "正面照片", "0", jpeg(960, 720), auth).getData();
        var firstId = (Long) first.get("uploadedId");
        verifyImage(c, attachments, firstId, 960, 720);
        var back = c.upload(no, row, "反面照片", "0", jpeg(960, 720), auth).getData();
        var next = c.upload(no, row, "正面照片", firstId.toString(), jpeg(720, 960), auth).getData();
        var nextId = (Long) next.get("uploadedId");
        check(!nextId.equals(firstId), "同名重拍产生新 ID");
        verifyImage(c, attachments, nextId, 720, 960);
        try {
            c.upload(no, row, "正面照片", firstId.toString(), jpeg(960, 720), auth);
            throw new AssertionError("未拒绝过期重拍");
        } catch (IllegalStateException expected) {
            check(expected.getMessage().contains("照片已变化"), expected.getMessage());
        }
        var result = c.doc(no).getData();
        var lines = (List<Map<String, Object>>) result.get("明细");
        check(lines.size() == 10 && result.get("完成行数").equals(1), "十件记录批量读取");
        check(lines.getFirst().get("正面附件ID").equals(List.of(nextId)), "重拍只留新图");
        check(lines.getFirst().get("反面附件ID").equals(List.of(back.get("uploadedId"))), "未覆盖另一面");
        check(count(jdbc, no) == 13, "一头十行两附件");
        c.delete(no, row, "正面照片", nextId.toString(), auth);
        var after = (List<Map<String, Object>>) c.doc(no).getData().get("明细");
        check(after.getFirst().get("正面附件ID").equals(List.of()) && after.getFirst().get("正面照片").equals(""),
                "明确删除后进度同步");
        verifyImage(c, attachments, (Long) back.get("uploadedId"), 960, 720);
        check(count(jdbc, no) == 12, "删除后保留另一面");
    }
}
