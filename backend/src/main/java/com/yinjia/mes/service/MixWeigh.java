package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 每次确认保留独立流水。每锅按配方原料汇总，物料编号、批次始终记录实际称量的物料。 */
final class MixWeigh extends MixData {
    MixWeigh(JdbcTemplate jdbc, MixBomService mixBom) {
        super(jdbc, mixBom);
    }

    /** 在同一事务、工单行锁内处理。断网重试复用请求号，不允许把上锅的秤值投到下一锅。 */
    Map<String,Object> replay(Map<String,Object> body, String user) {
        String key = trim(body.get("请求号"));
        if (key.isEmpty()) return null;
        if (key.length() > 80) throw new IllegalArgumentException("称量请求号过长");
        var old = first(jdbc.queryForList("SELECT l.id,l.工单号,l.工单行号,l.物料编号,l.原物料编号,l.实际用量,l.标记,"
                + "w.物料批次,w.称量重量,w.asp_user1,w.asp_cancel FROM dbo.wo_mix_weigh w"
                + " JOIN dbo.wo_mixing_list l ON l.id=w.混料行id WHERE w.请求号=?", key));
        if (old == null) return null;
        String original = trim(body.get("原物料编号"));
        if (!trim(old.get("asp_user1")).equals(user) || !"N".equals(old.get("asp_cancel"))
                || !MARK_DRAFT.equals(old.get("标记"))
                || intOf(old.get("工单行号")) != intOf(body.get("工单行号"))
                || !trim(old.get("工单号")).equals(trim(body.get("工单号")))
                || !trim(old.get("物料编号")).equals(trim(body.get("物料编号")))
                || (!original.isEmpty() && !originalOf(old).equals(original))
                || !trim(old.get("物料批次")).equals(trim(body.get("物料批次")))
                || !round4(old.get("称量重量")).equals(round4(body.get("实际用量")))) {
            throw new IllegalStateException("这次称量已经处理，请刷新后核对");
        }
        return result(old, user);
    }

    Map<String,Object> append(Map<String,Object> body, String user, Map<String,Object> hit) {
        String wo = trim(hit.get("工单号"));
        int line = intOf(hit.get("工单行号"));
        String material = trim(hit.get("物料编号"));
        String batch = trim(body.get("物料批次"));
        BigDecimal weight = round4(body.get("实际用量"));
        if (weight.signum() <= 0) throw new IllegalArgumentException("实际用量要大于 0，请确认电子秤读数");
        if (batch.length() > 60) throw new IllegalArgumentException("物料批次超过 60 个字符");
        ensureJob(wo, line, user);
        var at = factoryNow();
        // 行号来自同一事务内加锁后重新校验的配方行，不能按实物编码把两行的称量合并。
        long id = longOf(hit.get("行id"));
        String unit = trim(hit.get("单位"));
        if (id == 0) {
            id = jdbc.queryForObject("INSERT dbo.wo_mixing_list (工单号,工单行id,工单行号,序号,物料编号,物料名称,"
                    + "原物料编号,原物料名称,替代规则ID,计划用量,实际用量,物料批次,重量单位,标记,asp_user1,asp_time1,asp_cancel)"
                    + " OUTPUT inserted.id SELECT ?,?,?,CONVERT(nvarchar(20),ISNULL(MAX(TRY_CAST(序号 AS int)),0)+1),"
                    + "?,?,?,?,NULLIF(?,0),0,0,?,?,'N',?,?,'N' FROM dbo.wo_mixing_list WHERE 工单号=? AND 工单行号=? AND 标记='N'",
                    Long.class, wo,hit.get("工单行id"),line,material,hit.get("物料名称"),hit.get("原物料编号"),
                    hit.get("原物料名称"),hit.get("替代规则ID"),batch,unit,user,at,wo,line);
        } else {
            // 升级前扫了一半的草稿只有累计量。首次续称时保留原值，不虚构每次重量。
            jdbc.update("INSERT dbo.wo_mix_weigh(混料行id,称量重量,物料批次,原有汇总,asp_user1,asp_time1)"
                    + " SELECT id,实际用量,物料批次,1,asp_user1,asp_time1 FROM dbo.wo_mixing_list WHERE id=?"
                    + " AND 实际用量>0 AND NOT EXISTS(SELECT 1 FROM dbo.wo_mix_weigh WHERE 混料行id=?)", id,id);
        }
        jdbc.update("INSERT dbo.wo_mix_weigh(混料行id,称量重量,物料批次,请求号,asp_user1,asp_time1)"
                + " VALUES(?,?,?,NULLIF(?,N''),?,?)",id,weight,batch,trim(body.get("请求号")),user,at);
        jdbc.update("UPDATE dbo.wo_mixing_list SET 物料批次=COALESCE(NULLIF(?,N''),物料批次),重量单位=?,"
                + " 实际用量=ISNULL(实际用量,0)+?,asp_user2=?,asp_time2=? WHERE id=?",batch,unit,weight,user,at,id);
        return result(jdbc.queryForMap("SELECT id,工单号,工单行号,物料编号,原物料编号,实际用量 FROM dbo.wo_mixing_list WHERE id=?", id),user);
    }

    private Map<String,Object> result(Map<String,Object> row, String user) {
        return Map.of("行id",row.get("id"), "工单号",row.get("工单号"), "工单行号",row.get("工单行号"),
                "原物料编号",originalOf(row), "物料编号",row.get("物料编号"), "实际用量",row.get("实际用量"), "操作人",user, "单据编号","");
    }

    int undo(long id, long expected, String user) {
        var addr = first(jdbc.queryForList("SELECT 工单号,工单行号 FROM dbo.wo_mixing_list WHERE id=?", id));
        if (addr == null || trim(user).isEmpty()) return 0;
        String wo = trim(addr.get("工单号"));
        int line = intOf(addr.get("工单行号"));
        // 与投料相同的锁顺序。撤销草稿不受排产/结案限制，历史孤行仍可清理。
        boolean linked = line > 0 && !wo.isEmpty() && jdbc.queryForList(
                "SELECT id FROM dbo.plang WITH (UPDLOCK, ROWLOCK) WHERE pl_no=? AND pl_xc=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y'", Long.class, wo, line).size() == 1;
        lockLine(wo, line);
        int changed = undoDraft(id, expected, user);
        if (changed > 0 && linked) ProductionClosure.retry(jdbc, wo, line, user);
        return changed;
    }

    private int undoDraft(long id, long expected, String user) {
        var row = first(jdbc.queryForList("SELECT asp_user1 FROM dbo.wo_mixing_list WHERE id=? AND 标记='N'"
                + " AND ISNULL(单据编号,N'')=N'' AND ISNULL(asp_cancel,'N')<>'Y'",id));
        if (row == null) return 0;
        var last = first(jdbc.queryForList("SELECT TOP 1 id,asp_user1 FROM dbo.wo_mix_weigh"
                + " WHERE 混料行id=? AND asp_cancel='N' ORDER BY id DESC",id));
        var at = factoryNow();
        if (last == null) {
            if (expected != 0 || !user.equals(trim(row.get("asp_user1")))) return 0;
            return jdbc.update("UPDATE dbo.wo_mixing_list SET asp_cancel='Y',asp_user2=?,asp_time2=? WHERE id=?",user,at,id);
        }
        if (expected != longOf(last.get("id")) || !user.equals(trim(last.get("asp_user1")))) return 0;
        jdbc.update("UPDATE dbo.wo_mix_weigh SET asp_cancel='Y',asp_user2=?,asp_time2=? WHERE id=?",user,at,expected);
        return jdbc.update("UPDATE l SET 实际用量=ISNULL(w.total,0), 物料批次=w.batch,"
                + " asp_cancel=CASE WHEN w.total IS NULL THEN 'Y' ELSE 'N' END, asp_user2=?,asp_time2=?"
                + " FROM dbo.wo_mixing_list l CROSS APPLY (SELECT SUM(称量重量) total,MAX(NULLIF(物料批次,N'')) batch"
                + " FROM dbo.wo_mix_weigh WHERE 混料行id=l.id AND asp_cancel='N') w WHERE l.id=?",user,at,id);
    }

    /** 一次取整锅的有效流水。已撤回记录只留后台审计。 */
    Map<Long,List<Map<String,Object>>> history(String wo, int line, String no) {
        String sql = "SELECT w.混料行id,w.id AS 称量id,w.称量重量,w.物料批次,w.原有汇总,"
                + " CONVERT(nvarchar(19),w.asp_time1,120) AS 称量时间,w.asp_user1 AS 称量人"
                + " FROM dbo.wo_mix_weigh w JOIN dbo.wo_mixing_list l ON l.id=w.混料行id"
                + " WHERE w.asp_cancel='N' AND ISNULL(l.asp_cancel,'N')<>'Y'";
        var rows = no.isEmpty() ? jdbc.queryForList(sql+" AND l.工单号=? AND l.工单行号=? AND l.标记='N' ORDER BY w.id",wo,line)
                : jdbc.queryForList(sql+" AND l.单据编号=? ORDER BY w.id",no);
        Map<Long,List<Map<String,Object>>> groups = new LinkedHashMap<>();
        var names = realNamesOf(rows.stream().map(r -> trim(r.get("称量人"))).toList());
        for (var row : rows) {
            row.put("称量人",nameOf(names,trim(row.get("称量人"))));
            groups.computeIfAbsent(longOf(row.get("混料行id")), k -> new ArrayList<>()).add(row);
        }
        return groups;
    }
}
