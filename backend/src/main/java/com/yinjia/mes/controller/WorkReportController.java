package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.MobileWorkReports;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.ProcessFlow;
import com.yinjia.mes.service.ProductionSettingsService;
import com.yinjia.mes.service.QcNgNotice;
import com.yinjia.mes.service.WorkOrderBomService;
import com.yinjia.mes.service.WorkReportFrame;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工序报工(移动端扫码报工,2026-10-21 新增)。
 *
 * <p>用户口径:「再写一个工序报工的面版,扫码然后填工序,工序有成型/切碳/组装3个工序。
 * 然后选择后填入数量。提交后根据这个工序报工会影响到生产工单里面的工序进度和当前工序,
 * 还会填入报工记录。」
 *
 * <p><b>为什么不自己重算工序进度</b>:项目已有唯一的推进链路 ——
 * 报工单 {@code WO_REPORT} 保存 → <b>审核</b>触发 {@code ButtonService.runWoAuditHooks},
 * 它依次做:报工记账(wgzt='Y')、工序任务回写、<b>转序派线</b>({@code ProcessTaskService.applyNextProcess})、
 * 生成检验单草稿、入库回填。工序进度/当前工序就在这条链里算,自己再算一遍必然和看板分叉
 * (2026-10-16 就出现过「有报工但工序进度不变蓝」的分叉事故)。
 * ⇒ 这里只做两件事:① 备齐一条报工需要的上下文(工单行 + 工序台账 + 今日已报);
 * ② 提交时走**同一条** {@code callButton} 路径(保存→审核),不另写 SQL 记账。
 *
 * <p>工序名口径:库里实际用的是「成型 / 切炭 / 组装」(注意是**切炭**,用户口述写成"切碳");
 * 台账表 {@code wo_process_line.工序} 与工序字典同源,本接口按台账下发,前端不再硬编。
 */
@RestController
@RequestMapping("/api/px/workReport")
public class WorkReportController {

    private final JdbcTemplate jdbc;
    private final ButtonService buttons;
    private final PanelPermissionService permissions;
    /** BOM 取数(2026-11-13 收口):临时工单用料 wo_bom 优先 → 产品标准组装 BOM 兜底 */
    private final WorkOrderBomService bomService;

    public WorkReportController(JdbcTemplate jdbc, ButtonService buttons, WorkOrderBomService bomService,
                                PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.buttons = buttons;
        this.bomService = bomService;
        this.permissions = permissions;
    }

    /**
     * 工单行产品信息(2026-12-03 用户口径:「填写生产工单号和工单行号后就能带入对应的产品编号信息
     * 在当前的工序报工中」)。
     *
     * <p>桌面端「工序报工」明细里填完工单号 + 工单行号后,前端调本接口把产品编码/名称/规格与生产线
     * 带进当前行;保存时后端 {@code WoReportService.stampProductInfo} 再做同一口径的落库兜底 ——
     * 两边取的都是 plang 这一行,不会各算一套。
     *
     * @param woNo 工单号
     * @param line 工单行号(不传/0 = 取该工单第一行)
     */
    @GetMapping("/lineInfo")
    public ApiResult<Map<String, Object>> lineInfo(@RequestParam String woNo,
                                                   @RequestParam(required = false) Integer line) {
        String no = woNo == null ? "" : woNo.trim();
        if (no.isEmpty()) throw new IllegalArgumentException("工单号不能为空");
        Integer xc = line == null || line <= 0 ? null : line;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(p.dm,N'') AS 产品编码, ISNULL(p.mc,N'') AS 产品名称,"
                        + " ISNULL(p.gg,N'') AS 产品规格, ISNULL(p.jldw,N'') AS 计量单位,"
                        + " ISNULL(p.scx,N'') AS 生产线"
                        + " FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "   AND (? IS NULL OR ISNULL(p.pl_xc,0)=?)"
                        + " ORDER BY ISNULL(p.pl_xc,0), p.id", no, xc, xc);
        return ApiResult.ok(rows.isEmpty() ? Map.of() : rows.get(0));
    }

    /** 扫框标复用原工单行上下文，不要求操作员具备灌料打标权限。 */
    @GetMapping("/frameContext")
    public ApiResult<Map<String, Object>> frameContext(@RequestParam String frameQr) {
        permissions.requireAnyPerm(PagePanelRegistry.MOBILE_REPORT, "报工", "report");
        var frame = WorkReportFrame.lookup(jdbc, frameQr);
        var result = context(frame.order(), frame.line());
        frame.attach(result.getData());
        return result;
    }

    /**
     * 报工上下文:扫工单码之后页面需要的全部数据。
     *
     * @param woNo 工单号
     * @param line 工单行号(0/空 = 未指定,取已排产的第一行)
     */
    @GetMapping("/context")
    public ApiResult<Map<String, Object>> context(@RequestParam String woNo,
                                                  @RequestParam(required = false) Integer line) {
        String no = woNo == null ? "" : woNo.trim();
        if (no.isEmpty()) throw new IllegalArgumentException("工单号不能为空");

        // 工单行:与生产领料同一口径(plang + 排产量),行号优先
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT p.id, p.pl_no AS 工单号, p.pl_xc AS 工单行号, ISNULL(p.scx,N'') AS 生产线,"
                        + " ISNULL(p.dm,N'') AS 物料编码, ISNULL(p.mc,N'') AS 产品名称,"
                        + " ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.jldw,N'') AS 计量单位,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.lot_no,N'') AS 批号,"
                        // 工艺路线:决定这张工单有哪些工序(工序台账就是按它生成的),页面上要显示出来
                        + " ISNULL(p.[工艺路线],N'') AS 工艺路线,"
                        + " ISNULL(p.[当前工序],N'') AS 当前工序, ISNULL(p.[完工状态],N'') AS 完工状态"
                        + " FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " ORDER BY p.pl_xc", no);
        if (rows.isEmpty()) throw new IllegalArgumentException("没有找到该工单(已作废的单查不到)");

        Map<String, Object> head = rows.get(0);
        if (line != null && line > 0) {
            head = rows.stream().filter(r -> r.get("工单行号") instanceof Number n && n.intValue() == line)
                    .findFirst().orElseThrow(() -> new IllegalArgumentException("工单行已变更或作废，请重新查询"));
        }
        Long rowId = ((Number) head.get("id")).longValue();

        // 工序台账(wo_process_line):工序序 / 计划数量 / 状态 / 计划生产线
        Map<String, Double> pending = MobileWorkReports.pendingByOp(jdbc, no, rowId);
        // 预排台账(wo_process_line)按工序名索引 —— 路线里有的道可能**没有**台账行,见下
        Map<String, Map<String, Object>> ledgerRows = new LinkedHashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(工序,N'') AS 工序, ISNULL(工序序,0) AS 工序序,"
                        + " ISNULL(计划数量,0) AS 计划数量, ISNULL(状态,N'') AS 状态,"
                        + " ISNULL(计划生产线,N'') AS 计划生产线, ISNULL(实际生产线,N'') AS 实际生产线"
                        + " FROM dbo.wo_process_line WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " ORDER BY ISNULL(工序序,999)", rowId)) {
            String op = String.valueOf(r.getOrDefault("工序", "")).trim();
            if (!op.isEmpty()) ledgerRows.putIfAbsent(op, r);
        }
        // 🔴 2026-12-04 用户口径(原话):「手机端工序报工的**所选工序**要能根据修改的工序…对应进行实现;
        //   当前存在**四个工序**就无法进行报工处理了」。
        //   现场实况:2026-12-02 给全部 5 条工艺路线加了首道「投料」(GY-CB-STD 变 投料→成型→切炭→组装),
        //   但**存量工单的预排台账是排产当时生成的、没有投料行**(全库 463 行在制都是这样)。
        //   ⇒ 页面原来只按台账列工序 ⇒ 只看到 3 个卡片、投料根本选不到;
        //     而按量流转下「成型」的可加工量 = 投料已审报工 = 0 ⇒ 成型永远「可报 0」,四个工序的路线就彻底报不了工。
        //   所以工序清单改成**以工艺路线为准**(路线里有几道就列几道),台账只在有行时补「计划生产线/状态」,
        //   路线里有、台账没有的那道照常可报工(`无台账=true`,只是还没派计划线)。
        //   ⚠ 路线查不到明细(空路线 / 编码已作废)⇒ 退回**台账口径**(老行为),不凭空拿 DEFAULT_OPS 凑五道。
        double rowPlSl = num(head.get("排产数量"));
        double percent = ProductionSettingsService.overPercent(jdbc);
        List<ProcessFlow.Step> flow = ProcessFlow.routeSteps(jdbc, no, rowId, rowPlSl, str(head.get("工艺路线")));
        List<Map<String, Object>> ledger = new ArrayList<>();
        if (!flow.isEmpty()) {
            int seq = 0;
            for (ProcessFlow.Step step : flow) {
                seq++;
                Map<String, Object> lg = ledgerRows.get(step.op());
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("工序", step.op());
                m.put("工序序", lg == null ? seq : lg.getOrDefault("工序序", seq));
                m.put("计划数量", round4(step.planQty()));
                m.put("状态", lg == null ? step.state(rowPlSl) : lg.getOrDefault("状态", ""));
                m.put("计划生产线", lg == null ? "" : lg.getOrDefault("计划生产线", ""));
                m.put("实际生产线", lg == null ? "" : lg.getOrDefault("实际生产线", ""));
                // 路线里有、预排台账里没有 ⇒ 前端照常显示/可选(数量口径来自路线),但不冒充"已排线"
                m.put("无台账", lg == null);
                putQtyAndFlow(m, pending.getOrDefault(step.op(), 0d), step, ledger.isEmpty(), rowPlSl, percent);
                ledger.add(m);
            }
        } else {
            // 路线缺失/查不到明细:退回台账口径(历史行为 —— 老单没有路线也要能按台账报工);
            //   按量派生的兜底工序顺序仍走 {@link ProcessFlow#steps}(= DEFAULT_OPS),与改造前完全一致。
            Map<String, ProcessFlow.Step> flowOf = new LinkedHashMap<>();
            for (ProcessFlow.Step s : ProcessFlow.steps(jdbc, no, rowId, rowPlSl, str(head.get("工艺路线")))) {
                flowOf.put(s.op(), s);
            }
            for (Map<String, Object> lg : ledgerRows.values()) {
                Map<String, Object> m = new LinkedHashMap<>(lg);
                String op = String.valueOf(m.get("工序")).trim();
                putQtyAndFlow(m, pending.getOrDefault(op, 0d), flowOf.get(op), ledger.isEmpty(), rowPlSl, percent);
                ledger.add(m);
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工单", head);
        out.put("工序台账", ledger);
        out.put("今日报工", buttons.todayWorkReports(no, rowId));
        out.put("报工记录", buttons.sharedWorkReports(no, rowId));
        // 品质提示(2026-12-04 用户口径):该工单行的出货检验已判**不合格**时,扫码报工先弹窗告知
        // 「是否继续生产」;**只提示不拦截** —— 报工闸门不看这个字段,点「继续报工」照常提交。
        // 查询失败由 QcNgNotice 内部吞掉(返回空),不会因为一条提醒把报工上下文打挂。
        out.put("质检不合格", QcNgNotice.ofLine(jdbc, no, (int) num(head.get("工单行号"))));
        out.put("可报工行", rows);      // 同工单其它行(扫错行时可切换)
        // 组装物料清单(2026-11-01 用户口径:「只有组装工序有 BOM;工序报工这里选到『组装』时,
        //   要能看到当前工单对应的组装 BOM,其它工序的 BOM 和这个无关」)。
        // 2026-11-13:取数收口到 {@link WorkOrderBomService} —— **临时工单用料(wo_bom)优先**,
        //   否则按产品编码取标准组装 BOM;与手机扫码领料端同一口径(不再各写一套 SQL)。
        WorkOrderBomService.Bom bom = bomService.ofRow(rowId, str(head.get("物料编码")));
        Map<String, Object> asmBom = new LinkedHashMap<>();
        // 临时工单没有独立 BOM 单号 ⇒ 用「临时工单」占位显示;标准 BOM 沿用原「单据编号」语义
        asmBom.put("BOM编号", bom.temporary() ? "临时工单" : bom.docNo());
        asmBom.put("版本号", bom.version());
        asmBom.put("来源", bom.temporary() ? "临时工单" : bom.origin());
        asmBom.put("行", bom.lines());
        out.put("组装物料", asmBom);
        return ApiResult.ok(out);
    }

    // ⚠ 2026-11-13:原 private asmBomOf(...) 已删除 —— BOM 取数收口到 {@link WorkOrderBomService}
    //   (临时工单用料 wo_bom 优先 → 产品标准组装 BOM 兜底),与手机扫码领料端同一口径。

    /**
     * 给一道工序补「已报工 / 待审核 / 可加工量 / 在制量 / 剩余可报 / 上道已完」。
     *
     * @param m     工序卡(会被就地写入;键名是前端 {@code MobileReport.vue} 读的那几个)
     * @param step  该道的按量派生(路线缺失/老单查不到 ⇒ null,此时可加工量按 0 下发)
     */
    private void putQtyAndFlow(Map<String, Object> m, double pending,
                               ProcessFlow.Step step, boolean first, double plan, double percent) {
        // 已审核量按 ProcessFlow 同一工单行归属。待审只提示，不占额度。
        double approved = step == null ? 0 : step.done();
        m.put("已报工", approved);
        m.put("待审核", pending);
        // 按量流转(2026-11-11):可加工量 = 上一道已审报工折成品 × 本道换算率(首道 = 排产数量×本道换算率);
        double limit = step == null ? 0 : step.reportLimit(first, plan, percent);
        double avail = step == null ? 0 : step.avail();
        m.put("可加工量", round4(avail));
        m.put("在制量", round4(Math.max(avail - approved, 0)));
        m.put("允许超产比例", percent);
        m.put("报工上限", limit);
        m.put("剩余可报", round4(Math.max(limit - approved, 0)));
        m.put("上道已完", round4(step == null ? 0 : step.availBase()));
    }

    /**
     * 提交报工:建 {@code WO_REPORT} 报工单并**立即审核** —— 只有审核才会触发
     * 工序进度 / 当前工序 / 转序派线的钩子(见类注释)。
     *
     * @param body { woNo, 工单行号, 工序, 数量, 报工人, 批次号(可空), 生产线(可空), frameQr(扫框标时传) }
     */
    @PostMapping("/submit")
    @org.springframework.transaction.annotation.Transactional
    public ApiResult<Map<String, Object>> submit(@RequestBody Map<String, Object> body) {
        String woNo = str(body.get("woNo"));
        String op = str(body.get("工序"));
        double qty = num(body.get("数量"));
        if (woNo.isEmpty()) throw new IllegalArgumentException("工单号不能为空");
        if (op.isEmpty()) throw new IllegalArgumentException("请先选择工序");
        if (!Double.isFinite(qty) || qty <= 0) throw new IllegalArgumentException("报工数量必须大于 0");

        Map<String, Object> line = new LinkedHashMap<>();
        line.put("工单号", woNo);
        line.put("工序", op);
        line.put("报工数量", qty);
        if (!str(body.get("批次号")).isEmpty()) line.put("批次号", str(body.get("批次号")));
        if (!str(body.get("生产线")).isEmpty()) line.put("生产线", str(body.get("生产线")));
        Object lineNo = body.get("工单行号");
        if (lineNo != null && !String.valueOf(lineNo).isBlank()) line.put("工单行号", lineNo);
        if (body.containsKey("frameQr")) line.put("框标码", str(body.get("frameQr")));

        Map<String, Object> effect = buttons.saveMobileWorkReport(line, str(body.get("requestId")));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("报工单号", effect.get("编号"));
        out.put("生效方式", "已审核");
        out.put("审核结果", effect);
        out.put("工序", op);
        out.put("数量", qty);
        return ApiResult.ok(out);
    }

    @GetMapping("/mine")
    public ApiResult<List<Map<String, Object>>> mine() {
        return ApiResult.ok(buttons.todayWorkReports(null, null));
    }

    @GetMapping("/today")
    public ApiResult<List<Map<String, Object>>> today() {
        return ApiResult.ok(buttons.sharedWorkReports(null, null));
    }

    @PostMapping("/withdraw")
    public ApiResult<Map<String, Object>> withdraw(@RequestBody MobileWorkReports.Withdrawal request) {
        return ApiResult.ok(buttons.withdrawMobileWorkReport(request));
    }

    private static String str(Object v) { return v == null ? "" : String.valueOf(v).trim(); }

    private static double num(Object v) {
        if (v == null) return 0;
        try { return Double.parseDouble(String.valueOf(v).trim()); } catch (Exception e) { return 0; }
    }

    /** 数量保留 4 位小数(抹掉浮点尾差;可加工量/在制量展示用) */
    private static double round4(double v) {
        return Math.round(v * 10000d) / 10000d;
    }
}
