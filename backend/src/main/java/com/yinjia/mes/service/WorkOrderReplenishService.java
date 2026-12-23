package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 生产工单「补工单」(2026-12-09)。
 *
 * <p><b>用户口径</b>:「当前生产工单最后一个工序完成后产生的产成品入库单和当前的这个生产工单需求量
 * 不对应的时候,需要能增加一个补工单的功能,相当于新建一个工单补充这个工单量」。</p>
 *
 * <p><b>为什么不是切单</b>:切单是「从**已排产量**里切走」(父单 pl_sl/xq_sl 同步核减,
 * 见 {@link WorkOrderSplitService#split}),可切上限 = 排产 − max(已入库, 已完工报工);
 * 原单已经完工时上限为 0,根本切不出来。补产要的是「原单保留真实完工账 + 另建一张单补缺口」。</p>
 *
 * <p><b>口径(已与用户确认)</b>:</p>
 * <ul>
 *   <li>缺口 = <b>需求数量 xq_sl − 已审核入库数量 rk_sl</b>(页面「需求数量/入库数量」同口径,
 *       同时覆盖短产与不合格扣减);「原计划的订单数量」就是行上的需求数量,切过单的按本行需求算;</li>
 *   <li>补工单 = <b>独立新工单(新 GD 号)</b>,写 {@code 是否补工单='Y'} + {@code 补工单来源工单号/来源行id};
 *       产品/客户/规格/单位/交期/批次/工艺路线沿用原行;不带 od_no(不占销售订单占用);</li>
 *   <li><b>原单数量不动</b>;原单结案口径扩成「入库 + 补产计划量 ≥ 排产」
 *       (PlangClose / ProcessTaskService.syncCloseState / 手工结案三处同源);</li>
 *   <li>补产数量 = **缺口全额**(v1 不做半补 —— 原单结案按「有补工单计划量」闭合,减量补会让原单提前结案);</li>
 *   <li>门槛:该行必须有**已审核**产成品入库单(缺口才定稿)、且**没有**未审核入库单;
 *       已有存活的补工单时拒绝重复补(先作废/删除原补工单)。</li>
 * </ul>
 *
 * <p>补工单本身走正常排产/报工/检验/入库/结案 —— 新建时按路线建工序台账并出首件/出货检验(功能)草稿,
 * 与「新增生产工单」同一套入口({@link WorkOrderCreateService} 的依赖服务),不另起一套规则。</p>
 */
@Service
public class WorkOrderReplenishService {

    private static final Logger log = LoggerFactory.getLogger(WorkOrderReplenishService.class);

    private static final String LOG_PANEL = "生产工单";

    private final JdbcTemplate jdbc;
    private final FormNoService formNo;
    private final ProcessTaskService processTask;
    private final QuickScheduleService quickSchedule;
    /** 建工单即出过程检验单(首件 + 出货检验(功能)):补工单也是新工单,同一口径(2026-12-03) */
    private final WorkOrderInspDraftService inspDrafts;

    public WorkOrderReplenishService(JdbcTemplate jdbc, FormNoService formNo, ProcessTaskService processTask,
                                     QuickScheduleService quickSchedule, WorkOrderInspDraftService inspDrafts) {
        this.jdbc = jdbc;
        this.formNo = formNo;
        this.processTask = processTask;
        this.quickSchedule = quickSchedule;
        this.inspDrafts = inspDrafts;
    }

    // ────────────────────────── 预览(前端弹窗) ──────────────────────────

    /**
     * 补工单预览:缺口 / 已补 / 待补 + 可补门槛 + 原单信息。
     *
     * <p>门槛与 {@link #create} 完全同一套判据(不在前端各写一份):前端只负责显示与禁用按钮。</p>
     */
    public Map<String, Object> preview(Map<String, Object> req) {
        long rowId = rowIdOf(req);
        Map<String, Object> p = loadRow(rowId);
        double xq = num(p.get("xq_sl"));
        double rk = num(p.get("rk_sl"));
        double gap = round(Math.max(0d, xq - rk));
        double rep = replenishedQty(rowId);
        double remaining = round(Math.max(0d, gap - rep));
        int auditedFin = countFin(rowId, true);
        int openFin = countFin(rowId, false);
        String reason = blockReason(p, gap, rep, auditedFin, openFin);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", rowId);
        out.put("工单号", str(p.get("pl_no")));
        out.put("工单行号", (int) num(p.get("pl_xc")));
        out.put("批次号", str(p.get("批次号")));
        out.put("产品编码", str(p.get("dm")));
        out.put("产品名称", str(p.get("mc")));
        out.put("规格型号", str(p.get("gg")));
        out.put("生产线", str(p.get("scx")));
        out.put("客户", str(p.get("khdm")));
        out.put("需求数量", round(xq));
        out.put("排产数量", round(num(p.get("pl_sl"))));
        out.put("入库数量", round(rk));
        out.put("缺口数量", gap);
        out.put("已补产数量", rep);
        out.put("待补产数量", remaining);
        out.put("已审核入库单", auditedFin);
        out.put("未审核入库单", openFin);
        out.put("是否补工单", "Y".equalsIgnoreCase(str(p.get("is_rep"))) ? "Y" : "N");
        out.put("可补", reason == null);
        out.put("不可补原因", reason == null ? "" : reason);
        return out;
    }

    // ────────────────────────── 建补工单 ──────────────────────────

    /**
     * 建一张补工单(独立新 GD 号)承接欠产数量。
     *
     * @param body {行id 或 工单号+工单行号, 补产数量?(不传=缺口全额), 交期?, 备注?, 结案原单?(true=建完顺手结案原单)}
     * @param user 当前账号(取号 + 审计留痕)
     * @return {新工单号, 行id, 补产数量, 来源工单号, 来源行id, 原单已结案, 提示}
     */
    @Transactional
    public Map<String, Object> create(Map<String, Object> body, String user) {
        Map<String, Object> b = body == null ? Map.of() : body;
        long rowId = rowIdOf(b);
        Map<String, Object> p = loadRow(rowId);
        String plNo = str(p.get("pl_no"));
        int plXc = (int) num(p.get("pl_xc"));
        String route = str(p.get("route"));

        double xq = num(p.get("xq_sl"));
        double rk = num(p.get("rk_sl"));
        double gap = round(Math.max(0d, xq - rk));
        double rep = replenishedQty(rowId);
        int auditedFin = countFin(rowId, true);
        int openFin = countFin(rowId, false);
        String reason = blockReason(p, gap, rep, auditedFin, openFin);
        if (reason != null) throw new IllegalStateException(reason);

        // 数量:不传=缺口全额;传了也必须等于缺口(不做半补 —— 原单结案按补工单计划量闭合)
        double qty = num(b.get("补产数量"));
        if (qty <= 0.0001) qty = gap;
        qty = round(qty);
        if (Math.abs(qty - gap) > 0.0001) {
            throw new IllegalStateException("补产数量必须等于待补数量 " + trim(gap)
                    + "(需求 " + trim(xq) + " − 已入库 " + trim(rk) + ");本版不做半补,如需分次请先处理完本次补产");
        }

        // 工艺路线:补工单要能正常排产/报工 ⇒ 必须有已审核路线(与新增/订单结转同一道闸门)
        if (route.isEmpty()) {
            throw new IllegalStateException("原工单 " + plNo + "#" + plXc
                    + " 没有工艺路线,不能补工单;请先在工单上补工艺路线");
        }
        quickSchedule.requireRouteAudited(route);

        String newNo = formNo.next("GD", user);
        Timestamp cpDate = (Timestamp) p.get("cp_date");
        // 交期可改(默认继承原行);只认 yyyy-MM-dd,与新增生产工单同一输入口径
        String due = str(b.get("交期"));
        if (!due.isEmpty()) {
            try {
                cpDate = Timestamp.valueOf(java.time.LocalDate.parse(due.length() >= 10 ? due.substring(0, 10) : due)
                        .atStartOfDay());
            } catch (Exception e) {
                throw new IllegalArgumentException("交期格式应为 yyyy-MM-dd:" + due);
            }
        }
        String memo = str(b.get("备注"));
        String reasonText = "补工单:来源 " + plNo + "#" + plXc + " 欠产 " + trim(gap)
                + "(需求 " + trim(xq) + " − 已入库 " + trim(rk) + ")"
                + (memo.isEmpty() ? "" : ";" + memo);

        jdbc.update("INSERT INTO dbo.plang (comm, pl_no, pl_xc, pl_date, khdm, dm, mc, gg, jldw,"
                        + " xq_sl, pl_sl, yl, cp_date, st_date, lot_no, od_no, od_xc, ja, asp_cancel,"
                        + " asp_user1, asp_time1, [批次号], [工艺路线], bz,"
                        + " [是否补工单], [补工单来源工单号], [补工单来源行id])"
                        + " VALUES (?, ?, 1, GETDATE(), ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, NULL, NULL, N'N', N'N',"
                        + " ?, SYSDATETIME(), NULL, ?, ?, N'Y', ?, ?)",
                str(p.get("comm")), newNo, str(p.get("khdm")), str(p.get("dm")), str(p.get("mc")),
                str(p.get("gg")), str(p.get("jldw")), qty, qty,
                cpDate, str(p.get("lot_no")), user, route, reasonText, plNo, rowId);
        Long newId = jdbc.queryForObject(
                "SELECT TOP 1 id FROM dbo.plang WHERE pl_no = ? AND pl_xc = 1"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", Long.class, newNo);
        if (newId == null) throw new IllegalStateException("补工单已建但取行id失败,请刷新列表核对:" + newNo);

        // 工序台账(与新增/订单结转同口径;失败不阻断建单 —— 台账可事后补)
        try {
            int n = processTask.ensureLedgerForWorkOrder(newNo, route, user);
            if (n > 0) log.info("[补工单] {} 按路线 {} 建工序台账 {} 道", newNo, route, n);
        } catch (Exception e) {
            log.warn("[补工单] {} 建工序台账失败(不阻断建单): {}", newNo, e.getMessage());
        }
        // 建工单即出过程检验单(首件 + 出货检验(功能)):与 WorkOrderCreateService / 切单同一口径
        try {
            inspDrafts.prepare(newId);
        } catch (Exception e) {
            log.warn("[补工单] {} 预建过程检验单失败(不阻断建单): {}", newNo, e.getMessage());
        }

        logUsage(user, "补工单", newNo, 1);
        logUsage(user, "补工单来源", plNo, plXc);

        // 可选:建完顺手结案原单(原单已可闭环时)
        boolean parentClosed = false;
        if (truthy(b.get("结案原单"))) parentClosed = closeIfSettled(rowId, user);

        log.info("[补工单] {}#{} 欠产 {} ⇒ 新工单 {} (补产 {}, 路线 {}, 原单结案={}) by {}",
                plNo, plXc, trim(gap), newNo, trim(qty), route, parentClosed, user);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("新工单号", newNo);
        out.put("行id", newId);
        out.put("补产数量", trim(qty));
        out.put("来源工单号", plNo);
        out.put("来源行id", rowId);
        out.put("原单已结案", parentClosed);
        out.put("提示", "已生成补工单 " + newNo + "(补产 " + trim(qty) + ");请到生产工单页勾选它排产"
                + (parentClosed ? ";原工单 " + plNo + "#" + plXc + " 已结案" : ""));
        return out;
    }

    // ────────────────────────── 内部 ──────────────────────────

    /** 可补门槛(预览与建单共用):返回 null = 可补;否则返回不可补原因 */
    private String blockReason(Map<String, Object> p, double gap, double rep, int auditedFin, int openFin) {
        if ("Y".equals(p.get("强制"))) return "工单已强制结案，请先取消结案";
        String plNo = str(p.get("pl_no"));
        int xc = (int) num(p.get("pl_xc"));
        if ("Y".equalsIgnoreCase(str(p.get("is_rep")))) {
            return "工单 " + plNo + "#" + xc + " 本身就是补工单,不能再补产(如仍欠产,请对该补工单再建补工单)";
        }
        if (gap <= 0.0001) {
            return "工单 " + plNo + "#" + xc + " 没有欠产缺口(需求 " + trim(num(p.get("xq_sl")))
                    + " / 已入库 " + trim(num(p.get("rk_sl"))) + "),不需要补工单";
        }
        if (openFin > 0) {
            return "工单 " + plNo + "#" + xc + " 还有 " + openFin
                    + " 张未审核的产成品入库单;请先审核/作废它们,否则缺口会偏大";
        }
        if (auditedFin <= 0) {
            return "工单 " + plNo + "#" + xc
                    + " 还没有已审核的产成品入库单;补产缺口要等入库单审核后才定稿(先让仓库审核入库单)";
        }
        if (rep > 0.0001) {
            return "工单 " + plNo + "#" + xc + " 已有补工单(补产 " + trim(rep)
                    + "),不能重复补;如需调整请先作废/删除原补工单";
        }
        return null;
    }

    /**
     * 该行未作废补工单的排产数量合计(与 {@link PlangClose#replenishedQty} 同一口径)。
     * 前端预览/建单守卫用它判断「已补/待补/重复补」。
     */
    private double replenishedQty(long rowId) {
        Double v = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(rc.pl_sl,0)),0) FROM dbo.plang rc"
                        + " WHERE ISNULL(rc.[是否补工单],N'N') = N'Y' AND rc.[补工单来源行id] = ?"
                        + " AND ISNULL(rc.asp_cancel,'N') <> 'Y'", Double.class, rowId);
        return v == null ? 0d : round(v);
    }

    /** 该行的产成品入库单数(按 加工单号 + 工单行号);audited=true 只数已审核,false 只数未审核(草稿/审批中) */
    private int countFin(long rowId, boolean audited) {
        Map<String, Object> p = loadRow(rowId);
        String wo = str(p.get("pl_no"));
        int xc = (int) num(p.get("pl_xc"));
        String st = audited
                ? " AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N') <> 'Y'"
                : " AND ISNULL(s.shr,'') = '' AND ISNULL(s.canceled,'N') <> 'Y'";
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.bd_finish_in f"
                        + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = N'FINISH_IN' AND s.doc_no = f.[单据编号]"
                        + " WHERE f.[加工单号] = ? AND ISNULL(f.[工单行号],0) = ?"
                        + " AND ISNULL(f.asp_cancel,'N') <> 'Y'" + st,
                Integer.class, wo, xc);
        return n == null ? 0 : n;
    }

    /** 原单此刻是否已闭环(入库 + 补产 ≥ 排产):是则写 ja='Y' 并留痕,返回 true */
    private boolean closeIfSettled(long rowId, String user) {
        Map<String, Object> p = loadRow(rowId);
        double plan = num(p.get("pl_sl"));
        double inQty = num(p.get("rk_sl"));
        double rep = replenishedQty(rowId);
        if (!(plan > 0) || inQty + rep + 0.0001 < plan) return false;
        jdbc.update("UPDATE dbo.plang SET ja = N'Y', asp_user2 = ?, asp_time2 = GETDATE()"
                + " WHERE id = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, rowId);
        WorkOrderScheduleRecord.sync(jdbc, rowId, user);
        logUsage(user, "结案(补产闭环)", str(p.get("pl_no")), (int) num(p.get("pl_xc")));
        return true;
    }

    /** 原工单行:优先 行id;否则 工单号+工单行号(与生产工单页一致的行身份) */
    private Map<String, Object> loadRow(long rowId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT p.id, ISNULL(p.comm,N'0') AS comm, p.pl_no, ISNULL(p.pl_xc,0) AS pl_xc,"
                        + " ISNULL(p.dm,N'') AS dm, ISNULL(p.mc,N'') AS mc, ISNULL(p.gg,N'') AS gg,"
                        + " ISNULL(p.jldw,N'') AS jldw, ISNULL(p.khdm,N'') AS khdm,"
                        + " ISNULL(p.xq_sl,0) AS xq_sl, ISNULL(p.pl_sl,0) AS pl_sl, ISNULL(p.rk_sl,0) AS rk_sl,"
                        + " ISNULL(p.ja,N'N') AS ja, ISNULL(p.[工艺路线],N'') AS route,"
                        + " ISNULL(p.[批次号],N'') AS 批次号, p.cp_date, ISNULL(p.lot_no,N'') AS lot_no,"
                        + " ISNULL(p.scx,N'') AS scx, ISNULL(p.[是否补工单],N'N') AS is_rep"
                        + " , CASE WHEN " + PlangClose.forced("p") + " THEN N'Y' END AS 强制 FROM dbo.plang p WITH (UPDLOCK) WHERE p.id = ? AND ISNULL(p.asp_cancel,'N') <> 'Y'", rowId);
        if (rows.isEmpty()) throw new IllegalStateException("工单行不存在或已作废(行id=" + rowId + ")");
        return rows.get(0);
    }

    private long rowIdOf(Map<String, Object> req) {
        Object rid = req.get("行id");
        if (rid != null && !String.valueOf(rid).isBlank() && !"null".equals(String.valueOf(rid))) {
            long id = (long) num(rid);
            if (id > 0) return id;
        }
        String no = str(req.get("工单号"));
        if (no.isEmpty()) throw new IllegalArgumentException("缺少工单行id(或 工单号+工单行号)");
        int xc = (int) num(req.get("工单行号"));
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 p.id FROM dbo.plang p WHERE p.pl_no = ? AND ISNULL(p.pl_xc,0) = ?"
                        + " AND ISNULL(p.asp_cancel,'N') <> 'Y' ORDER BY p.id", no, xc);
        if (rows.isEmpty()) throw new IllegalStateException("工单行不存在:" + no + "#" + xc);
        return ((Number) rows.get(0).get("id")).longValue();
    }

    /** 操作留痕(与切单同一张 yj_usage_log;失败不阻断业务) */
    private void logUsage(String user, String action, String docNo, Integer xc) {
        try {
            jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no,"
                            + " [工单行号], created_at)"
                            + " VALUES (?, ISNULL((SELECT real_name FROM yj_user WHERE username = ?), ?),"
                            + " N'生产', ?, ?, ?, ?, GETDATE())",
                    user, user, user, LOG_PANEL, action, docNo, xc);
        } catch (Exception ignore) { /* 留痕失败不阻断业务 */ }
    }

    private static boolean truthy(Object v) {
        if (v instanceof Boolean b) return b;
        String s = str(v);
        return "true".equalsIgnoreCase(s) || "1".equals(s) || "Y".equalsIgnoreCase(s);
    }

    private static double num(Object v) {
        if (v == null) return 0d;
        if (v instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(v).trim()); } catch (NumberFormatException e) { return 0d; }
    }

    private static double round(double v) {
        return Math.round(v * 10000d) / 10000d;
    }

    private static String trim(double v) {
        String s = java.math.BigDecimal.valueOf(round(v)).stripTrailingZeros().toPlainString();
        return s;
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }
}
