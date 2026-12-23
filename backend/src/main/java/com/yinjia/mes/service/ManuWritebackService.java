package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 生产工单执行回填(2026-09-27 切 plang + scjl,参考库原始口径)。
 *
 * <p>参考库标准(docs/design/参考库生产管理盘点-表结构与逻辑实现.md §1.2/§3.1-3.2):
 * <ul><li>完工即入库:inh(bz1='生产入库') 审核后回写工单 rk_sl 入库数量 + rk_no 入库单号,
 *     并回写 **scjl.post_no**(实测 RK2608260004);</li>
 * <li>生产领料:outh(bz1='生产领料') 审核后回写工单 ll_no2 领料单号(实测 LL2608260002)。</li></ul>
 *
 * <p>实现口径:**重算式回填**——以"该工单名下全部已审核且未作废的入库/领料单"为真源重算,
 * 审核与弃审同一重算 → 对称幂等。
 *
 * <p><b>行标识 = 工单号 + 工单行号</b>(用户口径 2026-10-15「工单号+工单行号确定当前唯一工单,
 * 各个工单的进程、流程追溯都这样实现,都需要这两个进行确定」):
 * <ul><li>入库数量 {@code rk_sl} = **归属本行号**的已审入库单实收合计(2026-10-15 改;
 *     原来把整单入库总额 FIFO 摊到各批次行 ⇒ 同单多行之间入库量互相串);
 *     行号空/0 的老单仍按 FIFO 分摊(旧行为,只是不再整单一把摊);</li>
 * <li>领料单号 {@code ll_no2} 按行回写(2026-10-09);无行号老单按工单级兜底写全部行;</li>
 * <li>入库单号/完工日期(cp_date2 首次入库当日,不因冲回清空)按行写;scjl.post_no 回填该工单报工行。</li></ul>
 * 锚点:bd_finish_in/bd_material_out.加工单号 + **工单行号**(选单/切炭双出口均写入)。
 */
@Service
public class ManuWritebackService {

    private final JdbcTemplate jdbc;
    /** 结案重算(2026-10-15):入库数量变化后按「组装成品检验已审核 + 入库≥排产」重算 plang.ja。
     *  依赖方向 ManuWritebackService → ProcessTaskService → ScheduleBoardService,无环。 */
    private final ProcessTaskService processTask;

    public ManuWritebackService(JdbcTemplate jdbc, ProcessTaskService processTask) {
        this.jdbc = jdbc;
        this.processTask = processTask;
    }

    /** 审核 hook:入库/领料单审核后重算对应工单回填列 */
    public void post(String panelCode, String docNo, String user) {
        refresh(panelCode, docNo, user);
    }

    /** 弃审 hook:同一重算(该单退出已审核集合,数量/单号随之回收) */
    public void unpost(String panelCode, String docNo, String user) {
        refresh(panelCode, docNo, user);
    }

    private void refresh(String panelCode, String docNo, String user) {
        if (!"FINISH_IN".equals(panelCode) && !"MATERIAL_OUT".equals(panelCode)) return;
        String contract = contractOf(panelCode, docNo);
        if (contract == null || contract.isBlank()) return;   // 未挂工单的普通入库/出库不回填
        if ("FINISH_IN".equals(panelCode)) refreshReceipt(contract, docNo, user);
        else refreshPickList(contract, user);
    }

    /** 单据头上的加工单号 */
    private String contractOf(String panelCode, String docNo) {
        String tbl = "FINISH_IN".equals(panelCode) ? "bd_finish_in" : "bd_material_out";
        List<String> r = jdbc.query("SELECT 加工单号 FROM " + tbl + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                (rs, i) -> rs.getString(1), docNo);
        return r.isEmpty() ? null : r.get(0);
    }

    /**
     * 完工入库回填(**按工单行**,2026-10-15 用户口径「工单号+工单行号确定当前唯一工单」)。
     *
     * <p>行标识 = **工单号 + 工单行号**({@code bd_finish_in.工单行号} = {@code plang.pl_xc})。
     * 该行 rk_sl = **归属本行号**的已审核 FINISH_IN 实收合计;行号空/0 的老单(粒度修正前生成的)
     * 仍按 **FIFO 分摊**(先补前批至排产量、余量进后批)—— 与旧行为一致,只是不再"整单一把摊"。
     * rk_no 仅展示本行最近的完整单号。全量算数量，不因展示列长度截断数量。
     * scjl.post_no 是报工弃审依据，与工单行的入库数量共用同一份分摊结果。
     */
    private void refreshReceipt(String contract, String docNo, String user) {
        Integer changed = jdbc.queryForObject(
                "SELECT ISNULL(工单行号,0) FROM dbo.bd_finish_in WHERE 单据编号=?", Integer.class, docNo);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, ISNULL(pl_xc,0) AS xc, ISNULL(pl_sl,0) AS pl_sl, ISNULL(rk_sl,0) AS rk_sl,"
                        + " ISNULL(rk_no,N'') AS rk_no,"
                        + " COL_LENGTH('dbo.plang','rk_no') AS workBytes,"
                        + " COL_LENGTH('dbo.plang_pc','rk_no') AS scheduleBytes"
                        + " FROM dbo.plang WITH (UPDLOCK,ROWLOCK)"
                        + " WHERE pl_no = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY pl_xc, [批次号]", contract);
        List<Map<String, Object>> docs = jdbc.queryForList(
                "SELECT h.[单据编号] AS no, ISNULL(h.[工单行号], 0) AS xc,"
                        + " ISNULL((SELECT SUM(l.实收数量) FROM bl_finish_in l"
                        + "   WHERE l.单据编号 = h.单据编号 AND ISNULL(l.asp_cancel,'N') <> 'Y'), 0) AS qty"
                        + " FROM bd_finish_in h"
                        + " JOIN yj_doc_status s ON s.panel_code = 'FINISH_IN' AND s.doc_no = h.[单据编号]"
                        + " WHERE h.[加工单号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + " AND NULLIF(s.shr,N'') IS NOT NULL AND ISNULL(s.canceled,'N') <> 'Y'"
                        + " ORDER BY h.[单据编号] DESC", contract);
        var receipts = allocate(rows, docs);
        for (Map<String, Object> row : rows) {
            int xc = (int) numOr(row.get("xc"));
            // 有精确行号时，另一行的历史差异不属于本次审核/弃审。仅无行号单才会改变 FIFO 分摊。
            if (!targets(changed, xc)) continue;
            var receipt = receipts.get(xc);
            double rk = receipt.qty();
            String noList = receiptNos(receipt, row);
            boolean qtyChanged = Math.abs(numOr(row.get("rk_sl")) - rk) > 0.00001;
            boolean affected = (changed != null && changed == xc) || qtyChanged;
            if (!affected && noList.equals(row.get("rk_no"))) continue;
            jdbc.update("UPDATE dbo.plang SET rk_sl = ?, yl = ISNULL(xq_sl,0) - ISNULL(pl_sl,0), rk_no = ?,"
                            + " cp_date2 = COALESCE(cp_date2, CASE WHEN ? > 0 THEN CAST(GETDATE() AS date) END),"
                            + " asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                    rk, noList.isEmpty() ? null : noList, rk, user, row.get("id"));
            if (affected) processTask.syncCloseState(((Number) row.get("id")).longValue(), user);
            else WorkOrderScheduleRecord.sync(jdbc, row.get("id"), user);
            // 带行号优先，老报工从排产行找回行号。多行工单缺少两个锚点时不猜。
            jdbc.update("""
                    UPDATE s SET post_no=? FROM dbo.scjl s
                    LEFT JOIN dbo.plang_pc pc ON pc.id=s.gd_id AND pc.pl_no=s.gldh
                    WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y'
                      AND COALESCE(NULLIF(s.[工单行号],0),NULLIF(pc.pl_xc,0),?)=?
                    """, receipt.nos().isEmpty() ? null : receipt.nos().getFirst(),
                    contract, rows.size() == 1 ? xc : -1, xc);
        }
    }

    record Receipt(double qty, List<String> nos) {}

    // 旧库 rk_no 为 nvarchar(30)，新建库为 nvarchar(60)。排产同步也复制此列。
    static String receiptNos(Receipt receipt, Map<String, Object> row) {
        int limit = 60;
        for (String key : List.of("workBytes", "scheduleBytes")) {
            // COL_LENGTH 返回字节数，nvarchar(max) 为 -1，元数据不可见时兼容旧库。
            int bytes = row.get(key) instanceof Number n ? n.intValue() : 60;
            if (bytes > 0) limit = Math.min(limit, bytes / 2);
        }
        return joinNos(receipt.nos(), limit);
    }

    static boolean targets(Integer changed, int line) {
        return changed != null && (changed == 0 || changed == line);
    }

    /** 旧版把其他行单号写进本行。弃审前只纠正能证明串行的记录，无法归属的历史单保留原保护。 */
    void correctCrossLineLink(String reportNo) {
        jdbc.update("""
                UPDATE s SET post_no = ownDoc.单据编号
                FROM dbo.scjl s
                JOIN dbo.bd_finish_in wrongDoc ON wrongDoc.单据编号=s.post_no AND wrongDoc.加工单号=s.gldh
                OUTER APPLY (
                    SELECT TOP 1 h.单据编号 FROM dbo.bd_finish_in h
                    JOIN dbo.yj_doc_status st ON st.panel_code='FINISH_IN' AND st.doc_no=h.单据编号
                    WHERE h.加工单号=s.gldh AND (h.工单行号=s.工单行号 OR ISNULL(h.工单行号,0)=0)
                      AND ISNULL(h.asp_cancel,'N')<>'Y' AND NULLIF(st.shr,N'') IS NOT NULL
                      AND ISNULL(st.canceled,'N')<>'Y' ORDER BY h.单据编号 DESC
                ) ownDoc
                WHERE s.报工单号=? AND ISNULL(s.asp_cancel,'N')<>'Y'
                  AND s.工单行号>0 AND wrongDoc.工单行号>0 AND wrongDoc.工单行号<>s.工单行号
                """, reportNo);
    }

    /** 工单行升序、入库单倒序。无行号单仍按原 FIFO 分摊，单号也只写入实际分到数量的行。 */
    static Map<Integer, Receipt> allocate(List<Map<String, Object>> rows, List<Map<String, Object>> docs) {
        Map<Integer, Receipt> result = new LinkedHashMap<>();
        double previous = 0;
        for (var row : rows) {
            int xc = (int) numOr(row.get("xc"));
            double cap = Math.max(0, numOr(row.get("pl_sl")));
            double legacy = 0, qty = 0;
            var nos = new ArrayList<String>();
            for (var doc : docs) {
                int source = (int) numOr(doc.get("xc"));
                double part = numOr(doc.get("qty"));
                if (source == 0) {
                    double start = legacy;
                    legacy += part;
                    part = Math.min(legacy, previous + cap) - Math.max(start, previous);
                    if (part <= 0) continue;
                } else if (source != xc) continue;
                qty += part;
                nos.add(String.valueOf(doc.get("no")));
            }
            previous += cap;
            result.put(xc, new Receipt(qty, nos));
        }
        return result;
    }

    /**
     * 生产领料回填(**按工单行**,2026-10-09 随「转领料单」粒度修正):
     * 行标识 = **工单号 + 工单行号**(用户口径 2026-10-15:「工单号加工单行号作为标识,每个独立进行」)。
     * 领料单头带 工单行号(= plang.pl_xc)⇒ 该行号的领料单号只写**该行号**的 ll_no2(工单列表逐行点亮);
     * 工单行号 空/0 的老单(手工建的 / 粒度修正前生成的)按**工单级**兜底写该单全部行 —— 旧行为不变。
     * 重算式:某行没有任何已审核领料单 → 清空(弃审对称回收)。
     *
     * <p>**一张工单可开多张领料单**(用户口径 2026-10-18)—— 该行的单号**不再截 3 张**:
     * 全部已审核单号按单号倒序(新→旧)写入 ll_no2;
     * ⚠ 列宽 nvarchar(400)(migrate-material-out-multi-pick-20261018.sql 已同批加宽:
     * plang 原 60、镜像表 plang_pc 原 30),装不下时保留**最近的若干张**,不截半截单号。
     */
    private void refreshPickList(String contract, String user) {
        List<Map<String, Object>> docs = jdbc.queryForList(
                "SELECT TOP 200 h.[单据编号] AS no, ISNULL(h.[工单行号], 0) AS xc FROM bd_material_out h"
                        + " JOIN yj_doc_status s ON s.panel_code = 'MATERIAL_OUT' AND s.doc_no = h.[单据编号]"
                        + " WHERE h.[加工单号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + " AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N') <> 'Y'"
                        + " ORDER BY h.[单据编号] DESC", contract);
        Map<Integer, List<String>> byXc = new LinkedHashMap<>();   // 工单行号 -> 该行全部已审核单号(新→旧)
        List<String> general = new ArrayList<>();                  // 工单级(无行号)老单
        for (Map<String, Object> d : docs) {
            String no = String.valueOf(d.get("no"));
            int xc = (int) numOr(d.get("xc"));
            if (xc == 0) {
                general.add(no);
                continue;
            }
            byXc.computeIfAbsent(xc, k -> new ArrayList<>()).add(no);
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, ISNULL(pl_xc, 0) AS xc FROM dbo.plang WHERE pl_no = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                contract);
        for (Map<String, Object> row : rows) {
            List<String> nos = byXc.get((int) numOr(row.get("xc")));
            if (nos == null || nos.isEmpty()) nos = general;   // 该行没有专属领料单 ⇒ 工单级老单兜底
            String noList = joinNos(nos, LL_NO2_MAX - 8);
            jdbc.update("UPDATE dbo.plang SET ll_no2 = ?, asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                    noList.isEmpty() ? null : noList, user, row.get("id"));
            WorkOrderScheduleRecord.sync(jdbc, row.get("id"), user);
        }
    }

    /** ll_no2 列宽(nvarchar(400))—— 预留 8 字符余量,装不下就只保留最近几张,不写半截单号 */
    private static final int LL_NO2_MAX = 400;

    /** 单号清单(新→旧)按列宽拼成 "CL-…,CL-…";超出列宽时保留最近的若干张 */
    static String joinNos(List<String> nos, int limit) {
        StringBuilder sb = new StringBuilder();
        for (String no : nos) {
            if (no == null || no.isBlank()) continue;
            int add = (sb.length() == 0 ? 0 : 1) + no.length();
            if (sb.length() + add > limit) break;
            if (sb.length() > 0) sb.append(',');
            sb.append(no);
        }
        return sb.toString();
    }

    private static double numOr(Object o) {
        if (o == null) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return 0; }
    }
}
