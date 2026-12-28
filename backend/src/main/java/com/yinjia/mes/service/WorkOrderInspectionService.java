package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 生产工序检验(首件 / 制程 / 组装成品)在「生产工序进度看板」上的**取数与判定**(2026-11-08)。
 *
 * <p>用户口径(2026-11-08):「生产进度条工单,进行到哪一步,那个环节会提示品质进行检验。
 * 订单完成状态合格绿色不合格红色」⇒ 看板要能把「这道工序该不该检、检了没有、结果合格不合格」
 * 直接显示在工序步骤上,并在已完工工单上给出合格/不合格的结论。
 *
 * <p>🔴 2026-12-03 口径(gate 在建工单即出单之后):首件/出货检验(功能)两张单在生产工单创建时就已生成草稿
 * ({@link QcInspAutoService#buildForWorkOrder}),但看板的「待品质检验」提示**必须等第一个工序完成**
 * (用户原话「只是当第一个工序完成后才会提示要去检验(在生产看板中)」),且第一个工序随工艺路线配置而变
 * (「不是成型了,这个生产的工序会被修改,第一个可能是投料,也可能是领料之类的」)⇒ 本类按**路线第一道**
 * (工序步骤第 1 条)的已审产出来判「工单已开工」,不写死成型。预建草稿在开工前一律按「未开始」,
 * 不提示品质。</p>
 *
 * <p><b>数据源与口径</b>(与「工单详情·追溯」的质检段同源,不另立一套):
 * <ul>
 *   <li>三张工序检验单:首件 {@code QC_FIRST_INSP}(成型)、制程 {@code QC_PROC_INSP}(成型)、
 *       组装成品 {@code QC_ASM_INSP}(组装)—— 出单口径:首件/功能 = 建工单即出
 *       ({@link QcInspAutoService#buildForWorkOrder}),表观 = 进入组装/装箱即出({@link AsmInspEntry});</li>
 *   <li>单据状态必须走 {@code yj_doc_status} 推导(三张头表的物理「单据状态」列实测全为 NULL,
 *       口径与面板列表一致:canceled→已作废 / stopped→已中止 / pending→审批中 / shr→已审核 / 否则草稿);</li>
 *   <li>不合格数量取明细汇总(首件/组装成品列名=「不合格数量」、制程=「不良数量」,逐表登记不得写死);
 *       合格数量 = 表头检验数量 − Σ不合格(与追溯一致:未检验不得凭空显示合格数);</li>
 *   <li><b>结果只认已审核单据</b> —— 草稿/审批中不算数;弃审后自动退回「待审核/待检验」,
 *       看板结果跟着回退(用户口径「完成之后生产进度条可看结果」)。</li>
 * </ul>
 *
 * <p><b>行归属</b>(与 {@link ProcessTaskService#detail} / 追溯质检段一致):①检验单头「工单行号」;
 * ②无行号时按报工单号反查该行已审核报工;③再按批次号;<b>不猜</b> —— 都不命中且该工单只有一行时才归到该行。
 *
 * <p>本类只读、不改任何业务数据。
 */
@Service
public class WorkOrderInspectionService {

    /**
     * 一张工序检验单的取数口径(三张表同构,列名差异在此登记)。
     *
     * @param panelCode 面板代号(下发/归属/元数据锚点,**永远不改**)
     * @param type      **类型键**:「检验类型」的语义值,参与 {@link #OP_TYPES} 的工序归属与排序 ——
     *                  改它会让看板认不出「组装」这道工序(检验工序变空 ⇒ 检验单挂不到工序步骤上)
     * @param display   下发给界面的「检验类型」**显示名**(仅显示层;2026-11-11 起 QC_ASM_INSP = 出货检验表观)
     * @param headTable 头表
     * @param detailTable 明细表
     * @param ngColumn  明细里的不合格数量列名(首件/组装成品=不合格数量、制程=不良数量,不得写死)
     */
    private record InspPanel(String panelCode, String type, String display, String headTable, String detailTable,
                             String ngColumn) { }

    /**
     * 类型键 → 界面显示名(2026-11-11 用户口径「将当前的组装成品检验修改为出货检验表观」)。
     *
     * <p>只改**显示串**:面板代号 {@code QC_ASM_INSP}、表名 {@code qc_asm_insp_*}、单号前缀 ZJ、
     * 历史数据、审批状态全部不动(设计契约 docs/design/出货检验功能记录表-表样改造.md §五 改名清单)。
     * 类型键「组装成品检验」继续作为 {@link #OP_TYPES} 的工序归属键 —— 它是内部逻辑值,不是给人看的。
     *
     * <p>⚠ 显示名走前端的 {@code tt()},新中文串要在 locales/*.js 补词条(至少 en:
     * Outgoing Inspection Sheet (Appearance)),否则英文界面回落中文 —— 词条由多语言那一路统一补。
     */
    private static final Map<String, String> TYPE_DISPLAY = Map.of("组装成品检验", "出货检验表观");

    /** 类型键 → 显示名;不在表里就原样返回(首件检验/制程检验) */
    private static String displayOfType(String type) {
        return type == null ? null : TYPE_DISPLAY.getOrDefault(type, type);
    }

    /** 顺序 = 展示顺序(成型:首件→制程;组装:组装成品) */
    private static final List<InspPanel> PANELS = List.of(
            new InspPanel("QC_FIRST_INSP", "首件检验", "首件检验", "qc_first_insp_head", "qc_first_insp_detail", "不合格数量"),
            new InspPanel("QC_PROC_INSP", "制程检验", "制程检验", "qc_proc_insp_head", "qc_proc_insp_detail", "不良数量"),
            new InspPanel("QC_ASM_INSP", "组装成品检验", "出货检验表观", "qc_asm_insp_head", "qc_asm_insp_detail", "不合格数量"));

    /** 应检工序 → 该工序的检验类型(成型:首件/制程;组装:组装成品;改口径只改这里) */
    private static final Map<String, List<String>> OP_TYPES = new LinkedHashMap<>();

    static {
        OP_TYPES.put("成型", List.of("首件检验", "制程检验"));
        OP_TYPES.put("组装", List.of("组装成品检验"));
    }

    private final JdbcTemplate jdbc;

    public WorkOrderInspectionService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 批量取检验单并按**工单行**归属。
     *
     * @param boardRows 看板行(需含 工单号/工单行号/行id/批次号)
     * @return 行 id(plang.id) → 该行检验单(含已作废单,排序:有效单在前、按类型顺序)
     */
    public Map<Long, List<Map<String, Object>>> docsByRow(List<Map<String, Object>> boardRows) {
        Map<Long, List<Map<String, Object>>> out = new HashMap<>();
        if (boardRows == null || boardRows.isEmpty()) return out;

        // 工单号 → 该单的行;行id → 行
        Map<String, List<Map<String, Object>>> byNo = new LinkedHashMap<>();
        Map<Long, Map<String, Object>> byId = new HashMap<>();
        Set<String> nos = new LinkedHashSet<>();
        for (Map<String, Object> r : boardRows) {
            String no = nz(str(r.get("工单号")));
            if (no.isEmpty()) continue;
            nos.add(no);
            byNo.computeIfAbsent(no, k -> new ArrayList<>()).add(r);
            long id = (long) num(r.get("行id"));
            if (id > 0) byId.put(id, r);
        }
        if (nos.isEmpty()) return out;
        Object[] noArgs = nos.toArray();
        String in = marks(nos.size());

        // ① 报工单号 → 行(检验单无行号的老数据按它回落)
        Map<Long, Set<String>> rowReports = new HashMap<>();
        for (Map<String, Object> q : jdbc.queryForList(
                "SELECT s.gldh AS 工单号, ISNULL(pc.plang_id,0) AS 行id, ISNULL(s.[工单行号],0) AS 行号,"
                        + " ISNULL(s.[批次号],N'') AS 批次号, ISNULL(s.报工单号,N'') AS 报工单号"
                        + " FROM dbo.scjl s LEFT JOIN dbo.plang_pc pc ON pc.id = s.gd_id"
                        + " WHERE s.gldh IN (" + in + ") AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(s.报工单号,N'')<>N''"
                        + " GROUP BY s.gldh, ISNULL(pc.plang_id,0), ISNULL(s.[工单行号],0),"
                        + "          ISNULL(s.[批次号],N''), ISNULL(s.报工单号,N'')", noArgs)) {
            Long rowId = attribute(byNo, byId, nz(str(q.get("工单号"))), (long) num(q.get("行id")),
                    (int) num(q.get("行号")), nz(str(q.get("批次号"))));
            String scNo = nz(str(q.get("报工单号")));
            if (rowId != null && !scNo.isEmpty()) rowReports.computeIfAbsent(rowId, k -> new HashSet<>()).add(scNo);
        }

        // ② 三张检验单
        for (InspPanel p : PANELS) {
            for (Map<String, Object> d0 : rawDocs(p, noArgs)) {
                Map<String, Object> d = new LinkedHashMap<>(d0);
                // 检验类型 = **显示名**(2026-11-11 起 QC_ASM_INSP 叫「出货检验表观」);
                // 检验工序 = 用**类型键**归属(OP_TYPES 的 成型/组装 映射,与显示名无关)。
                d.put("检验类型", p.display());
                d.put("检验工序", opOfType(p.type()));
                List<Long> targets = targetsOf(d, byNo, byId, rowReports);
                for (Long rowId : targets) {
                    List<Map<String, Object>> list = out.computeIfAbsent(rowId, k -> new ArrayList<>());
                    list.add(d);
                }
            }
        }
        // 每行排序:有效单在前(按状态、再按类型顺序)
        // ⚠ 排序键是**下发的显示名**(上面 d.put("检验类型", p.display())),所以顺序表也按显示名铺;
        //   继续从 OP_TYPES 出发是为了「类型键 → 显示名」只认 TYPE_DISPLAY 这一处映射。
        List<String> typeOrder = new ArrayList<>();
        for (List<String> ts : OP_TYPES.values()) for (String t : ts) typeOrder.add(displayOfType(t));
        for (List<Map<String, Object>> list : out.values()) {
            list.sort((a, b) -> {
                int ia = typeOrder.indexOf(String.valueOf(a.get("检验类型")));
                int ib = typeOrder.indexOf(String.valueOf(b.get("检验类型")));
                if (ia != ib) return Integer.compare(ia < 0 ? 99 : ia, ib < 0 ? 99 : ib);
                return String.valueOf(a.get("检验单号")).compareTo(String.valueOf(b.get("检验单号")));
            });
        }
        return out;
    }

    /** 没有产品编码时不推断免检。其他情况与出单、入库按同一份计划逐项判断。 */
    static boolean required(ProcessInspPlanGate.Needs needs, String type) {
        if (needs == null || type == null) return true;
        return switch (type) {
            case "首件检验" -> needs.first();
            case "制程检验" -> needs.func();
            case "出货检验表观", "组装成品检验" -> needs.look();
            default -> true;
        };
    }

    /** 追溯可以看整单多行，任一产品有该项要求就保留该类型。首件和功能可能属于同一工序。 */
    static Map<String,List<String>> tracePlan(JdbcTemplate jdbc, String wo, Long rowId) {
        var products = jdbc.queryForList("SELECT DISTINCT ISNULL(dm,N'') FROM dbo.plang"
                + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'" + (rowId == null ? "" : " AND id=?"),
                String.class, rowId == null ? new Object[]{wo} : new Object[]{wo, rowId});
        var needs = products.isEmpty() || products.stream().anyMatch(String::isBlank)
                ? List.of(new ProcessInspPlanGate.Needs(true, true, true))
                : ProcessInspPlanGate.byProduct(jdbc, products).values();
        var plan = new LinkedHashMap<String,List<String>>();
        OP_TYPES.forEach((op, types) -> {
            var expected = types.stream().filter(t -> needs.stream().anyMatch(n -> required(n, t)))
                    .map(WorkOrderInspectionService::displayOfType).toList();
            if (!expected.isEmpty()) plan.put(op, expected);
        });
        return plan;
    }

    /** 单行:把检验信息套进工序步骤(写 step.检验)并在 row 上写 质检状态/待检验工序/质检汇总 */
    @SuppressWarnings("unchecked")
    public void attach(Map<String, Object> row, List<Map<String, Object>> steps, List<Map<String, Object>> docs,
                       ProcessInspPlanGate.Needs needs, String lastOp) {
        List<Map<String, Object>> valid = new ArrayList<>();
        for (Map<String, Object> d : docs == null ? List.<Map<String, Object>>of() : docs) {
            String st = nz(str(d.get("单据状态")));
            if ("已作废".equals(st) || "已中止".equals(st)) continue;
            // 免检的旧草稿仍可从原面板查阅。已送审和已检的事实必须保留，尤其不能隐藏不合格结果。
            if ("草稿".equals(st) && !required(needs, str(d.get("检验类型")))) continue;
            valid.add(d);
        }

        // 🔴 2026-12-03 用户口径:首件/出货检验(功能)改成**建工单时就出单**(见 QcInspAutoService
        //   .buildForWorkOrder),但看板「待品质检验」提示必须等**第一个工序完成**才出现,
        //   且第一个工序随工艺路线配置而变(用户原话「不是成型了,这个生产的工序会被修改,
        //   第一个可能是投料,也可能是领料之类的」)⇒ 取**路线第一道**(工序步骤第 1 条)判工单是否已开工,
        //   不写死成型。判定用已审产出(与看板其它「进行中/已完工」同一口径:待审量只作着色)。
        String firstOp = "";
        double firstDone = 0;
        if (!steps.isEmpty()) {
            firstOp = nz(str(steps.get(0).get("工序")));
            firstDone = num(steps.get(0).get("完工量"));
        }
        boolean started = !firstOp.isEmpty() && firstDone > 0;

        List<String> expectedOps = new ArrayList<>();
        List<String> existedOps = new ArrayList<>();
        List<String> waitOps = new ArrayList<>();
        // 同出单判定，优先按路线标记定位，找不到才取加工顺序最后一步。
        var lastStep = steps.stream().filter(s -> lastOp != null && lastOp.equals(str(s.get("工序"))))
                .findFirst().orElse(steps.isEmpty() ? null : steps.getLast());
        boolean anyPending = false;
        boolean allPass = true;

        for (Map<String, Object> step : steps) {
            String op = nz(str(step.get("工序")));
            if (AsmInspEntry.isAsmOp(op) && step != lastStep) continue;
            String stage = AsmInspEntry.isAsmOp(op) ? "组装" : op;
            List<String> types = OP_TYPES.get(stage);
            if (types == null) continue;

            List<Map<String, Object>> docsOp = new ArrayList<>();
            for (Map<String, Object> d : valid) {
                if (stage.equals(nz(str(d.get("检验工序"))))) docsOp.add(d);
            }
            var expected = types.stream().filter(t -> required(needs, t)).map(WorkOrderInspectionService::displayOfType).toList();
            if (expected.isEmpty() && docsOp.isEmpty()) continue;
            expectedOps.add(op);
            var shown = new LinkedHashSet<>(expected);
            for (var doc : docsOp) shown.add(str(doc.get("检验类型")));

            List<Map<String, Object>> audited = new ArrayList<>();
            boolean ngStep = false;
            for (Map<String, Object> d : docsOp) {
                if (!"已审核".equals(nz(str(d.get("单据状态"))))) continue;
                if (isNg(d)) ngStep = true;
                else if (isPass(d)) audited.add(d);
            }
            double done = num(step.get("完工量"));
            boolean produced = done > 0;
            // 这道工序「可进入检验」的口径:
            //   · 本道已有产出(原口径,任何工序都适用);或
            //   · 工单已开工(第一个工序完成)且**本道已有检验单**(2026-12-03 预建的首件/功能)
            //     —— 开工前预建草稿不算,开工后它才是「待检验」;
            //     ⚠ 没有预建单的工序(如还进没组装、没有表观单)不能因为「工单开工了」就变待检验,
            //       否则新工单一行刚生产就提示「待品质检验:组装」。
            //   · 单已审核/判不合格(手工预填也可能是先检后产)照旧算。
            boolean canInsp = produced || (!docsOp.isEmpty() && (started || !audited.isEmpty() || ngStep));
            // 「已检工序」只算这张单**真的进入检验**的(同 canInsp 口径;预建草稿开工前不算)
            if (!docsOp.isEmpty() && canInsp) existedOps.add(op);

            String st;
            if (ngStep) st = "不合格";
            else if (!canInsp) st = "未开始";
            else if (docsOp.isEmpty()) st = "待检验";
            else if (audited.size() == docsOp.size()
                    && audited.stream().map(d -> str(d.get("检验类型"))).toList().containsAll(expected)) st = "合格";
            else if (hasPending(docsOp)) { st = "待审核"; anyPending = true; }
            else st = "待检验";

            if (!"合格".equals(st)) allPass = false;

            Map<String, Object> insp = new LinkedHashMap<>();
            insp.put("应检", true);
            // 「应检类型」也下发显示名,与单据上的「检验类型」同一套词(2026-11-11 组装成品检验 → 出货检验表观)
            insp.put("类型", List.copyOf(shown));
            insp.put("状态", st);
            // 品质提示(2026-12-03):可检验且检验未完成 ⇒ 提示品质去检验(开工前预建草稿不提示)。
            boolean prompt = ("待检验".equals(st) || "待审核".equals(st)) && canInsp;
            insp.put("提示", prompt ? "待品质检验" : "");
            if (prompt) waitOps.add(op);
            insp.put("单据数", docsOp.size());
            int auditedCnt = 0;
            for (Map<String, Object> d : docsOp) if ("已审核".equals(nz(str(d.get("单据状态"))))) auditedCnt++;
            insp.put("已审核数", auditedCnt);
            List<Map<String, Object>> docList = new ArrayList<>();
            for (Map<String, Object> d : docsOp) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("检验单号", d.get("检验单号"));
                m.put("检验类型", d.get("检验类型"));
                m.put("单据状态", d.get("单据状态"));
                m.put("结论", isNg(d) ? "不合格" : (isPass(d) ? "合格" : "待检验"));
                m.put("检验数量", d.get("检验数量"));
                m.put("不合格数量", d.get("不合格数量"));
                m.put("检验员", d.get("检验员"));
                m.put("单据日期", d.get("单据日期"));
                docList.add(m);
            }
            insp.put("单据", docList);
            step.put("检验", insp);
        }

        // ── 行级质检汇总(与追溯「质检数据」同口径:应检 = 成型/组装;已检 = 出过单;缺检 = 差集) ──
        List<String> missOps = new ArrayList<>();
        for (String op : expectedOps) if (!existedOps.contains(op)) missOps.add(op);
        double inspQty = 0, passQty = 0, ngQty = 0;
        int auditedAll = 0;
        // 工艺路线变更或工序缺失也不能掩盖已审核的不合格记录。
        boolean anyNg = false;
        for (Map<String, Object> d : valid) {
            if (!"已审核".equals(nz(str(d.get("单据状态"))))) continue;
            auditedAll++;
            double q = num(d.get("检验数量"));
            double ng = num(d.get("不合格数量"));
            inspQty += q;
            ngQty += ng;
            if (isNg(d)) anyNg = true;
            else passQty += Math.max(q - ng, 0);
        }
        Map<String, Object> sum = new LinkedHashMap<>();
        sum.put("应检工序", expectedOps);
        sum.put("已检工序", existedOps);
        sum.put("缺检工序", missOps);
        sum.put("检验单数", valid.size());
        sum.put("已审核数", auditedAll);
        sum.put("检验数量合计", round(inspQty));
        sum.put("合格数量合计", round(passQty));
        sum.put("不合格数量合计", round(ngQty));
        sum.put("结论", anyNg ? "存在不合格" : expectedOps.isEmpty() ? "无需检验"
                : allPass ? "全部合格" : auditedAll == 0 ? "未检验" : "缺检");

        String qcState;
        if (anyNg) qcState = "不合格";
        else if (expectedOps.isEmpty()) qcState = "无需检验";
        else if (allPass && expectedOps.size() == existedOps.size()) qcState = "合格";
        else if (anyPending) qcState = "检验中";
        else qcState = "待检验";

        row.put("质检状态", qcState);
        row.put("待检验工序", waitOps);
        row.put("质检汇总", sum);
    }

    // ─────────────────────────── 内部工具 ───────────────────────────

    private List<Map<String, Object>> rawDocs(InspPanel p, Object[] noArgs) {
        return jdbc.queryForList(
                "SELECT h.单据编号 AS 检验单号, ISNULL(h.工单号,N'') AS 工单号,"
                        + " ISNULL(h.工序,N'') AS 工序, ISNULL(h.[工单行号],0) AS 行号,"
                        + " ISNULL(h.[批次号],N'') AS 批次号, ISNULL(h.报工单号,N'') AS 报工单号,"
                        + " ISNULL(h.总结论,N'') AS 总结论, ISNULL(h.检验数量,0) AS 检验数量,"
                        + " ISNULL((SELECT SUM(ISNULL(d.[" + p.ngColumn() + "],0)) FROM dbo." + p.detailTable()
                        + "   d WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y'),0) AS 不合格数量,"
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                        + "      WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                        + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中'"
                        + "      WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS 单据状态,"
                        + " ISNULL(h.检验员,N'') AS 检验员,"
                        + " CONVERT(varchar(10), h.单据日期, 120) AS 单据日期"
                        + " FROM dbo." + p.headTable() + " h"
                        + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code=? AND s.doc_no = h.单据编号"
                        + " WHERE h.工单号 IN (" + marks(noArgs.length) + ") AND ISNULL(h.asp_cancel,'N')<>'Y'",
                appendPanel(p.panelCode(), noArgs));
    }

    /** 一张检验单归到哪(可能)几个工单行:①工单行号 ②报工单号 ③批次号 ④单行工单兜底 */
    private static List<Long> targetsOf(Map<String, Object> d, Map<String, List<Map<String, Object>>> byNo,
                                        Map<Long, Map<String, Object>> byId, Map<Long, Set<String>> rowReports) {
        List<Long> out = new ArrayList<>();
        String no = nz(str(d.get("工单号")));
        List<Map<String, Object>> rows = byNo.getOrDefault(no, List.of());
        if (rows.isEmpty()) return out;
        int xc = (int) num(d.get("行号"));
        String scNo = nz(str(d.get("报工单号")));
        String batch = nz(str(d.get("批次号")));
        if (xc > 0) {
            for (Map<String, Object> r : rows) {
                if ((long) num(r.get("工单行号")) == xc) {
                    Long id = (long) num(r.get("行id"));
                    if (id > 0) out.add(id);
                    break;
                }
            }
            return out;
        }
        if (!scNo.isEmpty()) {
            for (Map<String, Object> r : rows) {
                Long id = (long) num(r.get("行id"));
                Set<String> reps = rowReports.getOrDefault(id, Set.of());
                if (reps.contains(scNo)) out.add(id);
            }
            if (!out.isEmpty()) return out;
        }
        if (!batch.isEmpty()) {
            for (Map<String, Object> r : rows) {
                if (batch.equals(nz(str(r.get("批次号"))))) {
                    Long id = (long) num(r.get("行id"));
                    if (id > 0) out.add(id);
                }
            }
            if (!out.isEmpty()) return out;
        }
        // 都不命中:只有该工单仅一行时才敢挂(不猜)
        if (rows.size() == 1) {
            Long id = (long) num(rows.get(0).get("行id"));
            if (id > 0) out.add(id);
        }
        return out;
    }

    private static Long attribute(Map<String, List<Map<String, Object>>> byNo, Map<Long, Map<String, Object>> byId,
                                  String no, long rid, int xc, String batch) {
        if (rid > 0 && byId.containsKey(rid)) return rid;
        List<Map<String, Object>> rows = byNo.getOrDefault(no, List.of());
        if (xc > 0) {
            for (Map<String, Object> r : rows) if ((long) num(r.get("工单行号")) == xc) return (long) num(r.get("行id"));
        }
        if (!batch.isEmpty()) {
            for (Map<String, Object> r : rows) if (batch.equals(nz(str(r.get("批次号"))))) return (long) num(r.get("行id"));
        }
        return rows.size() == 1 ? (long) num(rows.get(0).get("行id")) : null;
    }

    /** 已审核单是否判不合格:总结论=不合格,或明细不合格数量 > 0 */
    private static boolean isNg(Map<String, Object> d) {
        return "不合格".equals(nz(str(d.get("总结论")))) || num(d.get("不合格数量")) > 0;
    }

    /** 已审核单是否算「检验合格/已检」:无不合格 且 (总结论=合格 或 检验数量>0 —— 空壳已审核单不算) */
    private static boolean isPass(Map<String, Object> d) {
        if (isNg(d)) return false;
        return "合格".equals(nz(str(d.get("总结论")))) || num(d.get("检验数量")) > 0;
    }

    private static boolean hasPending(List<Map<String, Object>> docs) {
        for (Map<String, Object> d : docs) {
            String st = nz(str(d.get("单据状态")));
            if ("草稿".equals(st) || "审批中".equals(st)) return true;
        }
        return false;
    }

    private static String opOfType(String type) {
        for (Map.Entry<String, List<String>> e : OP_TYPES.entrySet()) {
            if (e.getValue().contains(type)) return e.getKey();
        }
        return "";
    }

    private static Object[] appendPanel(String panelCode, Object[] noArgs) {
        Object[] out = new Object[noArgs.length + 1];
        out[0] = panelCode;
        System.arraycopy(noArgs, 0, out, 1, noArgs.length);
        return out;
    }

    private static String marks(int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) sb.append(',');
            sb.append('?');
        }
        return sb.toString();
    }

    private static double round(double v) { return Math.round(v * 10000d) / 10000d; }

    private static String nz(String s) { return s == null ? "" : s; }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isEmpty() || "null".equals(s) ? null : s;
    }

    private static double num(Object o) {
        if (o == null) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
