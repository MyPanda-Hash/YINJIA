package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static com.yinjia.mes.service.SelfmadePhotoService.*;

/** 手机照片替换只作用于指定制程单、子批次行和一面。电脑上传的流程卡、配料表不参与替换。 */
@Service
public class SelfmadePhotoFiles {
    private static final Logger log = LoggerFactory.getLogger(SelfmadePhotoFiles.class);
    private final AttachmentService attachments;
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;

    public SelfmadePhotoFiles(AttachmentService attachments, JdbcTemplate jdbc, PanelRegistry registry) {
        this.attachments = attachments;
        this.jdbc = jdbc;
        this.registry = registry;
    }

    public record Target(String docNo, long rowId, String face, String expectedIds) {
        public Target {
            if (docNo == null || docNo.isBlank() || docNo.length() > 60 || rowId < 1
                    || (!FACE_FRONT.equals(face) && !FACE_BACK.equals(face))
                    || expectedIds == null || expectedIds.isBlank()) {
                throw new IllegalArgumentException("自制料照片参数不完整");
            }
            docNo = docNo.trim();
        }
        String key() { return face + "-" + rowId; }
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> upload(Target target, MultipartFile file, String user) throws IOException {
        // 先落独立文件并确认照片能解码，再持有行锁。失败时只清理本次新文件。
        var stored = attachments.store(file);
        var oldFiles = new ArrayList<String>();
        cleanupOnCompletion(target, stored.storedName(), oldFiles);
        readSmall(attachments.resolveStored(stored.storedName()));
        return change(target, stored, user, oldFiles);
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> delete(Target target, String user) {
        if ("0".equals(target.expectedIds())) throw new IllegalArgumentException("请指定要删除的照片");
        var oldFiles = new ArrayList<String>();
        cleanupOnCompletion(target, null, oldFiles);
        return change(target, null, user, oldFiles);
    }

    private Map<String, Object> change(Target t, AttachmentService.StoredFile file, String user,
                                       List<String> oldFiles) {
        var field = registry.panel(PANEL).byLabel(t.face());
        if (field == null || !field.inPlace("detail") || !t.face().equals(field.col())) {
            throw new IllegalStateException("自制料照片字段未配置");
        }
        String col = "[" + field.col() + "]";
        List<String> current = jdbc.queryForList("SELECT ISNULL(d." + col + ",N'')"
                + " FROM dbo.rd_selfmade_head h WITH (HOLDLOCK)"
                + " JOIN dbo.rd_selfmade_detail d WITH (UPDLOCK,HOLDLOCK) ON h.单据编号=d.单据编号"
                + " WHERE h.单据编号=? AND d.id=? AND ISNULL(d.asp_cancel,'N')<>'Y'"
                + " AND ISNULL(h.asp_cancel,'N')<>'Y'", String.class, t.docNo(), t.rowId());
        if (current.size() != 1) throw new IllegalStateException("子批次已变化，请刷新");
        List<Map<String, Object>> old = jdbc.queryForList("SELECT id, stored_name FROM dbo.yj_attachment"
                + " WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=? AND doc_no=? AND field_key=? ORDER BY id",
                PANEL, t.docNo(), t.key());
        String ids = old.isEmpty() ? "0" : old.stream().map(r -> r.get("id").toString()).collect(Collectors.joining(","));
        if (!ids.equals(t.expectedIds()) || (old.isEmpty() && !current.get(0).isBlank())) {
            throw new IllegalStateException("照片已变化，请刷新后再操作");
        }
        if (!old.isEmpty()) {
            int removed = jdbc.update("DELETE FROM dbo.yj_attachment WHERE panel_code=? AND doc_no=? AND field_key=?",
                    PANEL, t.docNo(), t.key());
            if (removed != old.size()) throw new IllegalStateException("照片已变化，请刷新后再操作");
            for (var r : old) oldFiles.add(String.valueOf(r.get("stored_name")));
        }
        long id = 0;
        if (file != null) {
            attachments.register(PANEL, t.docNo(), t.key(), file, user);
            id = jdbc.queryForObject("SELECT id FROM dbo.yj_attachment WHERE stored_name=?",
                    Long.class, file.storedName());
        }
        String names = file == null ? "" : file.name();
        if (jdbc.update("UPDATE dbo.rd_selfmade_detail SET " + col + "=?, asp_user2=?, asp_time2=SYSDATETIME()"
                + " WHERE 单据编号=? AND id=? AND ISNULL(asp_cancel,'N')<>'Y'",
                names, user, t.docNo(), t.rowId()) != 1) {
            throw new IllegalStateException("子批次已变化，请刷新");
        }
        return Map.of("uploadedId", id, "names", names);
    }

    private void cleanupOnCompletion(Target t, String newFile, List<String> oldFiles) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                if (status == STATUS_COMMITTED) oldFiles.forEach(name -> discard(t, name));
                else if (status == STATUS_ROLLED_BACK && newFile != null) discard(t, newFile);
                else if (status == STATUS_UNKNOWN) log.warn("照片事务结果未知，保留磁盘文件 {} {} {}", PANEL, t.docNo(), t.key());
            }
        });
    }

    private void discard(Target t, String stored) {
        try {
            Files.deleteIfExists(attachments.resolveStored(stored));
        } catch (IOException | RuntimeException e) {
            log.warn("清理照片失败 {} {} {} {}", PANEL, t.docNo(), t.key(), stored, e);
        }
    }

    /** 缩略图只用于当前可见照片。放大仍走原有的鉴权下载接口。 */
    public byte[] thumbnail(long id) throws IOException {
        var file = attachments.loadForDownload(id);
        if (!PANEL.equals(file.get("panelCode")) ||
                !String.valueOf(file.get("fieldKey")).matches("(正面照片|反面照片)-[0-9]+")) {
            throw new IllegalArgumentException("无效的自制料照片");
        }
        var image = readSmall((Path) file.get("path"));
        var rgb = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        var g = rgb.createGraphics();
        try { g.drawImage(image, 0, 0, null); } finally { g.dispose(); }
        var bytes = new ByteArrayOutputStream();
        if (!ImageIO.write(rgb, "jpg", bytes)) throw new IOException("缩略图生成失败");
        return bytes.toByteArray();
    }

    private static BufferedImage readSmall(Path path) throws IOException {
        try (var input = Files.newInputStream(path); var stream = new MemoryCacheImageInputStream(input)) {
            var readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw new IllegalArgumentException("无法读取照片，请使用 JPG 或 PNG");
            ImageReader reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > 100_000_000L) {
                    throw new IllegalArgumentException("照片尺寸无效");
                }
                var param = reader.getDefaultReadParam();
                int step = Math.max(1, (Math.max(width, height) + 255) / 256);
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        }
    }
}
