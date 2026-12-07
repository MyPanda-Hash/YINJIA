package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 生产排产域服务:销售订单 → 生产工单({@link #generateFromOrder}/{@link #createFromOrderLine},
 * SO_ORDER「生成生产工单」按钮),落 {@code plang},数量守恒靠 form_flow_link.linked_quantity。
 *
 * <p>2026-10-28:旧「生产加工单 MANU_ORDER」下架,原 {@code scheduleOne}(回写 bd_manu_order/bl_manu_order)
 * 一并删除 —— 排产单一入口是「快速排产 / 生产工单」页(Plang 单轨,见 ScheduleBoardService.assign)。
 * 本类不再承担排产回写。
 *
 * <p>🔴 2026-11-11 转单口径(用户拍板,**取代** 2026-10-31 的「一次转单一张新工单」,并修正当天第一版的
 * 「按转单批次发号」):<b>同一个销售订单始终用同一张工单号</b>,不同订单行陆续转进来就一行一行并进这张工单
 * (工单行号 {@code pl_xc} 各取自己的订单行号);只有**同一订单行重复转单**(该工单里已经有这一行了)
 * 或该订单已完全结案时才另取新工单号。
 * 用户原话:「同一个销售订单都应该为同一个工单号只是工单行号不同」「当前明明是同一个销售订单的订单结转,
 * 生成的生产工单号还是不同,要求同一个销售订单的工单号相同」。
 * 追溯仍靠 {@code od_no}(订单号)+ {@code od_xc}(订单行 id)+ {@code pl_xc}(=订单行号)。
 * 每行 需求数量/转单数量 都等于**该行本次转单数量**(不写整条订单行数量,避免需求重复计 —— 2026-10-30 报障)。
 *
 * <p>历史沿革(别再改回去):2026-09-27「同一销售订单共用工单(行号取 MAX+1)」→ 2026-10-31「一行一张
 * 工单号」→ 2026-11-11「按转单批次发号」→ 2026-11-11 修订「同一销售订单共用工单、行号=订单行号、
 * 重复行才开新单」。前两版都被用户报障推翻,判据见 {@link #resolveOrderWorkOrderNo}。
 *
 * <p>🔴 2026-11-08 用户口径(备品):订单结转页的「本次转单数量」**允许超过销售订单数量**
 * (备品场景);该数量由 UI 明确给出(qtyOverride>0)时按原值落工单,不再截断到剩余可转量,
 * 只有整单按行生成(qtyOverride 空)时才沿用「剩余全部」口径。详见
 * {@link #createFromOrderLine(String, String, Double, String, String)} 的 javadoc 与方法内注释。
 */
@Service
public class QuickScheduleService {

    private final JdbcTemplate jdbc;
    private final FormNoService formNo;
    private final PanelRegistry registry;
    private final QueryService queryService;
    private final ButtonService buttonService;
    private final VoucherFlowService voucherFlow;
    /** 工序任务(路线驱动,A 项):转工单即按工艺路线生成各工序任务 */
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(QuickScheduleService.class);
    private final ProcessTaskService processTask;
    /** 建工单即出过程检验单(首件 + 出货检验(功能),2026-12-03) */
    private final WorkOrderInspDraftService inspDrafts;

    public QuickScheduleService(JdbcTemplate jdbc, FormNoService formNo, PanelRegistry registry, QueryService queryService,
                                ButtonService buttonService, VoucherFlowService voucherFlow,
                                ProcessTaskService processTask, WorkOrderInspDraftService inspDrafts) {
        this.jdbc = jdbc;
        this.formNo = formNo;
        this.registry = registry;
        this.queryService = queryService;
        this.buttonService = buttonService;
        this.voucherFlow = voucherFlow;
        this.processTask = processTask;
        this.inspDrafts = inspDrafts;
    }

    // ────────────────────────── ① 销售订单 → 生产工单(一单可多次生成多张) ──────────────────────────

    /**
     * 整单按行生成工单草稿(**整单共用一张工单号**,增量:剩余为 0 的行跳过),
     * 返回新单号清单(去重,通常 1 个);支持同一行反复点击多次生成(该行已有工单行 ⇒ 另起一张新工单)。
     *
     * <p>2026-11-11 修订:工单号由 {@link #resolveOrderWorkOrderNo} 按**销售订单**解析 ——
     * 该订单已有未结案工单就把各行并进去(不再一行一张单号)。
     *
     * <p>2026-10-31:用户口径「销售订单 → 生产工单、生产工单 → 产成品入库单这两个保持原来的不变」
     * ⇒ 本链路**不进统一生单对话框**(不勾行、不填量),这里保持原实现不动。
     * 注:它经 {@code createFromOrderLine(...)} 的 4 参重载调用,而该重载传 route=null,
     * 会被 2026-10-16 加的「工艺路线须已审核」闸门拒绝 —— 这是既有行为,本次按用户要求未改
     * (转单以「订单结转」页为准,那里按行选路线)。
     */
    @Transactional
    @SuppressWarnings("unchecked")
    public List<String> generateFromOrder(String sourceNo, String user) {
        requireAudited(sourceNo);
        PanelRegistry.PanelDef soDef = registry.panel("SO_ORDER");
        Map<String, Object> src = queryService.loadOneDoc(soDef, sourceNo);
        Object detailObj = src.get("detail");
        List<Map<String, Object>> lines = new ArrayList<>();
        if (detailObj instanceof Map<?, ?> dm && dm.get("items") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) lines.add(new LinkedHashMap<>((Map<String, Object>) m));
        }
        if (lines.isEmpty()) throw new IllegalStateException("来源单据无明细行,不能生成生产工单");
        List<String> created = new ArrayList<>();
        for (Map<String, Object> line : lines) {
            String lineId = str(line.get("id"));
            if (lineId == null) continue;
            if (residual(sourceNo, lineId, line) <= 0.0001) continue;   // 剩余为 0:已生成的行跳过
            // 工单号由服务内部按「销售订单」解析(2026-11-11 修订):该订单的工单会被复用
            String plNo = createFromOrderLine(sourceNo, lineId, null, user, null, null);
            if (!created.contains(plNo)) created.add(plNo);            // 去重:同一单号只报一次
        }
        if (created.isEmpty()) throw new IllegalStateException("该订单明细行均已生成生产工单,无需重复生成(如需调整请先删除对应工单草稿)");
        return created;
    }

    /**
     * 订单行 → 工单行(**一张工单可含同一销售订单的多个订单行** —— 2026-11-11 修订口径,详见类注释):
     * <ul>
     *   <li><b>工单号</b>:默认由 {@link #resolveOrderWorkOrderNo} 按**销售订单**解析 —— 该订单已有工单且
     *       里面还没有这一订单行 ⇒ 并进去(返回那张单号);该订单还没工单、或这一订单行已经在里面
     *       (= 同一行重复转单/备品追加)⇒ 取新号(GD-YYYY-MM-NNNN,{@link FormNoService});</li>
     *   <li><b>工单行号 pl_xc = 订单行号</b>({@code bl_so_order.行号});并入已有工单时若该行号已被占用
     *       (只可能来自订单行号为空/重复的历史脏数据),改用 MAX(pl_xc)+1 并告警 —— 键是 工单号#行号,
     *       撞号会把占用链/工序台账混成一条;</li>
     *   <li><b>订单追溯</b>:{@code od_no = 销售订单号},{@code od_xc = 订单行 id}(沿用历史口径,
     *       工单列表/追溯按它 join 出「订单行号」);{@code pl_xc} 本身即订单行号 ⇒ 工单自带订单号+订单行号;</li>
     *   <li><b>数量</b>:{@code xq_sl(需求) = pl_sl(转单) = 本行本次转单数量},{@code yl(余量)=0}
     *       —— 不写整条订单行数量,同一订单行分多次转不会重复计需求(2026-10-30 用户报障);</li>
     *   <li>占用链仍是行级 form_flow_link(SO 订单行 → 本工单行,键 pl_no#pl_xc,数量 = 本行本次转单数量),
     *       订单结转页「已排产/剩余数量」口径不变。</li>
     * </ul>
     * 严格「已审核」闸门;剩余=行数量−各通道占用。
     *
     * <p>🔴 2026-11-08 用户口径(备品):行上**明确给出本次转单数量**(qtyOverride>0,订单结转页 生单数量)
     * 时,允许该数量**超过销售订单数量 / 剩余可转数量**(备品),原样落库、不再 Math.min 截断、不再报
     * 「超过剩余可转数量」,剩余为负/0 的行上给了数量也允许追加(备品追加);qtyOverride 为空/<=0
     * (SO_ORDER 按钮整单按行生成)时保持原口径:qty=residual,residual<=0 报「已全部转出」。
     * 实现见方法体内 2026-11-08 注释段。
     * 数据源单轨:不再写 bd_manu_order。SO_ORDER「生成生产工单」按钮与订单结转页共用本实现。
     */
    @Transactional
    /** 4 参重载(不指定路线):路线取产品绑定 → 否则默认 GY-CB-STD */
    public String createFromOrderLine(String sourceNo, String lineId, Double qtyOverride, String user) {
        return createFromOrderLine(sourceNo, lineId, qtyOverride, user, null);
    }

    /**
     * @param route 订单结转时选择的工艺路线(2026-10-05 用户口径:在**订单结转**处选路线);
     *              空 = 回退产品档案绑定(bs_inv.工艺路线)→ 否则默认 GY-CB-STD
     */
    public String createFromOrderLine(String sourceNo, String lineId, Double qtyOverride, String user, String route) {
        return createFromOrderLine(sourceNo, lineId, qtyOverride, user, route, null);
    }

    /**
     * @param plNo 目标工单号:**空 = 交给 {@link #resolveOrderWorkOrderNo} 按销售订单解析**
     *             (该订单已有工单就并进去,同一订单行重复转单才取新号 —— 2026-11-11 修订口径);
     *             非空 = 强制追加进该工单(目前仅生成器/运维工具显式指定时使用)
     * @return 本行实际落库的工单号
     */
    public String createFromOrderLine(String sourceNo, String lineId, Double qtyOverride, String user,
                                      String route, String plNo) {
        requireAudited(sourceNo);
        // 🔴 工艺路线必须审核完成后才能被使用(2026-10-16 用户口径「当前能工艺路线需要被
        //   审核完成后才能被使用」)。拦住的是**生成工单这一步**：订单结转/快速排产选定的路线
        //   若未审核，直接拒绝 —— 否则未评审的工序/换算率/质检配置会一路带到工单、报工、入库。
        //   ⚠ 只拦"转工单"，不拦已在产的老工单(它们投产时按当时口径建的，见
        //     tools/migrate-route-must-audited-20261016.sql 的存量基线补齐)。
        //   空路线也一并拦(与 OrderConvertService 的前置提示同口径，这里是服务端兜底，
        //   防直连 /px/callButton 绕过前端校验)。
        if (route == null || route.isBlank()) {
            throw new IllegalStateException("未选择工艺路线，不能转工单;请先在订单结转处选择工艺路线");
        }
        requireRouteAudited(route.trim());
        // 订单行直查表(不走面板标签映射);来源单头取 客户编码;行号带 id 序兜底(历史行 行号 可能为空)
        Map<String, Object> line = jdbc.queryForMap(
                "SELECT l.[存货编码], ISNULL(l.[存货名称],N'') AS 存货名称, ISNULL(l.[规格型号],N'') AS 规格型号,"
                        + " ISNULL(l.[数量],0) AS 数量, ISNULL(l.[销售单位],N'') AS 销售单位, ISNULL(l.[批次号],N'') AS 批次号,"
                        + " ISNULL(o.[客户编码],N'') AS 客户编码,"
                        + " ISNULL(l.[行号], (SELECT COUNT(*) FROM bl_so_order x WHERE x.[单据编号]=l.[单据编号]"
                        + "   AND ISNULL(x.asp_cancel,'N')<>N'Y' AND x.[id]<=l.[id])) AS 行号,"
                        + " CONVERT(varchar(10), ISNULL(l.[预计交货日期], o.[预计交货日期]), 120) AS 交货日期"
                        + " FROM bl_so_order l JOIN bd_so_order o ON o.[单据编号] = l.[单据编号]"
                        + " WHERE l.[单据编号] = ? AND l.[id] = ?", sourceNo, Integer.parseInt(lineId));
        Double manu = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(linked_quantity,0)),0) FROM form_flow_link"
                        + " WHERE source_panel_code='SO_ORDER' AND source_line_key=?"
                        + " AND target_panel_code IN ('MANU_ORDER','PLANG') AND link_status='ACTIVE'",
                Double.class, sourceNo + "#" + lineId);
        // 2026-10-08:原「SO_ORDER → PU_REQ(请购单)」也占剩余量的口径随请购单下架移除 ——
        // 订单行的剩余可转量现在只看 工单/排产(MANU_ORDER/PLANG)的占用
        double demand = Num.of(line.get("数量"));
        double residual = demand - (manu == null ? 0 : manu);
        // 🔴 2026-11-08 用户口径(备品):「本次转单数量」允许**超过销售订单数量**。
        //   ① 行上明确给了数量(订单结转页传 生单数量 ⇒ qtyOverride>0)⇒ **以它为准原样落库**:
        //      不再 Math.min 截断到剩余量、不再报「超过剩余可转数量」;剩余为负/0(该行已转满)
        //      也允许追加 —— 这正是备品场景(备注:备品追加),超出部分同样计入本行占用
        //      (form_flow_link.linked_quantity 落**实际转单量**,见下方 linkLine 调用)。
        //   ② qtyOverride 为空/<=0(SO_ORDER 按钮整单按行生成 generateFromOrder 传 null)⇒ 保持原口径:
        //      qty = residual,residual<=0 报「已全部转出」(整单生成不允许凭空多转)。
        boolean uiQty = qtyOverride != null && qtyOverride > 0;
        double qty;
        if (uiQty) {
            qty = qtyOverride;
            if (qty > residual + 0.0001) {
                log.info("[订单结转] 备品转单(2026-11-08 口径):订单 {}#{} 本次转单 {} 超过剩余可转 {}",
                        sourceNo, lineId, qty, residual);
            }
        } else {
            if (residual <= 0.0001) {
                throw new IllegalStateException("该订单行已全部转出(剩余可转数量 0)");
            }
            qty = residual;
        }
        if (qty <= 0) throw new IllegalStateException("生单数量必须大于 0");
        // ── 工单号 / 行号 / 数量(2026-11-11 修订口径,口径说明见类注释与方法 javadoc)──────────
        // 工单号按**销售订单**发(不再按转单批次发):
        //   · 该订单已有工单、且里面**还没有这一订单行** ⇒ 并入该工单(不同订单行无论分几次转都是同一个号);
        //   · 该订单还没有工单,或候选工单里都已有这一订单行(= 同一行重复转单/备品追加) ⇒ 取新工单号。
        // 生产工单前缀 MO → GD(2026-10-05 用户口径「修改生产工单」):只影响新单号,历史单号不变;
        // 取号流水在 s_allno(按 前缀+年月 独立序列),不与旧前缀混号。
        boolean append = plNo != null && !plNo.isBlank();
        String targetNo = append ? plNo.trim() : resolveOrderWorkOrderNo(sourceNo, Integer.parseInt(lineId), user);
        // 工单行号 = 订单行号(bl_so_order.行号,金蝶分录 seq);并入已有工单时防撞号(见 reserveLineNo)
        Integer lineNo = line.get("行号") instanceof Number n ? n.intValue() : 1;
        if (lineNo == null || lineNo <= 0) lineNo = 1;
        if (append) lineNo = reserveLineNo(targetNo, lineNo);
        String batch = null; // 生产批次在工单行首次生产完工时生成
        String due = str(line.get("交货日期"));
        // 需求数量 = 本次转单数量(本工单行自己的需求),余量 0。
        // ⚠ 不能再写整条订单行的数量:同一订单行分多次转单时,每张工单都会带一份整单需求 ⇒ 需求重复计
        //   (2026-10-30 用户报障:同一订单行转 100+100,两张工单各显示「需求 200」)。
        //   订单行层面的「已转/剩余」由 form_flow_link 汇总给出(订单结转页),不靠工单行重复表达。
        double remain = 0;
        jdbc.update("INSERT INTO plang (comm, pl_no, pl_xc, pl_date, khdm, dm, mc, gg, jldw,"
                        + " xq_sl, pl_sl, yl, cp_date, lot_no, od_no, od_xc, ja, asp_cancel, asp_user1, asp_time1, [批次号], [工艺路线])"
                        + " VALUES (N'0', ?, ?, GETDATE(), ?, ?, ?, ?, ?, ?, ?, ?,"
                        + " CASE WHEN ? IS NULL OR ? = N'' THEN NULL ELSE CONVERT(datetime, ?, 120) END,"
                        + " ?, ?, CONVERT(float, ?), 'N', 'N', ?, GETDATE(), ?, ?)",
                targetNo, lineNo, str(line.get("客户编码")), str(line.get("存货编码")), str(line.get("存货名称")),
                str(line.get("规格型号")), str(line.get("销售单位")), qty, qty, remain, due, due, due,
                // od_no=销售订单号;od_xc 沿用历史口径存**订单行 id**(bl_so_order.id,精确关联,
                // 工单列表/追溯按它 join 出「订单行号」显示)。
                null, sourceNo, Integer.parseInt(lineId), user, null,
                // 工单关联工艺路线(2026-10-05):**用订单结转所选,不兜底默认**(用户口径「不需要实现默认选择」);
                // 未选 = NULL,后续不推导"下一道工序",由经办人补选后再排产
                (route != null && !route.isBlank()) ? route.trim() : null);
        // 工序台账(2026-10-21 用户口径:「工艺路线是在工单结转的时候选择的,选择完后工单跟着走」):
        //   转单后立刻按**结转时选的路线**建 wo_process_line,否则「结转过但没预排产」的工单在
        //   工序报工页面看不到任何工序、现场报不了工。计划生产线留空,后续预排产再派线。
        //   幂等:**按工单行**判有没有台账(已预排产的行跳过)⇒ 同一张工单后续追加的行照样建自己的台账,
        //   已存在的行不会重复建;失败不阻断转单(台账可事后补)。
        try {
            int n = processTask.ensureLedgerForWorkOrder(targetNo, route, user);
            if (n > 0) log.info("[订单结转] 工单 {} 按路线 {} 建工序台账 {} 道", targetNo, route, n);
        } catch (Exception e) {
            log.warn("[订单结转] 工单 {} 建工序台账失败(不阻断转单): {}", targetNo, e.getMessage());
        }
        // 行级占用链落**实际转单量** qty(2026-11-08 备品口径复核:超出订单数量时也按实际数计入,
        // 不截断 ⇒ 备品转完后本行剩余为负,订单结转页按「剩余>0」过滤自然消失,无需额外改)。
        // 键 = 工单号#工单行号 ⇒ 同一张工单的多行各挂各的占用链,互不干扰。
        voucherFlow.linkLine("SO_ORDER", sourceNo, sourceNo + "#" + lineId, str(line.get("存货编码")), qty,
                "PLANG", targetNo, targetNo + "#" + lineNo, "");
        // ── 建工单即出过程检验单(2026-12-03 用户口径) ──
        //   判据在 ProcessInspPlanGate:有《烧结工艺清单》⇒ 首件;计划有 1PCS ⇒ 功能;都没有不出单。
        //   与转单同事务:写失败一起回滚(这两张单是工单的一部分)。
        Long newRowId = jdbc.queryForObject(
                "SELECT TOP 1 id FROM dbo.plang WHERE pl_no=? AND ISNULL(pl_xc,0)=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC",
                Long.class, targetNo, lineNo);
        if (newRowId != null) inspDrafts.prepare(newRowId);
        return targetNo;
    }

    /**
     * 解析本行该落进哪张工单(2026-11-11 **修订**口径:同一个销售订单始终一张工单号)。
     *
     * <p>用户口径(2026-11-11 第二次报障,截图 `GD-2026-11-0013`(#2)/`GD-2026-11-0014`(#4) 都属
     * `LZW-20261019-02`,分两次点转工单却拿到两个号):
     * 「当前明明是同一个销售订单的订单结转,生成的生产工单号还是不同,要求同一个销售订单的工单号相同。」
     *
     * <p>规则(按顺序):
     * <ol>
     *   <li>该销售订单下**已有的工单**(未作废、不是切单子单、且还有未结案的行),按创建先后找第一张
     *       **里面还没有这一订单行**的 ⇒ 把本行并进去(不同订单行,无论隔几次转单、隔多久,都是同一个号);</li>
     *   <li>找不到(该订单还没工单;或候选工单里都已经含这一订单行)⇒ **取新工单号**:
     *       后者就是「同一订单行重复转单(数量分批/备品追加)」——同一张工单里一个订单行只能有一行
     *       (行键 = 工单号#工单行号,重复会把占用链/工序台账混成一条);</li>
     *   <li>已完全结案的工单不再接收新行(生产做完了又出现新订单行,应当另开一张,不要往历史单里塞)。</li>
     * </ol>
     *
     * <p>判重口径 = {@code bl_so_order.id}(plang.od_xc,精确到行,不受「行号」历史重复值影响);
     * 并入时仍可能撞 `pl_xc`(=订单行号)的历史脏数据,由 {@link #reserveLineNo} 让位。
     *
     * @param sourceNo 销售订单号
     * @param lineId   销售订单行 id({@code bl_so_order.id})
     * @param user     取号留痕人
     * @return 目标工单号(已有工单号或新号)
     */
    private String resolveOrderWorkOrderNo(String sourceNo, int lineId, String user) {
        if (sourceNo != null && !sourceNo.isBlank() && lineId > 0) {
            List<String> candidates = jdbc.queryForList(
                    "SELECT p.pl_no FROM dbo.plang p"
                            + " WHERE p.od_no = ? AND ISNULL(p.asp_cancel,'N') <> 'Y'"
                            // 切单子单是独立工单(GD-xxx-1),不算该订单的主工单
                            + "   AND ISNULL(p.[是否切单],'N') <> 'Y'"
                            // 还至少有一行没结案(全结案的工单不再接新行)
                            + "   AND EXISTS (SELECT 1 FROM dbo.plang y WHERE y.pl_no = p.pl_no"
                            + "        AND ISNULL(y.asp_cancel,'N') <> 'Y' AND ISNULL(y.ja,'N') <> 'Y')"
                            // 这张工单里还没有这一订单行(按订单行 id 判,精确)
                            + "   AND NOT EXISTS (SELECT 1 FROM dbo.plang x WHERE x.pl_no = p.pl_no"
                            + "        AND ISNULL(x.asp_cancel,'N') <> 'Y'"
                            + "        AND CONVERT(bigint, ISNULL(x.od_xc, 0)) = ?)"
                            // 按最早创建的工单优先:主工单持续累积该订单的各行
                            + " GROUP BY p.pl_no ORDER BY MIN(p.id)", String.class, sourceNo, lineId);
            if (!candidates.isEmpty()) return candidates.get(0);
        }
        return formNo.next("GD", user);
    }

    /**
     * 追加行时确定本行行号(2026-11-11):优先用订单行号;该行号在本工单里已被占用时改用 MAX(pl_xc)+1。
     *
     * <p>为什么需要:行键是「工单号#工单行号」(占用链 target_line_key、工序台账按 工单行id、领料/报工
     * 都按 工单号+行号 定位),同一张工单里撞行号会把两行的链路混成一条。正常一笔转单里每行订单行号
     * 唯一,撞号只可能来自「订单行 行号 为空/重复」的历史脏数据 —— 宁可让出一个行号并留日志,
     * 也不能静默混账。
     */
    private int reserveLineNo(String plNo, int want) {
        List<Integer> used = jdbc.queryForList(
                "SELECT DISTINCT pl_xc FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND pl_xc IS NOT NULL", Integer.class, plNo);
        if (want > 0 && !used.contains(want)) return want;
        int next = used.stream().mapToInt(Integer::intValue).max().orElse(0) + 1;
        log.warn("[订单结转] 工单 {} 里订单行号 {} 已被占用(订单行号为空或重复),本行改用行号 {}",
                plNo, want, next);
        return next;
    }

    /**
     * 工单采用的工艺路线(2026-10-05,用户口径「转工单的时候需要选择工序路线」的兜底口径):
     * 产品档案 {@code bs_inv.工艺路线} 优先 → 未绑定则默认 {@code GY-CB-STD}(炭棒标准路线)。
     */
    public String resolveRoute(String dm) {
        String route = "";
        if (dm != null && !dm.isBlank()) {
            List<String> r = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL([工艺路线],N'') FROM dbo.bs_inv WHERE 存货编码=? AND ISNULL(asp_cancel,'N')<>'Y'",
                    String.class, dm);
            if (!r.isEmpty() && r.get(0) != null) route = r.get(0).trim();
        }
        return route.isEmpty() ? "GY-CB-STD" : route;
    }

    // ────────────────────────── 工具 ──────────────────────────

    /** 订单行剩余可生单数量 = 行数量 − 已占用 */
    private double residual(String sourceNo, String lineId, Map<String, Object> line) {
        Double linked = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(linked_quantity,0)),0) FROM form_flow_link"
                        + " WHERE source_panel_code='SO_ORDER' AND source_form_no=? AND source_line_key=? AND link_status='ACTIVE'",
                Double.class, sourceNo, sourceNo + "#" + lineId);
        return qtyOf(line) - (linked == null ? 0 : linked);
    }

    private void requireAudited(String sourceNo) {
        Map<String, Object> st = buttonService.docStatus("SO_ORDER", sourceNo);
        String status = String.valueOf(st.get("status"));
        if (!"已审核".equals(status)) throw new IllegalStateException("仅已审核客户订单可生成生产工单,当前状态:" + status);
    }

    /**
     * 工艺路线必须已审核才能使用(2026-10-16 用户口径)。
     *
     * <p>口径与 {@code bs_route.审核状态} 字段(触发器 {@code trg_yj_doc_status_route_audit}
     * 派生)完全一致：**shr 非空 且 未作废/未中止/非删除申请/非修改中** 才算审核完成。
     * 审批中(pending='Y')不算 —— 那是"还在审",不是"审完"。</p>
     *
     * <p>为什么走 yj_doc_status 而不是读 {@code bs_route.审核状态} 列：那一列是**显示投影**，
     * 依赖触发器是否触发;状态表才是状态机的唯一凭据(与 {@code docStatusOf} 同源)。
     * 取不到状态行 ⇒ 该路线从未走过审核流 ⇒ 视为未审核。</p>
     *
     * <p>2026-11-13:由 {@code private} 提升为 {@code public} —— 新增的「生产工单 → 新增生产工单」
     * ({@link WorkOrderCreateService})与订单结转走**同一道**路线审核闸门,不另写一套判据
     * (两套判据必然分叉;本仓库 2026-10-16 的教训即此)。</p>
     */
    public void requireRouteAudited(String route) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT shr FROM yj_doc_status WHERE panel_code = 'ROUTE' AND doc_no = ?", route);
        if (rows.isEmpty()) {
            throw new IllegalStateException("工艺路线「" + route + "」尚未审核，不能转工单;"
                    + "请先在 基础设置→工艺路线 对该路线执行「提交审批→审批通过」(或管理员审核)");
        }
        Map<String, Object> st = buttonService.docStatus("ROUTE", route);
        String status = String.valueOf(st.get("status"));
        if (!"已审核".equals(status)) {
            throw new IllegalStateException("工艺路线「" + route + "」" + status + "，不能转工单;"
                    + "请先完成该路线的审核(当前状态:" + status + ")");
        }
    }

    private static double qtyOf(Map<String, Object> line) {
        for (String f : List.of("数量", "订单数量", "需求数量")) {
            Object v = line.get(f);
            if (v == null) continue;
            if (v instanceof Number n) return n.doubleValue();
            try { return Double.parseDouble(String.valueOf(v).trim()); } catch (NumberFormatException ignore) { }
        }
        return 0;
    }

    private static String str(Object o) {
        return o == null || String.valueOf(o).isBlank() ? null : String.valueOf(o).trim();
    }

    private static Double num(Object o) {
        if (o == null || String.valueOf(o).isBlank()) return null;
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return null; }
    }

    private static final class Num {
        static double of(Object o) {
            if (o == null) return 0;
            if (o instanceof Number n) return n.doubleValue();
            try { return Double.parseDouble(String.valueOf(o).trim()); } catch (Exception e) { return 0; }
        }
    }
}
