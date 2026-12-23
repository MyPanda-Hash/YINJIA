package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;

/**
 * 已打开的旧页面无法加载新版 JS。仅按运维在应用目录签发的限时单据清单，
 * 把原创建人提交的另一产品另存到新号。无清单时仍走原保存和权限检查。
 */
@Service
final class ProductDraftRecovery {
    private static final String PANEL = "RD_PROD_INFO";
    private static final org.slf4j.Logger log = LoggerFactory.getLogger(ProductDraftRecovery.class);
    private final JdbcTemplate jdbc;
    private final AttachmentService files;
    private final PanelPermissionService permissions;
    private final Path permit = Path.of("backup", "product-draft-recovery.json");

    ProductDraftRecovery(JdbcTemplate jdbc, AttachmentService files, PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.files = files;
        this.permissions = permissions;
    }

    record Permit(String factory, String user, String source, String original, String product,
                  long attachment, long expires) {
        boolean matches(String actor, Map<String,Object> data) {
            return DataSourceRouter.current().equals(factory) && actor.equals(user)
                    && source.equals(data.get("编号")) && !original.equalsIgnoreCase(product)
                    && product.equalsIgnoreCase(Objects.toString(data.get("产品编号"), "").trim())
                    && Instant.now().getEpochSecond() < expires;
        }
    }

    Map<String,Object> recover(PanelRegistry.PanelDef def, String actor, Map<String,Object> data,
                               Function<Map<String,Object>, Map<String,Object>> save) {
        if (!PANEL.equals(def.code()) || !Files.isRegularFile(permit)) return null;
        try {
            ObjectMapper json = new ObjectMapper();
            Permit p = json.readValue(permit.toFile(), Permit.class);
            if (!p.matches(actor, data) || !permissions.hasAnyPerm(PANEL, "add", "modify")) return null;
            if (!TransactionSynchronizationManager.isActualTransactionActive())
                throw new IllegalStateException("恢复草稿需要事务");
            var rows = jdbc.queryForList("""
                    SELECT a.file_name,a.field_key,a.file_size,a.content_type
                    FROM rd_prod_info_head h WITH (UPDLOCK,HOLDLOCK)
                    JOIN yj_doc_status s WITH (UPDLOCK,HOLDLOCK) ON s.doc_no=h.单据编号 AND s.panel_code='RD_PROD_INFO'
                    JOIN yj_attachment a WITH (UPDLOCK,HOLDLOCK) ON a.panel_code=s.panel_code AND a.doc_no=s.doc_no
                    WHERE h.单据编号=? AND h.asp_user1=? AND h.产品编号=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                    AND EXISTS (SELECT 1 FROM yj_form_approval trail
                        WHERE trail.panel_code=s.panel_code AND trail.form_no=s.doc_no
                          AND trail.action='SUBMIT' AND trail.operator<>?)
                    AND a.id=? AND a.asp_user1=?
                    AND CHARINDEX(?,a.file_name)>0
                    """, p.source, actor, p.original, actor, p.attachment, actor, p.product);
            if (rows.size()!=1) return null;
            // 锁住来源，双击、请求重放或已有人建单都不能创建第二份或覆盖现有产品。
            if (!jdbc.queryForList("""
                    SELECT id FROM rd_prod_info_head WITH (UPDLOCK,HOLDLOCK)
                    WHERE 产品编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                    """, p.product).isEmpty()) return null;
            Path snapshot = Files.createTempFile(permit.getParent(), "draft-input-", ".json");
            json.writeValue(snapshot.toFile(), data);
            log.info("草稿恢复备份 panel={} doc={} user={} file={}", PANEL,p.source,actor,snapshot.getFileName());
            var input = clean(data, def.groupCol(), def.pkCol());
            String target = Objects.toString(save.apply(new HashMap<>()).get("编号"), "");
            if (target.isBlank() || target.equals(p.source)) throw new IllegalStateException("新单取号失败");
            input.put("编号", target);
            var result = save.apply(input);
            if (!target.equals(result.get("编号")) || jdbc.queryForList("""
                    SELECT h.id FROM rd_prod_info_head h JOIN yj_doc_status s ON s.doc_no=h.单据编号
                    WHERE s.panel_code='RD_PROD_INFO' AND h.单据编号=? AND h.产品编号=? AND h.asp_user1=?
                    AND ISNULL(s.pending,'N')='N' AND ISNULL(s.shr,'')=''
                    """, target,p.product,actor).size()!=1) throw new IllegalStateException("恢复草稿核对失败");
            copyAttachment(p, rows.getFirst(), target);
            log.info("草稿另存 panel={} doc={} target={} user={}", PANEL,p.source,target,actor);
            return result;
        } catch (IOException ex) {
            throw new IllegalStateException("草稿备份或附件复制失败，请保留页面", ex);
        }
    }

    static Map<String,Object> clean(Map<String,Object> data, String group, String pk) {
        var input = new LinkedHashMap<>(data);
        var keys = Arrays.asList("id","编号","单据编号","单据状态","__draftOwner",group,pk);
        keys.forEach(input::remove);
        if (data.get("detail") instanceof Map<?,?> tabs) {
            var detail = new LinkedHashMap<String,Object>();
            tabs.forEach((k,v) -> {
                if (!(v instanceof List<?> rows)) throw new IllegalArgumentException("明细格式错误");
                var copies = new ArrayList<Map<String,Object>>();
                for (Object row : rows) {
                    if (!(row instanceof Map<?,?> values)) throw new IllegalArgumentException("明细格式错误");
                    var copy = new LinkedHashMap<String,Object>();
                    values.forEach((name,value) -> { if (!keys.contains(name)) copy.put(name.toString(),value); });
                    copies.add(copy);
                }
                detail.put(k.toString(), copies);
            });
            input.put("detail", detail);
        }
        return input;
    }

    private void copyAttachment(Permit p, Map<String,Object> row, String target) throws IOException {
        var src = (Path)files.loadForDownload(p.attachment).get("path");
        String name = row.get("file_name").toString();
        String key = row.get("field_key").toString();
        String stored = UUID.randomUUID().toString().replace("-", "") + files.safeExt(name);
        Path dest = files.resolveStored(stored);
        Files.copy(src,dest);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            public void afterCompletion(int status) {
                if (status == STATUS_ROLLED_BACK) {
                    try { Files.deleteIfExists(dest); }
                    catch (IOException ex) { log.warn("附件回滚失败 panel={} doc={} field={}",PANEL,target,key,ex); }
                }
            }
        });
        long size = Files.size(dest);
        if (size!=((Number)row.get("file_size")).longValue() || Files.mismatch(src,dest)!=-1)
            throw new IOException("附件校验失败");
        files.register(PANEL,target,key,new AttachmentService.StoredFile(name,stored,size,
                (String)row.get("content_type")),p.user);
        files.syncHeadField(PANEL,target,key,p.user);
    }
}
