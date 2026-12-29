package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MixData.*;

/** 整锅复称。每次只存净重，最终提交时每秤绑定一袋。调用方的事务覆盖本锅读写。 */
final class SemiReweigh {
    private final JdbcTemplate jdbc;

    private final ScaleReadingService scale;

    SemiReweigh(JdbcTemplate jdbc, ScaleReadingService scale) {
        this.scale = scale;
        this.jdbc = jdbc;
    }

    private static Map<String,Object> pot(JdbcTemplate jdbc, String no, boolean lock) {
        if (no.isEmpty() || no.length() > 60) throw new IllegalArgumentException("请提供有效混料单号");
        var row = first(jdbc.queryForList("SELECT TOP 1 id,工单号,工单行号,工单行id FROM dbo.wo_mixing_list"
                + (lock ? " WITH (UPDLOCK,ROWLOCK)" : "")
                + " WHERE 单据编号=? AND 标记='Y' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", no));
        if (row == null) throw new IllegalArgumentException("没有找到已提交的混料单 " + no);
        return row;
    }

    /** 先锁工单行，再锁锅并复核归属。老单无行号时只按物理行 id 或唯一有效行补定位。 */
    static int lockActivePot(JdbcTemplate jdbc, String no) {
        var row = pot(jdbc, no, false);
        String wo = trim(row.get("工单号"));
        int line = intOf(row.get("工单行号"));
        if (line <= 0) {
            long id = longOf(row.get("工单行id"));
            var lines = jdbc.queryForList("SELECT TOP 2 pl_xc FROM dbo.plang WHERE pl_no=?"
                    + " AND ISNULL(asp_cancel,'N')<>'Y' AND (?<=0 OR id=?)", Integer.class, wo, id, id);
            if (lines.size() != 1 || lines.getFirst() == null)
                throw new IllegalStateException("请指定工单行");
            line = lines.getFirst();
        }
        ProductionOrderGuard.requireActive(jdbc, wo, line);
        if (!row.equals(pot(jdbc, no, true))) throw new IllegalStateException("本锅已变动，请刷新后再操作");
        return line;
    }

    private String lockDraft(Map<String,Object> body, boolean undo) {
        String no = trim(body.get("混料单号"));
        if (undo) pot(jdbc, no, true); // 允许撤回本人尚未提交的最后一秤
        else lockActivePot(jdbc, no);
        if (!jdbc.queryForList("SELECT TOP 1 id FROM dbo.wo_semi_print"
                + " WHERE 混料单号=? AND ISNULL(asp_cancel,'N')<>'Y'",no).isEmpty())
            throw new IllegalStateException("本锅已完成复称，请刷新查看成品");
        return no;
    }

    record Weights(List<Map<String,Object>> rows, BigDecimal total) {
        Map<String,Object> asMap() {
            return Map.of("复称明细",rows, "复称合计",total);
        }

        void requireLast(long expected) {
            long last = rows.isEmpty() ? 0 : longOf(rows.getLast().get("行id"));
            if (last != expected) throw new IllegalStateException("本锅复称记录已变动，请刷新后核对");
        }

        BigDecimal finalWeight(Map<String,Object> body) {
            if (rows.size() > 1 && !Boolean.TRUE.equals(body.get("按袋打印")))
                throw new IllegalStateException("请更新手机端后按袋打印");
            // 旧版单秤提交仅适用于本锅无复称草稿的情况，防止用一笔客户端重量覆盖多秤。
            if (!body.containsKey("最后行id")) {
                if (!rows.isEmpty()) throw new IllegalStateException("本锅已有复称记录，请刷新页面后按累计重量提交");
                if (Boolean.TRUE.equals(body.get("按袋打印"))) throw new IllegalStateException("请先确认至少一秤净重");
                return positiveWeight(body.get("重量"));
            }
            requireLast(longOf(body.get("最后行id")));
            if (total.signum() <= 0) throw new IllegalStateException("请先确认至少一秤净重");
            return total;
        }
    }

    Weights current(String no) {
        var rows = jdbc.queryForList("SELECT id AS 行id,重量,asp_user1 AS 称量人,"
                + " CONVERT(nvarchar(19),asp_time1,120) AS 称量时间"
                + " FROM dbo.wo_semi_weigh WHERE 混料单号=? AND asp_cancel='N' ORDER BY id",no);
        BigDecimal total = rows.stream().map(r -> (BigDecimal) r.get("重量")).reduce(BigDecimal.ZERO,BigDecimal::add);
        return new Weights(rows,total);
    }

    private static BigDecimal positiveWeight(Object raw) {
        // 成品件列为 decimal(18,8)，每袋最多十位整数。先检查范围再做四位小数舍入。
        double value = dbl(raw);
        if (value > 0 && value < 1e10) {
            BigDecimal weight = round4(value);
            if (weight.signum() > 0 && weight.precision() <= 14) return weight;
        }
        throw new IllegalArgumentException("请确认电子秤有大于 0 的稳定读数，本页不接受手工填写重量");
    }

    Map<String,Object> append(Map<String,Object> body, String user) {
        String key = trim(body.get("请求号"));
        if (key.isEmpty() || key.length() > 80 || !(body.get("最后行id") instanceof Number))
            throw new IllegalArgumentException("请刷新页面后重新称重");
        var weight = positiveWeight(body.get("重量"));
        String no = lockDraft(body, false);
        var old = first(jdbc.queryForList("SELECT 混料单号,重量,asp_user1,asp_cancel FROM dbo.wo_semi_weigh WHERE 请求号=?", key));
        var weights = current(no);
        if (old != null) {
            if (!no.equals(trim(old.get("混料单号"))) || !user.equals(trim(old.get("asp_user1")))
                    || !"N".equals(old.get("asp_cancel")) || !weight.equals(old.get("重量")))
                throw new IllegalStateException("这次复称已经处理，请刷新核对");
            return weights.asMap();
        }
        weights.requireLast(longOf(body.get("最后行id")));
        scale.claim(body,user,weight,"kg");
        jdbc.update("INSERT dbo.wo_semi_weigh(混料单号,重量,请求号,asp_user1,asp_time1) VALUES(?,?,?,?,?)",
                no,weight,key,user,factoryNow());
        return current(no).asMap();
    }

    Map<String,Object> undoLast(Map<String,Object> body, String user) {
        String no = lockDraft(body, true);
        long id = longOf(body.get("行id"));
        if (id <= 0) throw new IllegalArgumentException("请指定要撤回的复称记录");
        current(no).requireLast(id);
        int changed = jdbc.update("UPDATE dbo.wo_semi_weigh SET asp_cancel='Y',asp_user2=?,asp_time2=?"
                + " WHERE id=? AND 混料单号=? AND asp_user1=? AND asp_cancel='N' AND 半成品件id IS NULL",
                user,factoryNow(),id,no,user);
        if (changed != 1) throw new IllegalStateException("只能撤回本人在本锅的最后一秤");
        return current(no).asMap();
    }

    void seal(String no, long piece, String user, long weighId) {
        int changed = jdbc.update("UPDATE dbo.wo_semi_weigh SET 半成品件id=?,asp_user2=?,asp_time2=?"
                        + " WHERE 混料单号=? AND id=? AND asp_cancel='N' AND 半成品件id IS NULL",
                piece,user,factoryNow(),no,weighId);
        if (changed != 1) throw new IllegalStateException("本锅复称记录已变动，请刷新后核对");
    }

    void cancel(long piece, String user) {
        jdbc.update("UPDATE dbo.wo_semi_weigh SET asp_cancel='Y',asp_user2=?,asp_time2=?"
                + " WHERE 半成品件id=? AND asp_cancel='N'",user,factoryNow(),piece);
    }
}
