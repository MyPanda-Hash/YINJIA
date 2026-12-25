package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;
import java.util.Objects;

/** 工单行结案。只检查已发生的业务，不要求把 BOM 中未请领的包材领完。调用方持有事务。 */
public final class ProductionClosure {
    private ProductionClosure() {}

    private record Row(String no, int line, String product, boolean enough, boolean forced, String ja) {}

    private static Row load(JdbcTemplate db, long id) {
        var rows = db.queryForList("SELECT p.pl_no,p.pl_xc,p.dm,p.ja,"
                + " CASE WHEN p.pl_sl>0 AND ISNULL(p.rk_sl,0)+" + PlangClose.replenishedQty("p")
                + ">=p.pl_sl THEN 1 ELSE 0 END AS 达标"
                + ",CASE WHEN " + PlangClose.forced("p") + " THEN 1 ELSE 0 END AS 强制"
                + " FROM dbo.plang p WITH (UPDLOCK, ROWLOCK) WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'", id);
        if (rows.isEmpty()) return null;
        var row = rows.getFirst();
        return new Row(text(row,"pl_no"), number(row,"pl_xc"), text(row,"dm"),
                number(row,"达标") == 1, number(row,"强制")==1, text(row,"ja"));
    }

    private static String text(Map<String,Object> row, String key) {
        return Objects.toString(row.get(key), "").trim();
    }

    private static int number(Map<String,Object> row, String key) {
        return row.get(key) instanceof Number n ? n.intValue() : 0;
    }

    /** 由审核、弃审触发；没有检验要求时无需空开检验单。 */
    static String sync(JdbcTemplate db, long id, String user) {
        Row row = load(db,id);
        if (row == null) return null;
        String state = row.forced() || (row.enough() && blocker(db,row).isEmpty()) ? "Y" : "N";
        if (!state.equals(row.ja())) {
            db.update("UPDATE dbo.plang SET ja=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?", state,user,id);
        }
        // 入库回写也依赖此处同步数量和单号，即使结案标志没有变化。
        WorkOrderScheduleRecord.sync(db,id,user);
        return state;
    }

    /** 人工结案给出阻塞单据；取消结案不经过这个检查。 */
    public static void requireReady(JdbcTemplate db, long id) {
        Row row = load(db,id);
        if (row == null) throw new IllegalStateException("工单行不存在或已作废");
        if (row.forced()) throw new IllegalStateException("工单已强制结案");
        if (!row.enough()) throw new IllegalStateException("入库及补产数量未达排产数量，不能结案");
        String reason = blocker(db,row);
        if (!reason.isEmpty()) throw new IllegalStateException("第 " + row.line() + " 行不能结案，" + reason);
    }

    static void requireForceReady(JdbcTemplate db, long id) {
        Row row = load(db,id);
        if (row == null || row.forced()) throw new IllegalStateException("工单状态已变化，请刷新");
        String reason = blocker(db,row);
        if (!reason.isEmpty()) throw new IllegalStateException(reason);
        String pending = pendingStock(db,row.no(),row.line(),"FINISH_IN","bd_finish_in");
        if (!pending.isEmpty()) throw new IllegalStateException("产成品入库待审核 " + pending);
    }

    private static String blocker(JdbcTemplate db, Row row) {
        if (row.product().isEmpty()) return "缺少产品编码，无法核对出货检验计划";
        var needs = ProcessInspPlanGate.of(db, row.product());
        if (needs.func() && !ProductionInspection.audited(db,"QC_PROC_INSP",row.no(),row.line(),null))
            return "出货检验（功能）尚未审核";
        if (needs.look() && !ProductionInspection.audited(db,"QC_ASM_INSP",row.no(),row.line(),null))
            return "出货检验（表观）尚未审核";
        return pending(db,row.no(),row.line());
    }

    /** 申请未发部分可手工结单释放；已发或退料必须完成审核或作废，不能随工单自动冲销。 */
    static String pending(JdbcTemplate db, String no, int line) {
        var items = db.queryForList("""
                SELECT TOP 1 CONCAT(N'请领单未结单 ', COALESCE(NULLIF(领料单号,N''),CONVERT(nvarchar(30),id))) AS 原因
                FROM dbo.wo_pick_doc WHERE 工单号=? AND 工单行号=? AND 状态=N'未完成' AND ISNULL(asp_cancel,'N')<>'Y'
                ORDER BY id
                """, no,line);
        if (!items.isEmpty()) return text(items.getFirst(),"原因");
        String out = pendingStock(db,no,line,"MATERIAL_OUT","bd_material_out");
        if (!out.isEmpty()) return "领料出库待审核 " + out;
        String ret = pendingStock(db,no,line,"MATERIAL_RET","bd_material_ret");
        if (!ret.isEmpty()) return "生产退料待审核 " + ret;
        var pots = db.queryForList("""
                SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list
                WHERE 工单号=? AND 工单行号=? AND ISNULL(asp_cancel,'N')<>'Y'
                  AND ((标记='N' AND 实际用量>0) OR (标记='Y' AND ISNULL(单据编号,N'')<>N''
                    AND NULLIF(LTRIM(RTRIM(确认人)),N'') IS NULL
                    AND (NULLIF(LTRIM(RTRIM(物料编号)),N'') IS NOT NULL OR NULLIF(LTRIM(RTRIM(物料名称)),N'') IS NOT NULL)))
                ORDER BY id
                """, no,line);
        if (pots.isEmpty()) return "";
        String pot = text(pots.getFirst(),"单据编号");
        return pot.isEmpty() ? "还有未提交的投料" : "混料待确认 " + pot;
    }

    /** 撤排、撤回切单或删除时，有实际投料或有效领料的行须先处理下游。 */
    static void requireReversible(JdbcTemplate db, String no, int line) {
        String reason = pending(db,no,line);
        if (reason.isEmpty()) {
            var docs = db.queryForList("""
                    SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list
                    WHERE 工单号=? AND 工单行号=? AND 标记='Y' AND ISNULL(asp_cancel,'N')<>'Y'
                    UNION ALL
                    SELECT TOP 1 h.单据编号 FROM dbo.bd_material_out h
                    LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_OUT' AND s.doc_no=h.单据编号
                    WHERE h.加工单号=? AND h.工单行号=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                      AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'
                    """,no,line,no,line);
            if (!docs.isEmpty()) reason = "已有混料或领料单 " + text(docs.getFirst(),"单据编号");
        }
        if (!reason.isEmpty()) throw new IllegalStateException("工单 " + no + " 第 " + line + " 行" + reason);
    }

    // 结案、请领进度共用。工单行缺失的历史单据不能直接判作已清。
    static String pendingStockSql(String table, String panel, String no, String line) {
        return "SELECT TOP 1 h.单据编号 FROM dbo." + table + " h"
                + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code=" + panel + " AND s.doc_no=h.单据编号"
                + " WHERE h.加工单号=" + no + " AND (h.工单行号=" + line + " OR ISNULL(h.工单行号,0)=0) AND ISNULL(h.asp_cancel,'N')<>'Y'"
                + " AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'"
                + " AND ISNULL(s.shr,N'')=N'' ORDER BY h.id";
    }

    private static String pendingStock(JdbcTemplate db, String no, int line, String panel, String table) {
        var rows = db.queryForList(pendingStockSql(table,"?","?","?"),panel,no,line);
        return rows.isEmpty() ? "" : text(rows.getFirst(),"单据编号");
    }

    /** 已入库行在最后一项业务办完后重试。退料或历史补签不反向打开现有结案。 */
    static void retry(JdbcTemplate db, String no, int line, String user) {
        var ids = db.queryForList("SELECT p.id FROM dbo.plang p WITH (UPDLOCK, ROWLOCK)"
                + " WHERE p.pl_no=? AND p.pl_xc=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                + " AND p.pl_sl>0 AND ISNULL(p.rk_sl,0)+" + PlangClose.replenishedQty("p")
                + ">=p.pl_sl AND " + PlangClose.notClosed("p"), Long.class,no,line);
        if (ids.size()==1) sync(db,ids.getFirst(),user);
    }

    static void afterMixConfirmation(JdbcTemplate db, String docNo, String user) {
        var rows = db.queryForList("SELECT DISTINCT 工单号,工单行号 FROM dbo.wo_mixing_list"
                + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'",docNo);
        for (var row : rows) retry(db,text(row,"工单号"),number(row,"工单行号"),user);
    }

    /** 弃审或删除前锁定关联行，避免生成无法重审的草稿或无法重发的申请。
     *  旧单没有行号时，按结案待办相同的范围核对。没有存活工单的遗留草稿仍可清理。 */
    static void requireMaterialCorrectionAllowed(JdbcTemplate db, String panel, String docNo) {
        if (!"MATERIAL_OUT".equals(panel)) return;
        var rows = db.queryForList("""
                SELECT p.pl_no,p.pl_xc,%s AS 已结案
                FROM dbo.bd_material_out h
                JOIN dbo.plang p WITH (UPDLOCK, ROWLOCK) ON p.pl_no=h.加工单号
                    AND (p.pl_xc=h.工单行号 OR ISNULL(h.工单行号,0)=0)
                WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(p.asp_cancel,'N')<>'Y'
                  AND NULLIF(LTRIM(RTRIM(h.加工单号)),N'') IS NOT NULL ORDER BY p.id
                """.formatted(PlangClose.closedFlag("p")), docNo);
        for (var row : rows) {
            if ("Y".equals(row.get("已结案")))
                throw new IllegalStateException("生产领料单 " + docNo + " 对应工单 " + text(row,"pl_no")
                        + " 第 " + number(row,"pl_xc") + " 行已结案，请先取消工单结案");
        }
    }

    static void afterMaterialAudit(JdbcTemplate db, String panel, String docNo, String user) {
        materialChanged(db,panel,docNo,user,true);
    }

    static void afterMaterialVoid(JdbcTemplate db, String panel, String docNo, String user) {
        materialChanged(db,panel,docNo,user,false);
    }

    private static void materialChanged(JdbcTemplate db, String panel, String docNo, String user, boolean audit) {
        boolean issue = "MATERIAL_OUT".equals(panel);
        if (!issue && !"MATERIAL_RET".equals(panel)) return;
        String table = issue ? "bd_material_out" : "bd_material_ret";
        var rows = db.queryForList("SELECT 加工单号,工单行号 FROM dbo." + table
                + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'",docNo);
        for (var row : rows) {
            String no = text(row,"加工单号");
            int line = number(row,"工单行号");
            if (no.isEmpty()) continue;
            // 旧单只带工单号时，单行可唯一确定。多行不得把发料记到猜测的行上。
            var lines = line > 0 ? java.util.List.of(line) : db.queryForList(
                    "SELECT pl_xc FROM dbo.plang WITH (UPDLOCK,ROWLOCK) WHERE pl_no=?"
                            + " AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY pl_xc", Integer.class,no);
            if (audit && issue) {
                if (lines.size()!=1) throw new IllegalStateException("生产领料单 " + docNo + " 请先明确工单行号");
                ProductionOrderGuard.requireActive(db,no,lines.getFirst());
            }
            for (int xc : lines) retry(db,no,xc,user);
        }
    }
}
