package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** 研发文书编辑租约。每个数据库独立计时，锁住单头后再读状态和租约，直到业务事务结束。 */
@Service
public class DocEditService {
    private static final Logger log = LoggerFactory.getLogger(DocEditService.class);
    private static final Map<String,String> HEADS = Map.of(
            "RD_PROD_INFO", "rd_prod_info_head", "RD_APPROVAL", "rd_approval");
    private static final Set<String> COMMANDS = Set.of("acquire", "renew", "release", "status");
    private static final Set<String> TRANSITIONS = Set.of(
            "提交审批", "审核", "弃审", "审批通过", "审批驳回", "撤回审批", "中止", "取消中止",
            "删除", "删除单据", "删除审批通过", "删除审批驳回", "撤回删除申请", "申请修改",
            "修改单据", "修改审批通过", "修改审批驳回", "撤回修改申请");
    static final String CONFLICT = "编辑权已失效或单据已更新，请保留当前填写内容";
    private final JdbcTemplate jdbc;

    public DocEditService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Command(String panelCode, String docNo, String action, String leaseId, Long revision) {
        public void validate() {
            if (!applies(panelCode) || docNo == null || docNo.isBlank() || docNo.length() > 100
                    || action == null || !COMMANDS.contains(action)
                    || ("acquire".equals(action) && (revision == null || revision < 0))
                    || (("renew".equals(action) || "release".equals(action))
                        && (leaseId == null || leaseId.isBlank())))
                throw new IllegalArgumentException("单据编辑参数无效");
        }
    }

    public record State(boolean granted, String leaseId, long revision, String editor, String status) {}

    static boolean applies(String panel) {
        return panel != null && HEADS.containsKey(panel);
    }

    private static boolean editable(String status) {
        return "草稿".equals(status) || "修改中".equals(status);
    }

    /** 先读版本，再批量加载明细和表头。跨过一次提交的查询最多拿到旧版本，抢锁时必须重载。 */
    static Map<String, Long> revisions(JdbcTemplate db, String panel, List<String> numbers, String placeholders) {
        if (!applies(panel)) return Map.of();
        var args = new ArrayList<>(numbers);
        args.add(panel);
        Map<String, Long> revisions = new HashMap<>();
        db.query("SELECT doc_no, revision FROM dbo.yj_doc_edit_lease WHERE doc_no IN (" + placeholders
                + ") AND panel_code=?", rs -> {
            revisions.put(rs.getString(1), rs.getLong(2));
        }, args.toArray());
        return revisions;
    }

    @Transactional
    public State edit(Command cmd, String actor) {
        cmd.validate();
        Locked doc = lock(jdbc, cmd.panelCode(), cmd.docNo());
        boolean mine = doc.owns(actor, cmd.leaseId());
        if ("release".equals(cmd.action()) && mine) {
            doc.persist(jdbc, actor, null, doc.revision);
            return new State(false, null, doc.revision, "", doc.status);
        }
        if (editable(doc.status)) {
            if ("acquire".equals(cmd.action()) && doc.token == null && cmd.revision() == doc.revision) {
                String token = UUID.randomUUID().toString();
                doc.persist(jdbc, actor, token, doc.revision);
                return new State(true, token, doc.revision, actor, doc.status);
            }
            if ("renew".equals(cmd.action()) && mine) {
                doc.persist(jdbc, actor, doc.token, doc.revision);
                return new State(true, doc.token, doc.revision, actor, doc.status);
            }
        }
        // 查看、抢锁失败、过期续租、迟到的释放均不下发编辑令牌。
        return new State(false, null, doc.revision, doc.editor, doc.status);
    }

    /** 保存动作在 save 内包围（含非按钮入口），其余改变状态的按钮也要串行化、使旧版本失效。 */
    static Locked beforeTransition(JdbcTemplate db, String panel, String action, Map<String,Object> data, String user) {
        if (!applies(panel) || action == null || !TRANSITIONS.contains(action)) return null;
        Object key = data == null ? null : data.get("编号");
        if (key == null || key.toString().isBlank()) throw new IllegalArgumentException("缺少表单编号");
        var doc = lock(db, panel, key.toString());
        // 归档后申请删除、驳回、弃审等仍走原审批权限。失效的草稿请求不能误走归档删除路径。
        if (editable(doc.status) || header("X-Edit-Lease") != null) doc.requireWriter(user);
        return doc;
    }

    static Locked beforeSave(JdbcTemplate db, String panel, String no, String user) {
        if (!applies(panel) || no == null) return null;
        var doc = lock(db, panel, no);
        doc.requireWriter(user);
        return doc;
    }

    static void afterSave(JdbcTemplate db, String panel, Locked prior, String user, Map<String,Object> result) {
        if (!applies(panel)) return;
        var doc = prior != null ? prior : lock(db, panel, result.get("编号").toString());
        // 新单在持有头表插入锁的事务中发放首个令牌。提交审批后立即释放。
        String token = editable((String) result.get("单据状态"))
                ? (prior == null ? UUID.randomUUID().toString() : prior.token) : null;
        doc.persist(db, user, token, doc.revision + 1);
        result.put("__editRevision", doc.revision + 1);
        if (token != null) result.put("__editLease", token);
    }

    static void requireAttachment(JdbcTemplate db, String panel, String no, String user) {
        String code = panel.trim().toUpperCase(Locale.ROOT);
        if (!applies(code)) return;
        var doc = lock(db, code, no);
        // 立项归档后保留原来的补附件能力。并行上传不递增正文版本，均校验同一代租约。
        if ("RD_APPROVAL".equals(code) && ("已审核".equals(doc.status) || "已归档".equals(doc.status))
                && header("X-Edit-Lease") == null) return;
        doc.requireWriter(user);
    }

    private static String header(String key) {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest().getHeader(key) : null;
    }

    private static Locked lock(JdbcTemplate db, String panel, String no) {
        if (!TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("单据编辑需要业务事务");
        // 单头作为固定互斥点：首次抢锁时租约表还没有任何记录。始终按同一顺序读取，避免空键竞争。
        List<String> rows = db.queryForList("SELECT 单据编号 FROM dbo." + HEADS.get(panel)
                + " WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", String.class, no);
        if (rows.size() != 1) return new Locked(panel, no, "已作废", 0, null, "", false);
        String canonical = rows.getFirst();
        var status = db.queryForList("""
                SELECT pending,approve_node,shr,canceled,stopped,archived,deleting,modify_state,effective,erp_close_state
                FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=? AND doc_no=?
                """, panel, canonical);
        String state = QueryService.docStatus(panel, status.isEmpty() ? null : status.getFirst());
        var leases = db.query("""
                SELECT revision,lease_id,editor,CASE WHEN expires_at>SYSDATETIME() THEN 1 ELSE 0 END AS live
                FROM dbo.yj_doc_edit_lease WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=? AND doc_no=?
                """, (rs,i) -> new Locked(panel, canonical, state, rs.getLong("revision"),
                rs.getBoolean("live") ? rs.getString("lease_id") : null,
                rs.getBoolean("live") ? rs.getString("editor") : "", true), panel, canonical);
        return leases.isEmpty() ? new Locked(panel, canonical, state, 0, null, "", false) : leases.getFirst();
    }

    record Locked(String panel, String no, String status, long revision, String token, String editor, boolean exists) {
        boolean owns(String actor, String id) {
            return token != null && token.equals(id) && actor != null && actor.equalsIgnoreCase(editor);
        }

        void requireWriter(String user) {
            if (!editable(status) || !owns(user, header("X-Edit-Lease"))
                    || !Long.toString(revision).equals(header("X-Edit-Revision"))) {
                log.warn("研发编辑冲突 panel={} doc={} state={} editor={} user={} revision={}",
                        panel, no, status, editor, user, revision);
                throw new IllegalStateException(CONFLICT);
            }
        }

        void finishTransition(JdbcTemplate db, String user) {
            persist(db, user, null, revision + 1);
        }

        private void persist(JdbcTemplate db, String actor, String id, long next) {
            String owner = id == null ? null : actor;
            int n = exists ? db.update("""
                    UPDATE dbo.yj_doc_edit_lease SET lease_id=?, editor=?,
                      expires_at=CASE WHEN ?=0 THEN NULL ELSE DATEADD(SECOND,60,SYSDATETIME()) END,
                      revision=?,asp_user2=?,asp_time2=SYSDATETIME()
                    WHERE panel_code=? AND doc_no=? AND revision=?
                    """, id, owner, id == null ? 0 : 1, next, actor, panel, no, revision)
                    : db.update("""
                    INSERT INTO dbo.yj_doc_edit_lease(panel_code,doc_no,lease_id,editor,expires_at,revision,
                        asp_user1,asp_user2,asp_time1,asp_time2)
                    VALUES(?,?,?,?,CASE WHEN ?=0 THEN NULL ELSE DATEADD(SECOND,60,SYSDATETIME()) END,
                        ?,?,?,SYSDATETIME(),SYSDATETIME())
                    """, panel, no, id, owner, id == null ? 0 : 1, next, actor, actor);
            if (n != 1) throw new IllegalStateException(CONFLICT);
        }
    }
}
