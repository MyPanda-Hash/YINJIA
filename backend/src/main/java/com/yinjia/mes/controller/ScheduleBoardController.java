package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.ExternalReportAbsorbService;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.ProductionSettingsService;
import com.yinjia.mes.service.ScheduleBoardService;
import com.yinjia.mes.service.ProcessTaskService;
import com.yinjia.mes.service.SchedulePreplanService;
import com.yinjia.mes.service.WorkOrderDayPlanService;
import com.yinjia.mes.service.WorkOrderTransferService;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 排产工作台(实现总结 V1.0 §5):待排产池/统计/批量排入/撤销排产/今日已排产。
 *
 * <p>权限(2026-10-16 起挂**页面面板**;2026-10-28 生产加工单 MANU_ORDER 下架后不再有旧面板授权):
 * 见 {@link PagePanelRegistry}。本控制器同时服务三个页面,故读端点按「任一命中」放行、
 * 写端点按各自页面的动作词判定:
 * <ul>
 *   <li>快速排产 SCHEDULE_BOARD:/pending /today(池只属本页)、/assign /preplan(排产)、/unassign(撤销排产);</li>
 *   <li>工单排产看板 WORK_ORDER_BOARD:/linesSummary /scheduled /workshops,以及 /transfer(调拨)、
 *       /transferRevoke(撤回调拨)、/printStamp(打印);</li>
 *   <li>生产工单列表 WORK_ORDER_LIST:内嵌快速排产弹窗会调 /pending /today /stats /routeSteps /preplan
 *       ⇒ 这些读端点与「排产」动作对它一并放行。</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/px/scheduleBoard")
public class ScheduleBoardController {

    /** 「排产」两个入口:快速排产页自带按钮 + 生产工单页弹出的内嵌快速排产(动作词同为 assign) */
    private static final String[] SCHEDULING_ENTRIES = {
            PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_LIST};
    /** 打印生产任务单的两个入口:工单排产看板 + 生产工单列表 */
    private static final String[] PRINT_ENTRIES = {
            PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST};

    private final ScheduleBoardService service;
    private final PanelPermissionService perm;
    private final WorkOrderTransferService transferService;
    /** 工序—产线预排(2026-10-05):排产即按路线预排全程计划线 */
    private final ProcessTaskService processTask;
    /** 手机端/外部报工吸收(2026-10-17):外部直写 scjl 的完工行 → 补镜像 + 推进 + 转序 */
    private final ExternalReportAbsorbService absorbService;
    /** 工单日排产(2026-10-29):生产工单/工单排产两页表格内的日期列 —— 读计划 + 写计划(不另记完成量) */
    private final WorkOrderDayPlanService dayPlanService;
    /** 工序路线排线编排(2026-11-13 第五轮):排产数量 &lt; 需求数量时先把剩余数量自动切单,再排产 */
    private final SchedulePreplanService preplanService;
    /** 报工审核钩子/产成品入库补生成(2026-11-13):finishInBackfill 复用按钮服务的多批次入库草稿逻辑 */
    private final com.yinjia.mes.service.ButtonService buttons;
    /** 看板行 → 过程检验单跳转(2026-11-24):按产品计划判该出哪几张 + 带出最新一张存活单据 */
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    public ScheduleBoardController(ScheduleBoardService service, PanelPermissionService perm,
                                   WorkOrderTransferService transferService, ProcessTaskService processTask,
                                   ExternalReportAbsorbService absorbService,
                                   WorkOrderDayPlanService dayPlanService,
                                   SchedulePreplanService preplanService,
                                   com.yinjia.mes.service.ButtonService buttons,
                                   org.springframework.jdbc.core.JdbcTemplate jdbc) {
        this.service = service;
        this.perm = perm;
        this.transferService = transferService;
        this.processTask = processTask;
        this.absorbService = absorbService;
        this.dayPlanService = dayPlanService;
        this.preplanService = preplanService;
        this.buttons = buttons;
        this.jdbc = jdbc;
    }

    @GetMapping("/productionSettings")
    public ApiResult<Map<String, Double>> productionSettings() {
        perm.requirePanelView(PagePanelRegistry.SCHEDULE_BOARD);
        return ApiResult.ok(ProductionSettingsService.read(jdbc));
    }

    @PostMapping("/productionSettings")
    public ApiResult<Map<String, Double>> saveProductionSettings(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.SCHEDULE_BOARD);
        perm.requireButton(PagePanelRegistry.SCHEDULE_BOARD, "排产");
        return ApiResult.ok(ProductionSettingsService.save(jdbc, body, currentUser()));
    }

    /** 待排产池(已审核·未指派产线);9.29 批次③:车间账号看不到池(池内行无产线 ⇒ 无车间判据)
     *  2026-10-15:生产工单页的「排产」一次只排一行,靠 `keyword = 工单号#行号` 收敛到该行
     *  (曾为多选加过的 `限定行id` 列表通道已按用户口径回退)。 */
    @PostMapping("/pending")
    public ApiResult<List<Map<String, Object>>> pending(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.pending(str(body == null ? null : body.get("keyword")),
                str(body == null ? null : body.get("客户")), workshop()));
    }

    /** 统计:待排产/今日排产/总未完成 + 产线下拉(带当日负荷/日产能) + 班组下拉;按登录账号车间收敛 */
    @PostMapping("/stats")
    public ApiResult<Map<String, Object>> stats() {
        perm.requirePanelViewAny(PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_BOARD,
                PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.stats(workshop()));
    }

    /** 批量排入:逐张 scheduleOne(守卫/守恒/留痕);回执含产线当日负荷/超载提示 */
    @PostMapping("/assign")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> assign(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(SCHEDULING_ENTRIES);
        perm.requireButtonAny(SCHEDULING_ENTRIES, "排产");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(service.assign(rows, currentUser()));
    }

    /**
     * 工序路线排线弹窗数据(2026-10-07):该工单行要走的每道工序 + 换算后计划量 + 默认计划完工日 + 已有台账。
     * 排产前用它把整条工艺路线的线**一次选好**(人工选,不再是系统自动预排)。
     */
    @PostMapping("/routeSteps")
    public ApiResult<Map<String, Object>> routeSteps(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(SCHEDULING_ENTRIES);
        String no = str(body.get("加工单号"));
        Object id = body.get("行id");
        Long lineId = id == null || String.valueOf(id).isBlank() ? null : Long.valueOf(String.valueOf(id));
        return ApiResult.ok(processTask.routeSteps(no, lineId));
    }

    /**
     * 工序路线排线提交(2026-10-07):**排产 + 预排全程线** —— 首道线写 plang.scx / plang_pc(复用现有排产口径),
     * 全路线写台账 wo_process_line;前道报工完工后自动转序到下一道的计划线。
     * 撤销排产会**同时作废台账**(避免"没排产却有计划线")。
     *
     * <p>排产数量(2026-10-16 用户口径「实现排产数」):由排产员人工给定(参考库 pl_sl 口径「默认=需求数量、可改」),
     * 空 = 沿用该行现值、现值为 0 时取需求数量(旧口径「空=全排」)。
     */
    @PostMapping("/preplan")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> preplan(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(SCHEDULING_ENTRIES);
        perm.requireButtonAny(SCHEDULING_ENTRIES, "预排线");
        String no = str(body.get("加工单号"));
        Object id = body.get("行id");
        Long lineId = id == null || String.valueOf(id).isBlank() ? null : Long.valueOf(String.valueOf(id));
        List<Map<String, Object>> steps = (List<Map<String, Object>>) body.getOrDefault("步骤", List.of());
        Object qty = body.get("排产数量");
        Double planQty = qty == null || String.valueOf(qty).isBlank() || "null".equals(String.valueOf(qty))
                ? null : Double.valueOf(String.valueOf(qty));
        return ApiResult.ok(preplanService.preplan(no, lineId, steps, str(body.get("排产班组")), planQty, currentUser()));
    }

    /**
     * 产成品入库草稿**补生成**(2026-11-13 多批次口径):对指定工单行,按全部已审核的最后一道工序报工
     * 重算/补生成多批次入库草稿(幂等;已提交/已审核的入库单不动、后续批次另建新单)。
     * 用途:①修好自动生成逻辑后补历史工单;②现场发现漏生成时手工触发。
     * 权限:与「排产」同口径(排产员/生产管理)。
     */
    @PostMapping("/finishInBackfill")
    public ApiResult<Map<String, Object>> finishInBackfill(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(SCHEDULING_ENTRIES);
        perm.requireButtonAny(SCHEDULING_ENTRIES, "排产");
        String no = str(body.get("加工单号"));
        Object id = body.get("行id") != null ? body.get("行id") : body.get("工单行id");
        Long lineId = id == null || String.valueOf(id).isBlank() ? null : Long.valueOf(String.valueOf(id));
        return ApiResult.ok(buttons.finishInBackfill(no, lineId, currentUser()));
    }

    /** 撤销排产回池(换线=撤销+重排);有报工/入库不可撤销 */
    @PostMapping("/unassign")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> unassign(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.SCHEDULE_BOARD, "撤销排产");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(service.unassign(rows, currentUser()));
    }

    /** 左侧骨架:生产线档案全部线(含停用)未交量汇总(参考工单排产页,2026-09-23 去班别;
     *  开线状态字段已随开线管理下线移除,2026-09-24 用户拍板);9.29 批次③:车间账号只出本车间的线 */
    @PostMapping("/linesSummary")
    public ApiResult<List<Map<String, Object>>> linesSummary(@RequestBody(required = false) Map<String, Object> body) {
        // 调用方只有工单排产看板(左侧骨架)与生产工单列表(产线下拉)—— 快速排产页不调它,
        // 故**不放行 SCHEDULE_BOARD**(收紧:拿"快速排产"权限的人不该读到别的页面的骨架数据)。
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.linesSummary(str(body == null ? null : body.get("开工日期")), workshop()));
    }

    /** 选中产线的未完工明细，旧客户端传入的 scope 忽略，车间权限照常生效 */
    @PostMapping("/scheduled")
    public ApiResult<List<Map<String, Object>>> scheduled(@RequestBody(required = false) Map<String, Object> body) {
        // 调用方只有工单排产看板(选中线的排产明细);快速排产页不调它 ⇒ 不放行 SCHEDULE_BOARD
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_BOARD);
        String line = str(body == null ? null : body.get("生产线"));
        List<Map<String, Object>> rows = service.scheduled(line, workshop());
        // 🔴 2026-10-17 用户口径「不能做到当前数据满足就进入下一个工序吗?……让当前数据满足就进入,
        //   而不是完成审核才进入」:明细里凡是「当前工序完工量 ≥ 当前工序计划量」的行,说明这一道已经做够,
        //   当场按数据推进到下一道(判据 = 报工审核钩子**同一个方法**,见 ProcessTaskService.advanceSatisfied)。
        //   推进过就重取一次明细 ⇒ 界面直接显示推进后的当前工序/产线,不用刷新两次。
        if (processTask.advanceSatisfied(rows, currentUser())) {
            rows = service.scheduled(line, workshop());
        }
        return ApiResult.ok(rows);
    }

    /**
     * **工单日排产·读**(2026-10-29):生产工单 / 工单排产 两页表格内「日期列」的数据。
     *
     * <p>用户口径:「在当前的表格内容处插入当前设定的日排产数量,修改需要针对当前生产工单和
     * 工单排产中都要实现」⇒ 不加任何新表格/块,两页各自在现有明细表里追加列,共用本接口:
     * <ul>
     *   <li>生产工单页:传 {@code 行id}(当前表格行),工序取各行「当前工序」;</li>
     *   <li>工单排产页:传 {@code 生产线}，工序取该工单行当前排产工序。</li>
     * </ul>
     * 返回窗口内每行的「日计划」(2026-10-31 起为**自动均摊的派生值**,见 DayPlanSpread,
     * 不再读/写 wo_day_plan)与「日报工」(scjl 已审核,含手机端吸收);
     * 日期格只读(用户口径「当前不需要手填,能自动算就可以了」)。只读接口 ⇒ 只校验页面「可见」。
     */
    @PostMapping("/dayPlan/data")
    public ApiResult<Map<String, Object>> dayPlanData(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        Object d = b.get("未来天数");
        Integer future = d instanceof Number n ? n.intValue() : null;
        return ApiResult.ok(dayPlanService.data(longList(b.get("行id列表")), str(b.get("生产线")),
                future, workshop()));
    }

    /**
     * **工单日排产·写**(2026-10-29;2026-10-31 语义更新为「人工指定覆盖」):
     * 数量 &gt; 0 = 指定该天(该天不再自动摊);0/空 = 软删该格 = **恢复自动**。
     * 超分配不再整笔回滚(返回「超分配」清单,前端提示)。动作词 dayplan(两页任一授予即可)。
     */
    @PostMapping("/dayPlan/save")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> dayPlanSave(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButtonAny(new String[]{PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST},
                "日排产");
        List<Map<String, Object>> cells = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(dayPlanService.save(cells, currentUser()));
    }

    /**
     * **改排产日期**(2026-10-31):就地改「计划开工日 / 预定完成日」。
     *
     * <p>body: {@code { 行id, 计划开工日期?, 交期? }} —— 只传改动的那一个也行;
     * 写 plang(真源)+ 镜像 plang_pc + 同步 wo_process_line 当前工序的计划区间
     * (用户口径「该日期要同步吧」:日期列窗口来自那些区间,不同步会把新日期藏起来)。
     * 动作词 **日排产**(dayplan) —— 两页动作集里都有、且改数量用的也是它;不用 assign:
     * 工单排产页(WORK_ORDER_BOARD)的动作集里没有 assign,挂它等于该页永远点不动。
     */
    @PostMapping("/rowDates")
    public ApiResult<Map<String, Object>> rowDates(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButtonAny(new String[]{PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST},
                "日排产");
        Object ido = body.get("行id");
        long rowId;
        try {
            rowId = ido instanceof Number n ? n.longValue() : Long.parseLong(String.valueOf(ido).trim());
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("缺少工单行id");
        }
        return ApiResult.ok(service.updateRowDates(rowId, str(body.get("计划开工日期")),
                str(body.get("交期")), currentUser()));
    }

    /**
     * **成型车间排单计划**(2026-10-31 用户口径「需要能打出这样的报表形式,就在当前工单排产处实现,
     * 不需要根据产线处理」):全产线一张报表的取数 —— 全部在册排产行 + 各行日计划(只读)。
     * body: {@code { 生产线? }};传产线则只打这条线(2026-11-01 用户口径);动作词 打印(两页任一授予即可)。
     */
    @PostMapping("/planSheet")
    public ApiResult<Map<String, Object>> planSheet(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButtonAny(new String[]{PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST},
                "打印");
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(dayPlanService.planSheet(str(b.get("生产线")), workshop()));
    }

    private static List<Long> longList(Object o) {
        if (!(o instanceof List<?> list) || list.isEmpty()) return List.of();
        List<Long> out = new java.util.ArrayList<>();
        for (Object x : list) {
            if (x instanceof Number n) out.add(n.longValue());
            else {
                try { out.add(Long.valueOf(String.valueOf(x).trim())); } catch (NumberFormatException ignore) { }
            }
        }
        return out;
    }

    /**
     * 批量调线(旧入口,2026-10-29 起**并入调拨口径**)。
     *
     * <p>原实现只改产线:不写轨迹、不做工序校验 —— 等于给「调拨只能调拨到当前工序的产线中」
     * 留了一条绕过口。前端已无调用方(本页调拨走 /transfer),保留 URL 只为兼容老调用方;
     * 实现直接转 {@link WorkOrderTransferService#transfer}(同一套工序守卫 + 轨迹 + 可撤回),
     * 从此**只有一条改线路径**。
     */
    @PostMapping("/reassign")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> reassign(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_BOARD, "调拨");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(transferService.transfer(rows, str(body.get("目标生产线")), null,
                "批量调线", currentUser()));
    }

    // ══════════ 工单调拨(9.29 生产管理批次 ②,2026-10-05):产线/车间两级目标 + 轨迹 + 可撤回 ══════════
    // 与 /reassign(只改产线、无轨迹)的区别:本组写 wo_transfer_log 轨迹并支持按轨迹撤回。
    // 权限:页面面板查看 + 「调拨/撤回调拨」动作词。

    /** 车间下拉(启用产线的车间 + 该车间产线数;调拨弹窗用) */
    @PostMapping("/workshops")
    public ApiResult<List<Map<String, Object>>> workshops() {
        // 调用方:工单排产看板(调拨弹窗车间下拉)+ 组织架构(管理员,恒过);快速排产页不调它
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(transferService.workshops());
    }

    /** 调拨:勾选工单 → 目标产线(+ 可选目标车间校验)+ 原因;写轨迹、留痕 */
    @PostMapping("/transfer")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> transfer(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_BOARD);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_BOARD, "调拨");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(transferService.transfer(rows, str(body.get("目标生产线")), str(body.get("目标车间")),
                str(body.get("原因")), currentUser()));
    }

    /**
     * **调拨候选**(2026-10-29 用户口径「调拨只能调拨到当前工序的产线中」):弹窗的目标车间/产线下拉数据。
     *
     * <p>与 {@link WorkOrderTransferService#transfer} 的守卫**同一处口径**
     * ({@code ProcessTaskService.currentProcess} + {@code lineScope}),前端只展示、不自己拼;
     * 多行勾选时返回**交集**候选(不同工序没有共同合法目标 → 可调拨=false + 提示)。
     */
    @PostMapping("/transferTargets")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> transferTargets(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_BOARD);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_BOARD, "调拨");
        List<Map<String, Object>> rows = body == null ? List.of()
                : (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(transferService.targets(rows));
    }

    /** 撤回调拨:按工单最后一条生效轨迹把产线调回原线(轨迹标撤销,留痕不删) */
    @PostMapping("/transferRevoke")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> transferRevoke(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_BOARD);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_BOARD, "撤回调拨");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(transferService.revoke(rows, currentUser()));
    }

    /** 今日已排产(mode=today)/全部已排产(mode=all);9.29 批次③:按登录账号车间收敛 */
    @PostMapping("/today")
    public ApiResult<List<Map<String, Object>>> today(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(service.today(str(body == null ? null : body.get("mode")),
                str(body == null ? null : body.get("keyword")), workshop()));
    }

    /** 工单追溯:头+时间线+排产/完工/入库+**质检段(三类工序检验单 + 应检/已检/缺检/结论汇总)**+领料+父子/调拨/家族 */
    @PostMapping("/trace")
    public ApiResult<Map<String, Object>> trace(@RequestBody Map<String, Object> body) {
        // 追溯弹窗(WorkOrderTraceDialog)挂在工单排产看板与生产工单列表两处;
        // 2026-10-28 生产加工单 MANU_ORDER 下架后不再作为放行来源。
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_LIST, PagePanelRegistry.WORK_ORDER_BOARD);
        return ApiResult.ok(service.workOrderTrace(str(body.get("工单号")),
                longOf(body.get("工单行id") != null ? body.get("工单行id") : body.get("行id"))));
    }

    private static Long longOf(Object o) {
        if (o == null || String.valueOf(o).isBlank() || "null".equals(String.valueOf(o))) return null;
        try { return Long.valueOf(String.valueOf(o).trim()); }
        catch (NumberFormatException e) { throw new IllegalArgumentException("工单行id无效"); }
    }

    /** 打印生产任务单留痕:打印次数+1、打印人/打印时间(权限=MANU_ORDER 打印) */
    @PostMapping("/printStamp")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> printStamp(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PRINT_ENTRIES);
        perm.requireButtonAny(PRINT_ENTRIES, "打印");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());
        return ApiResult.ok(service.printStamp(rows, currentUser()));
    }

    /**
     * **手机端报工吸收**(2026-10-17):把外部(参考库 PDA/手机扫码)直写 {@code scjl} 的完工行
     * 按 MES 报工审核的同一套后果补齐 —— 补排产镜像(产线/班组/批次/客户/产品…)、
     * 推进 {@code plang.当前工序/完工状态}、**转序派线**(前道完工 → 切到下一道的预排线)。
     *
     * <p>为什么需要:手机端报工不生成 MES 工序报工单 ⇒ 不走审核 ⇒ 转序钩子从未执行,
     * 于是看板算得出完工量、工单却卡在当前线不动。定时任务
     * ({@link com.yinjia.mes.service.ExternalReportAbsorbScheduler},默认每分钟)会自动跑,
     * 本端点用于**立即生效 / 手工补跑**(返回逐行明细:锚到哪一行、补了哪些镜像、转序结果或跳过原因)。
     */
    @PostMapping("/absorbMobile")
    public ApiResult<Map<String, Object>> absorbMobile(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.SCHEDULE_BOARD, PagePanelRegistry.WORK_ORDER_LIST,
                PagePanelRegistry.WORK_ORDER_BOARD);
        Integer days = null;
        Object d = body == null ? null : body.get("days");
        if (d instanceof Number n) days = n.intValue();
        else if (d != null && !String.valueOf(d).isBlank()) {
            try { days = Integer.valueOf(String.valueOf(d).trim()); } catch (NumberFormatException ignore) { /* 非法值用默认 */ }
        }
        // 手工调用一律 force=true:人是显式来补跑的,不该被"本进程已吸收过"的记忆挡掉
        return ApiResult.ok(absorbService.absorb(days, currentUser(), true));
    }

    private static String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }

    /**
     * 登录账号的生产车间(9.29 批次③「排产界面按车间过滤」):yj_user.生产车间;空 = 不受限
     * (管理员/计划组照旧看到全部产线与待排产池)。
     */
    private String workshop() {
        return service.workshopOf(currentUser());
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    /**
     * 工单排产看板 →「检验单」跳转入口(2026-11-24 用户口径)。
     *
     * <p>用户原话:「当前生产工单看板无转跳到对应的出货检验(功能)单据的实现。需要增加,可以将三个检验单
     * 增加转跳到当前这里,针对当前的存在对应检验计划的就显示那些,只要功能就只显示功能,只有表观就只显示表观,
     * 都没有就不显示。」</p>
     *
     * <p>判据 = {@link com.yinjia.mes.service.ProcessInspPlanGate}(与自动出单/入库门禁同一份):
     * 首件看《成型工艺清单》、功能看计划 1PCS、表观看计划 1%;返回每一类「要不要」+ 同工单行最新一张
     * 存活单据的单号/状态(没有单 = 未开单,前端跳面板列表让品质去开)。</p>
     */
    @PostMapping("/inspLinks")
    public ApiResult<Map<String, Object>> inspLinks(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_BOARD, PagePanelRegistry.WORK_ORDER_LIST);
        String wo = body.get("工单号") == null ? "" : String.valueOf(body.get("工单号")).trim();
        int xc = body.get("工单行号") == null ? 0 : (int) Double.parseDouble(String.valueOf(body.get("工单行号")).trim());
        if (wo.isEmpty() || xc <= 0) return ApiResult.error(400, "请先勾选一行工单(工单号 + 工单行号)");
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(p.dm,N'') AS code FROM dbo.plang p"
                        + " WHERE p.pl_no=? AND ISNULL(p.pl_xc,0)=? AND ISNULL(p.asp_cancel,'N')<>'Y'", wo, xc);
        String code = rows.isEmpty() ? "" : String.valueOf(rows.get(0).get("code")).trim();
        com.yinjia.mes.service.ProcessInspPlanGate.Needs needs =
                com.yinjia.mes.service.ProcessInspPlanGate.of(jdbc, code);
        List<Map<String, Object>> items = new ArrayList<>();
        addInspLink(items, "首件", needs.first(), "QC_FIRST_INSP", "qc_first_insp_head", wo, xc);
        addInspLink(items, "功能", needs.func(), "QC_PROC_INSP", "qc_proc_insp_head", wo, xc);
        addInspLink(items, "表观", needs.look(), "QC_ASM_INSP", "qc_asm_insp_head", wo, xc);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("产品编码", code);
        out.put("items", items);
        return ApiResult.ok(out);
    }

    /** 一类检验单:需要才追加;有存活单就带单号+状态,没有就留空(前端显示「未开单」) */
    private void addInspLink(List<Map<String, Object>> items, String label, boolean need,
                             String panel, String table, String wo, int xc) {
        if (!need) return;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("label", label);
        m.put("panelCode", panel);
        List<Map<String, Object>> doc = jdbc.queryForList(
                "SELECT TOP 1 h.[单据编号] AS no,"
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                        + "      WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                        + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中'"
                        + "      WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS st"
                        + " FROM dbo." + table + " h LEFT JOIN dbo.yj_doc_status s"
                        + "   ON s.panel_code=? AND s.doc_no=h.[单据编号]"
                        + " WHERE h.[工单号]=? AND ISNULL(h.[工单行号],0)=? AND ISNULL(h.asp_cancel,'N')<>'Y'"
                        + " ORDER BY h.id DESC", panel, wo, xc);
        m.put("docNo", doc.isEmpty() ? "" : String.valueOf(doc.get(0).get("no") == null ? "" : doc.get(0).get("no")));
        m.put("status", doc.isEmpty() ? "" : String.valueOf(doc.get(0).get("st") == null ? "" : doc.get(0).get("st")));
        items.add(m);
    }
}
