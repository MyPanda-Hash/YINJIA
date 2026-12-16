package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 查询可按子批次过滤，不能把页面上剩余的行当成完整明细提交保存。 */
@Service
public class SelfmadeRowService {
    public static final String PANEL = "RD_SELFMADE";
    // 标准整单作废只改状态表。桌面查询和手机拍照都以 h 为单头别名。
    static final String ACTIVE_DOC = " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s"
            + " WHERE s.panel_code=N'RD_SELFMADE' AND s.doc_no=h.单据编号 AND s.canceled='Y')";
    private static final Logger log = LoggerFactory.getLogger(SelfmadeRowService.class);
    private final JdbcTemplate jdbc;
    private final ButtonService buttons;

    public SelfmadeRowService(JdbcTemplate jdbc, ButtonService buttons) {
        this.jdbc = jdbc;
        this.buttons = buttons;
    }

    public record Target(String 单据编号, int 明细id, String 材料名, String 主批次, String 子批次,
                         int 单据行数, boolean 作废整单) {}

    @Transactional
    public Map<String, Integer> deleteRows(List<Target> targets, String user) {
        if (targets == null || targets.isEmpty()) throw new IllegalArgumentException("请选择要删除的子批次");
        // 固定加锁顺序，同一批操作任意一行变化则整体回滚。
        Map<String, List<Target>> groups = new TreeMap<>();
        Set<Integer> seen = new HashSet<>();
        for (Target t : targets) {
            if (t == null || t.单据编号() == null || t.单据编号().isBlank() || t.明细id() <= 0
                    || !seen.add(t.明细id())) throw new IllegalArgumentException("请选择要删除的子批次");
            groups.computeIfAbsent(t.单据编号(), key -> new ArrayList<>()).add(t);
        }
        int voided = 0;
        for (var group : groups.entrySet()) {
            String no = group.getKey();
            List<Target> lines = group.getValue();
            List<Map<String, Object>> live = jdbc.queryForList("""
                SELECT d.id, ISNULL(h.材料名,N'') AS 材料名, ISNULL(h.主批次,N'') AS 主批次,
                       ISNULL(d.子批次,N'') AS 子批次
                FROM dbo.rd_selfmade_head h WITH (UPDLOCK,HOLDLOCK)
                JOIN dbo.rd_selfmade_detail d WITH (UPDLOCK,HOLDLOCK) ON d.单据编号=h.单据编号
                WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'
                """, no);
            boolean whole = lines.size() == live.size();
            for (Target t : lines) {
                if (t.单据行数() != live.size() || whole != t.作废整单() || live.stream().noneMatch(r ->
                        ((Number) r.get("id")).intValue() == t.明细id()
                        && Objects.equals(r.get("材料名"), t.材料名()) && Objects.equals(r.get("主批次"), t.主批次())
                        && Objects.equals(r.get("子批次"), t.子批次()))) throw changed();
            }
            jdbc.queryForList("SELECT doc_no FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=? AND doc_no=?", PANEL, no);
            if (!"草稿".equals(buttons.docStatus(PANEL, no).get("status")))
                throw new IllegalStateException("只能删除草稿状态的制程记录");
            if (whole) {
                // 保留历史明细，走标准作废及下游检查，不产生空单。
                buttons.callButton(PANEL, "删除", Map.of("编号", no), Map.of());
                voided++;
            } else {
                for (Target t : lines) {
                    int n = jdbc.update("""
                        UPDATE dbo.rd_selfmade_detail SET asp_cancel='Y',asp_user2=?,asp_time2=GETDATE()
                        WHERE 单据编号=? AND id=? AND ISNULL(asp_cancel,'N')<>'Y'
                        """, user, no, t.明细id());
                    if (n != 1) throw changed();
                }
            }
            log.info("[{}] 删除请求 单号={} 明细={} 整单={} 操作人={}", PANEL, no,
                    lines.stream().map(Target::明细id).toList(), whole, user);
        }
        return Map.of("删除行数", targets.size(), "作废单数", voided);
    }

    private static IllegalStateException changed() {
        return new IllegalStateException("制程记录已变化，请重新查询后再删除");
    }
}
