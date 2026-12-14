package com.yinjia.mes.service;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 纸面「单据编号」与引擎定位键「编号」不同。改号与后续保存共用 ButtonService 的事务。 */
@Service
public class DraftNumberService {
    private static final Logger log = LoggerFactory.getLogger(DraftNumberService.class);
    private static final Set<String> SAMPLES = Set.of("RD_SAMPLE_EXT", "RD_SAMPLE_ND");
    private static final List<String> DEPENDENTS = List.of("yj_attachment", "yj_doc_annotation");
    private final JdbcTemplate jdbc;
    private final FormNoService numbers;

    public DraftNumberService(JdbcTemplate jdbc, FormNoService numbers) {
        this.jdbc = jdbc;
        this.numbers = numbers;
    }

    String adopt(PanelRegistry.PanelDef def, Map<String, Object> head,
                 List<Map<String, Object>> items, String no, String user, Predicate<String> isDraft) {
        boolean sample = SAMPLES.contains(def.code());
        if (!sample && !"INSP_COMMISSION".equals(def.code())) return no;
        String col = def.groupCol();
        var field = def.byCol(col);
        String key = field == null ? col : field.label();
        if (no == null || no.isBlank()) return no; // 由保存入口统一取号
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        if (sample) {
            // 旧页签也可能按原号再次保存。禁止把已改号的行拉回旧号或重新插入旧表头。
            if (count("SELECT COUNT(*) FROM [" + table + "] WITH (UPDLOCK,HOLDLOCK) WHERE ["
                    + col + "]=? AND ISNULL(asp_cancel,'N')<>'Y'", no) != 1) {
                throw new IllegalStateException("来源已变化，请刷新后重试");
            }
            checkLineOwners(def, no, items);
        }
        if (!head.containsKey(key)) return no;
        String wanted = head.get(key) == null ? "" : head.get(key).toString().trim();
        if (wanted.isEmpty()) throw new IllegalArgumentException("请输入编号");
        head.put(key, wanted);
        if (wanted.equals(no)) return no;
        if (wanted.length() > 50) throw new IllegalArgumentException("单据编号过长");
        // 先锁住原状态，再由引擎的统一状态机判定，避免与并发提交审批交错。
        count("SELECT COUNT(*) FROM yj_doc_status WITH (UPDLOCK,HOLDLOCK) WHERE panel_code=? AND doc_no=?",
                def.code(), no);
        if (!isDraft.test(no)) throw new IllegalArgumentException("只有草稿可以修改单据编号");
        // 有审批历史的样品单须保留原始追溯键（包括已经驳回的单据）。
        if (sample && count("SELECT COUNT(*) FROM yj_form_approval WITH (UPDLOCK,HOLDLOCK) "
                + "WHERE panel_code=? AND form_no IN (?,?)", def.code(), no, wanted) > 0) {
            throw new IllegalArgumentException("已有审批记录的单据编号不能更改或复用");
        }
        checkFree(table, col, no, wanted);
        if (def.hasHeadTable()) checkFree(def.lineTable(), col, no, wanted);
        checkLinkFree("yj_doc_status", def.code(), no, wanted);
        if (sample) {
            for (String t : DEPENDENTS) checkLinkFree(t, def.code(), no, wanted);
        }

        if (jdbc.update("UPDATE [" + table + "] SET [" + col + "]=? WHERE [" + col + "]=?", wanted, no) != 1)
            throw new IllegalStateException("来源已变化，请刷新后重试");
        if (def.hasHeadTable()) {
            jdbc.update("UPDATE [" + def.lineTable() + "] SET [" + col + "]=? WHERE [" + col + "]=?", wanted, no);
        }
        jdbc.update("UPDATE yj_doc_status SET doc_no=?, update_at=GETDATE() WHERE panel_code=? AND doc_no=?",
                wanted, def.code(), no);
        if (sample) {
            for (String t : DEPENDENTS) {
                jdbc.update("UPDATE " + t + " SET doc_no=? WHERE panel_code=? AND doc_no=?", wanted, def.code(), no);
            }
        }
        numbers.registerNo(def.prefix(), wanted, user);
        log.info("[改号] {} 单据编号 {} → {}(操作人 {})", def.code(), no, wanted, user);
        return wanted;
    }

    private void checkLineOwners(PanelRegistry.PanelDef def, String no, List<Map<String, Object>> items) {
        Set<String> ids = new HashSet<>();
        for (var item : items) {
            Object id = item.get("id");
            if (id != null && !id.toString().isBlank()) ids.add(id.toString());
        }
        if (ids.isEmpty()) return;
        List<String> live = jdbc.queryForList("SELECT [" + def.pkCol() + "] FROM [" + def.lineTable()
                + "] WITH (UPDLOCK,HOLDLOCK) WHERE [" + def.groupCol() + "]=? AND ISNULL(asp_cancel,'N')<>'Y'",
                String.class, no);
        if (!live.containsAll(ids)) throw new IllegalStateException("来源已变化，请刷新后重试");
    }

    private void checkFree(String table, String col, String no, String wanted) {
        if (count("SELECT COUNT(*) FROM [" + table + "] WITH (UPDLOCK,HOLDLOCK) WHERE [" + col
                + "]=? AND [" + col + "]<>?", wanted, no) > 0) throw duplicate();
    }

    private void checkLinkFree(String table, String panel, String no, String wanted) {
        if (count("SELECT COUNT(*) FROM " + table + " WITH (UPDLOCK,HOLDLOCK) "
                + "WHERE panel_code=? AND doc_no=? AND doc_no<>?", panel, wanted, no) > 0) throw duplicate();
    }

    private IllegalArgumentException duplicate() {
        return new IllegalArgumentException("单据编号已被占用，请换一个编号");
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }
}
