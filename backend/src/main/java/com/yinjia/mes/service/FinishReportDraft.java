package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/** 仅管理末道报工派生的产成品入库单。按工单行和完工日核算，同批拆行共享额度。 */
final class FinishReportDraft {
    private FinishReportDraft() {}

    enum Mode { GENERATE, LOWER, REVERSE, CHECK }

    record Trigger(String report, String operation) {
        String forLastOp(String lastOp) {
            return operation.equals(lastOp) && report != null && report.length() <= 50 ? report : null;
        }
    }

    /** 未填批次沿用最新可扣批次。余额不得猜分到更早的批次，需由品质补全处理单。 */
    static BigDecimal assignLoose(List<Map<String,Object>> need, BigDecimal loose) {
        if (loose.signum() <= 0) return BigDecimal.ZERO;
        for (var item : need.reversed()) {
            BigDecimal available = qty(item.get("qty"));
            if (available.signum() <= 0) continue;
            BigDecimal take = loose.min(available);
            item.put("qty", available.subtract(take));
            item.put("ng", qty(item.get("ng")).add(take));
            return loose.subtract(take);
        }
        return loose;
    }

    static void requireAllocated(Mode mode, BigDecimal balance, String wo, int xc) {
        if (mode == Mode.CHECK && balance.signum() > 0)
            throw new IllegalStateException("工单 " + wo + " 第 " + xc + " 行仍有不合格数量 "
                    + balance.stripTrailingZeros().toPlainString() + " 未分配，请核对处理单批次和数量后再入库");
    }

    // 多天、多张报工汇入同一张入库单，来源挂在工单行上。旧单只有自动生成的固定备注前缀。
    private static final String LEGACY = "f.备注 LIKE N'由报工自动生成(最后一道工序 %'";
    private static final String SOURCE = """
            SELECT l.source_line_key FROM dbo.form_flow_link l
             WHERE l.source_panel_code=N'WO_FINISH' AND l.target_panel_code=N'FINISH_IN'
               AND l.target_form_no=f.单据编号 AND l.link_status='ACTIVE'
            """;
    static final String AUTO_COLUMN = "CASE WHEN " + LEGACY + " OR EXISTS (" + SOURCE
            + ") THEN 1 ELSE 0 END AS autoDoc,";

    // 工单行仍是汇总来源。仅新建时记录触发生单的报工单，后续追加数量不能改变原始来源。
    static void link(JdbcTemplate db, String no, String wo, int xc, String user, String triggerReport) {
        if (no.isBlank()) throw new IllegalStateException("报工入库单未取得单号");
        db.update("""
                INSERT INTO dbo.form_flow_link (source_panel_code,source_form_no,source_line_key,source_detail_key,
                    target_panel_code,target_form_no,link_status,create_by,create_time)
                VALUES ('WO_FINISH',?,?,?,'FINISH_IN',?,'ACTIVE',?,GETDATE())
                """, wo, wo + "#" + xc, triggerReport, no, user);
    }

    static void rememberLegacy(JdbcTemplate db, String no, String user) {
        if (no == null || no.isBlank()) return;
        var rows = db.queryForList("SELECT f.加工单号, f.工单行号 FROM dbo.bd_finish_in f WITH(UPDLOCK,ROWLOCK)"
                + " WHERE f.单据编号=? AND f.工单行号>0 AND ISNULL(f.加工单号,N'')<>N''"
                + " AND ISNULL(f.外部单据号,N'')=N'' AND ISNULL(f.asp_cancel,'N')<>'Y'"
                + " AND " + LEGACY + " AND NOT EXISTS (" + SOURCE + ")", no);
        for (var r : rows) link(db, no, text(r.get("加工单号")), ((Number) r.get("工单行号")).intValue(), user, null);
    }

    static boolean isAutomatic(JdbcTemplate db, String no, String wo, int xc) {
        var rows = db.queryForList("SELECT " + AUTO_COLUMN + " src.source_line_key FROM dbo.bd_finish_in f"
                + " OUTER APPLY (" + SOURCE + ") src WHERE f.单据编号=? AND ISNULL(f.asp_cancel,'N')<>'Y'", no);
        if (rows.isEmpty() || ((Number) rows.getFirst().get("autoDoc")).intValue() == 0) return false;
        String source = text(rows.getFirst().get("source_line_key"));
        if (wo.isBlank() || xc <= 0 || (!source.isEmpty() && !source.equals(wo + "#" + xc)))
            throw new IllegalStateException("报工入库单 " + no + " 的工单或工单行号已变化，请核对来源");
        return true;
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private static BigDecimal qty(Object value) {
        return value == null ? BigDecimal.ZERO : new BigDecimal(value.toString());
    }

    private static List<Map<String,Object>> lines(JdbcTemplate db, String no) {
        return db.queryForList("""
                SELECT id, 批号 AS batch, 产品编码 AS inv, 生产数量 AS produced, 实收数量 AS qty, 不合格数量 AS ng
                FROM dbo.bl_finish_in WITH(UPDLOCK,ROWLOCK)
                WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 序号,id
                """, no);
    }

    record Limit(BigDecimal produced, BigDecimal net) {
        static final Limit ZERO = new Limit(BigDecimal.ZERO, BigDecimal.ZERO);

        static Limit of(Map<String,Object> row) {
            BigDecimal net = qty(row.get("qty"));
            BigDecimal produced = row.get("produced") == null
                    ? net.add(qty(row.get("ng"))) : qty(row.get("produced"));
            return new Limit(produced, net);
        }

        boolean covers(Limit used) {
            return produced.signum() > 0 && used.produced.signum() >= 0 && used.net.signum() >= 0
                    && used.produced.compareTo(produced) <= 0 && used.net.compareTo(used.produced) <= 0
                    && used.net.compareTo(net) <= 0;
        }

        Limit minus(Limit used) {
            return new Limit(produced.subtract(used.produced), net.subtract(used.net).max(BigDecimal.ZERO));
        }

        Limit shrink(Limit old) {
            BigDecimal actual = produced.min(old.produced).max(BigDecimal.ZERO);
            BigDecimal rejected = produced.subtract(net).max(BigDecimal.ZERO);
            return new Limit(actual, actual.subtract(rejected).max(BigDecimal.ZERO).min(old.net.max(BigDecimal.ZERO)));
        }
    }

    private static Map<String,Limit> limits(List<Map<String,Object>> need) {
        var remaining = new HashMap<String,Limit>();
        for (var row : need) remaining.put(text(row.get("batch")), Limit.of(row));
        return remaining;
    }

    /** 送审、直审和审批通过均重查本单，不能把审批中的本单当作另一张已占用单再扣一遍。 */
    static void check(JdbcTemplate db, String no, String inv, List<Map<String,Object>> need) {
        var budget = limits(need);
        var rows = lines(db, no);
        if (rows.isEmpty()) throw new IllegalStateException("报工入库单 " + no + " 没有有效明细");
        for (var row : rows) {
            String batch = text(row.get("batch"));
            var available = budget.getOrDefault(batch, Limit.ZERO);
            var used = Limit.of(row);
            if (!inv.equalsIgnoreCase(text(row.get("inv"))) || !available.covers(used))
                throw new IllegalStateException("入库单 " + no + " 批次 " + batch
                        + " 与有效末道报工不符，可入库 " + available.net.toPlainString() + "，请核对报工并刷新草稿");
            budget.put(batch, available.minus(used));
        }
    }

    /** 撤销报工只缩减原草稿。全部失效走标准作废路径，部分失效只软删对应批次，保留仓库和人工减量。 */
    static void reduce(JdbcTemplate db, List<String> drafts, List<Map<String,Object>> need,
                       String user, Consumer<String> cancel) {
        var budget = limits(need);
        for (String no : drafts) {
            var rows = lines(db, no);
            if (cancel != null && rows.stream().noneMatch(r -> budget.getOrDefault(text(r.get("batch")), Limit.ZERO).produced.signum() > 0)) {
                cancel.accept(no);
                continue;
            }
            boolean removed = false;
            for (var row : rows) {
                String batch = text(row.get("batch"));
                var available = budget.getOrDefault(batch, Limit.ZERO);
                if (available.produced.signum() <= 0) {
                    if (cancel == null) continue; // 处理单保存只调数量，不能替报工作废入库
                    db.update("UPDATE dbo.bl_finish_in SET asp_cancel='Y',asp_user2=?,asp_time2=GETDATE()"
                            + " WHERE id=? AND 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", user, row.get("id"), no);
                    removed = true;
                    continue;
                }
                var old = Limit.of(row);
                var revised = available.shrink(old);
                budget.put(batch, available.minus(revised));
                if (old.produced.compareTo(revised.produced) == 0 && old.net.compareTo(revised.net) == 0) continue;
                db.update("""
                        UPDATE dbo.bl_finish_in SET 生产数量=?,实收数量=?,不合格数量=?,asp_user2=?,asp_time2=GETDATE()
                        WHERE id=? AND 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                        """, revised.produced, revised.net, revised.produced.subtract(revised.net), user, row.get("id"), no);
            }
            // 表头默认取首批。只有原首批已删且表头未被人工更改时，才同步至剩余首批。
            if (removed) db.update("""
                    UPDATE f SET 批次号=kept.批号,asp_user2=?,asp_time2=GETDATE()
                    FROM dbo.bd_finish_in f CROSS APPLY (
                        SELECT TOP 1 l.批号 FROM dbo.bl_finish_in l
                        WHERE l.单据编号=f.单据编号 AND ISNULL(l.asp_cancel,'N')<>'Y' ORDER BY l.序号,l.id
                    ) kept
                    WHERE f.单据编号=? AND f.批次号=? AND f.批次号<>kept.批号
                    """, user, no, text(rows.getFirst().get("batch")));
        }
    }
}
