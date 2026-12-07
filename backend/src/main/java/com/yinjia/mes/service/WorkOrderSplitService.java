package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工单切单(9.29 生产管理批次 ①,2026-10-05):在产工单按数量切出子工单,父单同步核减,父子可追溯、**可撤回**。
 *
 * <p><b>会议口径</b>:「选中在产工单 → 切单 → 输入切出数量 → 生成子工单(复制原单产品/工艺/交期),
 * 原单数量同步核减;子工单可再打印、进入正常报工流转」。
 *
 * <p><b>四个关键设计</b>(都是为了让验收「两单可分别报工、可打印、可追溯到同一产品」成立):
 * <ol>
 *   <li><b>子单取新工单号</b>:报工的工序封顶按 {@code SUM(pl_sl) WHERE pl_no} 计算
 *       ({@link WoReportService#complete}),同工单号做不到「两单分别报工」;新号同时让结案/打印/
 *       入库/追溯天然分离。</li>
 *   <li><b>父子关联</b>=plang 三列(源工单号 / 源工单行id / 拆分序号,见
 *       {@code tools/migrate-plang-split-cols.sql});{@code 源工单行id} 精确指向父行 plang.id
 *       —— 同一 pl_no 可有多行(多批次/多订单行),光靠单号还原不回父行。</li>
 *   <li><b>占用链守恒</b>:SO_ORDER→PLANG 的 {@code form_flow_link} 按行拆账(父行 linked_quantity
 *       减切出量、子行新增同量),来源订单行的「剩余可转」总量不变 —— 所以订单结转页不会因为切单
 *       凭空多出/少掉可转量。找不到父行占用(历史数据)时跳过,不阻断切单。</li>
 *   <li><b>可切上限</b>=排产数量 − max(已入库数量, 各工序已完工报工量的最大值):已入库/已完工的部分
 *       不能切走(切走会让父单封顶低于已记产量,后续报工被封、账实不符)。</li>
 * </ol>
 *
 * <p><b>撤回(unsplit)</b>:子单无任何下游(无报工行 / 无入库 / 无领料 / 未结案 / 未被再切分)时,
 * 软删子单 + 父单数量还原 + 占用链回冲 + 双向留痕;有下游则拒绝并指出是哪张单据挡住的。
 */
@Service
public class WorkOrderSplitService {

    private static final Logger log = LoggerFactory.getLogger(WorkOrderSplitService.class);

    private static final String LOG_PANEL = "生产工单";

    private final JdbcTemplate jdbc;
    private final FormNoService formNo;
    /** 工序台账(切单后按新排产数量重算父行台账 + 复制父行预排台账给子单;2026-10-30) */
    private final ProcessTaskService processTask;
    /** 日排产(切单时把切出量对应的日计划移给子单;2026-10-30) */
    private final WorkOrderDayPlanService dayPlanService;
    /** 建工单即出过程检验单(子单也出;撤回切单时作废,2026-12-03) */
    private final WorkOrderInspDraftService inspDrafts;

    public WorkOrderSplitService(JdbcTemplate jdbc, FormNoService formNo, ProcessTaskService processTask,
                                 WorkOrderDayPlanService dayPlanService, WorkOrderInspDraftService inspDrafts) {
        this.jdbc = jdbc;
        this.formNo = formNo;
        this.processTask = processTask;
        this.dayPlanService = dayPlanService;
        this.inspDrafts = inspDrafts;
    }

    // ────────────────────────── 预览(前端弹窗:可切上限) ──────────────────────────

    /** 父行 + 已完工/已入库 + 可切上限;前端切单弹窗据此限制输入范围。 */
    public Map<String, Object> preview(Map<String, Object> req) {
        Map<String, Object> p = loadParent(req);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", p.get("id"));
        out.put("工单号", p.get("pl_no"));
        out.put("工单行号", p.get("pl_xc"));
        out.put("批次号", p.get("批次号"));
        out.put("产品编码", p.get("dm"));
        out.put("产品名称", p.get("mc"));
        out.put("规格型号", p.get("gg"));
        out.put("生产线", p.get("scx"));
        out.put("排产数量", round(num(p.get("pl_sl"))));
        out.put("需求数量", round(num(p.get("xq_sl"))));
        out.put("入库数量", round(num(p.get("rk_sl"))));
        // 🔴 2026-10-15 修(用户口径「工单号+工单行号确定当前唯一工单」):原按 pl_no 整单汇总报工,
        //   会把同工单**别的行**的报工算进本行的可切上限 ⇒ 本行明明没生产却切不出来(上限被压成 0),
        //   或反过来算错。现按**本行**(工单号+工单行号)统计。
        double doneRaw = round(maxCompletedOfRow(((Number) p.get("id")).longValue(),
                String.valueOf(p.get("pl_no")), str(p.get("批次号"))));
        out.put("已完工报工", doneRaw);                                  // 工序单位(现场报工原值)
        // 2026-10-30:同时给出**折成品**的已完工量 —— 可切上限是成品单位,弹窗里两个数并排才看得懂
        out.put("已完工折成品", round(doneRaw / rateOf(str(p.get("工艺路线")), null,
                ((Number) p.get("id")).longValue(), String.valueOf(p.get("pl_no")), str(p.get("批次号")))));
        out.put("已切出数量", round(sumChildren(((Number) p.get("id")).longValue())));
        out.put("可切上限", round(cutLimit(p, str(p.get("批次号")))));
        // 血缘与家族(会议口径:多级切分一律按根单聚合 —— 计划员看整体进度用)
        String root = familyRoot(p);
        out.put("是否切单", "Y".equals(String.valueOf(p.get("是否切单"))) ? "Y" : "N");
        out.put("根工单号", root);
        out.put("家族汇总", familySummary(root));
        out.put("父单交期", p.get("交期"));
        return out;
    }

    // ────────────────────────── 切单 ──────────────────────────

    /** 切单:父单核减 + 子单新建(+ 可选继承排产)+ 占用链拆账 + 留痕。 */
    @Transactional
    public Map<String, Object> split(Map<String, Object> req, String user) {
        Map<String, Object> p = loadParent(req);
        long parentId = ((Number) p.get("id")).longValue();
        String parentNo = String.valueOf(p.get("pl_no"));
        int parentXc = ((Number) p.get("pl_xc")).intValue();
        String batch = str(p.get("批次号"));
        // 工艺路线:父行结转时选的路线;子单继承它,切单后父/子台账都按它重算(2026-10-30)
        String route = str(p.get("工艺路线"));

        // 已结案守卫(2026-10-19 收口):不裸读 ja —— 外部程序把 ja 写成 Y 而入库=0 时,
        //   旧写法会报「已结案,不能切单」把整条调整链挡住。口径见 PlangClose。
        if (com.yinjia.mes.service.PlangClose.isClosed(str(p.get("ja")), num(p.get("pl_sl")),
                num(p.get("rk_sl")), parentNo))
            throw new IllegalStateException("工单 " + parentNo + " 已结案,不能切单;如需调整请先取消结案");

        double qty = num(req.get("切出数量"));
        if (qty <= 0.0001) throw new IllegalStateException("切出数量必须大于 0");
        // 可切上限按**本行**(工单号+工单行号)算 —— 别把同工单其它行的报工算进来(2026-10-15)
        String parentBatch = str(p.get("批次号"));
        double limit = cutLimit(p, parentBatch);
        double rowDone = maxCompletedOfRow(parentId, parentNo, parentBatch);
        if (limit <= 0.0001)
            throw new IllegalStateException("工单行 " + parentNo + "#" + parentXc + " 没有可切出的数量(排产 "
                    + round(num(p.get("pl_sl"))) + " − 已入库 " + round(num(p.get("rk_sl")))
                    + " / 本行已完工报工 " + round(rowDone) + ")");
        if (qty > limit + 0.0001)
            throw new IllegalStateException("切出数量 " + round(qty) + " 超过可切上限 " + round(limit)
                    + "(排产 " + round(num(p.get("pl_sl"))) + " − 已入库 " + round(num(p.get("rk_sl")))
                    + " / 本行已完工报工 " + round(rowDone) + ")");
        qty = round(qty);

        // 继承排产:勾选则子单直接落在父单同一条产线/班组/交期(会议「复制原单产品、工艺、交期」)
        boolean inherit = !"false".equalsIgnoreCase(String.valueOf(req.getOrDefault("继承排产", Boolean.TRUE)));
        String scx = inherit ? str(p.get("scx")) : null;
        String plMan = inherit ? str(p.get("pl_man")) : null;
        String lb = inherit ? str(p.get("lb")) : null;

        int seq = nextSplitSeq(parentId, parentNo);
        // 子单号规则(会议口径「现场一眼看出同源」)= 原工单号-序号;不再占用 MO 号池
        String childNo = parentNo + "-" + seq;
        // 血缘根:父单本身是子单则继承其根,否则父单自己就是根(多级切分按根聚合)
        String root = familyRoot(p);
        // 子单交期/备注(会议:可修改子单交期 + 备注 急单/分波)
        String dueDate = str(req.get("子单交期"));
        String remark = str(req.get("备注"));

        // ① 父单核减(**需求数量也要减**,2026-10-05 用户口径「切单之后需求数量应该会改变才对」;
        //   此前只减了排产数量 ⇒ 生产工单列表的「需求数量」不变、子单又各带一份 → 家族需求被重复计。
        //   余量口径保持 需求−排产 不变:yl = (旧需求−切出) − 新排产)
        double newParentSl = round(num(p.get("pl_sl")) - qty);
        // ⚠ 2026-10-30:切单/撤回**不再写 asp_time2**。asp_time2 是「排产/改线留痕」,
        //   而「今日排产」统计与列表就是按 asp_time2 = 今天 取的(ScheduleBoardService.stats/today)——
        //   切一张上周排的单会把它算成"今天排产",数量还显示成剩余量(用户看到统计跳变)。
        //   切单自己的留痕走 yj_usage_log + wo_split_log,足够追溯。
        jdbc.update("UPDATE dbo.plang SET pl_sl=?, xq_sl=ISNULL(xq_sl,0)-?,"
                        + " yl=ISNULL(xq_sl,0)-?-?, asp_user2=? WHERE id=?",
                newParentSl, qty, qty, newParentSl, user, parentId);
        WorkOrderScheduleRecord.sync(jdbc, parentId, user);

        // ①.5 工序台账按**新排产数量**重算(2026-10-30):台账「计划数量」是排产当时的快照
        //   (计划数量 = 排产数量 × 该道换算率),切单只改了 plang.pl_sl ⇒ 「当前工序计划量」还是切单前的旧量
        //   (服务器 GD-2026-10-0234:排产 776、当前工序计划量仍 976)。不重算的后果:报工封顶按 pl_sl×换算率(776),
        //   而转序判据按台账(976)⇒ 该道永远达不到 976、也报不过 776,父单永久卡在切炭工序。
        if (route != null) {
            try {
                processTask.rescaleRowLedger(parentId, route, newParentSl, user);
            } catch (Exception e) {
                log.warn("[切单] 父行 {} 工序台账重算失败(不阻断切单): {}", parentNo, e.getMessage());
            }
        }

        // ② 子单新建:复制产品/规格/单位/价格/交期/批次/来源订单;领料·入库单号不带(那是父单回执)
        int ins = jdbc.update(
                "INSERT INTO dbo.plang (comm, pl_no, pl_xc, pl_date, scx, pl_man, khdm, dm, mc, gg, gg2, jldw,"
                        + " pl_sl, xq_sl, rk_sl, yl, dj, jine, cp_date, st_date, cp_date2, bz, ja,"
                        + " od_no, od_xc, lot_no, color, siz, lb, mjlx, ll_no, wb_no, ypl_sl, ll_no2, remark,"
                        + " llxz, cgrkdh, lldh, djlx, zl, [批次号], [源工单号], [源工单行id], [拆分序号],"
                        + " [根工单号], [是否切单], [工艺路线],"
                        + " asp_cancel, asp_user1, asp_time1)"
                        + " SELECT comm, ?, 1, GETDATE(), ?, ?, khdm, dm, mc, gg, gg2, jldw,"
                        + "   ?, ?, 0, 0, dj, jine,"
                        + "   COALESCE(?, cp_date), st_date, cp_date2,"          // 交期可改,默认继承父单
                        + "   COALESCE(?, bz), N'N',"                           // 备注可填(急单/分波),默认继承
                        + "   od_no, od_xc, lot_no, color, siz, ?, mjlx, NULL, NULL, ypl_sl, NULL, remark,"
                        + "   llxz, cgrkdh, lldh, djlx, zl, [批次号], ?, ?, ?,"
                        + "   ?, N'Y', [工艺路线],"
                        + "   N'N', ?, GETDATE()"
                        + " FROM dbo.plang WHERE id=?",
                childNo, scx, plMan, qty, qty,
                dueDate == null ? null : java.time.LocalDate.parse(dueDate), remark,
                lb, parentNo, parentId, seq, root, user, parentId);
        if (ins == 0) throw new IllegalStateException("子工单创建失败(父行已不存在)");
        Long childId = jdbc.queryForObject(
                "SELECT TOP 1 id FROM dbo.plang WHERE pl_no=? AND [源工单行id]=? ORDER BY id DESC", Long.class,
                childNo, parentId);

        // ── 建工单即出过程检验单(2026-12-03 用户口径):子单也是新工单,同样出首件 + 出货检验(功能) ──
        //   判据在 ProcessInspPlanGate(产品编码),与父单互不占号:幂等键是「工单号+工单行号」。
        if (childId != null) inspDrafts.prepare(childId);

        // ②.5 子单台账 = **复制父行的预排台账**(2026-10-30):工序/工序序/计划生产线/计划日期照抄,
        //   计划数量 = 切出量 × 该道换算率。⚠ 不能用 ensureLedgerForWorkOrder —— 它新建的台账计划线为空,
        //   子单第一道报完转序时会直接报「下一道未预排线,请人工派线」,卡死在首道。
        if (route != null) {
            try {
                processTask.cloneRowLedger(parentId, childId, childNo, qty, route, user);
            } catch (Exception e) {
                log.warn("[切单] 子单 {} 复制工序台账失败(不阻断切单): {}", childNo, e.getMessage());
            }
        }

        // ③ 继承排产:子单同步落 plang_pc(锚=plang_id;排产表按行 id 定位,批次号不唯一)
        boolean scheduled = false;
        if (inherit && scx != null && !scx.isBlank() && childId != null) {
            WorkOrderScheduleRecord.create(jdbc, childId, user);
            scheduled = true;
        }

        // ④ 占用链拆账(SO 行 → 父/子两张工单,合计不变)
        boolean linkAdjusted = splitLink(parentNo, parentXc, batch, childNo, childId, qty);

        // ④.5 日排产随切单拆账(2026-10-30):父行把切出量对应的日计划按日期从最晚往回扣,同日同工序移给子单。
        //   不做的话:父行「计划合计」仍等于切单前的量(> 新排产数量)、子行「计划合计」=0 却有排产数量,
        //   生产工单/工单排产两页的日期列与 7天/15天已排 全部失真。
        Map<String, Object> dayPlan = Map.of();
        if (childId != null) {
            try {
                dayPlan = dayPlanService.splitFrom(parentId, childId, childNo, 1, qty, route, scx, user);
            } catch (Exception e) {
                log.warn("[切单] 日排产拆账失败(不阻断切单): {}", e.getMessage());
            }
        }

        // ⑤ 留痕(两侧各一条,工单追溯时间线直接可见)+ 切单操作日志(谁/何时/从哪单切出多少/生成哪张子单)
        // 2026-10-15 带工单行号:子单是新建行(pl_xc=1),父单留痕带**被切的那一行**的行号
        logUsage(user, "切单", childNo, 1);
        logUsage(user, "切出子工单", parentNo, parentXc);
        logSplit("切单", parentNo, parentId, childNo, root, seq, qty, newParentSl, dueDate, remark, user);
        logUsage(user, "打印子工单", childNo, 1);   // 会议口径:切完即打子工单码(扫码领料/报工绑到子单)

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("父工单号", parentNo);
        out.put("子工单号", childNo);
        out.put("子工单行id", childId);
        out.put("根工单号", root);
        out.put("切单序号", seq);
        out.put("切出数量", trim(qty));
        out.put("父单剩余数量", trim(newParentSl));
        out.put("子单交期", dueDate == null ? p.get("交期") : dueDate);
        out.put("继承排产", scheduled);
        out.put("占用链已拆账", linkAdjusted);
        out.put("日计划已拆数量", dayPlan.getOrDefault("已拆数量", 0.0));
        out.put("日计划已拆格数", dayPlan.getOrDefault("已拆格数", 0));
        out.put("日计划未拆数量", dayPlan.getOrDefault("未拆数量", 0.0));
        out.put("打印提示", "子工单 " + childNo + " 已生成:请在生产工单页勾选该单打印子工单码(扫码领料/报工将绑定到子单)");
        out.put("家族汇总", familySummary(root));
        return out;
    }

    // ────────────────────────── 排产剩余自动切单(2026-11-13 第五轮) ──────────────────────────

    /**
     * **排产时排产数量小于需求数量 ⇒ 自动把剩余数量切出子工单**(用户 2026-11-13 口径:
     * 「当前我排产数量未能达到需求数量的话会导致这个工单的剩余数量无法被排产,需要实现当目前排产数量
     *   小于这个需求数量时自动将剩余数量切单」)。
     *
     * <p><b>为什么需要</b>:本系统 `plang` 一行只有 `xq_sl 需求` / `pl_sl 排产` 两个数量;排产弹窗允许
     * 人工把 `pl_sl` 改小(部分排产),但改小后**剩余数量没有载体** —— 该行已有产线、不再进「待排产池」,
     * 剩余量永远排不进去。切出子工单后:父行需求同步核减到本次排产量、子单带着剩余需求**未排产**
     * (`scx` 空)进待排产池,可单独排产/切分,且两者需求相加仍等于原需求(不重复计)。
     *
     * <p><b>与 {@link #split(Map, String)} 的区别**:常规切单是"从**已排产量**里切走 qty"(父单 pl_sl 减 qty);
     * 本方法是"把**未排产的那部分需求**分离出去"(父单 pl_sl 不变、xq_sl 减 remainder;子单 pl_sl=xq_sl=remainder
     * 且**不继承排产线**)。所以不能复用 split()。
     *
     * <p><b>占用链</b>:与常规切单同一口径按行拆账({@link #splitLink}),来源订单行的剩余可转总量不变。
     *
     * <p>事务:由调用方({@link SchedulePreplanService})与排产本身放在同一事务里 —— 切单失败则整次排产回滚。
     *
     * @param parentId  父工单行id(plang.id)
     * @param remainder 剩余数量(= 需求数量 − 本次排产数量,> 0)
     * @param user      当前账号
     * @return {子工单号, 子工单行id, 切出数量, 父单剩余需求, 占用链已拆账}
     */
    @Transactional
    public Map<String, Object> splitRemainderForSchedule(long parentId, double remainder, String user) {
        double rest = round(remainder);
        if (!(rest > 0.0001)) return Map.of();
        Map<String, Object> p = loadParent(java.util.Map.of("行id", parentId));
        String parentNo = String.valueOf(p.get("pl_no"));
        int parentXc = ((Number) p.get("pl_xc")).intValue();
        String batch = str(p.get("批次号"));
        String route = str(p.get("工艺路线"));
        double demand = num(p.get("xq_sl"));
        if (com.yinjia.mes.service.PlangClose.isClosed(str(p.get("ja")), num(p.get("pl_sl")),
                num(p.get("rk_sl")), parentNo))
            throw new IllegalStateException("工单 " + parentNo + " 已结案,不能排产/切单");
        if (rest > demand + 0.0001)
            throw new IllegalStateException("剩余数量 " + rest + " 超过该行需求数量 " + round(demand));
        double leftDemand = round(demand - rest);

        int seq = nextSplitSeq(parentId, parentNo);
        String childNo = parentNo + "-" + seq;
        String root = familyRoot(p);
        // 子单备注:写明是排产剩余自动切出 + 父单行键(现场/追溯一眼能对上)
        String remark = "排产剩余自动切单(父单 " + parentNo + "#" + parentXc + " 需求 " + trim(demand)
                + " − 本次排产 " + trim(leftDemand) + " = 剩余 " + trim(rest) + ")";

        int ins = jdbc.update(
                "INSERT INTO dbo.plang (comm, pl_no, pl_xc, pl_date, scx, pl_man, khdm, dm, mc, gg, gg2, jldw,"
                        + " pl_sl, xq_sl, rk_sl, yl, dj, jine, cp_date, st_date, cp_date2, bz, ja,"
                        + " od_no, od_xc, lot_no, color, siz, lb, mjlx, ll_no, wb_no, ypl_sl, ll_no2, remark,"
                        + " llxz, cgrkdh, lldh, djlx, zl, [批次号], [源工单号], [源工单行id], [拆分序号],"
                        + " [根工单号], [是否切单], [工艺路线],"
                        + " asp_cancel, asp_user1, asp_time1)"
                        + " SELECT comm, ?, 1, GETDATE(), NULL, NULL, khdm, dm, mc, gg, gg2, jldw,"
                        + "   ?, ?, 0, 0, dj, jine, cp_date, st_date, cp_date2, ?, N'N',"
                        + "   od_no, od_xc, lot_no, color, siz, NULL, mjlx, NULL, NULL, ypl_sl, NULL, remark,"
                        + "   llxz, cgrkdh, lldh, djlx, zl, [批次号], ?, ?, ?,"
                        + "   ?, N'Y', [工艺路线],"
                        + "   N'N', ?, GETDATE()"
                        + " FROM dbo.plang WHERE id=?",
                childNo, rest, rest, remark, parentNo, parentId, seq, root, user, parentId);
        if (ins == 0) throw new IllegalStateException("子工单创建失败(父行已不存在)");
        Long childId = jdbc.queryForObject(
                "SELECT TOP 1 id FROM dbo.plang WHERE pl_no=? AND [源工单行id]=? ORDER BY id DESC",
                Long.class, childNo, parentId);

        // ── 建工单即出过程检验单(2026-12-04):排产剩余自动切出的子单**也是新工单**,
        //   同样要出「首件 + 出货检验(功能)」草稿 —— 与手动切单 split() 同一口径。
        //   ⚠ 2026-12-04 报工触发已下线,这里不补就会让这类子单永远没有检验单(只能手工建)。
        if (childId != null) inspDrafts.prepare(childId);

        // 父行:需求核减(排产数量不动,由后续排产写入);余量按 需求−排产 重算
        jdbc.update("UPDATE dbo.plang SET xq_sl=ISNULL(xq_sl,0)-?, yl=(ISNULL(xq_sl,0)-?)-ISNULL(pl_sl,0),"
                + " asp_user2=? WHERE id=?", rest, rest, user, parentId);

        // 子单工序台账(未排产形态:首道已落实、其余计划 —— 与订单结转生成的待排产行同构)
        try {
            processTask.ensureLedgerForWorkOrder(childNo, route, user);
        } catch (Exception e) {
            log.warn("[排产剩余切单] 子单 {} 建工序台账失败(不阻断): {}", childNo, e.getMessage());
        }
        // 占用链拆账(订单结转来源):父行占用减 remainder、子行新增同量,订单行剩余可转不变
        boolean linkAdjusted = splitLink(parentNo, parentXc, batch, childNo, childId, rest);

        logUsage(user, "排产剩余自动切单", childNo, 1);
        logUsage(user, "切出子工单(排产剩余)", parentNo, parentXc);
        logSplit("排产剩余切单", parentNo, parentId, childNo, root, seq, rest, leftDemand, str(p.get("交期")), remark, user);
        log.info("[排产剩余切单] {}#{} 需求 {} → 本次排产 {} / 剩余 {} 切出子单 {} (占用链={})",
                parentNo, parentXc, trim(demand), trim(leftDemand), trim(rest), childNo, linkAdjusted);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("子工单号", childNo);
        out.put("子工单行id", childId);
        out.put("切出数量", trim(rest));
        out.put("父单剩余需求", trim(leftDemand));
        out.put("占用链已拆账", linkAdjusted);
        out.put("提示", "排产数量 " + trim(leftDemand) + " 小于需求数量 " + trim(demand)
                + ":剩余 " + trim(rest) + " 已自动切出子工单 " + childNo + "(待排产,可在待排产池单独排产)");
        return out;
    }

    // ────────────────────────── 撤回切单 ──────────────────────────

    /** 撤回切单:子单无下游则软删 + 父单还原 + 占用链回冲;有下游拒绝并指出挡路单据。 */
    @Transactional
    public Map<String, Object> unsplit(Map<String, Object> req, String user) {
        Map<String, Object> c = loadChild(req);
        long childId = ((Number) c.get("id")).longValue();
        String childNo = String.valueOf(c.get("pl_no"));
        double childSl = num(c.get("pl_sl"));

        // 已结案守卫(2026-10-19 收口,同 split):按 PlangClose 判,外部误写 ja=Y 不再挡住撤回。
        if (com.yinjia.mes.service.PlangClose.isClosed(str(c.get("ja")), num(c.get("pl_sl")),
                num(c.get("rk_sl")), childNo))
            throw new IllegalStateException("子工单 " + childNo + " 已结案,不能撤回;请先取消结案");

        // 下游守卫:报工 / 入库 / 领料 / 再切分(任一存在即拒绝,并给出挡路单据号)
        // 🔴 2026-10-15:全部改按**本行**(工单号+工单行号)判 —— 子单号虽唯一,但同一子单号也可能多行;
        //   原来按 pl_no 整单判,同单其它行的报工/入库会把本行的撤回挡死(用户口径:两行互不关联)。
        String childBatch = str(c.get("批次号"));
        List<Map<String, Object>> reports = jdbc.queryForList(
                "SELECT TOP 3 s.[报工单号] FROM dbo.scjl s WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + " AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id = s.gd_id AND pc.plang_id = ?)"
                        + "      OR (ISNULL(s.gd_id,0) = 0 AND ISNULL(s.[批次号],N'') = ?))"
                        + " ORDER BY s.id", childNo, childId, childBatch == null ? "" : childBatch);
        if (!reports.isEmpty())
            throw new IllegalStateException("子工单行 " + childNo + "#" + c.get("pl_xc") + " 已有报工("
                    + reports.stream().map(r -> String.valueOf(r.get("报工单号"))).reduce((a, b) -> a + "、" + b).orElse("")
                    + "),不能撤回;请先弃审/删除该报工单");
        // 入库/领料:按 (加工单号 + 工单行号) 判(单据头已带工单行号;老单行号空视为占整单)
        Integer childXc = c.get("pl_xc") == null ? null : ((Number) c.get("pl_xc")).intValue();
        List<String> fins = jdbc.queryForList(
                "SELECT TOP 3 [单据编号] FROM dbo.bd_finish_in WHERE [加工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND (ISNULL([工单行号],0) = 0 OR [工单行号] = ?)",
                String.class, childNo, childXc);
        if (!fins.isEmpty() || num(c.get("rk_sl")) > 0.0001)
            throw new IllegalStateException("子工单行 " + childNo + "#" + childXc + " 已有完工入库"
                    + (fins.isEmpty() ? "" : "(" + String.join("、", fins) + ")") + ",不能撤回;请先作废该入库单");
        List<String> picks = jdbc.queryForList(
                "SELECT TOP 3 h.[单据编号] FROM dbo.bl_material_out m JOIN dbo.bd_material_out h ON h.[单据编号]=m.[单据编号]"
                        + " WHERE m.[加工单号]=? AND ISNULL(m.asp_cancel,'N')<>'Y' AND ISNULL(h.asp_cancel,'N')<>'Y'"
                        + " AND (ISNULL(h.[工单行号],0) = 0 OR h.[工单行号] = ?)",
                String.class, childNo, childXc);
        if (!picks.isEmpty())
            throw new IllegalStateException("子工单行 " + childNo + "#" + childXc + " 已发生领料(" + String.join("、", picks)
                    + "),不能撤回;请先作废该领料单");
        Integer grand = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.plang WHERE [源工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, childNo);
        if (grand != null && grand > 0)
            throw new IllegalStateException("子工单 " + childNo + " 之下还有 " + grand + " 张子工单,不能撤回;请先撤回下级");
        // 检验单守卫(2026-12-03):子单建单时预建了首件/出货检验(功能)。已审核/审批中的不能跟着撤回
        // (会留下孤儿已审单)⇒ 拒绝;草稿随本撤回一并作废(见下面 cancelDrafts)。
        int childXcSafe = childXc == null ? 0 : childXc;
        List<String> inspBlocked = inspDrafts.blockAudited(childNo, childXcSafe);
        if (!inspBlocked.isEmpty())
            throw new IllegalStateException("子工单 " + childNo + "#" + childXcSafe + " 已有检验单 "
                    + String.join("、", inspBlocked) + ",不能撤回;请先作废/弃审该检验单");

        // 父行:以 源工单行id 精确还原(同一 pl_no 可有多行)
        Long parentId = c.get("源工单行id") == null ? null : ((Number) c.get("源工单行id")).longValue();
        if (parentId == null)
            throw new IllegalStateException("子工单 " + childNo + " 缺少源工单行id(历史数据),无法自动还原;请手工调整父单数量");
        List<Map<String, Object>> parents = jdbc.queryForList(
                "SELECT id, pl_no, pl_xc, ISNULL(pl_sl,0) AS pl_sl, ISNULL(xq_sl,0) AS xq_sl, ISNULL([批次号],N'') AS 批次号,"
                        + " ISNULL(ja,'N') AS ja, ISNULL([工艺路线],N'') AS 工艺路线 FROM dbo.plang"
                        + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", parentId);
        if (parents.isEmpty())
            throw new IllegalStateException("源工单行(行id=" + parentId + ")已不存在或已作废,不能撤回切单");
        Map<String, Object> parent = parents.get(0);
        String parentNo = String.valueOf(parent.get("pl_no"));
        int parentXc = ((Number) parent.get("pl_xc")).intValue();

        // 回冲:删子单排产薄记录 → 软删子单 → 父单数量还原 → 占用链回冲
        // ⚠ 2026-10-30:撤回同样**不写 asp_time2**(理由同 split:asp_time2 是排产留痕,不是修改留痕)
        jdbc.update("DELETE FROM dbo.plang_pc WHERE plang_id=?", childId);
        jdbc.update("UPDATE dbo.plang SET asp_cancel='Y', asp_user2=? WHERE id=?", user, childId);
        // 子单建单时预建的检验单草稿随撤回作废(已审核/审批中的上面已挡下,不会走到这里)
        inspDrafts.cancelDrafts(childNo, childXcSafe, user);
        double newParentSl = round(num(parent.get("pl_sl")) + childSl);
        // 撤回时**需求数量一并还原**(与切单核减对称,2026-10-05):新需求=旧需求+子单需求;余量仍=需求−排产
        double childXq = round(num(c.get("xq_sl")));
        jdbc.update("UPDATE dbo.plang SET pl_sl=?, xq_sl=ISNULL(xq_sl,0)+?,"
                        + " yl=ISNULL(xq_sl,0)+?-?, asp_user2=? WHERE id=?",
                newParentSl, childXq, childXq, newParentSl, user, parentId);
        WorkOrderScheduleRecord.sync(jdbc, parentId, user);
        // 台账与切单严格互逆(2026-10-30):父行台账按还原后的排产数量重算;子单台账软删 ——
        //   切单时父行已 rescale、子单已建台账,撤回不还原会让父子两边的「当前工序计划量」都停在错值上。
        String route = str(parent.get("工艺路线"));
        if (route != null) {
            try {
                processTask.rescaleRowLedger(parentId, route, newParentSl, user);
            } catch (Exception e) {
                log.warn("[撤回切单] 父行 {} 工序台账还原失败(不阻断): {}", parentNo, e.getMessage());
            }
        }
        try {
            jdbc.update("UPDATE dbo.wo_process_line SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'", user, childId);
        } catch (Exception e) {
            log.warn("[撤回切单] 子单 {} 工序台账作废失败(不阻断): {}", childNo, e.getMessage());
        }
        boolean linkRestored = mergeLink(parentNo, parentXc, str(parent.get("批次号")), childNo, childSl);

        // 日排产互逆(2026-10-30):子单的日计划并回父行同日同工序,再把子单日计划软删。
        //   不做的话子单软删后 wo_day_plan 留着孤儿活跃行(读不到、也永不释放),父行计划永远少一块。
        int dayMerged = 0;
        try {
            dayMerged = dayPlanService.mergeFrom(childId, parentId, parentNo, parentXc, user);
        } catch (Exception e) {
            log.warn("[撤回切单] 日排产并回失败(不阻断): {}", e.getMessage());
        }

        // 2026-10-15 带工单行号:子单是它自己的行(pl_xc=1),父单留痕带**被撤回的那一行**的行号
        logUsage(user, "撤回切单", childNo, c.get("pl_xc") == null ? 1 : ((Number) c.get("pl_xc")).intValue());
        logUsage(user, "撤回子工单", parentNo, parentXc);
        // 日志:对应「切单」行标已撤回(留痕不删) + 记一行撤回操作
        try {
            jdbc.update("UPDATE dbo.wo_split_log SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE 操作类型=N'切单' AND 子工单号=? AND ISNULL(asp_cancel,'N')<>'Y'", user, childNo);
        } catch (Exception ignore) { /* 日志失败不阻断 */ }
        logSplit("撤回切单", parentNo, parentId, childNo, familyRoot(parent), c.get("拆分序号") == null ? null : ((Number) c.get("拆分序号")).intValue(),
                childSl, newParentSl, null, "撤回子单,数量还原到原单", user);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("子工单号", childNo);
        out.put("父工单号", parentNo);
        out.put("还原数量", trim(childSl));
        out.put("父单排产数量", trim(newParentSl));
        out.put("占用链已回冲", linkRestored);
        out.put("日计划并回格数", dayMerged);
        return out;
    }

    // ────────────────────────── 内部 ──────────────────────────

    /** 父行:优先按 plang.id(前端列表下发的 行id);否则按 工单号+行号+批次号 定位。 */
    private Map<String, Object> loadParent(Map<String, Object> req) {
        Object rid = req.get("行id");
        try {
            if (rid != null && !String.valueOf(rid).isBlank() && !"null".equals(String.valueOf(rid)))
                return jdbc.queryForMap(
                        "SELECT id, comm, pl_no, pl_xc, ISNULL(scx,N'') AS scx, ISNULL(pl_man,N'') AS pl_man,"
                                + " ISNULL(lb,N'') AS lb, ISNULL([批次号],N'') AS 批次号, ISNULL(dm,N'') AS dm,"
                                + " ISNULL(mc,N'') AS mc, ISNULL(gg,N'') AS gg, ISNULL(pl_sl,0) AS pl_sl,"
                                + " ISNULL(xq_sl,0) AS xq_sl, ISNULL(rk_sl,0) AS rk_sl, ISNULL(ja,'N') AS ja,"
                                + " ISNULL([源工单号],N'') AS 源工单号, ISNULL([根工单号],N'') AS 根工单号,"
                                + " ISNULL([是否切单],N'N') AS 是否切单, ISNULL([工艺路线],N'') AS 工艺路线,"
                                + " CAST(CONVERT(varchar(10), cp_date, 120) AS nvarchar(20)) AS 交期,"
                                + " CAST(ISNULL(CAST(bz AS nvarchar(500)),N'') AS nvarchar(500)) AS 父备注"
                                + " FROM dbo.plang WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'",
                        Long.parseLong(String.valueOf(rid).trim()));
            String no = str(req.get("工单号"));
            if (no == null) throw new IllegalArgumentException("切单缺少 工单号/行id");
            String batch = str(req.get("批次号"));
            Object xc = req.get("工单行号");
            return jdbc.queryForMap(
                    "SELECT TOP 1 id, comm, pl_no, pl_xc, ISNULL(scx,N'') AS scx, ISNULL(pl_man,N'') AS pl_man,"
                            + " ISNULL(lb,N'') AS lb, ISNULL([批次号],N'') AS 批次号, ISNULL(dm,N'') AS dm,"
                            + " ISNULL(mc,N'') AS mc, ISNULL(gg,N'') AS gg, ISNULL(pl_sl,0) AS pl_sl,"
                            + " ISNULL(xq_sl,0) AS xq_sl, ISNULL(rk_sl,0) AS rk_sl, ISNULL(ja,'N') AS ja,"
                            + " ISNULL([源工单号],N'') AS 源工单号, ISNULL([根工单号],N'') AS 根工单号,"
                            + " ISNULL([是否切单],N'N') AS 是否切单, ISNULL([工艺路线],N'') AS 工艺路线,"
                            + " CAST(CONVERT(varchar(10), cp_date, 120) AS nvarchar(20)) AS 交期,"
                            + " CAST(ISNULL(CAST(bz AS nvarchar(500)),N'') AS nvarchar(500)) AS 父备注"
                            + " FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + "   AND (? IS NULL OR pl_xc=?) AND (? = N'' OR ISNULL([批次号],N'')=?)"
                            + " ORDER BY id",
                    no, xcOf(xc), xcOf(xc), batch == null ? "" : batch, batch == null ? "" : batch);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new IllegalStateException("工单行不存在或已作废,不能切单");
        }
    }

    /** 子行:按 行id 优先,否则按 子工单号(必须带源工单号=是切出来的)。 */
    private Map<String, Object> loadChild(Map<String, Object> req) {
        Object rid = req.get("行id");
        try {
            if (rid != null && !String.valueOf(rid).isBlank() && !"null".equals(String.valueOf(rid)))
                return jdbc.queryForMap(
                        "SELECT id, pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(pl_sl,0) AS pl_sl,"
                                + " ISNULL(xq_sl,0) AS xq_sl, ISNULL(rk_sl,0) AS rk_sl, ISNULL(ja,'N') AS ja,"
                                + " [源工单号], [源工单行id], [拆分序号] FROM dbo.plang"
                                + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'",
                        Long.parseLong(String.valueOf(rid).trim()));
            String no = str(req.get("工单号"));
            if (no == null) throw new IllegalArgumentException("撤回切单缺少 工单号/行id");
            // ⚠ 按 (工单号 + 工单行号) 定位(用户口径:这两个才是唯一工单);没给行号才退回首行
            Object xc = req.get("工单行号");
            Map<String, Object> row = jdbc.queryForMap(
                    "SELECT TOP 1 id, pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(pl_sl,0) AS pl_sl,"
                            + " ISNULL(xq_sl,0) AS xq_sl, ISNULL(rk_sl,0) AS rk_sl, ISNULL(ja,'N') AS ja,"
                            + " [源工单号], [源工单行id], [拆分序号] FROM dbo.plang"
                            + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + "   AND (? IS NULL OR pl_xc=?) ORDER BY id",
                    no, xcOf(xc), xcOf(xc));
            return row;
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new IllegalStateException("工单不存在或已作废");
        }
    }

    /**
     * 可切上限 = 排产数量 − max(已入库, **本行**各工序已完工报工量折回成品)。
     *
     * <p>🔴 2026-10-30 单位口径修正(断点 2):报工量 {@code scjl.sl} 是**工序单位**
     * (= 排产数量 × 该道换算率,见 {@link WoReportService#complete} 的 cap),而 {@code pl_sl} 是**成品单位**。
     * 旧写法直接把两者相减 ⇒ 换算率 > 1 的路线必然算错:
     * 实测 GY-2026-10-0006 切炭换算率 3、排产 6000 ⇒ 切炭台账计划 18000;切炭一旦报工,
     * 可切上限 = 6000 − 18000 = **−12000**,永远切不出来;反之报工小时又会把已完工量当可切量切走。
     * 现按「各道报工量 ÷ 该道换算率」折回成品单位再取最大值。
     *
     * <p>🔴 2026-10-15:报工量按**行**统计(原来按 pl_no 整单汇总,会把别的行的报工算进来)。
     */
    private double cutLimit(Map<String, Object> p, String batch) {
        double plSl = num(p.get("pl_sl"));
        long rowId = ((Number) p.get("id")).longValue();
        String no = String.valueOf(p.get("pl_no"));
        String route = str(p.get("工艺路线"));
        double done = maxCompletedOfRow(rowId, no, batch);          // 工序单位
        double doneAsFinished = round(done / rateOf(route, null, rowId, no, batch));
        double bound = Math.max(num(p.get("rk_sl")), doneAsFinished);
        return round(plSl - bound);
    }

    /**
     * 换算率:优先按路线 + 工序取;工序为空时取本行**已报工量最大的那道**的换算率(切单上限只需要"折回成品"的比例)。
     *
     * <p>路线为空(历史行)或路线里查不到该工序时返回 1 —— 与 {@link WoReportService#complete}
     * 的兜底口径一致(取不到换算率就按 1 算),不会把上限算成 0。
     */
    private double rateOf(String route, String op, long rowId, String plNo, String batch) {
        String rt = route == null ? "" : route.trim();
        if (rt.isEmpty() || op == null) {
            // 没有工序/路线:取本行已报工量最大的那道工序的换算率
            List<String> ops = jdbc.queryForList(
                    "SELECT TOP 1 s.gxdm FROM dbo.scjl s"
                            + " WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                            + "   AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id = s.gd_id AND pc.plang_id = ?)"
                            + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'')=?))"
                            + " GROUP BY s.gxdm ORDER BY SUM(ISNULL(s.sl,0)) DESC", String.class,
                    plNo, rowId, batch == null ? "" : batch);
            if (ops.isEmpty()) return 1;
            op = ops.get(0);
        }
        Double v = jdbc.queryForObject(
                "SELECT MAX(ISNULL(换算率,1)) FROM dbo.bs_route WHERE 工艺路线编码=? AND 工序名称=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y'", Double.class, rt, op);
        return v == null || v <= 0 ? 1 : v;
    }

    /**
     * 该**工单行**各工序已完工报工量的最大值(报工封顶按「工序 × 工单行」比对,故取最大工序量当约束)。
     * 行级键 = scjl.gd_id → plang_pc.plang_id = 本行;老数据 gd_id 为空时按(工单号 + 本行批次号)兜底。
     */
    private double maxCompletedOfRow(long rowId, String plNo, String batch) {
        Double v = jdbc.queryForObject(
                "SELECT ISNULL(MAX(s),0) FROM ("
                        + "  SELECT SUM(ISNULL(sl,0)) AS s FROM dbo.scjl s"
                        + "   WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "     AND EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id = s.gd_id AND pc.plang_id = ?)"
                        + "   GROUP BY s.gxdm"
                        + "  UNION ALL"
                        + "  SELECT SUM(ISNULL(sl,0)) AS s FROM dbo.scjl s"
                        + "   WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "     AND ISNULL(s.gd_id,0) = 0 AND ISNULL(s.[批次号],N'') = ?"
                        + "   GROUP BY s.gxdm) t", Double.class, plNo, rowId, plNo, batch == null ? "" : batch);
        return v == null ? 0 : v;
    }

    /** 该工单各工序已完工报工量的最大值(整单口径;保留给家族汇总等整单场景) */
    private double maxCompleted(String plNo) {
        Double v = jdbc.queryForObject(
                "SELECT ISNULL(MAX(s),0) FROM (SELECT SUM(ISNULL(sl,0)) AS s FROM dbo.scjl"
                        + "  WHERE gldh=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(wgzt,'N')='Y'"
                        + "  GROUP BY gxdm) t", Double.class, plNo);
        return v == null ? 0 : v;
    }

    /** 已切出数量(该父行名下未作废子单的排产数量之和;撤回后自然回落)。 */
    private double sumChildren(long parentId) {
        Double v = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(pl_sl,0)),0) FROM dbo.plang WHERE [源工单行id]=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Double.class, parentId);
        return v == null ? 0 : v;
    }

    /** 下一个拆分序号(同父行**含已撤回行**取最大 +1:撤回后再切不复用旧号,子单号不重号) */
    private int nextSplitSeq(long parentId, String parentNo) {
        Integer max = jdbc.queryForObject(
                "SELECT ISNULL(MAX(ISNULL([拆分序号],0)),0) FROM dbo.plang WHERE [源工单行id]=?",
                Integer.class, parentId);
        return (max == null ? 0 : max) + 1;
    }

    /** 血缘根:父单本身是子单则继承其根;否则父单自己就是根(顶级原单聚合时用自身单号兜底) */
    private String familyRoot(Map<String, Object> p) {
        String root = str(p.get("根工单号"));
        return root != null ? root : String.valueOf(p.get("pl_no"));
    }

    /**
     * 家族汇总(按**根**聚合,会议口径:多级切分一律按根单):张数 + Σ计划数量 + Σ入库数量 + Σ已完工报工。
     * 计划员看整体进度 / 订单跟踪表数量闭合用(原单 + 全部子孙之和)。
     */
    public Map<String, Object> familySummary(String root) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (root == null || root.isBlank()) return out;
        Map<String, Object> agg = jdbc.queryForMap(
                "SELECT COUNT(*) AS 张数, ISNULL(SUM(ISNULL(pl_sl,0)),0) AS 计划数量,"
                        + " ISNULL(SUM(ISNULL(rk_sl,0)),0) AS 入库数量 FROM dbo.plang"
                        + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND (pl_no=? OR ISNULL([根工单号],N'')=?)", root, root);
        out.put("根工单号", root);
        out.put("张数", agg.get("张数"));
        out.put("计划数量", round(num(agg.get("计划数量"))));
        out.put("入库数量", round(num(agg.get("入库数量"))));
        Double done = jdbc.queryForObject(
                "SELECT ISNULL(SUM(s),0) FROM (SELECT gldh, MAX(s) AS s FROM"
                        + " (SELECT gldh, SUM(ISNULL(sl,0)) AS s FROM dbo.scjl"
                        + "   WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(wgzt,'N')='Y' AND gldh IN"
                        + "     (SELECT pl_no FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y'"
                        + "       AND (pl_no=? OR ISNULL([根工单号],N'')=?))"
                        + "   GROUP BY gldh, gxdm) t GROUP BY gldh) u", Double.class, root, root);
        out.put("已完工报工", done == null ? 0 : round(done));
        return out;
    }

    /** 切单操作日志(谁/何时/从哪单切出多少/生成哪张子单/是否撤回);失败不阻断业务 */
    private void logSplit(String op, String parentNo, long parentId, String childNo, String root, Integer seq,
                          double qty, double parentLeft, String due, String remark, String user) {
        try {
            jdbc.update("INSERT INTO dbo.wo_split_log (操作类型, 父工单号, 父工单行id, 子工单号, 根工单号, 切单序号,"
                            + " 切出数量, 父单剩余量, 子单交期, 原因备注, asp_cancel, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,N'N',?,GETDATE())",
                    op, parentNo, parentId, childNo, root, seq, qty, parentLeft,
                    due == null ? null : java.time.LocalDate.parse(due), remark, user);
        } catch (Exception ignore) { /* 日志失败不阻断业务 */ }
    }

    /**
     * 占用链拆账:父行占用减切出量 + 子行新增同量(SO 行剩余可转总量不变)。
     * 找不到父行占用(历史数据/非订单结转来源)时返回 false,不阻断切单。
     *
     * <p>🔴 2026-10-30 修键:行键统一按「**工单号#行号**」匹配(现行写入方
     * {@code QuickScheduleService.createFromOrderLine → VoucherFlowService.linkLine} 就是两段键),
     * 并兼容 2026-10-14 那批历史「工单号#行号#批次号」键。
     * 原实现只拼 3 段键 ⇒ 与新写入方对不上、拆账长期空转:父单占用不核减、子单没有来源占用
     * ⇒ 余量行级口径算不出来,订单结转页/追溯也看不到子单来源(2026-10-30 用户报障 −10/−90 的伴生问题)。
     */
    private boolean splitLink(String parentNo, int parentXc, String batch, String childNo, Long childId, double qty) {
        try {
            String parentKey = parentNo + "#" + parentXc;
            List<Map<String, Object>> links = jdbc.queryForList(
                    "SELECT TOP 1 source_panel_code, source_form_no, source_detail_key, source_line_key,"
                            + " inventory_code, ISNULL(linked_quantity,0) AS linked_quantity"
                            + " FROM form_flow_link WHERE target_panel_code='PLANG'"
                            + " AND (target_line_key=? OR target_line_key LIKE ?) AND link_status='ACTIVE'"
                            + " ORDER BY CASE WHEN target_line_key=? THEN 0 ELSE 1 END, id DESC",
                    parentKey, parentKey + "#%", parentKey);
            if (links.isEmpty()) {
                log.warn("[切单] 父行 {} 没有订单占用记录,占用链不拆账(历史数据/非结转来源)", parentKey);
                return false;
            }
            Map<String, Object> l = links.get(0);
            double cur = num(l.get("linked_quantity"));
            if (cur + 0.0001 < qty) {   // 占用不足(=号段错配),不冒险改账
                log.warn("[切单] 父行 {} 占用 {} 小于切出量 {},占用链不拆账", parentKey, cur, qty);
                return false;
            }
            int n = jdbc.update("UPDATE form_flow_link SET linked_quantity = linked_quantity - ?"
                    + " WHERE target_panel_code='PLANG' AND (target_line_key=? OR target_line_key LIKE ?)"
                    + " AND link_status='ACTIVE'", qty, parentKey, parentKey + "#%");
            if (n == 0) {
                log.warn("[切单] 父行 {} 占用核减未命中任何行", parentKey);
                return false;
            }
            jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_detail_key, source_line_key,"
                            + " target_panel_code, target_form_no, target_detail_key, target_line_key,"
                            + " inventory_code, source_quantity, linked_quantity, link_status, create_by)"
                            + " VALUES (?,?,?,?,'PLANG',?,NULL,?,?,?,?,'ACTIVE',?)",
                    l.get("source_panel_code"), l.get("source_form_no"), l.get("source_detail_key"), l.get("source_line_key"),
                    childNo, childNo + "#1", l.get("inventory_code"), qty, qty,
                    currentOrSystem());
            return true;
        } catch (Exception e) {
            log.warn("[切单] 占用链拆账异常(不阻断切单): {}", e.getMessage());
            return false;   // 链路表缺失等场景不阻断切单(数量守恒不依赖它)
        }
    }

    /** 占用链回冲:子行占用置 RELEASED + 父行占用加回还原量(键与 splitLink 同)。 */
    private boolean mergeLink(String parentNo, int parentXc, String batch, String childNo, double qty) {
        try {
            int released = jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                    + " WHERE target_panel_code='PLANG' AND target_form_no=? AND link_status='ACTIVE'", childNo);
            String parentKey = parentNo + "#" + parentXc;
            int back = jdbc.update("UPDATE form_flow_link SET linked_quantity = linked_quantity + ?"
                    + " WHERE target_panel_code='PLANG' AND (target_line_key=? OR target_line_key LIKE ?)"
                    + " AND link_status='ACTIVE'", qty, parentKey, parentKey + "#%");
            if (back == 0) log.warn("[撤回切单] 父行 {} 占用回冲未命中任何行", parentKey);
            return released > 0 || back > 0;
        } catch (Exception e) {
            log.warn("[撤回切单] 占用链回冲异常(不阻断): {}", e.getMessage());
            return false;
        }
    }

    /**
     * 按钮留痕(yj_usage_log;列固定为 user_name/real_name/event_type/panel_name/action_name/doc_no/created_at
     * —— 无备注列,故方向与数量由「两侧各一条 + 追溯里的父子工单块」表达)。失败不阻断业务。
     *
     * <p>2026-10-15:补 [工单行号] —— 用户口径「流转时间线…要根据工单行号完成」;行键落专列不拼进 doc_no。
     */
    private void logUsage(String user, String action, String docNo, Integer xc) {
        try {
            jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no,"
                            + " [工单行号], created_at)"
                            + " VALUES (?, ISNULL((SELECT real_name FROM yj_user WHERE username = ?), ?),"
                            + " N'生产', ?, ?, ?, ?, GETDATE())",
                    user, user, user, LOG_PANEL, action, docNo, xc);
        } catch (Exception ignore) { /* 留痕失败不阻断业务 */ }
    }

    private String currentOrSystem() {
        try {
            var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
            return auth == null || auth.getName() == null || auth.getName().isBlank() ? "system" : auth.getName();
        } catch (Exception e) {
            return "system";
        }
    }

    private static Integer xcOf(Object v) {
        if (v == null || String.valueOf(v).isBlank() || "null".equals(String.valueOf(v))) return null;
        if (v instanceof Number n) return n.intValue();
        try { return Integer.valueOf(String.valueOf(v).trim()); } catch (NumberFormatException e) { return null; }
    }

    private static String str(Object o) {
        return o == null || String.valueOf(o).isBlank() ? null : String.valueOf(o).trim();
    }

    private static double num(Object o) {
        if (o == null || String.valueOf(o).isBlank()) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return 0; }
    }

    private static double round(double v) { return Math.round(v * 10000.0) / 10000.0; }

    /** 数量显示:去掉无意义的小数尾巴(前端只读回执用) */
    private static Object trim(double v) {
        double r = round(v);
        return r == Math.floor(r) ? (Object) (long) r : (Object) r;
    }
}
