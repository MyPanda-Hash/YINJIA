package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.FormNoService;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.WoPickBatchService;
import com.yinjia.mes.service.WoPickDocService;
import com.yinjia.mes.service.WoPickRoundService;
import com.yinjia.mes.service.WorkOrderBomService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 手机扫码 · 生产领料(2026-10-30 重写)。
 *
 * <h3>用户口径(原话)</h3>
 * 「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』(和生产计划平级)导航下。
 *  工序报工不变。生产领料重写。
 *  现在是先做一个『生成工单领料/退料单』,先扫工单号,然后根据这个工单的物料,去查询组织工艺清单的
 *  组织bom表。对应生成一条生产领料单和生产退料单的数据。
 *  然后进入『生产领料』的界面,这个界面上面是查询框和查询按钮。下面是列着每个单据的表头数据。
 *  如果点进去对应单据里面可以看到对应的领料单明细。并且中间还可以扫描工单号(直接查看对应的领料单据)。
 *  然后进入到那个单据……可以扫码(扫的是物料码,如果对应的物料码存在,就可以填写领料数量
 *  (数量可以随意填写,只要仓库数量足够,多少都可以),批次处理也保留之前的)和打印
 *  (打印就先只是先打印工单二维码,在生成生产领料单的时候自动打印一次)。
 *  全部领料完成后才可以提交转成生产领料单,并且将已完成的单据,在生产领料的界面放到下面的已完成区
 *  (并且已完成和未完成都可以展开和收缩)。
 *  生产退料与领料一致,只是退料默认数量为0。可以不进行退料操作,退料生成的应该是其他入库单,并且写好备注。」

 * <h3>BOM 来源(2026-10-30 二次确认;2026-11-02 换表;2026-11-18 混料侧换《混料物料清单》)</h3>
 * 用户二次确认:「就是组装BOM表(RD_ASM_BOM),我去把数据录进去」。
 * ⚠ 2026-11-02 起数据源已迁到 {@code bs_asm_bom}(数据建模 → 生产 → 组装物料清单,面板 ASM_BOM,
 * 单表 doc 模式;取数与明细见 {@link com.yinjia.mes.service.WorkOrderBomService})。
 * 2026-11-13 起再上一层:**临时工单用料(wo_bom)优先**,没有才回落 {@code bs_asm_bom} 标准 BOM
 * (用户口径「新增生产工单→临时工单,上方主物料下方所需物料」)。
 * 取数口径 = 按工单行的**产品编号 + 工序=N'组装'**取最新一版 BOM(默认BOM='是' 优先,其次版本号最大),
 * 再取该单 {@code 子件编码 / 子件名称 / 子件规格 / 标准用量}。
 *
 * <p>🔴 2026-11-18 用户口径「生成工单领料的时候,关联物料清单生成混料领料单,从根据物料清单领料改为
 * 根据混料物料清单生成」:同一工单行出的**两张单**取数来源不同 ——
 * <pre>
 *   组装领料单:工单产品的《组装物料清单》(bs_asm_bom,临时工单用料优先)   ← 不变
 *   混料领料单:半成品(编码含 **TB)对应的《混料物料清单》(bs_mix_bom)      ← 本版改
 * </pre>
 * 混料侧取数收口在 {@link com.yinjia.mes.service.MixBomService}(定位键 = 产品编号,一个产品只有一张清单;
 * 「单支含量g」按存货计量单位换算成单件用量),与手机扫码「扫码混料」**同源**,一套配方不再维护两处。
 * 上一版读的「半成品自己的组装物料清单」{@code bomService.standardOf(semiCode)} 已不再用于混料单。
 *
 * <h3>为什么物料来源不能是「成型工艺清单」</h3>
 * {@code rd_mold_proc_detail} 的列是「物料种类/实际添加比例/单支物料含量/设计添加量」——
 * 那是**配比**不是可直接领用的数量。混料领料单**不直读**研发单,读的是归档同步出来的
 * 《混料物料清单》(同一批列 + 单位),换算口径(单支含量g → 存货单位)由 MixBomService 统一解释。
 *
 * <h3>本控制器不做的事</h3>
 * <ul>
 *   <li>**不直接写库存**:领料提交走 {@code ButtonService.callButton(MATERIAL_OUT, "审核")},
 *       由 {@link com.yinjia.mes.service.StockLedgerService} 按既有链路过账 —— 与所有别的单据同一条路,
 *       不另写 SQL 记账(2026-10-16 的教训:自己算一遍必然和看板分叉)。</li>
 *   <li>**不替仓管审批**(2026-11-18 用户口径「所有生成的单都要是草稿状态」):手机端生成的
 *       生产领料单 / 生产退料单一律留**草稿**,审核(过账)在对应面板里由仓管点。</li>
 *   <li>**不做批次追溯口径的改动**:出库批次仍按既有「先进先出拆批」逻辑,可用量仍按
 *       物料+仓库 判断(验收期权宜口径,见 {@code StockLedgerService.LOT_STRICT} 与
 *       「上线前必验-库存批次追溯」文档)。</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/px/mobilePick")
public class MobilePickController {

    private static final Logger log = LoggerFactory.getLogger(MobilePickController.class);

    /** 领料单面板(生产领料单,业务类型「生产领料」) */
    private static final String PANEL_OUT = "MATERIAL_OUT";
    /**
     * 退料单面板(**生产退料单**,业务类型「生产退料」)。
     *
     * <p>2026-11-13 用户口径:「手机扫码的生产退料扫码后退料后填入的单据从其他入库改成生产退料单」
     * —— 此前退料落的是「其他入库单」(OTHER_IN / bd_other_in),理由是当时 MES 没有生产退料单;
     * 现在 MATERIAL_RET 已按金蝶 inv_pick_ret 补齐(表 bd_material_ret/bl_material_ret),
     * 退料就该落自己的单据类型,否则金蝶侧一张「其他入库 QTRK-」、现场明明是「生产退料 SCTL-」,对账口径分裂。
     */
    private static final String PANEL_BACK = "MATERIAL_RET";
    /** 本页自身的页面级虚拟面板码(权限词:create / pick / submit / print) */
    private static final String PANEL_SELF = PagePanelRegistry.MOBILE_PICK;
    /** 领料业务类型(数据键,不翻译) */
    private static final String BIZ_PICK = "生产领料";
    /** 退料业务类型:生产退料单的「业务类型」固定写「生产退料」(数据键,不翻译) */
    private static final String BIZ_BACK = "生产退料";

    // ══════════════ 领料类型(2026-11-18:一个工单行可以有两张领料单)══════════════
    //
    // 用户口径:「现在的生成工单领料需要生成两张领料单(一种就是现在的叫做组装领料,
    //   一种是混料领料(根据半成品的物料清单现在是空的))。并且明细要对这两个做区分。」
    // 三问确认:① 混料「有明细才生成」,半成品清单为空 ⇒ 只出组装单、不产生空单;
    //           ② 生产领料单据页里的退料功能去掉,退料全走新面板;
    //           ③ 明细只做**单据级**区分(不给 wo_pick_line 加行级列)。
    /** 组装领料(= 原来那张单,按工单产品的组装物料清单展开) */
    private static final String KIND_ASSEMBLY = WoPickDocService.KIND_ASSEMBLY;
    /** 混料领料(按半成品对应的《混料物料清单》展开;清单空则不出单) */
    private static final String KIND_MIX = WoPickDocService.KIND_MIX;

    // ══════════════════════ 半成品:只显示、不领料、可跳过 ══════════════════════

    /**
     * 半成品标记(2026-11-16 用户口径:「生产领料单有一行带TB的是半成品,在客户那边半成品是不入库的,
     * 所以只要显示这行数据,但是实际并不领料就可以,不要影响别的物料正常领料,半成品是可跳过的」)。
     *
     * <p>实测半成品编码形如 {@code T410**TB} / {@code A-32-01**TB} / {@code C-87**TB}
     * (bs_inv 里 1146 个,全部带 {@code **TB})。
     *
     * <p>🔴 **只认「**TB」这个双星标记**,不能只认 `TB`:实测 {@code YJ-TB-009}(密封圈)、
     * {@code TB-20120}、{@code D-55-04*TB} 都是**要正常领的料**,按裸 TB 匹配会把它们一起吞掉,
     * 那就是"影响了别的物料正常领料"。
     */
    private static final String SEMI_MARK = "**TB";

    /** 这个物料编码是不是半成品 */
    static boolean isSemiFinished(Object code) {
        if (code == null) return false;
        return String.valueOf(code).toUpperCase(Locale.ROOT).contains(SEMI_MARK);
    }

    /**
     * 「领料标记」→ 领料类型(2026-11-18)。
     *
     * <p>领料单纸面二维码第 4 段带的就是它(用户口径「混料和组装的二维码是一样的,需要在二维码上
     * 多一位作为混料领料还是组装领料的标记」):**A/组装 = 组装领料,M/混料 = 混料领料**。
     * 空值或认不出的值一律返回空串(**不按类型过滤**,与老的三段码行为一致)。
     */
    static String pickKindOf(Object marker) {
        String s = marker == null ? "" : String.valueOf(marker).trim().toUpperCase(Locale.ROOT);
        if (s.isEmpty()) return "";
        if ("A".equals(s) || "组装".equals(s) || "ASSEMBLY".equals(s)) return KIND_ASSEMBLY;
        if ("M".equals(s) || "混料".equals(s) || "MIX".equals(s)) return KIND_MIX;
        return "";
    }

    /** 明细行是不是半成品(以 normalizeLine 打的 {@code 半成品} 标记为准,免得各处重复判编码) */
    private static boolean isSemiLine(Map<String, Object> it) {
        Object v = it == null ? null : it.get("半成品");
        if (v instanceof Boolean b) return b;
        return isSemiFinished(it == null ? null : it.get("编码"));
    }

    /** 本单**需要真领料**的明细(半成品不算) */
    private static int pickableCount(List<Map<String, Object>> items) {
        int n = 0;
        for (Map<String, Object> it : items) if (!isSemiLine(it)) n++;
        return n;
    }

    /**
     * 同上,但入参是**生单时组装的出库行**(键是 {@code 材料编码},还没走 normalizeLine)。
     *
     * <p>两个形状别混:normalizeLine 的产物是 {@code 编码/半成品},insertPickLines 的入参是
     * {@code 材料编码/数量}。用错形状不会报错、只会静默算错(半成品被算进分母)。
     */
    private static int pickableCountOfOutItems(List<Map<String, Object>> items) {
        int n = 0;
        for (Map<String, Object> it : items) if (!isSemiFinished(it.get("材料编码"))) n++;
        return n;
    }

    /** 已领项数(只数需要真领料的行) */
    private static int pickedCount(List<Map<String, Object>> items) {
        int n = 0;
        for (Map<String, Object> it : items) {
            if (isSemiLine(it)) continue;
            if (num(it.get("数量")) > 0) n++;
        }
        return n;
    }

    /**
     * 列表每组最多返回多少条(2026-10-30 由 200 调整)。
     *
     * <p>为什么调大:演示/验收时两组各有二三十条,页面上"已完成 21 条只显示 21 条里的前 20"
     * 这类截断会让用户以为数据丢了(实测踩到)。一次拉 500 条 JSON 也就几十 KB,
     * 比"看不到自己刚造的数据"强。真要分页时再补滚动加载。
     */
    private static final int LIST_LIMIT = 500;

    private final JdbcTemplate jdbc;
    private final WoPickDocService docs;
    private final ButtonService buttons;
    private final PanelPermissionService perm;
    /** 单号池:生单时**只取号**(LL-…),不建生产领料单 —— 那张单要等提交才生成 */
    private final FormNoService formNo;
    /**
     * 工单 BOM 取数(2026-11-13 收口):临时工单用料 wo_bom 优先 → 产品标准组装 BOM 兜底。
     * 此前后端在本类与 WorkReportController 各写一套 SQL,改排序就要改两处(见类注释)。
     */
    private final WorkOrderBomService bomService;
    /**
     * 混料物料清单取数(2026-11-18):混料领料单按半成品的《混料物料清单》展开用料。
     * 与手机扫码「扫码混料」共用同一份取数/单位换算 —— 否则扫码带出的料与领料单明细会两套。
     */
    private final com.yinjia.mes.service.MixBomService mixBomService;
    /**
     * 领料批次分摊台账(2026-11-24):一次扫码可能跨多个 (仓库, 批号),分摊逐笔留痕,
     * 提交时据此把生产领料单的明细**按仓库+批号拆成多行**(用户口径「不同批次号和仓库
     * 是分开记录明细的」)。改造前只把第一条批号写进明细、其余塞备注 ⇒ 别的批次没记账。
     */
    private final WoPickBatchService pickBatches;
    /** 计量单位精度(拆行后按单位取整时用它;与 ButtonService 保存时同一件服务,口径不会两套) */
    private final com.yinjia.mes.service.UnitQtyNormalizer unitQty;
    /**
     * 混料领料**轮次台账**(2026-12-11):混料"一张单反复领" —— 每次提交出一张材料出库单、
     * 写一条 {@code wo_pick_round}(轮次/单号/数量/幂等键)。组装每批一张台账,用不到轮次表。
     */
    private final WoPickRoundService rounds;

    public MobilePickController(JdbcTemplate jdbc, WoPickDocService docs,
                                ButtonService buttons, PanelPermissionService perm,
                                FormNoService formNo, WorkOrderBomService bomService,
                                com.yinjia.mes.service.MixBomService mixBomService,
                                WoPickBatchService pickBatches,
                                com.yinjia.mes.service.UnitQtyNormalizer unitQty,
                                WoPickRoundService rounds) {
        this.jdbc = jdbc;
        this.docs = docs;
        this.buttons = buttons;
        this.perm = perm;
        this.formNo = formNo;
        this.bomService = bomService;
        this.mixBomService = mixBomService;
        this.pickBatches = pickBatches;
        this.unitQty = unitQty;
        this.rounds = rounds;
    }

    // ══════════════════════════ ⓪ 开单工作台(批量生单) ══════════════════════════

    /**
     * 开单工作台:一次扫多张工单 → 逐个生成一对领料/退料单。
     *
     * <p>用户口径(2026-10-30 第二轮):「还有少了一个『生成工单领料/退料单』这个面版,
     *   这个面版的功能和生成领料是有区别的(不是一个面版)」,确认定位 =
     *   **电脑上的开单工作台(可扫多张工单批量生成、列表看已生成的单)**,且**只管生单**。
     *
     * <h3>为什么是"逐个成功、失败点名"而不是整批回滚</h3>
     * 开单工作台的使用者是计划员:一沓工单码挨个扫过去,中间难免有一张 BOM 没维护、或行号对不上。
     * 若整批事务回滚,前面 20 张已经建好的单会被一起撤销 —— 现场只会说"扫了半天全没了"。
     * ⇒ 逐张独立提交,**失败的写进 {@code 失败} 数组并带原因**,成功的照常返回单号
     * (与 {@code WorkOrderPickingService.toPicking} 同一口径)。
     *
     * @param body {items:[{woNo, line}], 打印?:bool}
     * @return {成功:[{工单号,行号,领料单号,退料单号,id,重复}], 失败:[{工单号,行号,原因}], 成功数, 失败数}
     */
    @PostMapping("/create/batch")
    public ApiResult<Map<String, Object>> createBatch(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_PICK_CREATE);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_PICK_CREATE, "生成领料/退料单", "create");
        requireLedger();

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = body.get("items") instanceof List<?> l
                ? (List<Map<String, Object>>) l : List.of();
        if (items.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");

        boolean wantPrint = !Boolean.FALSE.equals(body.get("打印"));
        List<Map<String, Object>> ok = new ArrayList<>();
        List<Map<String, Object>> fail = new ArrayList<>();
        for (Map<String, Object> it : items) {
            String woNo = str(it.get("woNo"));
            int line = toInt(it.get("line"));
            // 2026-12-02 用户口径「扫码生成生产领料单(组装和混料),不要同时生成,现在需要和生产领料
            //   扫工单码一样做选择」⇒ 每张工单行只生成**现场选定的那一种**(kind 空 = 老行为,两张都生成)。
            String kind = normalizePickKind(str(it.get("kind")));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("工单号", woNo);
            row.put("工单行号", line);
            if (!kind.isEmpty()) row.put("领料类型", kind);
            try {
                Map<String, Object> r = generateOne(woNo, line, wantPrint, kind);
                row.putAll(r);
                ok.add(row);
            } catch (RuntimeException e) {
                row.put("原因", e.getMessage() == null ? "生单失败" : e.getMessage());
                fail.add(row);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("成功", ok);
        out.put("失败", fail);
        out.put("成功数", ok.size());
        out.put("失败数", fail.size());
        return ApiResult.ok(out);
    }

    /**
     * 开单工作台:已生成的单(按工单号/单号模糊查,含已完成)。
     *
     * <p>用户口径「列表看已生成的单」—— 开单的人要知道刚才扫的那些开了没有、开了哪几张单。
     * 数据源与生产领料**同一张台账**({@code wo_pick_doc}),只是入口不同;口径:
     * 未完成在前、已完成在后,各自按时间。
     */
    @GetMapping("/create/list")
    public ApiResult<Map<String, Object>> createList(@RequestParam(required = false) String keyword) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_PICK_CREATE);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("open", docs.list(WoPickDocService.STATE_OPEN, keyword, LIST_LIMIT));
        out.put("done", docs.list(WoPickDocService.STATE_DONE, keyword, LIST_LIMIT));
        out.put("openTotal", docs.countByState(WoPickDocService.STATE_OPEN));
        out.put("doneTotal", docs.countByState(WoPickDocService.STATE_DONE));
        return ApiResult.ok(out);
    }

    /**
     * 开单工作台:**工单视角**的开单状态列表(2026-10-30 第三轮)。
     *
     * <p>用户口径:「生成工单领料/退料单和生产领料功能都重叠了,给我区分开来」+
     *   确认「彻底切干净:生单只看工单、领料只看单据」。
     *
     * <p>⇒ 本接口**一行是一条工单行**,回答"这张工单开了没有";
     *   「生产领料」那边一行是**单据**,回答"这张单领到哪了"。两个面板各看各的,不重复。
     *
     * <p>返回每行:工单号/行号/产品/排产数量/已开单(true/false)/领料单号/状态/进度,
     * 以及 {@code 异常} —— 未排产或已结案的工单开不了单,直接在列表上标出来,
     * 省得用户扫了才发现(与 {@code generateOne} 的拦截口径一致)。
     *
     * <p>🔴 2026-12-11(方案 §4.2,用户报障「两张单没法被同时查看到,只能显示第一次生成的领料单种类」):
     * 原来这里是 {@code OUTER APPLY (SELECT TOP 1 …)},只把**一张**的 领料单号/类型/状态 带出来
     * (排序"组装优先")⇒ 同一工单行明明有组装 + 混料两张,列表只显示一个种类。
     * 现在**返回 {@code 单据[]}**(每张:类型/批次/单号/状态/已领/已提交次数),卡片上平铺显示。
     * ⚠ 顶层那几个单值字段仍保留(取第一张)以兼容老前端,**不要**据此判断"只有一张"。
     */
    @GetMapping("/create/woStatus")
    public ApiResult<Map<String, Object>> createWoStatus(@RequestParam(required = false) String keyword) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_PICK_CREATE);

        String kw = keyword == null ? "" : keyword.trim();
        StringBuilder sql = new StringBuilder(
                "SELECT TOP (500) p.pl_no AS 工单号, p.pl_xc AS 工单行号,"
                        + " ISNULL(p.dm,N'') AS 产品编号, ISNULL(p.mc,N'') AS 产品名称,"
                        // 🔴 2026-11-04 用户口径:「外面的信息不够,没有物料编码单位名称规格型号」——
                        //   列表原来只有 产品编号/产品名称/排产数量,规格型号与计量单位根本没查。
                        //   这两个在 plang 上不存在,要回到物料档案 bs_inv(存货编码) 取。
                        + " ISNULL(i.规格型号,N'') AS 产品规格, ISNULL(i.计量单位,N'') AS 产品单位,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.scx,N'') AS 生产线,"
                        + " ISNULL(p.完工状态,N'') AS 完工状态,"
                        // 该工单行到底开了几张单(2026-12-02:现在可以只建组装或只建混料,两张也可能都有;
                        // 2026-12-11 起组装还能有多批 ⇒ 计数按**单**计,不按工单行去重 —— 去重就会
                        // 重新变成"看不到第二张",方案 §4.2 末尾明确)
                        + " (SELECT COUNT(*) FROM dbo.wo_pick_doc c"
                        + "   WHERE c.工单号 = p.pl_no AND c.工单行号 = p.pl_xc AND c.状态 <> N'已作废') AS 已开单数"
                        + " FROM dbo.plang p"
                        // LEFT JOIN:物料档案可能没建档,这时显示空而不是把工单丢掉
                        + " LEFT JOIN dbo.bs_inv i ON i.存货编码 = p.dm"
                        // 2026-12-02:原先是"只认组装那张"的 JOIN —— 现在现场可以**只建混料**,
                        //   那样这张工单会一直显示「未开单」,又被扫一遍、又建一张混料单。
                        // 2026-12-11:`TOP 1` 只用于「已开单」判定与排序,**不再**作为唯一数据源
                        //   —— 每张单由下面的 {@code 单据[]} 平铺给出(方案 §4.2)。
                        + " OUTER APPLY (SELECT TOP 1 x.id, x.创建时间"
                        + "              FROM dbo.wo_pick_doc x"
                        + "              WHERE x.工单号 = p.pl_no AND x.工单行号 = p.pl_xc AND x.状态 <> N'已作废'"
                        + "              ORDER BY CASE ISNULL(x.领料类型,N'组装') WHEN N'组装' THEN 0 ELSE 1 END,"
                        + "                       ISNULL(x.批次号,1), x.id) d"
                        + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        if (!kw.isEmpty()) {
            sql.append(" AND (p.pl_no LIKE ? OR ISNULL(p.dm,N'') LIKE ? OR ISNULL(p.mc,N'') LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like); args.add(like); args.add(like);
        }
        // 🔴 2026-11-01 排序口径:「已经开单和未开单的工单都要按生成单据的最新时间排序」。
        //
        // 仍保留「未开单在前」(开单工作台就是要先看到待开的),但**组内一律最新在上**:
        //   · 已开单 —— 按它那张领料单的创建时间倒序(这就是"生成单据的时间");
        //   · 未开单 —— 还没有单据,按**工单号倒序**(单号里带年月+流水,倒序即最新在前)。
        //
        // ⚠ 未开单这里**不能**用 p.id 排序:同一工单的多行可能分几次插入
        //   (订单结转会把多行并进一张工单),按行 id 排会出现
        //   「0018 → 0007#5 → 0017」这种跳号的怪顺序(实测踩到)。
        sql.append(" ORDER BY CASE WHEN d.id IS NULL THEN 0 ELSE 1 END,"
                + " CASE WHEN d.id IS NOT NULL THEN d.创建时间 END DESC,"
                + " p.pl_no DESC, p.pl_xc DESC");

        List<Map<String, Object>> raw = jdbc.queryForList(sql.toString(), args.toArray());
        // 每张单一次性取回(按 工单号 一批,避免 500 行逐行查 ⇒ N+1)
        Map<String, List<Map<String, Object>>> byWo = pickDocsOf(raw);
        List<Map<String, Object>> out = new ArrayList<>(raw.size());
        for (Map<String, Object> r : raw) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("工单号", r.get("工单号"));
            m.put("工单行号", r.get("工单行号"));
            m.put("产品编号", r.get("产品编号"));
            m.put("产品名称", r.get("产品名称"));
            // 规格型号 / 计量单位(2026-11-04):取自物料档案,供列表直接显示,免得点开明细才知道
            m.put("产品规格", r.get("产品规格"));
            m.put("产品单位", r.get("产品单位"));
            m.put("排产数量", r.get("排产数量"));
            m.put("生产线", r.get("生产线"));
            List<Map<String, Object>> list = byWo.getOrDefault(
                    str(r.get("工单号")) + "\u0001" + toInt(r.get("工单行号")), List.of());
            m.put("已开单", !list.isEmpty());
            m.put("已开单数", list.size());
            // 2026-12-11:平铺**全部单**(类型 + 批次 + 单号 + 状态 + 已领 + 已提交次数),
            //   卡片上直接看得到"组装 第1批 LL-… + 混料 LL-…"(方案 §4.2 改法表第 1 行)
            m.put("单据", list);
            // 兼容老前端:顶层单值取第一张
            Map<String, Object> first = list.isEmpty() ? Map.of() : list.get(0);
            m.put("台账id", first.get("id"));
            m.put("领料单号", first.get("领料单号"));
            m.put("领料类型", first.get("领料类型"));
            m.put("批次号", first.get("批次号"));
            m.put("状态", first.get("状态"));
            m.put("已领项数", first.get("已领项数"));
            m.put("物料项数", first.get("物料项数"));
            // 开不了单的原因(与 generateOne 的拦截同一口径,列表上先标出来)
            Object pq = r.get("排产数量");
            if (num(pq) <= 0) m.put("异常", "未排产");
            else if ("Y".equalsIgnoreCase(str(r.get("完工状态")))) m.put("异常", "已结案");
            else m.put("异常", "");
            out.add(m);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("list", out);
        res.put("total", out.size());
        return ApiResult.ok(res);
    }

    /**
     * 这批工单行的**全部有效单**(2026-12-11,方案 §4.2)。
     *
     * <p>为什么要一次批量查:开单工作台一页 500 行,每个工单行"可能有 1~3 张单",
     * 逐行查就是 500 次往返。这里按**工单号**一次捞回,内存里按 (工单号,行号) 分组。
     *
     * @param rows 已查出的工单行(至少含 工单号 键)
     * @return key = `工单号\u0001行号` → 该行的单据数组(组装在前、按批次)
     */
    private Map<String, List<Map<String, Object>>> pickDocsOf(List<Map<String, Object>> rows) {
        Map<String, List<Map<String, Object>>> out = new LinkedHashMap<>();
        if (rows == null || rows.isEmpty()) return out;
        java.util.LinkedHashSet<String> woNos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String wo = str(r.get("工单号"));
            if (!wo.isEmpty()) woNos.add(wo);
        }
        if (woNos.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(woNos.size(), "?"));
        boolean hasRound = rounds.tableReady();
        String sql = "SELECT d.id, d.工单号, d.工单行号, ISNULL(d.领料类型,N'" + KIND_ASSEMBLY + "') AS 领料类型,"
                + " ISNULL(d.批次号,1) AS 批次号, ISNULL(d.领料单号,N'') AS 领料单号, ISNULL(d.状态,N'') AS 状态,"
                + " ISNULL(d.已领项数,0) AS 已领项数, ISNULL(d.物料项数,0) AS 物料项数,"
                + " ISNULL(d.完成方式,N'') AS 完成方式,"
                + (hasRound
                    ? " (SELECT COUNT(*) FROM dbo.wo_pick_round r WHERE r.台账id = d.id"
                      + "   AND ISNULL(r.asp_cancel,'N') <> 'Y') AS 已提交次数"
                    : " 0 AS 已提交次数")
                + " FROM dbo.wo_pick_doc d"
                + " WHERE d.状态 <> ? AND d.工单号 IN (" + in + ")"
                + " ORDER BY d.工单号, d.工单行号,"
                + "   CASE ISNULL(d.领料类型,N'" + KIND_ASSEMBLY + "') WHEN N'" + KIND_ASSEMBLY + "' THEN 0 ELSE 1 END,"
                + "   ISNULL(d.批次号,1), d.id";
        List<Object> args = new ArrayList<>();
        args.add(WoPickDocService.STATE_VOID);
        args.addAll(woNos);
        for (Map<String, Object> r : jdbc.queryForList(sql, args.toArray())) {
            String key = str(r.get("工单号")) + "\u0001" + toInt(r.get("工单行号"));
            out.computeIfAbsent(key, k -> new ArrayList<>()).add(r);
        }
        return out;
    }

    // ══════════════════════════ ① 生成工单领料/退料单 ══════════════════════════

    /**
     * 扫工单 → 按组装BOM表展开用料 → 生成**一对**领料/退料单草稿。
     *
     * <p>用户口径:「先扫工单号,然后根据这个工单的物料,去查询组织工艺清单的组织bom表。
     * 对应生成一条生产领料单和生产退料单的数据」+ 二次确认「我的工单二维码带有行号的,只生成那一行的就行」。
     *
     * <p>退料单数量**全部为 0**(用户口径「退料默认数量为0。可以不进行退料操作」)——
     * 0 数量行不参与库存记账({@code StockLedgerService.apply} 对 qty=0 直接 continue),
     * 所以这张草稿单挂着不会动库存;不做退料就整单作废、不产生退料单。
     *
     * @param body {woNo:工单号, line:工单行号(0=取该工单第一行), kind?:领料类型(组装/混料,空=两张都生成)}
     * @return {id:台账主键, 领料单号, 退料单号, 工单:{...}, 领料明细:[...], 退料明细:[...], 打印:{...}}
     */
    @PostMapping("/generate")
    public ApiResult<Map<String, Object>> generate(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "生成领料/退料单", "create");
        requireLedger();

        String woNo = str(body.get("woNo"));
        int wantLine = toInt(body.get("line"));
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");
        return ApiResult.ok(generateOne(woNo, wantLine, true, normalizePickKind(str(body.get("kind")))));
    }

    /**
     * 生单核心(两个面板共用):一个工单行 ⇒ 一对领料/退料单 + 台账行。
     *
     * <p>由单张接口 {@code /generate} 与开单工作台 {@code /create/batch} 共用 ——
     * 用户口径是"两个面板职能不同",但**生单口径必须完全一致**,所以这里只实现一次。
     *
     * @param woNo      工单号
     * @param wantLine  工单行号(0 = 取该工单第一行)
     * @param wantPrint 是否返回打印载荷(开单工作台可关掉自动打印)
     * @return 生单结果(与 {@code /generate} 的 data 同结构)
     */
    private Map<String, Object> generateOne(String woNo, int wantLine, boolean wantPrint) {
        // 兼容:不指定类型 = 「两张都生成」的旧行为(只给没有类型选择的老调用方用)
        return generateOne(woNo, wantLine, wantPrint, "");
    }

    /**
     * 生单核心(可指定领料类型)。
     *
     * <p>2026-12-02 用户口径:「扫码生成生产领料单(组装和混料),不要同时生成,
     *   现在需要和生产领料扫工单码一样做选择。」⇒ 现场先选「组装领料 / 混料领料」,
     *   这里**只生成选中的那一种**,不再一次吐两张单。
     *
     * <p>三种取值:
     * <ul>
     *   <li>{@code 组装} —— 只生成组装领料那一张;</li>
     *   <li>{@code 混料} —— 只生成混料领料那一张(仍按组装 BOM 找半成品,再读《混料物料清单》);
     *       找不到半成品/清单没维护 ⇒ 明确报错,**不悄悄退化成组装单**;</li>
     *   <li>空 —— 老行为:组装 + 混料都生成。</li>
     * </ul>
     *
     * @param wantKind 见上の三种取值(空/组装/混料,其他值直接拒)
     */
    private Map<String, Object> generateOne(String woNo, int wantLine, boolean wantPrint, String wantKind) {
        String kind = normalizePickKind(wantKind);
        boolean onlyAsm = KIND_ASSEMBLY.equals(kind);
        boolean onlyMix = KIND_MIX.equals(kind);
        Map<String, Object> wo = resolveWoLine(woNo, wantLine);
        String lineWoNo = str(wo.get("工单号"));
        int line = toInt(wo.get("工单行号"));

        // 前置校验(2026-10-30 补):**未排产 / 已结案的工单不该能开领料单**。
        //
        // 为什么在开单这一步就拦:领料的前提是"这行要生产",没排产的工单行没有排产数量,
        // 领了料也没地方用;已结案的行再领料等于给一张已完成的单补料。
        // 上一版只靠"扫到就开单",于是有人扫了这类单照样开出一张空领料单 ——
        // 白占台账唯一约束(GD-DEMO-09/10 实测),还得手工作废。
        // 连带口径:2026-10-20 生产领料的旧版也是这个规矩(未排产直接拒)。
        Object planQty = wo.get("排产数量");
        double planned = planQty == null ? 0 : num(planQty);
        if (planned <= 0) {
            throw new IllegalStateException("工单 " + lineWoNo + " 第 " + line + " 行未排产(排产数量为 0),不能开领料单:"
                    + "请先到「生产计划 → 快速排产」把该工单行排入产线");
        }
        if ("Y".equalsIgnoreCase(str(wo.get("完工状态")))) {
            throw new IllegalStateException("工单 " + lineWoNo + " 第 " + line + " 行已结案,不能再开领料单");
        }

        // 已开过**同一种**单就不重开 —— 用户第二次扫同一行时应当"进到那张单",而不是再开一张空单。
        // 2026-12-02:按现场选定的类型判(选混料就只看混料那张),不再一律拿组装单挡。
        // 2026-12-11(分批):组装**只看"未完成"的那一批** —— 第 1 批提交完成后再扫,
        //   应当开**第 2 批**(默认生产数量 = 剩余),而不是又打开第 1 批;
        //   混料是一张单多轮领,只要还有有效台账就复用(它自己会随轮次推进,不新建)。
        WoPickDocService.PickDoc exist = onlyMix
                ? docs.findActive(lineWoNo, line, KIND_MIX)
                : docs.findOpen(lineWoNo, line, KIND_ASSEMBLY);
        if (exist != null) {
            return existingResult(exist, lineWoNo, line, wo, wantPrint, kind);
        }

        // BOM 取数(2026-11-13 收口到 WorkOrderBomService):
        //   **临时工单用料(wo_bom)优先** → 产品标准组装物料清单(bs_asm_bom)兜底。
        //   用户提问「只填主物料、没写子物料会不会查不到 BOM」:常规工单本来就不在工单上填子件,
        //   它是**按产品编码**去查标准 BOM 的 ⇒ 只要产品维护过《组装物料清单》就查得到;
        //   临时工单（产品没标准 BOM / 用料与标准不同）才在工单上填子件，这里优先用它。
        String productCode = str(wo.get("物料编码"));
        WorkOrderBomService.Bom bom = bomService.ofRow(wo.get("行id"), productCode);
        if (bom.isEmpty()) {
            throw new IllegalStateException("该工单行没有任何可用物料清单,无法生成领料单:工单 " + lineWoNo + " 第 " + line + " 行"
                    + (productCode.isEmpty() ? "(未填产品编号)" : "(产品 " + productCode + ")")
                    + " 既没有临时工单用料(wo_bom),产品在《组装物料清单》里也没有维护标准 BOM。"
                    + "请先到 数据建模 → 生产 → 组装物料清单 维护该产品,或用「生产工单 → 新增 → 临时工单」录入所需物料");
        }
        // 映射成本类下游沿用的领料行形态(物料编号/物料名/物料规格/用量/计量单位)
        List<Map<String, Object>> bomLines = toPickLines(bom.lines());
        if (bomLines.isEmpty()) {
            throw new IllegalStateException("「" + ("临时工单".equals(bom.source()) ? "临时工单用料" : "组装物料清单 " + bom.docNo())
                    + "」没有可用的明细行(物料编码为空),无法生成领料单");
        }
        // BOM 抬头文案:临时工单没有独立单号,备注里写「临时工单用料」;标准 BOM 沿用原「组装工艺清单 <单号>」
        final String bomLabel = "临时工单".equals(bom.source()) ? "临时工单用料" : "组装工艺清单 " + bom.docNo();
        // 单位缺失时**在生单前**就给出点名提示(而不是让 ButtonService 抛"明细第 N 行计量单位不能为空")
        List<String> noUnit = new ArrayList<>();
        for (Map<String, Object> b : bomLines) {
            if (str(b.get("计量单位")).isEmpty()) noUnit.add(str(b.get("物料编号")));
        }
        if (!noUnit.isEmpty()) {
            throw new IllegalStateException("下列物料在存货档案里没有计量单位,无法生成领料单:"
                    + String.join("、", noUnit)
                    + ";请先到 基础资料 → 存货档案 补上单位(生产领料单的计量单位是必填)");
        }

        String user = currentUserName();
        // 工单需求数量 = 该工单行的**排产数量**(plang.pl_sl)。
        // 用户口径(2026-10-30):「对应的 bom 生成的领料单明细,应该是每条明细的
        //   bom 组成个数 × 工单需求数量」,且 BOM 的「用量」是**每 1 个成品的用量**。
        double woQty = num(wo.get("排产数量"));

        // ① 组装领料单(每批一张;2026-12-11 分批)
        //   BOM 来源文案/单号由这里算好传进去(远端把 BOM 收口成 WorkOrderBomService.Bom 之后,
        //   方法里已经没有 bomHead 了):临时工单没有独立单号,备注写「临时工单用料」。
        String asmBomNo = "临时工单".equals(bom.source()) ? "" : bom.docNo();
        /** BOM 版本号快照(方案 §3.5:台账记下"这批按哪版领的";临时工单没有版次) */
        String bomVers = str(bom.version());
        Map<String, Object> asm = null;
        List<Map<String, Object>> made = new ArrayList<>();
        // 2026-12-02:选了「混料」就**不建组装单**(用户口径「不要同时生成」)
        if (!onlyMix) {
            // 本批生产数量默认 = 排产数量 − Σ(未作废批次的生产数量)(方案 §3.5)。
            // 旧组装台账的生产数量是 NULL ⇒ sumBatchProdQty 按"整单占满"计 ⇒ 默认 0,
            // 不会出现"下一批默认又是完整排产量"导致重复领(页面会提示手工填写)。
            double usedQty = docs.sumBatchProdQty(lineWoNo, line, woQty);
            double batchQty = round4(Math.max(0, round4(woQty - usedQty)));
            int batchNo = docs.nextBatchNo(lineWoNo, line, KIND_ASSEMBLY);
            asm = createPickDoc(wo, productCode, str(wo.get("产品名称")),
                    "生产领料·" + bomLabel, asmBomNo, bomVers, bomLines, KIND_ASSEMBLY, batchQty,
                    new PickOpts(batchNo, batchQty), wantPrint, user);
            made.add(asm);
        }
        Map<String, Object> mix = null;

        // ② 混料领料单(2026-11-18 用户口径,同日二次改口径)——
        //   「一种是混料领料(根据半成品的物料清单)」+ 三问确认「**有明细才生成**,
        //    半成品清单为空就不产生空单」;
        //   🔴 2026-11-18:「生成工单领料的时候…从根据物料清单领料改为根据混料物料清单生成」
        //   ⇒ 半成品 = 组装清单里编码含 **TB 的那一行(与"只显示不领料"同一判定);
        //     它自己的清单 = 《混料物料清单》(bs_mix_bom,面板 MIX_BOM)里 产品编号 = 半成品编码
        //     (归一后)的那一张 —— 与手机扫码「扫码混料」同源,不再读半成品的组装物料清单。
        // 2026-12-02:选了「组装」就整段跳过;选了「混料」时若找不到可出的混料单要明确报错。
        if (!onlyAsm) {
            // 2026-12-08:报错要能指出**到底是哪一种**没成 —— 老文案把"没有半成品行"与
            //   "半成品没维护混料清单"合成一句,现场只能猜(GD-2026-12-0001 的真实原因其实是
            //   组装清单把半成品写成了成品编码 B-34-04,根本没有 `**TB` 行)。
            List<String> semiCodes = new ArrayList<>();      // 组装清单里找到的半成品
            List<String> noMixBom = new ArrayList<>();       // 有半成品、但《混料物料清单》没明细
            try {
                for (Map<String, Object> b : bomLines) {
                    String semiCode = str(b.get("物料编号"));
                    if (!isSemiFinished(semiCode)) continue;
                    semiCodes.add(semiCode);
                    // 半成品自己的混料配方:MixBomService 负责候选归一(**TB / -tb)与清单定位
                    com.yinjia.mes.service.MixBomService.Doc mixBom = mixBomService.of(semiCode);
                    if (mixBom.isEmpty()) {                               // 半成品没维护混料清单 ⇒ 不出单
                        noMixBom.add(semiCode);
                        log.info("工单 {} 第 {} 行的半成品 {} 在《混料物料清单》里没有明细,不生成混料领料单",
                                lineWoNo, line, semiCode);
                        continue;
                    }
                    List<Map<String, Object>> mixLines = mixToPickLines(mixBom.lines());
                    if (mixLines.isEmpty()) {                             // 清单行都没有物料编号 ⇒ 不出空单
                        noMixBom.add(semiCode);
                        continue;
                    }
                    // 需求基数 = 工单数量 × 该半成品在组装清单里的单件用量(多数是 1:1,但不假定)
                    double base = round4(woQty * num(b.get("用量")));
                    String mixNo = mixBom.docNo();
                    // 2026-12-08:清单表头的「超额数量%」已由 MixBomService 乘进 标准用量,
                    // 这里只在明细备注里写明是"含超额",免得现场拿纸面反算时以为系统多领了。
                    String overage = mixBom.lines().isEmpty() ? "" : str(mixBom.lines().get(0).get("超额数量"));
                    String mixLabel = "生产领料·混料物料清单 " + mixNo
                            + (overage.isEmpty() || "0".equals(overage) ? "" : "（含超额" + overage + "%）");
                    mix = createPickDoc(wo, semiCode, str(b.get("物料名")),
                            mixLabel, mixNo, "", mixLines, KIND_MIX, base,
                            new PickOpts(1, null), wantPrint, user);
                    made.add(mix);
                    break;   // 一个工单行目前只有一个半成品;多的话唯一约束会撞,取第一个即可
                }
            } catch (RuntimeException e) {
                // 混料单失败**不回滚组装单**:组装那张已经建好、号也占了,
                // 整体报错只会让现场以为"什么都没生成"。原因带回前端提示,组装单照常可用。
                log.warn("混料领料单生成失败(组装单已生成):{}/{} - {}", lineWoNo, line, e.getMessage(), e);
                // 2026-12-02:现场只要混料这一张时,失败就是失败 —— 不能"报成功却什么都没建"
                if (onlyMix) throw e;
            }
            if (mix == null && onlyMix) {
                if (semiCodes.isEmpty()) {
                    // 组装清单里一行 `**TB` 都没有:九成是工艺/BOM 把半成品写成了成品编码
                    // (成品不可能由它自己组成)。点名产品、给出该有的编码,别让人去翻 BOM。
                    throw new IllegalStateException("这一行生成不了混料领料单:工单产品 " + productCode
                            + " 的组装物料清单里没有半成品行 —— 半成品的「子件编码」必须带 **TB(如 "
                            + productCode + "**TB)。工单 " + lineWoNo + " 第 " + line + " 行 —— "
                            + "请到 数据建模 → 生产 → 组装物料清单 核对半成品那行(来源写「组装工艺清单 …」的,"
                            + "先改工艺清单再重新归档),或改选「组装领料」");
                }
                throw new IllegalStateException("这一行生成不了混料领料单:半成品 " + String.join("、", noMixBom)
                        + " 在《混料物料清单》里没有明细。工单 " + lineWoNo + " 第 " + line + " 行 —— "
                        + "请先在 数据建模 → 生产 → 混料物料清单 维护(或归档对应的烧结工艺清单),或改选「组装领料」");
            }
        }

        // 顶层字段以"这次真正生成的那张单"为准:选了混料就取混料那张(单号/明细/打印载荷都对得上)
        Map<String, Object> out = new LinkedHashMap<>(asm != null ? asm : mix);
        out.put("工单", wo);
        // 新结构:数组里是**这次生成/复用的单**(选了类型就只有一张)
        out.put("单据", made);
        if (mix != null) out.put("混料单", mix);
        return out;
    }

    /**
     * 领料类型入参归一(2026-12-02)。
     *
     * @param v 空 / 组装 / 混料
     * @return 空串(不指定=两张都生成)/ {@link #KIND_ASSEMBLY} / {@link #KIND_MIX}
     */
    private static String normalizePickKind(String v) {
        String s = v == null ? "" : v.trim();
        if (s.isEmpty()) return "";
        if (KIND_ASSEMBLY.equals(s) || "组装领料".equals(s)) return KIND_ASSEMBLY;
        if (KIND_MIX.equals(s) || "混料领料".equals(s)) return KIND_MIX;
        throw new IllegalArgumentException("未知的领料类型:" + s + "(只能是「组装」或「混料」)");
    }

    /**
     * 把 {@link com.yinjia.mes.service.MixBomService} 的**混料物料清单行**映射成领料行形态。
     *
     * <p>2026-11-18 拆出来:混料单的 BOM 已从「半成品的组装物料清单」换成《混料物料清单》,
     * 行的键不同({@code 物料编号/物料名称/单位/标准用量} 而不是 {@code 子件编码/子件名称/计量单位}),
     * 不能复用 {@link #toPickLines}。{@code 标准用量} 已是
     * 「单支含量g × (1+超额数量%) → 存货单位」换算后的单件用量
     * ({@link com.yinjia.mes.service.MixBomService}),这里只做改名,**不再乘/除任何单位、
     * 也不再乘超额**(超额已在标准用量里)。
     */
    private static List<Map<String, Object>> mixToPickLines(List<Map<String, Object>> mixLines) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (mixLines == null) return out;
        for (Map<String, Object> b : mixLines) {
            String code = str(b.get("物料编号"));
            if (code.isEmpty()) continue;      // 没有物料编号的行不参与领料
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("物料编号", code);
            m.put("物料名", str(b.get("物料名称")));
            m.put("物料规格", str(b.get("规格型号")));
            m.put("用量", num(b.get("标准用量")));
            m.put("计量单位", str(b.get("单位")));
            out.add(m);
        }
        return out;
    }

    /**
     * 把 WorkOrderBomService 的 BOM 子件行映射成领料行形态(物料编号/物料名/物料规格/用量/计量单位)。
     *
     * <p>2026-11-16 抽出来时组装单与混料单是同一套映射;**2026-11-18 混料单改用《混料物料清单》**
     * ({@link com.yinjia.mes.service.MixBomService})后行结构不同,混料侧已另拆
     * {@link #mixToPickLines} —— 别再把两者混用(组装行的 {@code 子件编码} 与混料行的
     * {@code 物料编号} 键名不同,用错只会静默丢行)。
     * 没有物料编号的行直接丢掉 —— 没编码的行不可能领料。
     */
    private static List<Map<String, Object>> toPickLines(List<Map<String, Object>> bomLines) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (bomLines == null) return out;
        for (Map<String, Object> b : bomLines) {
            String code = str(b.get("子件编码"));
            if (code.isEmpty()) continue;      // 没有物料编号的行不参与领料
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("物料编号", code);
            m.put("物料名", str(b.get("子件名称")));
            m.put("物料规格", str(b.get("子件规格")));
            m.put("用量", num(b.get("标准用量")));
            m.put("计量单位", str(b.get("计量单位")));
            out.add(m);
        }
        return out;
    }

    /**
     * 生成**一张**领料单(组装 / 混料共用)。
     *
     * <p>2026-11-18 从 {@link #generateOne} 抽出来:同一套「按 BOM 展开明细 → 预留单号 →
     * 写台账 → 写 wo_pick_line → 返回结果」,组装与混料只差**数据源**(哪张 BOM)、
     * **类型**和**需求基数**。两处复制会让"改一处漏一处"(半成品跳过、只读字段、打印载荷…)重现。
     *
     * @param wo          工单行(抬头用)
     * @param productCode 这张单的"产品":组装单=工单产品;混料单=半成品编码(便于在单据上看清混的是哪支半成品)
     * @param productName 同上(名称)
     * @param bomLabel    该单依据的 BOM 来源文案(写进明细备注,两张单来源不同要分得清)
     * @param bomNo       该 BOM 的单据编号(临时工单没有独立单号 ⇒ 传空串)
     * @param bomVer      该 BOM 的版本号(台账快照,可追溯"这批按哪版领的")
     * @param bomLines    该 BOM 的明细行;行上可带两个可选覆盖键(2026-12-11 分批生单):
     *                    {@code 需求数量} = 本批需求快照(不传则按 {@code 用量 × qtyBase} 算)、
     *                    {@code 本次数量} = 本批实领(不传则 0 = 还没领)
     * @param kind        {@link #KIND_ASSEMBLY} / {@link #KIND_MIX}
     * @param qtyBase     需求量基数(组装 = **本批生产数量**;混料 = 工单数量 × 半成品单件用量)
     * @param opts        分批附加口径(批次号 / 本批生产数量;混料传 {@code new PickOpts(1, null)})
     * @return 与旧 {@code generateOne} 同结构的单张结果
     */
    private Map<String, Object> createPickDoc(Map<String, Object> wo, String productCode, String productName,
                                              String bomLabel, String bomNo, String bomVer,
                                              List<Map<String, Object>> bomLines,
                                              String kind, double qtyBase, PickOpts opts,
                                              boolean wantPrint, String user) {
        String lineWoNo = str(wo.get("工单号"));
        int line = toInt(wo.get("工单行号"));
        PickOpts o = opts == null ? PickOpts.LEGACY : opts;

        // 仓库(2026-10-30 修正):工单行不带仓库,但生产领料单**审核过账时必须有仓库**
        // (StockLedgerService 按 (物料,仓库,批号) 写 kucun,仓库为空会抛
        //  「仓库档案不存在:[null],请先在基础档案-仓库中建立」—— 实测生单能成、提交才炸)。
        // ⇒ 生单时按**该物料的库存所在仓库**预填明细行仓库(优先恒亿仓/主料仓,其次库存最大的仓),
        //   现场扫物料时若换了仓库,前端会把实际仓库一起写回。
        List<Map<String, Object>> outItems = new ArrayList<>();
        String wh = "";          // 单头仓库(全部明细同仓时才有意义,见下)
        String whCode = "";
        for (int i = 0; i < bomLines.size(); i++) {
            Map<String, Object> b = bomLines.get(i);
            String code = str(b.get("物料编号"));
            // 每行按**该物料有库存的那个仓**预填(库存最大的仓优先,恒亿仓/主料仓优先于不良品仓)
            String[] lineWh = defaultWarehouseOf(code);
            // 需求用量 = BOM 单件用量 × 基数(四位小数,与 decimal(18,4) 同口径)
            double unit = num(b.get("用量"));
            // 2026-12-11 分批生单:行上带了「本批需求」快照就直接用它(用料表上现算好的),
            // 保证"页面上看到的数"与"生出来的单"逐字一致(方案 §2.1 最后一句)。
            double need = b.get("需求数量") != null ? num(b.get("需求数量")) : round4(unit * qtyBase);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("行号", String.valueOf(i + 1));
            item.put("材料编码", code);
            item.put("材料名称", str(b.get("物料名")));
            item.put("规格型号", str(b.get("物料规格")));
            item.put("计量单位", str(b.get("计量单位")));
            // 数量 = **0**(还没领),不是需求用量 —— 除非调用方明确带了「本次数量」(分批生单)。
            //
            // 🔴 2026-11-01 修正:上一版这里填的是 need(BOM 需求合计),
            //    结果生单**一落地**就显示「已领 3/3」、明细全绿 —— 用户报障
            //    「刚生成的领料单,就已经显示领料了」。
            //    根因是把「应领多少」与「实领多少」混成了一列:
            //      · 需求(应领)= BOM单件用量 × 工单数量 —— 写进明细备注留痕,扫码时用来预填数量框;
            //      · 数量(实领)= 现场扫码确认后才产生 —— 只有它该驱动"领料进度"。
            //    ✅ 2026-12-11 分批生单是**现场在用料表上明确填了本次数量**才带这个键,
            //    所以它落库就是"本次要发的量",不是凭空把需求当实领(语义没变)。
            item.put("数量", b.get("本次数量") != null ? num(b.get("本次数量")) : 0);
            // 需求数量(应领)单独带着,写进 wo_pick_line.需求数量 ——
            // 2026-12-11 起它是**本批需求快照**(纸面「请领数量」就是它),不再代表总需求(方案 §3.5)。
            item.put("需求数量", need);
            item.put("仓库", lineWh[0]);
            if (!lineWh[1].isEmpty()) item.put("仓库编码", lineWh[1]);
            // 备注留痕:**来源 + 需求怎么来的 + 需求合计**。
            // 2026-11-16:来源名由调用方算好传进来(组装 = 「生产领料·组装工艺清单 <单号>」/
            //   临时工单 = 「生产领料·临时工单用料」;混料 = 「生产领料·混料物料清单 <单号>」)。
            // 2026-12-11 二期:分批生单的「需求」是**现场填的请领数**,不再等于 用量×基数 ——
            //   这时写「用量 X × 基数 Y = 需求 Z」就是假算式;改由调用方给 {@code 需求说明}
            //   (「本批请领」),保留结尾的「需求 Z)」让 bomUsageOf 仍能解析。
            String needText = str(b.get("需求说明")).isEmpty()
                    ? "用量 " + fmtQty(unit) + " × 基数 " + fmtQty(qtyBase) + " = 需求 " + fmtQty(need)
                    : str(b.get("需求说明")) + ": 需求 " + fmtQty(need) + " (用量 " + fmtQty(unit) + ")";
            item.put("明细备注", bomLabel + "(" + needText + ")");
            outItems.add(item);
            // 单头仓库:第一行有仓就记第一行的(全部同仓时才是"这单从哪个仓出")
            if (wh.isEmpty() && !lineWh[0].isEmpty()) { wh = lineWh[0]; whCode = lineWh[1]; }
        }

        // ── 🔴 2026-11-01 两阶段改造:生单**只取号 + 写领料明细**,不建生产领料单
        //
        // 用户口径:「通过『生成工单领料单』生成的应该是**生产领料**里面的明细,
        //   然后通过扫码领料**提交后才生成生产领料单**。审批是仓管登录平台审批的。」
        //
        // 改造前这里调 saveDoc 直接建了一张 bd_material_out 草稿 ⇒ 生产领料单面板里
        // 还没领料就有单,提交还会自动审核扣库存,绕过仓管审批。
        // 现在:号从 LL 号池**先预留**(保证提交时用同一个号),单据本体等提交才落库。
        String outNo = formNo.next(pickNoPrefix(), user);

        // ── 不再预生成退料单(2026-10-30 第三轮用户改口径)
        //
        // 用户口径:「退料直接在生产领料界面。可以点开已完成的生产领料数据再次进行扫码。
        //   这样就可以来退料了。然后退料的单据做一个退料的标志。」
        // ⇒ 退料是**领完之后的后续动作**:生单时只建领料单;
        //   现场真要退料时,走独立的「生产退料」面板(2026-11-18 起独立成面板),
        //   退多少生多少(见 {@link #returnScan} / {@link #submitReturn})。
        //
        // 上一版按首轮口径预建「数量全 0 的退料草稿」已废弃 —— 那是空单:
        //   它躺在退料单列表里像待办,没人退料还得专门作废,纯噪声。
        //   历史遗留的空退料单由 migrate-wo-pick-return-20261030.sql 统一作废。

        // ── 台账(唯一约束在这里挡"连扫两下";索引含领料类型 ⇒ 组装/混料各占一行)
        // 物料项数只数**需要真领料**的行:半成品只显示不领,若把它算进分母,
        // 进度会永远差一项、提交闸门就过不去(2026-11-16 用户口径「半成品是可跳过的」)。
        int pickable = pickableCountOfOutItems(outItems);
        long id;
        try {
            id = docs.insert(lineWoNo, line, productCode, productName,
                    outNo, null, pickable, user, kind, o.batchNo(), o.prodQty(), bomNo, bomVer);
        } catch (RuntimeException e) {
            // 并发:另一个手机刚给同一工单行 + 同一类型(+同一批次)建了单。把已存在的还给调用方,
            // 不要留半截数据(2026-12-11:撞键回落按**批次**取 —— 找未完成的那批)
            WoPickDocService.PickDoc raced = KIND_MIX.equals(kind)
                    ? docs.findActive(lineWoNo, line, kind)
                    : docs.findOpen(lineWoNo, line, kind);
            if (raced != null) {
                log.warn("手机扫码生单并发撞唯一约束:{}/{} [{}] 批次{};已回落到既有台账 {}",
                        lineWoNo, line, kind, o.batchNo(), raced.id(), e);
                return existingResult(raced, lineWoNo, line, wo, wantPrint, kind);
            }
            throw e;
        }

        // 领料明细落到 wo_pick_line(生产领料单要等提交才生成,见 submit)
        insertPickLines(id, outItems, qtyBase, user);
        // 2026-12-11 分批生单:用料表上已经填了本次数量 ⇒ 进度当场就把它算作"已填"
        // (否则刚生成的第 2 批在列表上显示 0/2,现场以为没填进去)
        int filled = 0;
        for (Map<String, Object> it : outItems) {
            if (isSemiFinished(it.get("材料编码"))) continue;
            if (num(it.get("数量")) > 0) filled++;
        }
        if (filled > 0) docs.updateProgress(id, filled, pickable, user);

        // 领料部门(2026-11-30 用户口径「没有带领料部门,需要带入领料部门,领料部门默认是
        //   账号的所在部门,可以修改」):生成即把**当前账号所属部门**记到台账上,
        //   纸面抬头印它;手机端单据页可改(改的也是这一列);提交时沿用它。
        Dept docDept = deptOf(user);
        if (docDept.present()) docs.setDept(id, docDept.code(), docDept.name(), user);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("领料单号", outNo);
        out.put("领料类型", kind);
        out.put("工单", wo);
        out.put("BOM单据编号", bomNo);
        out.put("BOM版本号", bomVer);
        out.put("物料项数", pickable);
        out.put("状态", WoPickDocService.STATE_OPEN);
        out.put("重复", false);
        // 2026-12-11 分批:批号 + 本批生产数量 + 本批需求/本次合计(用料表底部"合计"用)
        out.put("批次号", o.batchNo());
        out.put("生产数量", o.prodQty() == null ? null : round4(o.prodQty()));
        double needSum = 0, qtySum = 0;
        for (Map<String, Object> it : outItems) {
            if (isSemiFinished(it.get("材料编码"))) continue;
            needSum += num(it.get("需求数量"));
            qtySum += num(it.get("数量"));
        }
        out.put("本批需求合计", round4(needSum));
        out.put("本次合计", round4(qtySum));
        // 生单即自动打印工单二维码一次(用户口径「在生成生产领料单的时候自动打印一次」)。
        // 这里只把"要打什么"回给前端 —— 真正的出纸由前端打印通道或打印站点完成,
        // 服务端不持有打印机(服务端也可能在另一台机器上)。
        out.put("打印", wantPrint
                ? printPayload(lineWoNo, line, productName, str(wo.get("规格型号")), id)
                : null);
        return out;
    }

    /**
     * 生单附加口径(2026-12-11 分批;方案 §3.5)。
     *
     * @param batchNo 批次号(组装第 N 批;混料恒 1)
     * @param prodQty 本批生产数量(写进 {@code wo_pick_doc.生产数量} 作快照;混料传 null = 不记)
     */
    private record PickOpts(int batchNo, Double prodQty) {
        /** 老行为:批次 1、不记生产数量快照(迁移前口径) */
        static final PickOpts LEGACY = new PickOpts(1, null);
    }

    // ══════════════════════════ ① B 用料表(只读,分批生单的入口) ══════════════════════════

    /**
     * **组装用料表**(2026-12-11,方案 §2.1;用户口径②「生成领料单的时候能够看到这个,
     * 然后可以修改当前本批次的内容」)。
     *
     * <h3>为什么必须是只读端点</h3>
     * 原来的 `/generate` **顺手建台账、占 LL 单号** —— 现场"只想看看这张工单要用什么料"就会
     * 凭空多出一张空单,还得手工作废。所以这里只出数据:不建单、不占号、不写任何表。
     *
     * <h3>需求算式与生单逐字一致(方案 §2.1 末段 / §3.5)</h3>
     * <pre>
     *   总需求 D   = 单件用量 × 排产数量 pl_sl      (只做展示,不落库)
     *   本批生产数量 Qb 默认 = pl_sl − Σ(未作废批次的生产数量;历史批次为空按 pl_sl 计)
     *   本批需求 Db = 单件用量 × Qb                (生单时落 wo_pick_line.需求数量 快照)
     *   已领      = 已提交待审核 + 已审核过账      (只有组装,按类型隔离;§2.4.1)
     *   可领      = Db − 已领                      (可为负:超领只提示不拦)
     * </pre>
     *
     * <p>⚠ 前端改「本次生产数量」时**本地**按 `单件用量 × Qb` 重算本批需求,不重复请求;
     * 传了 {@code prodQty} 就按它算(页面刷新后也能对上)。
     *
     * <p>权限:`MOBILE_PICK` 的 view(车间账号就能看,不要求 MOBILE_PICK_CREATE;方案 §2.1)。
     *
     * @param woNo    工单号
     * @param line    工单行号(0 = 取该工单第一行)
     * @param prodQty 本批生产数量(可空 = 用默认 Qb)
     */
    @GetMapping("/pickSheet")
    public ApiResult<Map<String, Object>> pickSheet(@RequestParam String woNo,
                                                    @RequestParam(required = false) Integer line,
                                                    @RequestParam(required = false) String prodQty) {
        perm.requirePanelView(PANEL_SELF);
        return ApiResult.ok(pickSheetOf(woNo, line == null ? 0 : line, prodQty));
    }

    /**
     * 用料表的实际取数(生单时也用它,保证"看到的"与"生出来的"同源 —— 方案 §2.1 末段)。
     *
     * @param prodQtyArg 本批生产数量原文(空 = 默认)
     */
    private Map<String, Object> pickSheetOf(String woNo, int line, String prodQtyArg) {
        String lineWoNo = str(woNo);
        if (lineWoNo.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");
        Map<String, Object> wo = resolveWoLine(lineWoNo, line);
        lineWoNo = str(wo.get("工单号"));
        int lineNo = toInt(wo.get("工单行号"));
        String productCode = str(wo.get("物料编码"));
        double plSl = num(wo.get("排产数量"));

        WorkOrderBomService.Bom bom = bomService.ofRow(wo.get("行id"), productCode);
        List<Map<String, Object>> pickLines = toPickLines(bom.lines());

        // 本批生产数量:默认 = Q − Σ(未作废批次),允许超产(只提示)
        double usedQty = docs.sumBatchProdQty(lineWoNo, lineNo, plSl);
        double defaultQb = round4(Math.max(0, round4(plSl - usedQty)));
        double qb = str(prodQtyArg).isEmpty() ? defaultQb : round4(num(prodQtyArg));

        // 已领(只算组装;§12-16「同码物料隔离」—— 结构上必须按类型分开,不能把混料量混进来)
        Map<String, Double> picked = pickedQtyByCode(lineWoNo, lineNo, KIND_ASSEMBLY);
        // 已请领 = Σ 未作废批次的 wo_pick_line.需求数量(2026-12-11 三期:请领即扣总需求)
        Map<String, Double> requested = requestedQtyByCode(lineWoNo, lineNo);

        List<Map<String, Object>> rows = new ArrayList<>();
        double needSum = 0, qtySum = 0, pickedSum = 0, unpaidTotal = 0, askedSum = 0, remainSum = 0;
        int idx = 0;
        for (Map<String, Object> b : pickLines) {
            String code = str(b.get("物料编号"));
            idx++;
            boolean semi = isSemiFinished(code);
            double unit = num(b.get("用量"));
            double totalNeed = round4(unit * plSl);        // 总需求 D(展示)
            double batchNeed = round4(unit * qb);          // 本批计划对应的参考用量
            double got = round4(picked.getOrDefault(code, 0d));     // 已领 = 已提交待审核 + 已审核过账
            // 🔴 2026-12-11 三期(用户口径「各行的需求数量要能改,并**扣减当前原先的总需求数量**;
            //   没达到总需求就要能一直扣减」):
            //   已请领 = Σ(该工单行**未作废**批次的 `wo_pick_line.需求数量`)——
            //   请领一开单就占住总需求额度(不必等实发),否则第 2 批还能把同一份总需求再请一遍。
            //   已扣减取 max(已请领, 已领):实发可能大于请领(现场超领),两边都不能重复算。
            double asked = round4(requested.getOrDefault(code, 0d));
            double deducted = semi ? 0 : round4(Math.max(asked, got));
            double remain = semi ? 0 : round4(totalNeed - deducted);   // 剩余可请领(可为负=超总需求)
            // 本批「需求数量」的**建议值**:
            //   · 本批计划数量 > 0 ⇒ min(本批计划对应的参考用量, 剩余) —— 计划做少量就按参考,
            //     剩余不多就按剩余(免得一点就超);
            //   · 本批计划数量 = 0(上一批已把排产量排满,或现场没填)⇒ 直接按**剩余**:
            //     用户口径「没达到总需求数量就要能一直扣减」—— 不能因为计划数量是 0 就扣不动了。
            //   两种情况现场都能再手工改(超剩余只提示,不拦)。
            double suggest = semi ? 0
                    : (batchNeed > 0
                        ? round4(Math.max(0, Math.min(batchNeed, remain)))
                        : round4(Math.max(0, remain)));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("行序", idx);
            m.put("物料编码", code);
            m.put("物料名称", str(b.get("物料名")));
            m.put("规格型号", str(b.get("物料规格")));
            m.put("计量单位", str(b.get("计量单位")));
            m.put("单件用量", unit);
            // 损耗量不参与计算(方案 §2.3 用户口径「不管有没有损耗量,他现在能不能超额领取,能就不管」)
            m.put("损耗量", 0);
            // 需求:半成品**只显示不领料**(方案 §2.2 / §5 线框里那一行是「—」)⇒ 全部给 0,
            //   页面才不会出现"半成品也要领 100 支"的错觉。
            m.put("需求数量", semi ? 0 : batchNeed);        // 本批计划对应的参考用量(改计划数量时前端本地重算)
            m.put("总需求数量", semi ? 0 : totalNeed);       // 总需求 D = 用量 × 排产数量
            m.put("已请领数量", asked);                      // Σ 未作废批次的请领
            m.put("已领数量", got);                          // Σ 已提交待审核 + 已审核过账
            m.put("已扣减数量", deducted);                   // max(已请领, 已领)
            m.put("剩余数量", remain);                       // 总需求 − 已扣减(可为负)
            m.put("建议数量", suggest);                      // 行上输入框的默认值
            m.put("可领数量", remain);                       // 兼容旧键(= 剩余;前端超需求判断用它)
            m.put("是否半成品", semi);
            rows.add(m);
            if (semi) continue;
            needSum += batchNeed;
            pickedSum += got;
            unpaidTotal += totalNeed;
            askedSum += asked;
            remainSum += remain;
        }

        // 批次卡片(组装各批;方案 §4.1「同类型一行变多行必须标第 N 批」)
        List<Map<String, Object>> batches = new ArrayList<>();
        for (WoPickDocService.PickDoc d : docs.listActive(lineWoNo, lineNo)) {
            if (!KIND_ASSEMBLY.equals(str(d.pickKind()))) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", d.id());
            m.put("批次号", d.batchNo());
            m.put("状态", d.state());
            m.put("领料单号", d.outNo());
            m.put("生产数量", d.prodQty());          // null = 历史批次未记录(页面标「历史批次」)
            m.put("历史批次", d.prodQty() == null);
            m.put("完成方式", d.finishMode());
            m.put("物料项数", d.itemCount());
            m.put("已领项数", d.doneCount());
            batches.add(m);
        }

        // BOM 中途变更提示(方案 §3.5):本批读到的 BOM 与**该工单行首批**不同 ⇒ 让现场确认,
        //   不静默沿用旧快照、也不静默换料。
        WoPickDocService.PickDoc firstBatch = docs.firstAssemblyBatch(lineWoNo, lineNo);
        Map<String, Object> bomChanged = null;
        String curVer = str(bom.version());
        String curNo = "临时工单".equals(bom.source()) ? "" : bom.docNo();
        if (firstBatch != null && !str(firstBatch.bomNo()).isEmpty() && !curNo.isEmpty()
                && !curNo.equals(str(firstBatch.bomNo()))) {
            bomChanged = new LinkedHashMap<>();
            bomChanged.put("首批单据编号", firstBatch.bomNo());
            bomChanged.put("首批版本号", firstBatch.bomVer());
            bomChanged.put("当前单据编号", curNo);
            bomChanged.put("当前版本号", curVer);
            bomChanged.put("提示", "BOM 已变更(首批 " + firstBatch.bomNo()
                    + (str(firstBatch.bomVer()).isEmpty() ? "" : " v" + firstBatch.bomVer())
                    + " → 当前 " + curNo + (curVer.isEmpty() ? "" : " v" + curVer) + "),请确认是否按新清单生成");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工单", wo);
        Map<String, Object> bomView = new LinkedHashMap<>();
        bomView.put("来源", str(bom.source()));
        bomView.put("单据编号", curNo);
        bomView.put("版本号", curVer);
        out.put("BOM", bomView);
        out.put("行", rows);
        out.put("生产数量", qb);                 // 本批**计划**数量(前端可改;字段名沿用旧键)
        out.put("默认生产数量", defaultQb);
        out.put("总计划生产数量", plSl);
        out.put("已排定生产数量", round4(usedQty));  // Σ(未作废批次)
        out.put("超计划", round4(usedQty + qb) > plSl + 0.0001);
        out.put("总需求合计", round4(unpaidTotal));
        out.put("本批需求合计", round4(needSum));      // 本批计划对应的参考用量合计
        out.put("已请领合计", round4(askedSum));       // Σ 未作废批次的请领(= 已扣减掉的总需求)
        out.put("已领合计", round4(pickedSum));
        out.put("剩余总需求", round4(remainSum));      // Σ(总需求 − max(已请领, 已领)),可为负
        out.put("批次", batches);
        out.put("下一批次号", docs.nextBatchNo(lineWoNo, lineNo, KIND_ASSEMBLY));
        out.put("BOM已变更", bomChanged);
        return out;
    }

    /**
     * 组装**分批生单**(2026-12-11,方案 §3.2)。
     *
     * <p>用户口径②「生成领料单的时候能够看到这个,然后可以修改当前本批次的内容」+
     * ⑤「分批……相当于增加了一个领料台账」⇒ 每批一张台账(批次号 1/2/3),
     * 服务端按传入行写 {@code wo_pick_line}(需求数量 = 本批需求快照,实领数量 = 本次数量),
     * **没传的行不写**(= 本批不发,不是删需求;下次再扫那一行还在)。
     *
     * <p>仍保留"生单 → 确认仓库/批次 → 提交"两段(方案 §3.2 明说不要省):仓库账是
     * `(物料,仓库,批号)` 三级,生单时没有批次依据,硬猜会把账做错 ⇒ 批次仍靠
     * {@code scanMaterial} 的先进先出 + 批次勾选。本条路径下「本次数量」是**现场在用料表上填的**,
     * 落库即"本次要发多少",提交时按它建材料出库单。
     *
     * @param body {woNo, line, 生产数量?, 行:[{物料编码, 数量, 行序?}], 打印?}
     * @return {id, 批次号, 领料单号, 工单, 本批明细, 已领合计, 剩余需求, 打印}
     */
    @PostMapping("/generateBatch")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public ApiResult<Map<String, Object>> generateBatch(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "生成领料/退料单", "create");
        requireLedger();

        String woNo = str(body.get("woNo"));
        int wantLine = toInt(body.get("line"));
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");
        boolean wantPrint = !Boolean.FALSE.equals(body.get("打印"));

        // 现场勾选/改过的行:{物料编码 → {数量, 行序}}
        Map<String, Map<String, Object>> chosen = new LinkedHashMap<>();
        if (body.get("行") instanceof List<?> list) {
            for (Object o : list) {
                if (!(o instanceof Map<?, ?> m)) continue;
                String code = str(m.get("物料编码"));
                if (code.isEmpty()) continue;
                double q = round4(num(m.get("数量")));
                if (q <= 0) continue;      // 数量 0 = 本批不发(方案 §3.1「100 清零 = 本批不发」)
                Map<String, Object> c = new LinkedHashMap<>();
                c.put("数量", q);
                c.put("行序", toInt(m.get("行序")));
                chosen.put(code, c);
            }
        }
        if (chosen.isEmpty()) {
            throw new IllegalArgumentException("请至少勾选一行物料并填写本次数量(全部为 0 = 本批不发,无需生单)");
        }

        Map<String, Object> wo = resolveWoLine(woNo, wantLine);
        String lineWoNo = str(wo.get("工单号"));
        int line = toInt(wo.get("工单行号"));
        double plSl = num(wo.get("排产数量"));
        if (plSl <= 0) {
            throw new IllegalStateException("工单 " + lineWoNo + " 第 " + line + " 行未排产(排产数量为 0),不能开领料单");
        }
        if ("Y".equalsIgnoreCase(str(wo.get("完工状态")))) {
            throw new IllegalStateException("工单 " + lineWoNo + " 第 " + line + " 行已结案,不能再开领料单");
        }

        // 本批生产数量:默认 = pl_sl − Σ(未作废批次);Qb ≤ 0 不允许(方案 §3.5)
        double qb;
        if (str(body.get("生产数量")).isEmpty()) {
            qb = round4(Math.max(0, round4(plSl - docs.sumBatchProdQty(lineWoNo, line, plSl))));
        } else {
            qb = round4(num(body.get("生产数量")));
        }
        if (qb <= 0) {
            throw new IllegalStateException("本批生产数量必须大于 0"
                    + "(默认 =" + fmtQty(plSl) + " − 已排定 " + fmtQty(docs.sumBatchProdQty(lineWoNo, line, plSl))
                    + ";如果这一行已经排满,请手工填写本批件数,或先作废旧批次把剩余量放出来)");
        }

        // BOM(与 pickSheet 同源)
        WorkOrderBomService.Bom bom = bomService.ofRow(wo.get("行id"), str(wo.get("物料编码")));
        if (bom.isEmpty()) {
            throw new IllegalStateException("该工单行没有任何可用物料清单,无法生成领料单:工单 " + lineWoNo
                    + " 第 " + line + " 行;请先维护《组装物料清单》或用「临时工单」录入所需物料");
        }
        List<Map<String, Object>> pickLines = toPickLines(bom.lines());
        List<Map<String, Object>> use = new ArrayList<>();
        List<String> noUnit = new ArrayList<>();
        List<String> unknown = new ArrayList<>(chosen.keySet());
        for (Map<String, Object> b : pickLines) {
            String code = str(b.get("物料编号"));
            Map<String, Object> c = chosen.get(code);
            if (c == null) continue;
            unknown.remove(code);
            if (isSemiFinished(code)) {
                throw new IllegalStateException("物料 " + code + " 是半成品(编码含 **TB),本厂不入库、不需要领料:"
                        + "这一行只作展示,请在用料表上取消勾选");
            }
            if (str(b.get("计量单位")).isEmpty()) noUnit.add(code);
            Map<String, Object> row = new LinkedHashMap<>(b);
            // 🔴 2026-12-11 二期(用户口径「生成组装领料单是需要能够填写当前提交的领料单的**需求数量**
            //   而不是领取数量」):用料表上填的那个数 = **本批请领数量** ⇒ 落 `wo_pick_line.需求数量`
            //   (纸面「请领数量」就是它)。**实发(实领数量)一律从 0 起**,由现场在单据页
            //   扫物料码 + 勾批次后再填 —— 库存账是 (物料,仓库,批号) 三级,生单时没有批次依据。
            //   ⇒ 这里**不**传 `本次数量` 键,createPickDoc 会给 实领 = 0。
            row.put("需求数量", round4(num(c.get("数量"))));
            row.put("需求说明", "本批请领");
            use.add(row);
        }
        if (!unknown.isEmpty()) {
            throw new IllegalStateException("下列物料不在这张工单行的 BOM 里,不能在生产领料里发:"
                    + String.join("、", unknown) + "(非 BOM 物料请走「其他领料」)");
        }
        if (use.isEmpty()) throw new IllegalStateException("勾选的行在这张 BOM 里一个都没对上,请刷新用料表后重试");
        if (!noUnit.isEmpty()) {
            throw new IllegalStateException("下列物料在存货档案里没有计量单位,无法生成领料单:"
                    + String.join("、", noUnit) + ";请先到 基础资料 → 存货档案 补上单位");
        }

        String user = currentUserName();
        String bomLabel = "临时工单".equals(bom.source()) ? "临时工单用料" : "组装工艺清单 " + bom.docNo();
        String bomNo = "临时工单".equals(bom.source()) ? "" : bom.docNo();
        String bomVer = str(bom.version());

        // 批次号取 MAX+1 与建台账必须**同一事务 + 工单行锁**(方案 §13.1 ⇒ 见 lockWorkOrderLine)
        lockWorkOrderLine(lineWoNo, line);
        int batchNo = docs.nextBatchNo(lineWoNo, line, KIND_ASSEMBLY);
        Map<String, Object> made = createPickDoc(wo, str(wo.get("物料编码")), str(wo.get("产品名称")),
                "生产领料·" + bomLabel, bomNo, bomVer, use, KIND_ASSEMBLY, qb,
                new PickOpts(batchNo, qb), wantPrint, user);

        // 回执:本批明细 + 已领合计 + 剩余需求(方案 §3.2 的返回形状)
        Map<String, Double> picked = pickedQtyByCode(lineWoNo, line, KIND_ASSEMBLY);
        List<Map<String, Object>> detail = new ArrayList<>();
        double pickedSum = 0, needTotal = 0;
        for (Map<String, Object> b : pickLines) {
            String code = str(b.get("物料编号"));
            if (isSemiFinished(code)) continue;
            double totalNeed = round4(num(b.get("用量")) * plSl);
            needTotal += totalNeed;
            pickedSum += picked.getOrDefault(code, 0d);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("物料编码", code);
            m.put("物料名称", str(b.get("物料名")));
            m.put("计量单位", str(b.get("计量单位")));
            m.put("总需求数量", totalNeed);
            m.put("已领数量", round4(picked.getOrDefault(code, 0d)));
            Map<String, Object> c = chosen.get(code);
            // 本批请领数量(现场在用料表上填的那个数)—— 它就是这张单的「请领数量」
            m.put("请领数量", c == null ? 0d : c.get("数量"));
            m.put("本批发放", c != null);
            detail.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>(made);
        out.put("本批明细", detail);
        out.put("已领合计", round4(pickedSum));
        out.put("剩余需求", round4(needTotal - pickedSum));
        out.put("生产数量", qb);
        return ApiResult.ok(out);
    }

    /**
     * 混料**结单**(2026-12-11,方案 §3.3 第 4 条):把台账置已完成,用于"就是只领这些、不再领了"。
     *
     * <p>幂等:已完成的直接返回;真正完成时记 {@code 完成方式='结单'} —— 出库单弃审时
     * **不会**自动重开(要靠「撤销结单」,现场明确表示领完了)。
     *
     * <p>为什么需要它:混料一张单可以反复领,如果"领不完"又没有出口,这张单会长期停在
     * 「未完成」,列表里越堆越多(方案 §4.1 说现在未完成已经 26 张)。
     */
    @PostMapping("/close")
    public ApiResult<Map<String, Object>> close(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "提交转生产领料单", "submit");
        requireLedger();
        long id = toLong(body.get("id"));
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("领料单号", d.outNo());
        if (WoPickDocService.STATE_DONE.equals(str(d.state()))) {
            out.put("已结单", true);
            out.put("状态", d.state());
            out.put("完成方式", d.finishMode());
            out.put("说明", "这张单已经是「" + d.state() + "」,无需再结单");
            return ApiResult.ok(out);
        }
        docs.markDone(id, WoPickDocService.FINISH_CLOSE, currentUserName());
        log.info("[混料结单] 台账 {} 手工结单(完成方式=结单,弃审出库单不会自动重开)", id);
        out.put("已结单", true);
        out.put("状态", WoPickDocService.STATE_DONE);
        out.put("完成方式", WoPickDocService.FINISH_CLOSE);
        out.put("说明", "已结单:这张领料单不再继续领料(要重新领请先在「生产领料单」里处理对应出库单)");
        return ApiResult.ok(out);
    }

    /**
     * 对**工单行**加锁(方案 §13.1):并发生单时把「取批次号 MAX+1 → 建台账」串行化。
     *
     * <p>为什么要锁在 {@code plang} 那一行而不是台账:台账行在"还没有这一批"时**不存在**,
     * 锁不住;而工单行一定存在,且正是并发的公共键。
     *
     * <p>⚠ 锁的生效依赖**事务**:本方法在 {@code generateBatch} 里被直接调用而没有外层事务时,
     * UPDLOCK 会随语句结束释放。真正的兜底是唯一索引 {@code UX_wo_pick_doc_wo}
     * (撞键后回落到"未完成的那批"),见 {@link #createPickDoc} 的 catch。
     */
    private void lockWorkOrderLine(String woNo, int line) {
        try {
            jdbc.queryForList("SELECT id FROM dbo.plang WITH (UPDLOCK, ROWLOCK) WHERE pl_no = ? AND pl_xc = ?",
                    woNo, line);
        } catch (RuntimeException e) {
            log.warn("[分批生单] 工单行加锁失败(继续,靠唯一索引兜底):{}/{} {}", woNo, line, e.getMessage());
        }
    }

    /**
     * 按**领料类型**汇总该工单行的「已领」(方案 §2.4.1,唯一口径)。
     *
     * <pre>
     *   已领 = 已提交待审核(草稿材料出库单) + 已审核过账(shr 非空)
     *        —— 两者都是"活着的出库单",一份 SQL 就能同时算上
     *   未提交的 wo_pick_line.实领数量 **不计入**(它只在本页「本次」列显示)
     * </pre>
     *
     * <p>🔴 必须**按类型分开**(方案 §12-16「同码物料隔离」):组装表只算组装批次的量,
     * 混料进度只算混料。虽然实测当前两个清单没有同编码(`INTERSECT` = 0),但结构上不保证,
     * 一旦 BOM 改出同码就会串账。
     *
     * <p>领料类型的判定顺序:`bd_material_out.领料类型` → 轮次表 → 台账
     * (老单没写这一列时靠后两者兜底,`COALESCE` 依次取)。
     *
     * @param kind 空 = 不按类型过滤(退料按工单行跨类型汇总时用)
     * @return 物料编码 → 已领数量
     */
    private Map<String, Double> pickedQtyByCode(String woNo, int line, String kind) {
        Map<String, Double> out = new LinkedHashMap<>();
        String wo = str(woNo);
        if (wo.isEmpty()) return out;
        boolean hasRound = rounds.tableReady();
        String k = kind == null ? "" : kind.trim();
        String sql = "SELECT ISNULL(l.材料编码,N'') AS 编码, SUM(ISNULL(l.数量,0)) AS qty"
                + " FROM dbo.bl_material_out l"
                + " JOIN dbo.bd_material_out h ON h.单据编号 = l.单据编号"
                + (hasRound
                    ? " LEFT JOIN dbo.wo_pick_round r ON r.领料单号 = h.单据编号 AND ISNULL(r.asp_cancel,'N') <> 'Y'"
                      + " LEFT JOIN dbo.wo_pick_doc dr ON dr.id = r.台账id"
                    : "")
                + " LEFT JOIN dbo.wo_pick_doc dl ON dl.领料单号 = h.单据编号 AND ISNULL(dl.asp_cancel,'N') <> 'Y'"
                + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = N'MATERIAL_OUT' AND s.doc_no = h.单据编号"
                + " WHERE h.加工单号 = ? AND h.工单行号 = ?"
                + "   AND ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                + "   AND ISNULL(s.canceled,'N') <> 'Y'";
        List<Object> args = new ArrayList<>();
        args.add(wo);
        args.add(line);
        if (!k.isEmpty()) {
            // COALESCE 顺序:单据头上的类型 → 轮次所属台账 → 单号所属台账 → 默认组装
            sql += " AND COALESCE(NULLIF(ISNULL(h.领料类型,N''),N''),"
                    + (hasRound ? " dr.领料类型," : "")
                    + " dl.领料类型, N'" + KIND_ASSEMBLY + "') = ?";
            args.add(k);
        }
        sql += " GROUP BY ISNULL(l.材料编码,N'')";
        try {
            for (Map<String, Object> r : jdbc.queryForList(sql, args.toArray())) {
                out.put(str(r.get("编码")), round4(num(r.get("qty"))));
            }
        } catch (RuntimeException e) {
            // 出库表不可用(极端)时退化为"没有已领":宁可显示可领多一点,也不要让用料表打不开
            log.warn("[用料表] 汇总已领失败,按 0 计:{}/{} {} {}", wo, line, k, e.getMessage());
        }
        return out;
    }

    /**
     * 按物料汇总该工单行的**已请领数量**(2026-12-11 三期)。
     *
     * <p>用户口径:「各行的需求数量…**扣减当前原先的总需求数量**。没达到总需求数量就要能一直扣减。」
     * ⇒ 请领(用料表上填的需求数量)**一开单就占住总需求额度**,不必等实发:
     * <pre>
     *   已请领 = Σ(状态 &lt;&gt; '已作废' 的批次 里 wo_pick_line.需求数量)
     *   剩余   = 总需求 D − max(已请领, 已领)     // 见 pickSheetOf
     * </pre>
     *
     * <p>为什么必须算"未作废批次"而不是"已提交的单":批次已开但还没提交(现场先开一批、明天再领)
     * 时若不计入,第 2 批还能把同一份总需求再请一遍 —— 那正是用户说的"一直扣减"要防的重复。
     * 作废的批次不计入(额度自动回补),与方案 §3.5 的 Σ 生产数量同一口径。
     *
     * @return 物料编码 → 已请领数量
     */
    private Map<String, Double> requestedQtyByCode(String woNo, int line) {
        Map<String, Double> out = new LinkedHashMap<>();
        String wo = str(woNo);
        if (wo.isEmpty()) return out;
        try {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT ISNULL(x.物料编码,N'') AS 编码, SUM(ISNULL(x.需求数量,0)) AS qty"
                            + " FROM dbo.wo_pick_line x"
                            + " JOIN dbo.wo_pick_doc d ON d.id = x.单头id"
                            + " WHERE d.工单号 = ? AND d.工单行号 = ?"
                            + "   AND ISNULL(d.领料类型,N'" + KIND_ASSEMBLY + "') = ?"
                            + "   AND d.状态 <> ? AND ISNULL(x.asp_cancel,'N') <> 'Y'"
                            + " GROUP BY ISNULL(x.物料编码,N'')",
                    wo, line, KIND_ASSEMBLY, WoPickDocService.STATE_VOID)) {
                out.put(str(r.get("编码")), round4(num(r.get("qty"))));
            }
        } catch (RuntimeException e) {
            // 台账不可用时退化为 0(宁可显示可请领多一点,也不要让用料表打不开)
            log.warn("[用料表] 汇总已请领失败,按 0 计:{}/{} {}", wo, line, e.getMessage());
        }
        return out;
    }

    /**
     * 单号前缀(取面板配置 {@code yj_panel.prefix},查不到用兜底值)。
     *
     * <p>为什么查面板而不写死:前缀是 `yj_panel.prefix` 的配置项,改配置时单号要跟着变;
     * 写死 "LL" 会在客户改前缀后产生两套号。查不到就退回兜底(与默认配置一致)。
     *
     * <p>2026-11-24:退料单也要**先生成单号**(用户口径「生产退料要补单号」),
     * 于是把原来只服务领料的 pickNoPrefix 泛化成按面板取前缀。
     */
    private String panelPrefix(String panelCode, String fallback) {
        try {
            List<String> p = jdbc.queryForList(
                    "SELECT ISNULL(prefix,N'') FROM dbo.yj_panel WHERE panel_code = ?",
                    String.class, panelCode);
            if (!p.isEmpty() && !p.get(0).isBlank()) return p.get(0).trim();
        } catch (RuntimeException ignore) {
            // 查不到不影响主流程
        }
        return fallback;
    }

    /** 领料单号前缀(取 MATERIAL_OUT 面板配置,如 LL) */
    private String pickNoPrefix() {
        return panelPrefix(PANEL_OUT, "LL");
    }

    /**
     * 当前登录账号**在组织架构里所属的部门** → 领料/退料部门的默认值
     * (2026-11-24 用户口径「扫码填表关联领料部门,领料部门根据账号所属部门来填入」;
     *  2026-11-30 追加「默认必须=登录人在**组织结构**中所属的部门,之后才是下拉可改」)。
     *
     * <p>🔴 2026-11-30 修表:组织架构维护的是 **{@code yj_dept}**(系统功能 → 组织架构,
     * `yj_dept(id,parent_id,dept_name,sort)`),账号绑定在 {@code yj_user.dept_id};
     * 而 {@code bs_dept} 是**金蝶部门档案**(BM000xx,基础资料),两者 id 语义完全不同。
     * 之前这里 JOIN 的是 {@code bs_dept},于是 jxg(dept_id=16=仓管部)等账号一律解析不到部门
     * ⇒ 纸面「领料部门」空白。现在以 `yj_dept` 为准。
     *
     * <p>金蝶侧要的是**部门编码**(BM000xx),而组织架构没有编码列 ⇒ 这里按**部门名称**
     * 到 {@code bs_dept} 做**尽力而为**的匹配(同名才认),匹配不到就只有名称、编码留空 ——
     * 纸面/单据显示照常(印名称),转ERP 的编码等基础资料补齐后自动就有。
     *
     * <p>账号没配部门 ⇒ 三项全空,不猜、不拦(部门不是必填,现场可在手机单据页下拉补选)。
     */
    private Dept deptOf(String user) {
        if (user == null || user.isBlank()) return Dept.EMPTY;
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 d.id AS id, ISNULL(d.dept_name,N'') AS 名称"
                            + " FROM dbo.yj_user u JOIN dbo.yj_dept d ON d.id = u.dept_id"
                            + " WHERE u.username = ? AND ISNULL(u.asp_cancel,'N') <> 'Y'", user);
            if (rows.isEmpty()) return Dept.EMPTY;
            Map<String, Object> r = rows.get(0);
            String name = str(r.get("名称"));
            if (name.isEmpty()) return Dept.EMPTY;
            return new Dept(bsDeptCodeOfName(name), toLong(r.get("id")), name);
        } catch (RuntimeException e) {
            log.debug("取账号所属部门失败(部门不是必填,按空处理):{}", e.getMessage());
            return Dept.EMPTY;
        }
    }

    /**
     * 组织架构部门名称 → 金蝶部门档案编码({@code bs_dept.部门编码})。
     *
     * <p>只认**同名**(去空格后相等);组织架构与金蝶两套部门口径并不一一对应
     * (如「仓管部」在金蝶侧是「仓库/仓储部」),这时返回空串 —— 不硬套一个别的部门。
     */
    private String bsDeptCodeOfName(String deptName) {
        String n = deptName == null ? "" : deptName.trim();
        if (n.isEmpty()) return "";
        try {
            List<String> codes = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(部门编码,N'') FROM dbo.bs_dept"
                            + " WHERE LTRIM(RTRIM(ISNULL(部门名称,N''))) = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY CASE WHEN ISNULL(停用,0) = 1 THEN 1 ELSE 0 END, id",
                    String.class, n);
            return codes.isEmpty() ? "" : codes.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    /** 账号所属部门(金蝶编码可空 / yj_dept id / 名称);没有部门的账号三项为空 */
    private record Dept(String code, long id, String name) {
        static final Dept EMPTY = new Dept("", 0L, "");
        boolean present() { return (name != null && !name.isBlank()) || (code != null && !code.isBlank()); }
    }

    /**
     * 把生单算出来的用料写进**领料明细**(wo_pick_line)。
     *
     * <p>每行:需求数量 = BOM单件用量 × 工单数量(用于扫码预填);
     * 实领数量 = 0(等现场扫码)。提交时据此生成生产领料单。
     *
     * @param docId     wo_pick_doc.id
     * @param outItems  生单时组装好的行(键与 bl_material_out 同口径)
     * @param woQty     工单排产数量
     * @param user      操作人
     */
    private void insertPickLines(long docId, List<Map<String, Object>> outItems, double woQty, String user) {
        for (Map<String, Object> it : outItems) {
            // 需求数量优先用生单时算好的(存在 "需求数量" 键),否则按备注解析兜底
            double need = it.get("需求数量") != null
                    ? num(it.get("需求数量"))
                    : bomUsageOf(str(it.get("明细备注")));
            // 实领数量:2026-12-11 分批生单时现场在**用料表上就填了本次数量**(item 的「数量」),
            //   它落库就是"本批要发的量";老的整单生单流程不带这个数(恒 0,等现场扫码)。
            double qty = it.get("数量") != null ? num(it.get("数量")) : 0d;
            jdbc.update("INSERT INTO dbo.wo_pick_line"
                            + " (单头id, 行号, 物料编码, 物料名称, 规格型号, 计量单位,"
                            + "  需求数量, 实领数量, 仓库, 仓库编码, 批号, 明细备注,"
                            + "  asp_user1, asp_time1, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                    docId, str(it.get("行号")), str(it.get("材料编码")), str(it.get("材料名称")),
                    str(it.get("规格型号")), str(it.get("计量单位")),
                    need, qty, str(it.get("仓库")), str(it.get("仓库编码")), "",
                    str(it.get("明细备注")), user);
        }
    }

    // ══════════════════════════ ② 列表(未完成 / 已完成) ══════════════════════════

    /**
     * 生产领料列表。
     *
     * <p>用户口径:「这个界面上面是查询框和查询按钮。下面是列着每个单据的表头数据……
     * 并且将已完成的单据,在生产领料的界面放到下面的已完成区(并且已完成和未完成都可以展开和收缩)」。
     * ⇒ 一次返回两组(open / done),前端各自可折叠;keyword 同时按工单号/单号/产品名过滤。
     *
     * @param keyword 查询框内容(空 = 全部)
     * @param kind    领料类型筛选(空 = 全部;`组装` / `混料`)——
     *                2026-12-11(方案 §4.1)「另建议加一个类型筛选」:混料没结单前会长期停在
     *                「未完成」,和组装的分批单混在一起会越堆越多。只加筛选、不拆页。
     */
    @GetMapping("/list")
    public ApiResult<Map<String, Object>> list(@RequestParam(required = false) String keyword,
                                               @RequestParam(required = false) String kind) {
        perm.requirePanelView(PANEL_SELF);
        List<Map<String, Object>> open = docs.list(WoPickDocService.STATE_OPEN, keyword, LIST_LIMIT, kind);
        List<Map<String, Object>> done = docs.list(WoPickDocService.STATE_DONE, keyword, LIST_LIMIT, kind);
        enrichMixProgress(open);
        enrichMixProgress(done);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("open", open);
        out.put("done", done);
        out.put("openTotal", docs.countByState(WoPickDocService.STATE_OPEN));
        out.put("doneTotal", docs.countByState(WoPickDocService.STATE_DONE));
        out.put("领料类型", kind == null ? "" : kind.trim());
        return ApiResult.ok(out);
    }

    /**
     * 给**混料**卡片补「已领 / 需求(数量)」(2026-12-11,方案 §4.1 第 2 条)。
     *
     * <p>为什么必须补:混料一张单可以一项一项地领,`已领项数 4/4` 可能是"每项只领了 1 kg"
     * (实测 `LL-2026-12-0003`:需求 583/374/418/120 kg,现场各领 1 kg ⇒ 项数满、量几乎为 0)。
     * 项数在这种单据上完全失真,列表必须按**数量**给进度。
     *
     * <p>组装不动:每批各行是一次性领完的,项数就是它最合适的进度。
     *
     * @param rows {@link WoPickDocService#list} 的结果(就地补键)
     */
    private void enrichMixProgress(List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) return;
        for (Map<String, Object> r : rows) {
            if (!KIND_MIX.equals(str(r.get("领料类型")))) continue;
            String woNo = str(r.get("工单号"));
            int line = toInt(r.get("工单行号"));
            if (woNo.isEmpty()) continue;
            // 需求合计 = Σ 该单各物料的「需求数量」快照(同一物料多行只算一次,避免不同批号重复)
            double needTotal = 0;
            Map<String, Boolean> seen = new LinkedHashMap<>();
            for (Map<String, Object> it : linesOf(str(r.get("领料单号")), "pick")) {
                if (isSemiLine(it)) continue;
                String code = str(it.get("编码"));
                if (seen.containsKey(code)) continue;
                seen.put(code, true);
                needTotal += num(it.get("BOM用量"));
            }
            double pickedSum = 0;
            for (double v : pickedQtyByCode(woNo, line, KIND_MIX).values()) pickedSum += v;
            r.put("需求数量合计", round4(needTotal));
            r.put("已领数量合计", round4(pickedSum));
            r.put("可领数量合计", round4(Math.max(0, needTotal - pickedSum)));
            r.put("超领", round4(pickedSum - needTotal) > 0.0001);
        }
    }

    /**
     * 中间那个扫码框:扫工单号 → **直接定位到对应的领料单据**。
     *
     * <p>用户口径:「中间还可以扫描工单号(直接查看对应的领料单据)」。
     * 与生成接口的区别:这里**不生成**任何东西,只找已开的单把它打开。
     * 找不到时返回 {@code found:false} 而不是报错 —— 现场扫错了码不该弹红框,
     * 前端会提示"该工单行还没开过领料单,可以点『生成』"。
     *
     * <p>🔴 2026-11-18(用户报障「生产领料扫混料和扫组装的二维码,都是跳到组装的单据界面」):
     * 领料单纸面二维码第 4 段带了领料标记(`A`=组装 / `M`=混料),这里新增可选参数 {@code kind}
     * —— 传了就**只在那一种单里定位**,扫混料标签就打开混料单、扫组装标签就打开组装单;
     * 不传时行为与以前一致(命中整组,前端按第一张=组装打开)。
     *
     * @param woNo 工单号(或领料单号 LL-…)
     * @param line 工单行号(可空)
     * @param kind 领料标记:组装/混料 或 A/M(可空 = 不按类型过滤);认不出的值按"不过滤"处理
     */
    @GetMapping("/locate")
    public ApiResult<Map<String, Object>> locate(@RequestParam String woNo,
                                                 @RequestParam(required = false) Integer line,
                                                 @RequestParam(required = false) String kind,
                                                 @RequestParam(required = false) String docNo) {
        perm.requirePanelView(PANEL_SELF);
        String no = str(woNo);
        String wantDocNo = str(docNo);
        // 2026-12-11:码的第 5 段(本轮单号)优先 —— 混料每轮一张单,扫出来要打开**那一轮**
        //   所在的那张台账(方案 §11.2「定位」:先查 wo_pick_round.领料单号 → 回台账 → 打开该轮明细;
        //   查不到再退回按工单定位)。
        if (!wantDocNo.isEmpty()) {
            Map<String, Object> hit = locateByDocNo(wantDocNo);
            if (hit != null) return ApiResult.ok(hit);
            if (no.isEmpty()) {
                Map<String, Object> miss = new LinkedHashMap<>();
                miss.put("found", false);
                miss.put("candidates", List.of());
                miss.put("hint", "no-doc");
                return ApiResult.ok(miss);
            }
        }
        if (no.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");
        String wantKind = pickKindOf(kind);

        Map<String, Object> out = new LinkedHashMap<>();

        // 🔴 2026-11-01 用户口径:「已经完成领料的单扫码扫不到,这个需要为查询已完成单据用的」。
        //
        // 两件事一起补:
        //   ① 输入/扫到的若是**领料单号**(LL-…),直接按它打开 —— 现场拿着那张单据来查最直接,
        //      而且已完成/未完成都能打开(found 判据只看"有没有这条台账",不看状态);
        //   ② 无法命中时**回一句更准确的 reason**,让前端能说清是"工单没开过单"还是"单据已作废",
        //      不再一律"扫不到"。
        // ⚠ 这里**不过滤状态**:已完成单据必须能扫到、能打开(退料也在已完成单上做)。
        if (looksLikeOutNo(no)) {
            Map<String, Object> hit = locateByDocNo(no);
            if (hit != null) return ApiResult.ok(hit);
            // 单据号在台账里完全没有(或已作废)—— 明确告诉前端
            long anyDoc = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 领料单号 = ?",
                    Long.class, no);
            out.put("found", false);
            out.put("candidates", List.of());
            out.put("hint", anyDoc > 0 ? "voided" : "no-doc");
            return ApiResult.ok(out);
        }

        // ── 按工单号(可带行号)定位
        //
        // 2026-11-18:一个工单行现在可能有**两张**单(组装 / 混料)⇒ 命中的整组一起返回,
        // 前端把两张都列出来让人选(用户口径「都能列出、都能点进去」)。
        // 2026-12-11:组装还可能有**多批** ⇒ 同一行可能 3 张以上,一律全列(类型 + 批次 + 单号);
        // 但**跨多行**时仍按老口径返回 candidates 让人指定行号 —— 那是另一个歧义维度。
        List<WoPickDocService.PickDoc> hits = new ArrayList<>();
        if (line != null && line > 0) {
            hits = docs.listActive(no, line);
        } else {
            List<Long> ids = jdbc.queryForList(
                    "SELECT id FROM dbo.wo_pick_doc WHERE 工单号 = ? AND 状态 <> ? ORDER BY 工单行号, id",
                    Long.class, no, WoPickDocService.STATE_VOID);
            for (Long id : ids) {
                WoPickDocService.PickDoc d = docs.byId(id);
                if (d != null) hits.add(d);
            }
        }
        if (hits.isEmpty()) {
            out.put("found", false);
            out.put("candidates", List.of());
            out.put("hint", "no-doc");
            return ApiResult.ok(out);
        }
        // 2026-11-18:带了领料标记(扫的是纸面二维码)⇒ 只留那一种单
        //   —— 扫混料标签就打开混料单,别再默认跳到组装那张。
        if (!wantKind.isEmpty()) {
            hits.removeIf(d -> !wantKind.equals(str(d.pickKind())));
            out.put("按类型", wantKind);
            if (hits.isEmpty()) {
                out.put("found", false);
                out.put("candidates", List.of());
                out.put("hint", "no-doc-kind");
                return ApiResult.ok(out);
            }
        }
        // 跨多行 ⇒ 让用户挑行(沿用旧口径)
        long distinctLines = hits.stream().map(WoPickDocService.PickDoc::woLine).distinct().count();
        if (distinctLines > 1) {
            out.put("found", false);
            out.put("candidates", docViews(hits, true));
            out.put("hint", "multi-line");
            return ApiResult.ok(out);
        }
        return ApiResult.ok(locateResult(hits, "工单号", wantDocNo));
    }

    /**
     * 按**任意一张单号**(台账的领料单号 / 混料某一轮的出库单号 / 生产领料单号)定位到台账。
     *
     * <p>2026-12-11(方案 §4.1 第 3 条):列表「查询单据」输**任意一轮**的领料单号都要找得到 ——
     * 以前只查 {@code wo_pick_doc.领料单号}(只有首轮),第 2 轮之后的号一个都搜不到。
     *
     * @return 定位结果(found=true);找不到返回 null(交给调用方给 hint)
     */
    private Map<String, Object> locateByDocNo(String docNo) {
        String no = str(docNo);
        if (no.isEmpty()) return null;
        // ① 先查**轮次表**(混料第 2 轮起的号只在这里)
        WoPickRoundService.Round r = rounds.byOutNo(no);
        if (r != null) {
            WoPickDocService.PickDoc d = docs.byId(r.docId());
            if (d != null && !WoPickDocService.STATE_VOID.equals(str(d.state()))) {
                Map<String, Object> out = locateResult(List.of(d), "轮次单号", no);
                out.put("轮次", r.seq());
                out.put("本轮单号", r.outNo());
                out.put("本轮数量", r.qty());
                out.put("本轮作废", r.canceled());
                return out;
            }
        }
        // ② 再查台账自己的领料单号(组装批次 / 混料首轮 / 老单)
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM dbo.wo_pick_doc WHERE 领料单号 = ? AND 状态 <> ? ORDER BY id DESC",
                Long.class, no, WoPickDocService.STATE_VOID);
        if (!ids.isEmpty()) {
            WoPickDocService.PickDoc hit = docs.byId(ids.get(0));
            return hit == null ? null : locateResult(List.of(hit), "领料单号", "");
        }
        return null;
    }

    /**
     * 定位结果:命中的那一组单(组装各批 + 混料)。
     *
     * <p>{@code id} 仍给第一张(组装在前)以兼容旧前端;新前端看 {@code 单据} 数组逐个打开
     * (2026-12-11:每张带 类型 / 批次 / 状态 / 已提交次数 —— 分批后同一个类型会有第 2、3 批,
     * 弹窗必须能选到具体那张,方案 §4.2)。
     */
    private Map<String, Object> locateResult(List<WoPickDocService.PickDoc> list, String by) {
        return locateResult(list, by, "");
    }

    private Map<String, Object> locateResult(List<WoPickDocService.PickDoc> list, String by, String roundNo) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("found", true);
        out.put("by", by);
        if (list == null || list.isEmpty()) {
            out.put("found", false);
            out.put("hint", "no-doc");
            return out;
        }
        out.put("id", list.get(0).id());
        out.put("单据", docViews(list, false));
        out.put("领料类型", list.get(0).pickKind());
        // 多个选项(组装各批 + 混料)—— 前端弹窗全列出来让人选
        if (list.size() > 1) out.put("hint", "multi-kind");
        if (!roundNo.isEmpty()) out.put("轮次单号", roundNo);
        return out;
    }

    /**
     * 台账数组的视图(定位/工单视角共用;2026-12-11 加 批次号 / 已提交次数)。
     *
     * @param withLineNo 是否带 工单行号(跨行 candidates 要它;同一行的多张不必重复)
     */
    private List<Map<String, Object>> docViews(List<WoPickDocService.PickDoc> list, boolean withLineNo) {
        List<Map<String, Object>> arr = new ArrayList<>();
        for (WoPickDocService.PickDoc d : list) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", d.id());
            m.put("领料单号", d.outNo());
            m.put("领料类型", d.pickKind());
            m.put("批次号", d.batchNo());
            m.put("工单号", d.woNo());
            m.put("工单行号", d.woLine());
            m.put("产品名称", d.productName());
            m.put("状态", d.state());
            m.put("完成方式", d.finishMode());
            m.put("物料项数", d.itemCount());
            m.put("已领项数", d.doneCount());
            m.put("已提交次数", rounds.activeCount(d.id()));
            if (withLineNo) m.put("行号", d.woLine());
            arr.add(m);
        }
        return arr;
    }

    /**
     * 这一串像不像**领料单号**(而不是工单号)。
     *
     * <p>判据取前缀字母段:`LL-2026-11-0008` → 前缀 `LL`;`GD-2026-11-0018` → `GD`。
     * 两者的**中段年月与尾号长得一模一样**,只能靠前缀区分,所以按"不是 GD 开头"判定,
     * 而不是写死 LL(MATERIAL_OUT 的号池前缀可由 `yj_panel.prefix` 配置,改了就认不出)。
     */
    private static boolean looksLikeOutNo(String s) {
        if (s == null) return false;
        String t = s.trim().toUpperCase();
        int dash = t.indexOf('-');
        if (dash <= 0) return false;
        String prefix = t.substring(0, dash);
        if (!prefix.matches("[A-Z]{1,4}")) return false;
        // 工单号前缀固定是 GD(plang.pl_no);其余「字母-年-月-流水」形态都按单据号试
        return !"GD".equals(prefix);
    }

    // ══════════════════════════ ③ 单据详情 ══════════════════════════

    /**
     * 单据详情:一对单据(领料 + 退料)的头与明细,以及每项物料的库存可用量。
     *
     * <p>用户口径:「点进去对应单据里面可以看到对应的领料单明细」。
     * 返回结构刻意把**领料/退料两组明细并列**(前端做成两个页签,退料默认数量 0)。
     *
     * @param id 台账主键(列表页点进来带的)
     */
    @GetMapping("/doc")
    public ApiResult<Map<String, Object>> doc(@RequestParam long id) {
        perm.requirePanelView(PANEL_SELF);
        requireLedger();
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("工单号", d.woNo());
        out.put("工单行号", d.woLine());
        out.put("产品编号", d.productCode());
        out.put("产品名称", d.productName());
        out.put("领料单号", d.outNo());
        out.put("退料单号", d.backNo());
        // 2026-11-18:组装领料 / 混料领料 —— 单据页标题与列表标签都按它显示
        out.put("领料类型", d.pickKind());
        out.put("状态", d.state());
        // 生产领料单是否已被仓管审批(2026-11-01:提交只建单不过账,审批才扣库存)。
        // 前端据此把「开始退料」换成「待仓管审批」,别让人点了才被服务端拒。
        out.put("出库已审批", isMaterialOutAudited(d.outNo()));
        out.put("物料项数", d.itemCount());
        out.put("已领项数", d.doneCount());
        out.put("打印次数", d.printCount());
        out.put("创建人", d.creator());
        out.put("创建时间", d.createAt() == null ? "" : d.createAt().toLocalDateTime().toString().replace('T', ' '));
        out.put("提交人", d.submitter());
        out.put("提交时间", d.submitAt() == null ? "" : d.submitAt().toLocalDateTime().toString().replace('T', ' '));
        out.put("打印", printPayload(d.woNo(), d.woLine(), d.productName(), "", d.id()));

        // ── 2026-12-11 分批 / 多轮(方案 §3.3.1、§4.1、§11.2)──────────────
        // 批次号 / 本批生产数量 / BOM 快照 / 完成方式:页面要能说清"这是第几批、按哪版 BOM 领的"
        out.put("批次号", d.batchNo());
        out.put("生产数量", d.prodQty());
        out.put("历史批次", d.prodQty() == null && KIND_ASSEMBLY.equals(str(d.pickKind())));
        out.put("BOM单据编号", d.bomNo());
        out.put("BOM版本号", d.bomVer());
        out.put("完成方式", d.finishMode());
        List<WoPickRoundService.Round> roundList = rounds.ofDoc(d.id());
        out.put("轮次", rounds.views(d.id()));
        out.put("已提交次数", (int) roundList.stream().filter(r -> !r.canceled()).count());
        // 领料明细(取数一次,下面进度与明细两处都用它)
        // ⚠ 2026-12-11:未完成的台账走 {@link #pickLinesOf}(按台账id),不再按单号 —— 出库单被作废后
        //   台账的预留号会被释放成空,按空号取数会得到 0 行,页面看起来"明细没了"。
        List<Map<String, Object>> pickLines = pickLinesOf(d);
        // 混料进度按**数量**给(方案 §4.1 第 2 条:项数 4/4 可能只领了 1/583 kg,项数完全失真)
        {
            Map<String, Double> got = pickedQtyByCode(d.woNo(), d.woLine(), str(d.pickKind()));
            double needTotal = 0;
            Map<String, Boolean> seen = new LinkedHashMap<>();
            for (Map<String, Object> it : pickLines) {
                if (isSemiLine(it)) continue;
                String code = str(it.get("编码"));
                if (seen.containsKey(code)) continue;   // 同一物料多行(不同仓库/批号)只算一次需求
                seen.put(code, true);
                needTotal += num(it.get("BOM用量"));
            }
            double pickedSum = 0;
            for (double v : got.values()) pickedSum += v;
            out.put("需求数量合计", round4(needTotal));
            out.put("已领数量合计", round4(pickedSum));
            out.put("可领数量合计", round4(Math.max(0, needTotal - pickedSum)));
            out.put("超领", round4(pickedSum - needTotal) > 0.0001);
        }

        // 工单行信息(抬头区显示产品/产线/排产数量)
        List<Map<String, Object>> woRows = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号,"
                        + " ISNULL(p.jldw,N'') AS 计量单位, ISNULL(p.scx,N'') AS 生产线,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.lot_no,N'') AS 批号"
                        + " FROM dbo.plang p WHERE p.pl_no = ? AND p.pl_xc = ? AND ISNULL(p.asp_cancel,'N') <> 'Y'",
                d.woNo(), d.woLine());
        out.put("工单", woRows.isEmpty() ? Map.of() : woRows.get(0));

        // 领料明细:每行补上**已退数量 / 可退数量**(2026-10-30 第三轮;2026-11-24 起按行核销)。
        // 已退数量唯一真源 = wo_pick_return。⚠ 2026-11-24 拆行后**同一物料可能有多行**
        // (不同 仓库/批号),已退量必须按 (物料,仓库,批号) 核 —— 只按物料算会把 A 批的退料
        // 抵到 B 批上,现场看到"这批没退过却显示已退完"。
        boolean draft = WoPickDocService.STATE_OPEN.equals(str(d.state()));
        for (Map<String, Object> it : pickLines) {
            String code = str(it.get("编码"));
            double ret = draft
                    ? returnedQtyOf(d.outNo(), code)
                    : returnedQtyOfLine(d.outNo(), code, str(it.get("仓库")), str(it.get("批号")));
            it.put("已退数量", ret);
            it.put("可退数量", round4(Math.max(0, num(it.get("数量")) - ret)));
            // 2026-12-11:混料多轮 —— 本行**累计已提交**(每轮提交后累加,出库单作废时回退)。
            // 页面用它显示"这一项已领多少 / 本次还能领多少"(实领数量是"本次",提交后清零)。
            it.put("已提交数量", submittedQtyOfLine(toLong(it.get("明细id"))));
        }
        out.put("领料明细", pickLines);
        // 领料部门(2026-11-24 用户口径「扫码填表关联领料部门,领料部门根据账号所属部门来填入」;
        //   2026-11-30 追加「默认是**组织结构里**账号的部门,之后才是下拉可改」)⇒ 取值顺序:
        //   ① 台账上那份(生成时已按组织架构写入账号部门,手机端改的也是它);
        //   ② 已提交的单读它自己那张生产领料单头的部门编码(别人可能代填过);
        //   ③ 都没有 ⇒ 当前账号在组织架构里的部门。
        //   名称与编码分开取:组织架构(yj_dept)只有名称,金蝶编码(bm)按同名尽力匹配、可能为空。
        Dept cur = deptOf(currentUserName());
        String deptCode = str(d.deptCode());
        String deptName = str(d.deptName());
        if (deptCode.isEmpty() && deptName.isEmpty()) { deptCode = cur.code(); deptName = cur.name(); }
        if (!draft && !deptCode.isEmpty() && d.outNo() != null && !d.outNo().isBlank()) {
            List<Map<String, Object>> head = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(部门编码,N'') AS 编码 FROM dbo.bd_material_out WHERE 单据编号 = ?",
                    d.outNo());
            if (!head.isEmpty()) {
                String c = str(head.get(0).get("编码"));
                if (!c.isEmpty()) { deptCode = c; deptName = deptNameOf(c); }
            }
        }
        out.put("领料部门", deptCode);
        out.put("领料部门名称", deptName.isEmpty() ? deptCode : deptName);
        // 退料明细不再有"预生成待填"的退料单(改为按需生成),这里保留空数组做结构兼容
        out.put("退料明细", List.of());
        // 已退合计 —— 列表/单据上显示"含退料 N"
        double returnedTotal = 0;
        for (Map<String, Object> it : pickLines) returnedTotal += num(it.get("已退数量"));
        out.put("已退合计", round4(returnedTotal));
        out.put("含退料", returnedTotal > 0);
        return ApiResult.ok(out);
    }

    /**
     * 当前登录账号**在组织架构里的部门**(2026-12-01)。
     *
     * <p>用途:手机端「其他领料 / 其他退料」的**部门下拉默认值**(用户口径
     * 「其他领料和退料的部门都是蒋小刚,应该是默认登陆人部门,并且可选」)。
     * 候选列表仍走 {@code /depts}(组织架构 yj_dept);这里只回答"我是哪个部门"。
     *
     * @return {id, 名称, 编码}(账号没配部门 ⇒ 三项为空,前端就不预选)
     */
    @GetMapping("/myDept")
    public ApiResult<Map<String, Object>> myDept() {
        perm.requirePanelView(PANEL_SELF);
        Dept d = deptOf(currentUserName());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("名称", d.name());
        out.put("编码", d.code());
        return ApiResult.ok(out);
    }

    /**
     * 领料部门候选(2026-11-30 用户口径:「部门的下拉带入组织架构里面的部门就可以」)。
     *
     * <p>唯一真源 = **组织架构的部门 {@code yj_dept}**(系统功能 → 组织架构里那棵树,
     * 与「登录人所属部门」是同一张表 —— 这样下拉里一定找得到自己的部门)。
     * {@code bs_dept} 是金蝶部门档案(BM000xx),只用来**按名称**补一个编码给转ERP 用。
     *
     * @return [{id, 名称, 编码(可空), 上级id}],按 sort、id 排序(与组织架构树同序)
     */
    @GetMapping("/depts")
    public ApiResult<List<Map<String, Object>>> depts() {
        perm.requirePanelView(PANEL_SELF);
        List<Map<String, Object>> out = new ArrayList<>();
        try {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT d.id AS id, ISNULL(d.dept_name,N'') AS 名称, ISNULL(d.parent_id,0) AS 上级id,"
                            + " ISNULL((SELECT TOP 1 b.部门编码 FROM dbo.bs_dept b"
                            + "          WHERE LTRIM(RTRIM(ISNULL(b.部门名称,N''))) = LTRIM(RTRIM(ISNULL(d.dept_name,N'')))"
                            + "            AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                            + "          ORDER BY CASE WHEN ISNULL(b.停用,0) = 1 THEN 1 ELSE 0 END, b.id), N'') AS 编码"
                            + " FROM dbo.yj_dept d"
                            + " ORDER BY ISNULL(d.sort,99), d.id")) {
                String name = str(r.get("名称"));
                if (name.isEmpty()) continue;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", r.get("id"));
                m.put("名称", name);
                m.put("编码", str(r.get("编码")));
                m.put("上级id", r.get("上级id"));
                out.add(m);
            }
        } catch (RuntimeException e) {
            // 部门表读不到不该把手机端单据页打死:返回空清单,前端下拉为空、纸面就不印部门
            log.debug("取组织架构部门失败(返回空清单):{}", e.getMessage());
        }
        return ApiResult.ok(out);
    }

    /**
     * 改「领料部门」(2026-11-30 用户口径:「领料部门默认是账号的所在部门,可以修改」)。
     *
     * <p>改的是**台账**({@code wo_pick_doc.领料部门编码/名称})——生成阶段还没建生产领料单,
     * 纸面补打印与提交后的单头都读这一份。只允许改**未完成**的单(已提交的部门跟单走)。
     *
     * @param body {id:台账主键} 或 {outNo:领料单号};带 {部门id}(组织架构 yj_dept.id)
     *             或老的 {部门编码}(金蝶 bs_dept.部门编码);两者都为空的空串 = 清空
     * @return {领料部门, 领料部门名称}(落库后的值)
     */
    @PostMapping("/dept")
    public ApiResult<Map<String, Object>> setDept(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        requireLedger();
        long id = toLong(body.get("id"));
        String outNo = str(body.get("outNo"));
        WoPickDocService.PickDoc d = id > 0 ? docs.byId(id)
                : (outNo.isEmpty() ? null : docs.findByOutNo(outNo));
        if (d == null) throw new IllegalArgumentException("没有找到这张领料单(可能已作废)");
        if (!WoPickDocService.STATE_OPEN.equals(str(d.state()))) {
            throw new IllegalStateException("这张单已经提交(状态:" + d.state() + "),部门不能再改");
        }
        String code = str(body.get("部门编码"));
        String name = "";
        long deptId = toLong(body.get("部门id"));
        if (deptId > 0) {
            // 组织架构(yj_dept)是部门真源:按 id 取名称,编码按名称到金蝶档案里尽力匹配
            List<Map<String, Object>> byId = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(dept_name,N'') AS 名称 FROM dbo.yj_dept WHERE id = ?", deptId);
            if (byId.isEmpty()) throw new IllegalArgumentException("组织架构里没有这个部门:id=" + deptId);
            name = str(byId.get(0).get("名称"));
            if (name.isEmpty()) throw new IllegalArgumentException("组织架构里这个部门没有名称:id=" + deptId);
            code = bsDeptCodeOfName(name);
        } else if (!code.isEmpty()) {
            // 兼容老调用:直接给金蝶部门编码
            name = deptNameOf(code);
            if (name.isEmpty()) throw new IllegalArgumentException("组织架构里没有这个部门:" + code);
        }
        if (!docs.setDept(d.id(), code, name, currentUserName())) {
            throw new IllegalStateException("改领料部门失败(单据可能刚被作废),请刷新后重试");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("领料单号", d.outNo());
        out.put("领料部门", code);
        out.put("领料部门名称", name);
        return ApiResult.ok(out);
    }

    /**
     * 扫物料码:确认**这个物料码存在**,并返回它的库存可用量、批次明细与"允许填多少"。
     *
     * <p>用户口径:「扫的是物料码,如果对应的物料码存在,就可以填写领料数量
     * (数量可以随意填写,只要仓库数量足够,多少都可以),批次处理也保留之前的」。
     *
     * <p>返回里带 {@code 允许上限} = 该物料**跨批次合计**的库存总量(用户 2026-10-30 口径:
     * 「该物料库存总量(跨批次合计),超出自动拆到下一批」),前端输入框按它夹住,
     * 批次由前端沿用既有 {@code autoAllocateFifo} 自动拆到下一批。
     *
     * @param body {id:台账主键, code:物料编码, batch:码里带的批次(可空), side:pick|back}
     */
    @PostMapping("/scanMaterial")
    public ApiResult<Map<String, Object>> scanMaterial(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "扫码核销", "pick");
        requireLedger();
        long id = toLong(body.get("id"));
        String raw = str(body.get("code"));
        String side = "back".equals(str(body.get("side"))) ? "back" : "pick";
        if (id <= 0) throw new IllegalArgumentException("单据标识缺失,请重新打开单据");
        if (raw.isEmpty()) throw new IllegalArgumentException("请先扫描或输入物料编码");

        // 2026-11-30:手机端/扫码枪可能把**整串二维码原文**直接送上来(老客户端、
        //   或「0@编码@批号@每箱数量」被当成物料编码)。服务端自己按同一套码规则再拆一次,
        //   这样"码格式"永远不是扫不了料的原因(纯编码输入照旧原样用)。
        //   码规则与前端 scanCode.parseMaterialCode 一致:公司代码@物料编码[@批号[@每箱数量]],
        //   首段 ≤3 位纯数字视为占位(现场码首段就是 0);'|' 分隔的老码同样兼容。
        String code = raw;
        String batchFromCode = "";
        if (raw.contains("@") || raw.contains("|")) {
            String sep = raw.contains("@") ? "@" : "\\|";
            java.util.List<String> segs = new ArrayList<>();
            for (String s : raw.split(sep, -1)) {
                String t = s == null ? "" : s.trim();
                if (!t.isEmpty()) segs.add(t);
            }
            if (segs.size() > 1 && segs.get(0).matches("\\d{1,3}")) segs.remove(0);
            if (!segs.isEmpty()) code = segs.get(0);
            if (segs.size() > 1) batchFromCode = segs.get(1);
        }
        String batchParam = str(body.get("batch"));
        String batchIn = batchParam.isEmpty() ? batchFromCode : batchParam;

        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        if (WoPickDocService.STATE_DONE.equals(d.state())) {
            // 2026-10-30:已完成 = 已审核过账,之后只能退料(生成生产退料单),**不能再改领料数量**。
            // 之前这里只笼统报"已经提交,不能再改数量";现在把"该走哪条路"直接告诉调用方 ——
            // 用户报障「已完成的进去扫码应该是其他入库才对」,根因之一就是界面在完成态仍走领料分支。
            throw new IllegalStateException("这张单已经完成并过账,不能再改领料数量:"
                    + "如需退货请走「开始退料」(生成生产退料单)");
        }

        // ① 这个物料码必须在**本单的明细里**(领料/退料各自的明细) —— 「对应的物料码存在」的第一个含义
        String no = "back".equals(side) ? d.backNo() : d.outNo();
        List<Map<String, Object>> items = linesOf(no, side);
        Map<String, Object> hit = null;
        for (Map<String, Object> it : items) {
            if (code.equals(str(it.get("编码")))) { hit = it; break; }
        }
        if (hit == null) {
            // 2026-11-30:扫错单是现场最常见的"报错"(组装单扫了混料料,反之亦然)。
            //   与其只说"不在本单里",不如直接指出**该去那张单扫**:同一工单行的另一种领料单,
            //   或该物料所属的混料清单。前端把这句原样显示,现场一看就懂。
            String cur = KIND_MIX.equals(str(d.pickKind())) ? KIND_ASSEMBLY : KIND_MIX;
            String hint = "";
            try {
                WoPickDocService.PickDoc sibling = docs.findActive(d.woNo(), d.woLine(), cur);
                if (sibling != null) {
                    hint = ";这个物料可能属于【" + cur + "】领料单 " + sibling.outNo()
                            + "(同一工单行 " + d.woNo() + " 第 " + d.woLine() + " 行),请到那张单里扫";
                }
            } catch (RuntimeException ignore) {
                // 提示不出来不影响主流程
            }
            throw new IllegalStateException("物料 " + code + " 不在本单的"
                    + ("back".equals(side) ? "退料" : "领料") + "明细里:请核对是否扫错了料(本单只含"
                    + (KIND_MIX.equals(str(d.pickKind())) ? "混料" : "组装") + "BOM表里的用料)" + hint);
        }
        // 半成品:只显示、不领料、可跳过(2026-11-16 用户口径)
        if (!"back".equals(side) && isSemiLine(hit)) {
            throw new IllegalStateException("物料 " + code + " 是半成品(编码含 **TB),本厂不入库、不需要领料:"
                    + "这一行只作展示,直接跳过即可");
        }
        // 码里带的批号(拆出来的或前端传的)往下传给"批次明细排序优先"
        final String batchOfCode = batchIn;

        // ② 库存可用量(按 物料+仓库 汇总;批次明细另给,前端沿用先进先出拆批)
        String wh = str(hit.get("仓库"));
        List<Map<String, Object>> stock = stockRows(code, wh, d.outNo());
        double total = 0;
        for (Map<String, Object> r : stock) total += num(r.get("现存量"));
        total = round4(total);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编码", code);
        out.put("名称", str(hit.get("名称")));
        out.put("规格", str(hit.get("规格")));
        out.put("单位", str(hit.get("单位")));
        out.put("行号", hit.get("行号"));
        out.put("仓库", wh);
        out.put("BOM用量", bomUsageOf(str(hit.get("明细备注"))));
        out.put("当前数量", num(hit.get("数量")));
        // 允许上限:领料看库房有多少;退料看这单领了多少(退料不能退得比领的多)
        double cap = "back".equals(side) ? num(hit.get("数量")) : total;
        out.put("可用总量", total);
        out.put("允许上限", round4(Math.max(0, cap)));
        out.put("批次", stock);
        out.put("扫到批次", batchOfCode);
        return ApiResult.ok(out);
    }

    /**
     * 扫物料后保存这一行的数量(可多次调用:扫一次填一次)。
     *
     * <p>用户口径:「数量可以随意填写,只要仓库数量足够,多少都可以」——
     * 故这里**只拦库存不足**(领料)与**退料超领**(退料),不拦"超过 BOM 用量"。
     *
     * @param body {id, side:pick|back, code, qty, batches:[{批号,仓库,仓库编码,数量}]}
     */
    @PostMapping("/setQty")
    public ApiResult<Map<String, Object>> setQty(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "扫码核销", "pick");
        requireLedger();
        long id = toLong(body.get("id"));
        String side = "back".equals(str(body.get("side"))) ? "back" : "pick";
        String code = str(body.get("code"));
        double qty = round4(num(body.get("qty")));
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        // 已完成 = 已审核过账,之后只能退料(生成生产退料单),不能再改领料数量。
        // ⚠ 与 scanMaterial 里同一道闸门:两处都在,漏一处就能绕过(2026-10-30 改了一处后
        //   实测仍报旧文案才发现 —— 后端两个入口必须同口径)。
        if (WoPickDocService.STATE_DONE.equals(d.state())) {
            throw new IllegalStateException("这张单已经完成并过账,不能再改领料数量:"
                    + "如需退货请走「开始退料」(生成生产退料单)");
        }
        if (code.isEmpty()) throw new IllegalArgumentException("物料编码不能为空");
        if (qty < 0) throw new IllegalArgumentException("数量不能为负数");

        String no = "back".equals(side) ? d.backNo() : d.outNo();
        String panel = "back".equals(side) ? PANEL_BACK : PANEL_OUT;
        List<Map<String, Object>> items = linesOf(no, side);
        Map<String, Object> hit = null;
        for (Map<String, Object> it : items) if (code.equals(str(it.get("编码")))) { hit = it; break; }
        if (hit == null) throw new IllegalStateException("物料 " + code + " 不在本单的明细里");
        // 半成品不许填数量(2026-11-16):它不入库,填了会凭空扣库存;只显示、可跳过
        if (!"back".equals(side) && isSemiLine(hit) && qty > 0) {
            throw new IllegalStateException("物料 " + code + " 是半成品(编码含 **TB),不需要领料:数量请留 0 直接跳到下一项");
        }

        // 库存「警示放行」(方案 §2.4.3 / AGENTS §2.4(5)):
        // 改造前这里**硬拦**库存不足,而前端 checkPickQty 早已改成只提示 ⇒ 两层口径打架。
        // 真实库存以金蝶为准,同步会把 kucun.yl 抹成 0;硬闸会把「已审核但未转ERP」的单焊死。
        // ⇒ 录入层只 log.warn 留痕,不拒绝提交。硬约束只剩两条:仓库档案必须存在、整笔事务回滚。
        if (!"back".equals(side) && qty > 0) {
            double avail = 0;
            for (Map<String, Object> r : stockRows(code, str(hit.get("仓库")), d.outNo())) avail += num(r.get("现存量"));
            if (round4(qty) > round4(avail)) {
                log.warn("[领料库存不足·放行] 工单 {} 第 {} 行 物料 {} 本行填 {} > 可用 {}"
                                + "(MES 不做数量硬闸,真实库存以金蝶为准)",
                        d.woNo(), d.woLine(), code, fmtQty(qty), fmtQty(avail));
            }
        }
        // 退料守卫:不能退得比领的多
        if ("back".equals(side) && qty > 0) {
            List<Map<String, Object>> pickItems = linesOf(d.outNo(), "pick");
            double picked = 0;
            for (Map<String, Object> it : pickItems) if (code.equals(str(it.get("编码")))) picked = num(it.get("数量"));
            if (qty > picked) {
                throw new IllegalStateException("退料数量不能超过已领数量(该物料已领 " + round4(picked) + ")");
            }
        }

        // 直接改明细行的数量(草稿单可改)。批次留痕由 batches 写进明细备注。
        writeQty(panel, no, str(hit.get("行号")), str(hit.get("原始行号")), qty, body, side, code);

        // 进度的分母/分子都**不算半成品**(2026-11-16:半成品只显示不领,算进去就永远差一项)
        List<Map<String, Object>> pickNow = linesOf(d.outNo(), "pick");
        int totalItems = pickableCount(pickNow);
        int doneNow = pickedCount(pickNow);
        docs.updateProgress(id, doneNow, totalItems, currentUserName());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("领料明细", pickNow);
        out.put("退料明细", linesOf(d.backNo(), "back"));
        out.put("物料项数", totalItems);
        out.put("已领项数", doneNow);
        // 「全部领料完成后才可以提交」的判据就这一个 —— 由服务端算,前端只管显示
        out.put("可以提交", totalItems > 0 && doneNow >= totalItems);
        return ApiResult.ok(out);
    }

    /**
     * 提交(2026-12-11 拆成两条路,方案 §3.3)。
     *
     * <h3>组装:一批一次,提交即完成</h3>
     * 闸门从"**每行都要有数量**"改成"**本次勾选的行有数量即可**"(方案 §11.2 / §9.3):
     * 分批生单时用户只勾了要发的几行、没勾的本来就没写台账行,老闸门不会放过"剩下的行"。
     *
     * <h3>混料:一张单反复领,每次提交出一张材料出库单</h3>
     * 用户口径⑥「混料不是生成多张混料单……一张完整领料单,他们应该可以多次领料」⇒
     * 按本次差额建单、累加 `已提交数量`、**不置已完成**(领满或「结单」才算完成)。
     *
     * <p>⚠ 这是本页唯一会生成生产领料单的动作,但**不审核**:
     * 用户口径「所有生成的单都要是草稿状态」,库存要等仓管在「生产领料单」面板点审核才扣。
     *
     * <p>🔴 **一个请求一个事务**(方案 §3.3.2「一轮一个事务」):建草稿出库单、写轮次、
     * 累加已提交数量、领满置完成必须同进同退 —— 否则"单建了、轮次没写"会让这张单永远回退不了,
     * 或"轮次写了、单没建"让数量凭空少掉。{@code @Transactional} 在这里只包住本方法,
     * 内部 {@code ButtonService} 的保存会加入同一个事务。
     */
    @PostMapping("/submit")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public ApiResult<Map<String, Object>> submit(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "提交转生产领料单", "submit");
        requireLedger();
        long id = toLong(body.get("id"));
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        if (WoPickDocService.STATE_DONE.equals(d.state())) {
            Map<String, Object> again = new LinkedHashMap<>();
            again.put("已提交", true);
            again.put("领料单号", d.outNo());
            again.put("状态", d.state());
            again.put("完成方式", d.finishMode());
            return ApiResult.ok(again);
        }
        return KIND_MIX.equals(str(d.pickKind()))
                ? submitMixRound(d, body)
                : submitAssemblyBatch(d);
    }

    /**
     * **组装**提交:本批有数量的行 → 一张材料出库单 → 台账置已完成(完成方式=提交)。
     *
     * <p>闸门(2026-12-11 放开,方案 §3.1 / §9.3):不再要求"每行都有数量"。
     * 分批生单时没勾的行根本不写台账;现场把某行改回 0 也表示"本批不发这一项"。
     * 硬要求只剩**至少一行有数量**(否则就是一张空单)。
     */
    private ApiResult<Map<String, Object>> submitAssemblyBatch(WoPickDocService.PickDoc d) {
        List<Map<String, Object>> items = pickLinesOf(d);
        if (items.isEmpty()) throw new IllegalStateException("这张领料单没有明细行,无法提交(请作废后重新生成)");
        double qtySum = 0;
        for (Map<String, Object> it : items) {
            if (isSemiLine(it)) continue;                 // 半成品只显示不领料
            qtySum += num(it.get("数量"));
        }
        if (round4(qtySum) <= 0) {
            throw new IllegalStateException("本批一行数量都没有,不能提交:请先扫码填数量,"
                    + "或直接作废这张批次(本批不发就作废,不要发空单)");
        }
        String user = currentUserName();
        OutDoc made = createMaterialOut(d, items, d.outNo(), user);
        // 号可能被另取(原预留号已随上一张作废单释放)⇒ 回写台账,列表/纸面才都显示真号
        String usedNo = made.no();
        if (!usedNo.isEmpty() && !usedNo.equals(str(d.outNo()))) docs.setOutNo(d.id(), usedNo, user);
        docs.markDone(d.id(), WoPickDocService.FINISH_SUBMIT, user);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("已提交", true);
        out.put("领料类型", KIND_ASSEMBLY);
        out.put("批次号", d.batchNo());
        out.put("领料单号", usedNo);
        out.put("状态", WoPickDocService.STATE_DONE);
        out.put("完成方式", WoPickDocService.FINISH_SUBMIT);
        out.put("出库行数", made.lines());
        out.put("说明", made.lines() == 0
                ? "本批明细全是半成品(编码含 **TB),按口径不入库、不生成生产领料单;这一批已结束"
                : "已生成生产领料单 " + usedNo + "(第 " + d.batchNo() + " 批,"
                        + fmtQty(qtySum) + "),等仓管在「生产领料单」里审批;审批通过才扣库存");
        return ApiResult.ok(out);
    }

    /**
     * **混料**一轮提交(2026-12-11,方案 §3.3.1 / §3.3.2)。
     *
     * <pre>
     *   一轮一个事务:锁台账 → 校验未完成 → 取号 → 建草稿出库单 → 写 wo_pick_round
     *                 → 累加 wo_pick_line.已提交数量 → (领满则置已完成,完成方式='领满')
     *   硬校验只有:数量 ≤ 0 无效、仓库档案不存在(库存不足**只警告放行**,§2.4.3)
     *   幂等:同一个 roundToken 直接返回已建的那一轮,不再建单、不再累加(§3.3.2)
     * </pre>
     *
     * <h3>号从哪来(方案 §3.3.1)</h3>
     * 台账的 `领料单号` 是生成台账时**预留**的,就是**首轮**的号;
     * 之后每轮 `formNo.next()` 取新号 —— 每轮一张单、一个号,单独可打印/跳转。
     *
     * <h3>为什么提交后把「实领数量」清零</h3>
     * 方案原文是"提交后保留(用于回显上一轮领了多少)",但那会让**下一轮的「本次」列显示上一轮的数字**
     * —— 现场再点一次提交就会把同一批量重复领出去。改成本轮结束即清零、上一轮的量去
     * `wo_pick_round` / 那张出库单里看(进度列「已领 / 需求」本来就已经把它算进去了)。
     */
    private ApiResult<Map<String, Object>> submitMixRound(WoPickDocService.PickDoc d, Map<String, Object> body) {
        // 幂等键(方案 §3.3.2):客户端 roundToken = 台账id + uuid,防连点/重试/断网重发
        String token = str(body.get("roundToken"));
        WoPickRoundService.Round dup = rounds.byToken(d.id(), token);
        if (dup != null) {
            Map<String, Object> again = new LinkedHashMap<>();
            again.put("已提交", true);
            again.put("幂等", true);
            again.put("轮次", dup.seq());
            again.put("领料单号", dup.outNo());
            again.put("本次合计", dup.qty());
            again.put("状态", d.state());
            again.put("说明", "这一轮已经提交过(同一 roundToken 不重复建单):" + dup.outNo());
            return ApiResult.ok(again);
        }

        List<Map<String, Object>> items = pickLinesOf(d);
        if (items.isEmpty()) throw new IllegalStateException("这张领料单没有明细行,无法提交(请作废后重新生成)");
        double qtySum = 0;
        List<Map<String, Object>> picked = new ArrayList<>();
        for (Map<String, Object> it : items) {
            if (isSemiLine(it)) continue;
            if (num(it.get("数量")) <= 0) continue;      // 本轮不领这一项(混料允许部分领)
            qtySum += num(it.get("数量"));
            picked.add(it);
        }
        if (round4(qtySum) <= 0) {
            throw new IllegalStateException("本批一行数量都没有:请先扫码填本次领料数量"
                    + "(混料可以一项一项领,但一次提交至少要有一项 > 0)");
        }

        String user = currentUserName();
        boolean firstRound = rounds.ofDoc(d.id()).isEmpty();
        // 首轮沿用生成台账时**预留**的号(手机上看过的单号与落库的一致);之后每轮取新号
        String outNo = firstRound ? d.outNo() : formNo.next(pickNoPrefix(), user);
        if (outNo == null || outNo.isBlank()) outNo = formNo.next(pickNoPrefix(), user);

        OutDoc made = createMaterialOut(d, picked, outNo, user);
        // 号可能被另取(预留号已随上一张作废单释放)⇒ 以实际落库的号写轮次
        String usedNo = made.no().isEmpty() ? outNo : made.no();
        if (!usedNo.equals(str(d.outNo()))) docs.setOutNo(d.id(), usedNo, user);
        int seq = rounds.nextSeq(d.id());
        rounds.append(d.id(), seq, usedNo, qtySum, token, user);

        // 累加已提交数量(方案 §3.3 改动 1):实领数量 = "本次",已提交数量 = 累计。
        // 2026-12-11:用"按有效轮次重算"代替 += —— 作废回退走**同一条算式**,两个方向必然一致。
        rounds.recalcSubmitted(d.id());

        // 超领只警告不拦(方案 §3.3 第 3 条 / §2.4.3):累计 > 需求时留痕,不拒绝提交
        for (Map<String, Object> it : picked) {
            double submitted = submittedQtyOfLine(toLong(it.get("明细id")));
            double need = num(it.get("BOM用量"));
            if (need > 0 && submitted > need + 0.0001) {
                log.warn("[混料超领] 台账 {} 物料 {} 累计已提交 {} > 需求 {} (放行,仅留痕)",
                        d.id(), str(it.get("编码")), fmtQty(submitted), fmtQty(need));
            }
        }

        // 本轮的量已经进了台账/出库单 ⇒ 把「本次」清零,避免下一轮重复提交同一批量
        jdbc.update("UPDATE dbo.wo_pick_line SET 实领数量 = 0,"
                + " asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE 单头id = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, d.id());

        // 领满判定:每一行(非半成品)累计已领 ≥ 需求 ⇒ 自动完成,完成方式='领满'
        Map<String, Double> got = pickedQtyByCode(d.woNo(), d.woLine(), KIND_MIX);
        double needTotal = 0, gotTotal = 0;
        boolean full = true;
        for (Map<String, Object> it : items) {
            if (isSemiLine(it)) continue;
            String code = str(it.get("编码"));
            double need = num(it.get("BOM用量"));
            double g = round4(got.getOrDefault(code, 0d));
            needTotal += need;
            gotTotal += g;
            if (need > 0 && g + 0.0001 < need) full = false;
        }
        boolean done = false;
        if (full && needTotal > 0) {
            docs.markDone(d.id(), WoPickDocService.FINISH_FULL, user);
            done = true;
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("已提交", true);
        out.put("领料类型", KIND_MIX);
        out.put("轮次", seq);
        out.put("领料单号", usedNo);
        out.put("本次合计", round4(qtySum));
        out.put("出库行数", made.lines());
        out.put("已提交次数", rounds.activeCount(d.id()));
        out.put("已领合计", round4(gotTotal));
        out.put("需求合计", round4(needTotal));
        out.put("完成", done);
        out.put("状态", done ? WoPickDocService.STATE_DONE : WoPickDocService.STATE_OPEN);
        out.put("完成方式", done ? WoPickDocService.FINISH_FULL : "");
        out.put("打印", printPayload(d.woNo(), d.woLine(), d.productName(), "", d.id(), usedNo));
        out.put("说明", done
                ? "本轮已提交并**领满**,这一张混料领料单完成(共 " + rounds.activeCount(d.id()) + " 次)"
                : "本轮已提交 " + usedNo + "(草稿,待仓管审批);这张单还没领完,可以接着扫码领下一轮"
                        + "(已领 " + fmtQty(gotTotal) + " / 需求 " + fmtQty(needTotal) + ")");
        return ApiResult.ok(out);
    }

    /** 某领料明细行的累计已提交数量(混料多轮;读 `wo_pick_line.已提交数量`) */
    private double submittedQtyOfLine(long lineId) {
        if (lineId <= 0) return 0;
        try {
            Double n = jdbc.queryForObject(
                    "SELECT ISNULL(已提交数量,0) FROM dbo.wo_pick_line WHERE id = ?", Double.class, lineId);
            return round4(n == null ? 0 : n);
        } catch (RuntimeException e) {
            return 0;
        }
    }

    /**
     * 建材料出库单的结果:实际用的**单号** + 真写进去的明细行数。
     *
     * @param no    实际落库的单号(预案号可能已被释放,这时是另取的新号)
     * @param lines 明细行数(0 = 全是半成品,没建单)
     */
    private record OutDoc(String no, int lines) { }

    /**
     * 台账**自己的领料明细**(`wo_pick_line`),不受"领料单号是否还在"影响。
     *
     * <p>为什么不能用 {@link #linesOf}(它按**单号**取):2026-12-11 起出库单被作废时会把台账上
     * 预留的 {@code 领料单号} 释放成空(见 {@link WoPickRoundService#onVoid})——
     * 那时按空号取数会得到 0 行,提交会被误判成"这张单没有明细行"。
     *
     * <p>未完成的台账明细一律在 {@code wo_pick_line};已完成的台账明细在生产领料单上,
     * 那种情况仍走 {@link #linesOf}(保持既有口径)。
     */
    private List<Map<String, Object>> pickLinesOf(WoPickDocService.PickDoc d) {
        if (d == null) return List.of();
        boolean draft = WoPickDocService.STATE_OPEN.equals(str(d.state()));
        if (!draft) return linesOf(d.outNo(), "pick");
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT x.id, x.行号, ISNULL(x.物料编码,N'') AS 编码, ISNULL(x.物料名称,N'') AS 名称,"
                        + " ISNULL(x.规格型号,N'') AS 规格, ISNULL(x.计量单位,N'') AS 单位,"
                        + " ISNULL(x.仓库,N'') AS 仓库, ISNULL(x.仓库编码,N'') AS 仓库编码,"
                        + " ISNULL(x.实领数量,0) AS 数量, ISNULL(x.批号,N'') AS 批号,"
                        + " ISNULL(x.明细备注,N'') AS 明细备注, ISNULL(x.需求数量,0) AS 需求数量,"
                        + " ISNULL(x.已提交数量,0) AS 已提交数量"
                        + " FROM dbo.wo_pick_line x"
                        + " WHERE x.单头id = ? AND ISNULL(x.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY TRY_CAST(x.行号 AS int), x.id", d.id())) {
            Map<String, Object> it = normalizeLine(r, "行号", "物料编码");
            it.put("已提交数量", num(r.get("已提交数量")));
            out.add(it);
        }
        // 批次分摊(与 linesOf 同口径):界面照着它显示,提交时后端按同一份分摊拆明细行
        Map<String, List<WoPickBatchService.Alloc>> allocs = pickBatches.byOutNo(str(d.outNo()));
        for (Map<String, Object> it : out) {
            List<WoPickBatchService.Alloc> list = allocs.get(str(it.get("编码")));
            List<Map<String, Object>> view = new ArrayList<>();
            if (list != null) for (WoPickBatchService.Alloc a : list) view.add(WoPickBatchService.toView(a));
            it.put("批次明细", view);
        }
        return out;
    }

    /**
     * 用领料明细生成**待审批**的生产领料单(不审核、不过账)。
     *
     * <p>用户口径:「扫描领料提交后才生成生产领料单。审批是仓管登录平台审批的。」
     *
     * <p>为什么走 ButtonService 的「保存」而不是直接 INSERT:`bd_material_out`/`bl_material_out`
     * 是金蝶同步口径的表,字段多、有必填校验(计量单位、仓库档案…),直接插会漏项。
     * 保存出来的就是一张**草稿**,审核留给仓管 —— 这正是要的语义。
     *
     * <p>数量取**实领数量**(不是需求):需求只是预填参考,实领才是这次真出库的量。
     *
     * <p>🔴 半成品的行**不进生产领料单**(2026-11-16 用户口径:「半成品是不入库的,只要显示这行数据,
     * 但是实际并不领料」)—— 它不出现在出库明细里就等于不过账,库存不动;
     * 全部都是半成品时**连单都不建**(建一张 0 行的出库单只会污染生产领料单列表)。
     *
     * @param outNo 这张材料出库单的**单号**
     *              (组装 = 台账里预留的那个;混料 = **本轮**的号 —— 首轮用预留号,
     *              之后每轮从号池新取,方案 §3.3.1)
     * @return 真正写进出库单的明细行数(0 = 没建单)
     */
    private int createMaterialOutFromPick(WoPickDocService.PickDoc d,
                                          List<Map<String, Object>> items, String outNo, String user) {
        return createMaterialOut(d, items, outNo, user).lines();
    }

    /**
     * 建材料出库单(返回**实际用的单号**与明细行数)。
     *
     * <p>为什么要把单号回给调用方:预案号可能已被释放(上一批的出库单被作废 ⇒ 号码清空,
     * 见 {@link WoPickRoundService#onVoid}),此时这里会另取新号 ——
     * 调用方必须把新号回写台账/轮次,否则纸面、列表、轮次表三处单号不一致。
     */
    @SuppressWarnings("unchecked")
    private OutDoc createMaterialOut(WoPickDocService.PickDoc d,
                                     List<Map<String, Object>> items, String outNo, String user) {
        String today = java.time.LocalDate.now().toString();
        List<Map<String, Object>> outItems = new ArrayList<>();
        // 分摊:领料明细 id → 本次跨的 (仓库, 批号, 数量)。没有分摊的老单退回"一行一物料"。
        Map<Long, List<WoPickBatchService.Alloc>> allocs = pickBatches.ofDoc(d.id());
        String wh = "", whCode = "";
        for (Map<String, Object> it : items) {
            // 半成品跳过:只显示不领料,不影响别的物料正常出库
            if (isSemiLine(it)) continue;
            // 🔴 2026-11-24 用户口径「出库单要做到不同批次号和仓库是分开记录明细的」:
            //   同一物料跨 N 个 (仓库,批号) ⇒ 这个物料在出库单上就出 **N 行**,每行一个批次/仓库。
            //   改造前这里恒出一行(批次取第一条)⇒ 审核只扣了第一笔,其它批次的账没记上。
            List<WoPickBatchService.Alloc> list = allocs.get(toLong(it.get("明细id")));
            List<Map<String, Object>> parts = new ArrayList<>();
            if (list != null && !list.isEmpty()) {
                for (WoPickBatchService.Alloc a : list) {
                    if (a.qty() <= 0) continue;
                    parts.add(partOf(it, a.warehouse(), a.warehouseCode(), a.lot(), a.qty()));
                }
            }
            if (parts.isEmpty()) {
                // 没有分摊(迁移前生成的老单/没扫到批次)⇒ 按本行自己的仓库与批号出一行
                parts.add(partOf(it, str(it.get("仓库")), str(it.get("仓库编码")), str(it.get("批号")),
                        num(it.get("数量"))));
            }
            // 拆行后按单位精度补零头(见 keepQtyOnSplit):明细合计必须等于该物料实领数量
            keepQtyOnSplit(parts);
            for (Map<String, Object> p : parts) {
                p.put("行号", String.valueOf(outItems.size() + 1));
                outItems.add(p);
                if (wh.isEmpty()) { wh = str(p.get("仓库")); whCode = str(p.get("仓库编码")); }
            }
        }
        if (outItems.isEmpty()) return new OutDoc(str(outNo), 0);
        final String whFinal = wh;
        boolean allSameWh = !whFinal.isEmpty()
                && outItems.stream().allMatch(x -> whFinal.equals(str(x.get("仓库"))));

        Map<String, Object> form = new LinkedHashMap<>();
        form.put("单据日期", today);
        // 🔑 用生单时**预留**的号,不重新取号 —— 手机上看到的领料单号与生成的出库单号一致,
        //   现场对单才不用两套号对着看。
        // ⚠ 键名必须是「**编号**」:ButtonService.save 里 `body.remove("编号")` 取单号,
        //   写成「单据编号」会被当成普通字段,它便从号池另取一个号
        //   (实测踩到:领料单 LL-2026-11-0004 提交后生成了 LL-2026-11-0005,两个号对不上)。
        // ⚠ 2026-12-11:预案号可能已经被**清空**(上一批的出库单被作废 ⇒ 号码释放,
        //   见 WoPickRoundService#onVoid)—— 那时必须**另取新号**,否则会去写那张已作废的单
        //   (表现为「已作废单据不可审核」,这一批再也提交不上)。
        String finalNo = str(outNo);
        if (finalNo.isEmpty()) finalNo = formNo.next(pickNoPrefix(), user);
        form.put("编号", finalNo);
        form.put("业务类型", BIZ_PICK);
        form.put("加工单号", d.woNo());
        form.put("工单行号", d.woLine());
        // 2026-12-11:单头记「领料类型」(面板字段 label=领料类型,物理列同名)。
        // 为什么必须写:用料表的「已领」要**按类型分开**汇总(方案 §12-16 同码物料隔离),
        // 而判定类型的首选依据就是这一列;老单没这一列时靠轮次表/台账兜底(见 pickedQtyByCode)。
        form.put("领料类型", str(d.pickKind()).isEmpty() ? KIND_ASSEMBLY : str(d.pickKind()));
        // 2026-12-01:领用人存**姓名**(与「其他退料」那条链路对齐),账号只用于查档案
        form.put("领用人", realNameOf(user));
        // 领料部门 = **台账上那份**(2026-11-30 用户口径「领料部门默认是账号的所在部门,可以修改」):
        //   生成时已把账号部门写进台账,手机端可能又改过 ⇒ 提交时优先用台账的值;
        //   台账没有(老单/账号没配部门)才回落到当前账号所属部门。
        //   ⚠ 写的是面板标签「领料部门」(物理列仍是 部门编码,参照 DEPT)——
        //   转ERP 时 KingdeePushService 直接读这一列当金蝶的部门编码(BM000xx)。
        Dept pickDept = deptOf(user);
        String deptCode = d.deptCode() == null ? "" : d.deptCode().trim();
        if (!deptCode.isEmpty()) {
            form.put("领料部门", deptCode);
            List<Map<String, Object>> dRow = jdbc.queryForList(
                    "SELECT TOP 1 id FROM dbo.bs_dept WHERE 部门编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    deptCode);
            if (!dRow.isEmpty()) form.put("部门id", String.valueOf(dRow.get(0).get("id")));
        } else if (pickDept.present()) {
            form.put("领料部门", pickDept.code());
            form.put("部门id", String.valueOf(pickDept.id()));
        }
        if (allSameWh) { form.put("仓库", wh); if (!whCode.isEmpty()) form.put("仓库编码", whCode); }
        form.put("备注", "手机扫码领料提交生成:工单 " + d.woNo() + " 第 " + d.woLine()
                + " 行" + (KIND_MIX.equals(str(d.pickKind()))
                    ? ";混料第 " + rounds.nextSeq(d.id()) + " 轮(一张单可多次领)"
                    : ";第 " + d.batchNo() + " 批")
                + ";明细按 仓库+批号 分行(" + outItems.size() + " 行);数量为现场扫码确认的实领量,待仓管审批");
        form.put("detail", Map.of("items", outItems));

        buttons.callButton(PANEL_OUT, "保存", form, null);
        return new OutDoc(finalNo, outItems.size());
    }

    /**
     * 出库单的一行明细(一个 仓库+批号)。
     *
     * <p>数量 = 该分摊的数量(**不是**领料行的合计):拆行后每行只记自己那一批/那个仓,
     * 这样审核过账时 {@code StockLedgerService} 按行逐笔扣 {@code kucun(物料,仓库,批号)},
     * 有几批扣几批。改造前一行记全量,其它批次永远扣不到。
     */
    private static Map<String, Object> partOf(Map<String, Object> it, String warehouse, String warehouseCode,
                                              String lot, double qty) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("材料编码", str(it.get("编码")));
        line.put("材料名称", str(it.get("名称")));
        line.put("规格型号", str(it.get("规格")));
        line.put("计量单位", str(it.get("单位")));
        line.put("数量", round4(qty));
        line.put("仓库", warehouse);
        if (!warehouseCode.isEmpty()) line.put("仓库编码", warehouseCode);
        // ⚠ 键名必须是**面板标签**「批次号」(物理列才是 批号):ButtonService 按 label 取列,
        //   写 "批号" 会被当成未知键**静默丢弃** —— 实测生成的明细行 批号 全为 NULL,
        //   而这一行正是"哪一批出的货"的唯一凭据。
        if (!lot.isEmpty()) line.put("批次号", lot);
        line.put("明细备注", str(it.get("明细备注")));
        return line;
    }

    /**
     * 拆行后按**计量单位精度**保证数量不丢(2026-11-24)。
     *
     * <p>{@link UnitQtyNormalizer} 会把「*数量*」按单位小数位**向下取整**(个/张/支=0 位,kg=3 位)。
     * 一次领料拆成多行后,每行各自取整会**分别丢零头**:总量 6.8 拆成 3.9 + 2.9,
     * 取整成 3 + 2 = 5,凭空少 1.8;而改前一行记 6.8 只取整一次。
     * 这里把各自取整后的**差额补回第一行**,保证「明细合计 = 该物料实领数量(按单位取整)」。
     *
     * @param parts 同一物料的各行(就地改数量)
     */
    private void keepQtyOnSplit(List<Map<String, Object>> parts) {
        if (parts == null || parts.size() < 2) return;
        int nd = unitQty.decimalsOf(parts.get(0));
        double total = 0;
        for (Map<String, Object> p : parts) total += num(p.get("数量"));
        double want = com.yinjia.mes.service.UnitPrecision.floorTo(round4(total), nd);
        double have = 0;
        for (Map<String, Object> p : parts) {
            double f = com.yinjia.mes.service.UnitPrecision.floorTo(num(p.get("数量")), nd);
            p.put("数量", round4(f));
            have += f;
        }
        double diff = round4(want - have);
        if (Math.abs(diff) <= 0.0001) return;
        Map<String, Object> first = parts.get(0);
        double v = round4(num(first.get("数量")) + diff);
        if (v > 0) {
            first.put("数量", v);
            log.debug("拆行取整差额 {} 补回第一行,合计={}", diff, round4(have + diff));
        }
    }

    // ══════════════════════════ ④ 退料(按**工单行**唯一确定,可多次退) ══════════════════════════

    /**
     * **生产退料面板**:可退对象列表 —— **一行 = 一个工单行**(2026-12-11,方案 §3.6)。
     *
     * <h3>用户口径(2026-12-10,原话)</h3>
     * 「这个还是根据工单行唯一确定,但是相当于增加了一个领料台账」+
     * 「退料应该也能多次退料吧,而不是一次退料就能完成」。
     * ⇒ 分批只是**领料台账多一行**,退料这一层**不加批次维度**,现场不需要先想"这是第几批"。
     *
     * <h3>为什么从"一行 = 一张领料单"改成"一行 = 一个工单行"</h3>
     * 分批之后同一个工单行会有 组装第 1 批 / 第 2 批 / 混料(多轮)好几张单。
     * 若仍按单列,现场退一批料得先想清楚"这料是从第几批领的" —— 那是系统内部概念。
     * 改成按工单行聚合后:
     * <pre>
     *   可退 = 该工单行**所有批次/所有类型**的已审核出库明细已领 − 该工单行已退
     *   分摊 = 按该工单行全部出库行(仓库+批号,跨批次)依次扣
     *   退料单 = **仍是一张**,备注写涉及的领料单号(可能多个)
     * </pre>
     *
     * <p>⚠ 只算**已审核**的出库明细:库存是审核那一刻才扣的,没审核就退 = 凭空把料加进仓库。
     *
     * @param keyword 查询框内容(空 = 全部;按 工单号 / 产品 模糊匹配)
     */
    @GetMapping("/returnables")
    public ApiResult<Map<String, Object>> returnables(@RequestParam(required = false) String keyword) {
        // 新面板有独立面板码 MOBILE_RETURN;老用户仍在「生产领料」里 -> 两个码任一可见即放行
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_RETURN, PANEL_SELF);
        requireLedger();

        String kw = keyword == null ? "" : keyword.trim();
        StringBuilder sql = new StringBuilder(
                "SELECT h.加工单号 AS 工单号, h.工单行号 AS 工单行号,"
                        + " SUM(ISNULL(l.数量,0)) AS 已领数量"
                        + " FROM dbo.bl_material_out l"
                        + " JOIN dbo.bd_material_out h ON h.单据编号 = l.单据编号"
                        + " JOIN dbo.yj_doc_status s ON s.panel_code = N'MATERIAL_OUT' AND s.doc_no = h.单据编号"
                        + " WHERE ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(s.shr,N'') <> N''"
                        + "   AND ISNULL(h.加工单号,N'') <> N''"
                        + "   AND ISNULL(l.数量,0) > 0");
        List<Object> args = new ArrayList<>();
        if (!kw.isEmpty()) {
            sql.append(" AND (h.加工单号 LIKE ? OR ISNULL(h.加工单号,N'') LIKE ?)");
            args.add("%" + kw + "%");
            args.add("%" + kw + "%");
        }
        sql.append(" GROUP BY h.加工单号, h.工单行号 ORDER BY h.加工单号 DESC, h.工单行号");

        List<Map<String, Object>> out = new ArrayList<>();
        double sumCan = 0;
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            String woNo = str(r.get("工单号"));
            int line = toInt(r.get("工单行号"));
            Map<String, Object> m = returnTargetView(woNo, line, kw);
            if (m == null) continue;
            double can = num(m.get("可退数量"));
            // 没有可退的(已退完)不列 —— 列表是"待办",不是历史
            if (can <= 0.0001) continue;
            out.add(m);
            sumCan += can;
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("list", out);
        res.put("total", out.size());
        res.put("可退合计数", round4(sumCan));
        return ApiResult.ok(res);
    }

    /**
     * 一个**工单行**的退料视图(列表与单据页共用):抬头 + 已领/已退/可退 + 代表性台账 id。
     *
     * <p>{@code id} 取该工单行**第一张**台账(组装优先)以兼容老前端跳转;真正的退料对象是
     * {@code (工单号, 行号)} —— 页面把这两个一起带上去(方案 §11.2「退料入参由 {id} 改成 {woNo,line},
     * 兼容:传 id 时仍按单」)。
     *
     * @return 没有该工单行 / 无可退出库行时返回 null
     */
    private Map<String, Object> returnTargetView(String woNo, int line, String kw) {
        List<WoPickDocService.PickDoc> disks = docs.listActive(woNo, line);
        // 台账抬头信息(产品/单号/类型):无台账(手工在面板建的出库单)也允许退,但信息只能从工单取
        WoPickDocService.PickDoc head = disks.isEmpty() ? null : disks.get(0);
        List<Map<String, Object>> outLines = auditedOutLines(woNo, line, "");
        if (outLines.isEmpty()) return null;

        double picked = 0, returned = 0, canTotal = 0;
        int canItems = 0;
        Map<String, Boolean> counted = new LinkedHashMap<>();
        for (Map<String, Object> l : outLines) {
            picked += num(l.get("数量"));
            double r = returnedQtyOfTarget(woNo, line, str(l.get("编码")), str(l.get("仓库")), str(l.get("批号")));
            returned += r;
            double c = round4(Math.max(0, num(l.get("数量")) - r));
            if (c > 0.0001) canItems++;
            canTotal += c;
            counted.put(str(l.get("领料单号")), true);
        }

        // 产品信息:台账快照优先,没有则回工单行/物料档案
        String productCode = head == null ? "" : str(head.productCode());
        String productName = head == null ? "" : str(head.productName());
        List<Map<String, Object>> woRows = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(p.dm,N'') AS 产品编号, ISNULL(p.mc,N'') AS 产品名称,"
                        + " ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.jldw,N'') AS 计量单位"
                        + " FROM dbo.plang p WHERE p.pl_no = ? AND p.pl_xc = ?", woNo, line);
        if (!woRows.isEmpty()) {
            if (productCode.isEmpty()) productCode = str(woRows.get(0).get("产品编号"));
            if (productName.isEmpty()) productName = str(woRows.get(0).get("产品名称"));
        }
        if (!kw.isEmpty() && !productName.contains(kw) && !woNo.contains(kw) && !productCode.contains(kw)) {
            return null;
        }
        // 领料单号(可能多个:各批 + 各轮) —— 列表卡片给"首张 +N"
        List<String> noList = new ArrayList<>(counted.keySet());
        String firstNo = noList.isEmpty() ? "" : noList.get(0);
        // 退料单号(该工单行退过的所有单,逗号分隔去重)
        String backNos = "";
        try {
            List<String> bs = jdbc.queryForList(
                    "SELECT DISTINCT 退料单号 FROM dbo.wo_pick_return"
                            + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + "   AND ISNULL(退料单号,N'') <> N''", String.class, woNo, line);
            backNos = String.join(",", bs);
        } catch (RuntimeException e) {
            log.debug("退料台账不可用(迁移未执行?):{}", e.getMessage());
        }

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", head == null ? 0L : head.id());   // 兼容老前端跳转
        m.put("工单号", woNo);
        m.put("工单行号", line);
        m.put("产品编号", productCode);
        m.put("产品名称", productName);
        m.put("领料单号", firstNo);
        m.put("领料单号数", noList.size());
        m.put("领料类型", head == null ? KIND_ASSEMBLY : head.pickKind());
        m.put("批次号", head == null ? 1 : head.batchNo());
        m.put("台账数", disks.size());
        m.put("状态", WoPickDocService.STATE_DONE);
        m.put("领料部门名称", head == null ? "" : str(head.deptName()));
        m.put("退料单号", backNos);
        m.put("最近退料单号", lastOf(backNos));
        m.put("已领数量", round4(picked));
        m.put("已退数量", round4(returned));
        m.put("可退数量", round4(canTotal));
        m.put("可退项数", canItems);
        m.put("出库已审批", true);
        m.put("创建时间", "");
        m.put("提交时间", "");
        return m;
    }

    /**
     * 该工单行的**已审核出库明细**(退料分摊与可退量的唯一真源;2026-12-11 方案 §3.6「实现要点 1」)。
     *
     * <p>口径:跨**所有批次、所有类型**(组装各批 + 混料各轮)—— 用户口径「退料还是根据工单行唯一确定」。
     * 每一行 = 一个 `(领料单号, 仓库, 批号)`;同一物料多批会出多行,退料按行核销。
     *
     * @param code 物料编码(空 = 全部物料)
     */
    private List<Map<String, Object>> auditedOutLines(String woNo, int line, String code) {
        StringBuilder sql = new StringBuilder(
                "SELECT ISNULL(l.材料编码,N'') AS 编码, ISNULL(l.材料名称,N'') AS 名称,"
                        + " ISNULL(l.规格型号,N'') AS 规格, ISNULL(l.计量单位,N'') AS 单位,"
                        + " ISNULL(l.仓库,N'') AS 仓库, ISNULL(l.仓库编码,N'') AS 仓库编码,"
                        + " ISNULL(l.批号,N'') AS 批号, ISNULL(l.数量,0) AS 数量, ISNULL(l.单价,0) AS 单价,"
                        + " h.单据编号 AS 领料单号, ISNULL(h.领料类型,N'') AS 领料类型,"
                        + " ISNULL(l.行号,N'') AS 行号"
                        + " FROM dbo.bl_material_out l"
                        + " JOIN dbo.bd_material_out h ON h.单据编号 = l.单据编号"
                        + " JOIN dbo.yj_doc_status s ON s.panel_code = N'MATERIAL_OUT' AND s.doc_no = h.单据编号"
                        + " WHERE h.加工单号 = ? AND h.工单行号 = ?"
                        + "   AND ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(s.shr,N'') <> N''"
                        + "   AND ISNULL(l.数量,0) > 0");
        List<Object> args = new ArrayList<>();
        args.add(woNo);
        args.add(line);
        String c = str(code);
        if (!c.isEmpty()) {
            sql.append(" AND ISNULL(l.材料编码,N'') = ?");
            args.add(c);
        }
        sql.append(" ORDER BY h.单据编号, TRY_CAST(l.行号 AS int), l.id");
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            Map<String, Object> m = new LinkedHashMap<>(r);
            out.add(m);
        }
        return out;
    }

    /**
     * 该工单行某物料在某 (仓库, 批号) 上**已退多少**(累计)。
     *
     * <p>2026-12-11:核销键从 `(领料单号, 物料, 仓库, 批号)` 改成
     * **`(工单号, 工单行号, 物料, 仓库, 批号)`** —— 因为退料现在按工单行分摊,
     * 退回的料可能来自该工单行的**另一张**单;若仍按领料单号核,同一批料会被看成"没退过"从而多退。
     */
    private double returnedQtyOfTarget(String woNo, int line, String code, String wh, String lot) {
        if (code == null || code.isBlank()) return 0;
        try {
            Double n = jdbc.queryForObject(
                    "SELECT ISNULL(SUM(退料数量),0) FROM dbo.wo_pick_return"
                            + " WHERE 工单号 = ? AND 工单行号 = ? AND 物料编码 = ?"
                            + "   AND ISNULL(仓库,N'') = ? AND ISNULL(批号,N'') = ?"
                            + "   AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Double.class, woNo, line, code, wh == null ? "" : wh, lot == null ? "" : lot);
            return round4(n == null ? 0 : n);
        } catch (RuntimeException e) {
            log.debug("退料台账不可用(迁移未执行?)已退数量按 0 计:{}", e.getMessage());
            return 0;
        }
    }

    /**
     * 退料对象的解析(2026-12-11 方案 §11.2):入参由 `{id}` 改成 `{woNo, line}`,
     * **兼容**老的 `{id}`(按那张台账的工单行)。
     */
    private record ReturnTarget(String woNo, int line) { }

    private ReturnTarget resolveReturnTarget(Map<String, Object> body) {
        String woNo = str(body.get("woNo"));
        int line = toInt(body.get("line"));
        if (!woNo.isEmpty()) return new ReturnTarget(woNo, line);
        long id = toLong(body.get("id"));
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        return new ReturnTarget(d.woNo(), d.woLine());
    }

    /**
     * 退料页取数(2026-12-11 新增,替代退料页里用的 `/doc`)。
     *
     * <p>为什么退料页不能再用 `/doc`:那是**一张台账**的明细;而退料现在是"一个工单行"的整体,
     * 跨了组装各批 + 混料各轮。按单看会漏掉别的批次,现场以为"这批没领过"。
     *
     * <p>返回结构与 `/doc` 的 `领料明细` 对齐(`行号/编码/名称/规格/单位/仓库/仓库编码/批号/数量/已退数量/
     * 可退数量`),所以退料页的行模型(mobileReturn.toReturnRows)不用改。
     *
     * @param id    台账主键(兼容老链接;给了就在它所属的工单行里退)
     * @param woNo  工单号(优先)
     * @param line  工单行号
     */
    @GetMapping("/returnDoc")
    public ApiResult<Map<String, Object>> returnDoc(@RequestParam(required = false) Long id,
                                                    @RequestParam(required = false) String woNo,
                                                    @RequestParam(required = false) Integer line) {
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_RETURN, PANEL_SELF);
        requireLedger();
        Map<String, Object> body = new LinkedHashMap<>();
        if (id != null && id > 0) body.put("id", id);
        body.put("woNo", str(woNo));
        body.put("line", line == null ? 0 : line);
        ReturnTarget t = resolveReturnTarget(body);
        if (t.woNo().isEmpty()) throw new IllegalArgumentException("没有指定工单行:请从「生产退料」列表点进来");

        List<Map<String, Object>> lines = auditedOutLines(t.woNo(), t.line(), "");
        if (lines.isEmpty()) {
            throw new IllegalStateException("工单 " + t.woNo() + " 第 " + t.line()
                    + " 行还没有**已审核**的生产领料单,不能退料:请先让仓管在「生产领料单」里审核通过(审核才扣库存)");
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        int idx = 0;
        double pickedSum = 0, returnedSum = 0, canSum = 0;
        for (Map<String, Object> l : lines) {
            idx++;
            double q = num(l.get("数量"));
            double r = returnedQtyOfTarget(t.woNo(), t.line(), str(l.get("编码")), str(l.get("仓库")), str(l.get("批号")));
            double can = round4(Math.max(0, q - r));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("行号", String.valueOf(idx));
            row.put("原始行号", str(l.get("行号")));
            row.put("编码", str(l.get("编码")));
            row.put("名称", str(l.get("名称")));
            row.put("规格", str(l.get("规格")));
            row.put("单位", str(l.get("单位")));
            row.put("仓库", str(l.get("仓库")));
            row.put("仓库编码", str(l.get("仓库编码")));
            row.put("批号", str(l.get("批号")));
            row.put("数量", round4(q));      // 退料页把 数量 当"已领"
            row.put("已退数量", r);
            row.put("可退数量", can);
            row.put("领料单号", str(l.get("领料单号")));
            row.put("领料类型", str(l.get("领料类型")));
            rows.add(row);
            pickedSum += q;
            returnedSum += r;
            canSum += can;
        }

        Map<String, Object> view = returnTargetView(t.woNo(), t.line(), "");
        Map<String, Object> out = new LinkedHashMap<>();
        if (view != null) out.putAll(view);
        out.put("工单号", t.woNo());
        out.put("工单行号", t.line());
        out.put("领料明细", rows);
        out.put("物料项数", rows.size());
        out.put("已领项数", rows.size());
        out.put("已领数量合计", round4(pickedSum));
        out.put("已退数量合计", round4(returnedSum));
        out.put("可退数量合计", round4(canSum));
        out.put("退料明细", List.of());
        out.put("工单", jdbc.queryForList(
                "SELECT TOP 1 ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号,"
                        + " ISNULL(p.jldw,N'') AS 计量单位, ISNULL(p.scx,N'') AS 生产线,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量"
                        + " FROM dbo.plang p WHERE p.pl_no = ? AND p.pl_xc = ?", t.woNo(), t.line())
                .stream().findFirst().orElse(Map.of()));
        return ApiResult.ok(out);
    }

    /**
     * 扫物料码 → 返回"这个料还能退多少"(累计可退 = 已领 − 已退,方案 §3.6)。
     *
     * <p>**只有已审核的出库明细能退** —— 没领的料退什么?这也是服务端的硬闸门,
     * 不靠界面挡(界面挡不住直接调接口)。
     *
     * @param body {woNo, line, code}(兼容 {id, code})
     */
    @PostMapping("/returnScan")
    public ApiResult<Map<String, Object>> returnScan(@RequestBody Map<String, Object> body) {
        // 2026-11-18:退料独立成面板(MOBILE_RETURN)后,只授了新面板、没授「生产领料」的角色
        //   也必须能用这两个端点 ⇒ 两个面板码任一可见即放行(动作词仍是 pick)。
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_RETURN, PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "扫码核销", "pick");
        requireLedger();
        String code = str(body.get("code"));
        if (code.isEmpty()) throw new IllegalArgumentException("请先扫描或输入物料编码");
        ReturnTarget t = resolveReturnTarget(body);

        List<Map<String, Object>> outLines = auditedOutLines(t.woNo(), t.line(), code);
        if (outLines.isEmpty()) {
            throw new IllegalStateException("物料 " + code + " 不在工单 " + t.woNo() + " 第 " + t.line()
                    + " 行的已审核领料里:请核对是否扫错了料");
        }
        // 同一物料在出库单上可能有多行(不同 仓库/批号、甚至不同批次/轮次)⇒ 逐行核可退量,
        // 并把「这批还能退多少」一并回给前端(现场按批退,不能把 A 批的退料记到 B 批上)。
        double picked = 0, returned = 0, canReturn = 0;
        List<Map<String, Object>> batchView = new ArrayList<>();
        for (Map<String, Object> line : outLines) {
            double q = num(line.get("数量"));
            double r = returnedQtyOfTarget(t.woNo(), t.line(), code, str(line.get("仓库")), str(line.get("批号")));
            double c = round4(Math.max(0, q - r));
            picked += q;
            returned += r;
            canReturn += c;
            Map<String, Object> b = new LinkedHashMap<>();
            b.put("仓库", str(line.get("仓库")));
            b.put("仓库编码", str(line.get("仓库编码")));
            b.put("批号", str(line.get("批号")));
            b.put("领料单号", str(line.get("领料单号")));
            b.put("已领数量", round4(q));
            b.put("已退数量", round4(r));
            b.put("可退数量", c);
            batchView.add(b);
        }
        picked = round4(picked);
        returned = round4(returned);
        canReturn = round4(canReturn);
        Map<String, Object> first = outLines.get(0);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编码", code);
        out.put("名称", str(first.get("名称")));
        out.put("规格", str(first.get("规格")));
        out.put("单位", str(first.get("单位")));
        out.put("仓库", str(first.get("仓库")));
        out.put("仓库编码", str(first.get("仓库编码")));
        out.put("批号", str(first.get("批号")));
        out.put("工单号", t.woNo());
        out.put("工单行号", t.line());
        out.put("已领数量", picked);
        out.put("已退数量", returned);
        // 累计可退 —— 前端输入框的 max,后端提交时再校验一次
        out.put("可退数量", canReturn);
        out.put("可退", canReturn > 0);
        // 批次明细:仓库 / 批号 / 已领 / 已退 / 可退(前端列出来,提交时按这个顺序自动分配)
        out.put("批次明细", batchView);
        return ApiResult.ok(out);
    }

    /**
     * 提交退料:为本次退料生成一张**生产退料单**(业务类型「生产退料」),**状态保持草稿**。
     *
     * <p>🔴 2026-11-18 用户口径:「生产退料单怎么自动审批了,所有生成的单都要是草稿状态」——
     * 生成后**不再**自动审核,库存等仓管在「生产退料单」面板点「审核」时才入账
     * (与生产领料单"提交只建单、仓管审核才过账"完全同一口径)。
     *
     * <p>用户口径:「退多少生多少」(2026-10-30)+
     * 「手机扫码的生产退料扫码后退料后填入的单据从其他入库改成生产退料单」(2026-11-13)。
     * 一张退料单可以一次退多个料(前端把本次要退的几项一起提交),
     * 明细逐行落 {@code bl_material_ret},台账逐行落 {@code wo_pick_return}。
     *
     * <p>与领料单的对应关系(2026-11-13 追加用户口径「生产退料要有工单号和工单行号」):
     * 单头写 **工单号(物理列 加工单号)+ 工单行号**,并把来源领料单号写进备注,
     * 这样在金蝶侧(生产退料单 inv_pick_ret)与 MES 侧都能按工单追溯。
     *
     * @param body {woNo, line, items:[{code, qty, 批号?, 仓库?}]}(兼容老的 {id, items})
     * @return {退料单号, 明细:[{code,qty}], 合计数量}
     */
    @PostMapping("/submitReturn")
    public ApiResult<Map<String, Object>> submitReturn(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.MOBILE_RETURN, PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "扫码核销", "pick");
        requireLedger();

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = body.get("items") instanceof List<?> l
                ? (List<Map<String, Object>>) l : List.of();
        if (items.isEmpty()) throw new IllegalArgumentException("请先扫码并填写退料数量");

        // 2026-12-11:退料对象 = **一个工单行**(方案 §3.6);老调用传 {id} 时按那张台账的工单行
        ReturnTarget t = resolveReturnTarget(body);
        // 硬闸门:该工单行必须有**已审核**的出库明细(库存是审核那一刻才扣的,没审核就退 = 凭空加库存)
        if (auditedOutLines(t.woNo(), t.line(), "").isEmpty()) {
            throw new IllegalStateException("工单 " + t.woNo() + " 第 " + t.line()
                    + " 行还没有已审核的生产领料单,不能退料:请先让仓管在「生产领料单」里审核通过(审核才扣库存)");
        }
        String user = currentUserName();

        // ① 逐项校验 + **按出库行(仓库+批号)分摊**(2026-11-24)
        //
        // 用户口径:「出库单和入库单要做到不同批次号和仓库是分开记录明细的」——
        // 退料单是入库方向的那张单,同样必须逐批逐仓出行。
        // 现场一次退 5 件,这 5 件可能就是 A 批 3 件 + B 批 2 件:分摊按出库行的**可退余量**
        // 依次取(扫到的码带批号时,那一批排最前),每一笔落一行明细、一笔退料台账。
        // 🔴 2026-12-11:分摊范围 = 该**工单行**的全部已审核出库行(跨批次、跨类型,方案 §3.6 要点 2/4)。
        List<Map<String, Object>> lines = new ArrayList<>();
        double total = 0;
        for (Map<String, Object> it : items) {
            String code = str(it.get("code"));
            double qty = round4(num(it.get("qty")));
            if (code.isEmpty() || qty <= 0) continue;
            List<Map<String, Object>> outLines = auditedOutLines(t.woNo(), t.line(), code);
            if (outLines.isEmpty()) throw new IllegalStateException("物料 " + code + " 不在这个工单行的已审核领料里");

            // 每行还能退多少
            Map<Map<String, Object>, Double> canOf = new LinkedHashMap<>();
            double canAll = 0;
            for (Map<String, Object> line : outLines) {
                double q = num(line.get("数量"));
                double r = returnedQtyOfTarget(t.woNo(), t.line(), code, str(line.get("仓库")), str(line.get("批号")));
                double c = round4(Math.max(0, q - r));
                canOf.put(line, c);
                canAll = round4(canAll + c);
            }
            if (qty > canAll + 0.0001) {
                throw new IllegalStateException("物料 " + code + " 可退只剩 " + fmtQty(canAll)
                        + "(已领 " + fmtQty(sumOf(outLines, "数量")) + " − 已退 "
                        + fmtQty(round4(sumOf(outLines, "数量") - canAll)) + "),本次要退 " + fmtQty(qty));
            }

            // 分配顺序:扫到的码带批号/仓库 ⇒ 那一批排最前;其余按出库行序(先进先出)
            String preferLot = str(it.get("批号"));
            String preferWh = str(it.get("仓库"));
            List<Map<String, Object>> order = new ArrayList<>(outLines);
            if (!preferLot.isEmpty() || !preferWh.isEmpty()) {
                order.sort((a, b) -> {
                    int ra = rankOf(a, preferLot, preferWh), rb = rankOf(b, preferLot, preferWh);
                    return Integer.compare(ra, rb);
                });
            }
            double left = qty;
            for (Map<String, Object> line : order) {
                if (left <= 0.00005) break;
                double c = canOf.getOrDefault(line, 0d);
                if (c <= 0.00005) continue;
                double take = round4(Math.min(c, left));
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("编码", code);
                row.put("名称", str(line.get("名称")));
                row.put("规格", str(line.get("规格")));
                row.put("单位", str(line.get("单位")));
                row.put("仓库", str(line.get("仓库")));
                row.put("仓库编码", str(line.get("仓库编码")));
                row.put("批号", str(line.get("批号")));
                // 这一笔是从**哪张领料单**的哪一批退出来的 —— 退料台账要按它记(方案 §3.6 要点 5)
                row.put("来源领料单号", str(line.get("领料单号")));
                row.put("数量", take);
                // 2026-11-13:退料单要带**领料行的出库单价**(金蝶 inv_pick_ret 行有 price/cost)。
                //   ⚠ 必须从出库行 line 取 —— ② 段读 l.get("单价") 才不会是 0。
                row.put("单价", num(line.get("单价")));
                lines.add(row);
                total = round4(total + take);
                left = round4(left - take);
            }
            if (left > 0.00005) {
                throw new IllegalStateException("物料 " + code + " 还有 " + fmtQty(left)
                        + " 没分摊到批号上(可能被别人同时退了),请刷新后重试");
            }
        }
        if (lines.isEmpty()) throw new IllegalArgumentException("退料数量必须大于 0");

        // 这批退料涉及的来源单号(可能多个 —— 跨批次/跨类型退款,方案 §3.6 表格最后一行)
        List<String> srcNos = new ArrayList<>();
        for (Map<String, Object> l : lines) {
            String no = str(l.get("来源领料单号"));
            if (!no.isEmpty() && !srcNos.contains(no)) srcNos.add(no);
        }

        // ② 建**生产退料单**(MATERIAL_RET;字段按金蝶 inv_pick_ret 口径:材料编码/材料名称/数量/单价/仓库)
        String today = java.time.LocalDate.now().toString();
        List<Map<String, Object>> backItems = new ArrayList<>();
        for (int i = 0; i < lines.size(); i++) {
            Map<String, Object> l = lines.get(i);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("行号", String.valueOf(i + 1));
            item.put("材料编码", str(l.get("编码")));
            item.put("材料名称", str(l.get("名称")));
            item.put("规格型号", str(l.get("规格")));
            item.put("计量单位", str(l.get("单位")));
            if (!str(l.get("仓库")).isEmpty()) item.put("仓库", str(l.get("仓库")));
            if (!str(l.get("仓库编码")).isEmpty()) item.put("仓库编码", str(l.get("仓库编码")));
            // ⚠ 「批次号」是面板标签(物理列 批号):写 "批号" 会被 ButtonService 当未知键丢弃,
            //   生产退料单的明细批号就永远是 NULL(那正是"入库单看不出退的是哪一批"的根因)。
            if (!str(l.get("批号")).isEmpty()) item.put("批次号", str(l.get("批号")));
            item.put("数量", num(l.get("数量")));
            // 单价/金额:退料按**领料时的出库单价**退回(领料行里带,拿不到就留空 →
            //   StockLedgerService 按 金额=单价×数量 记 0,与旧「其他入库」口径一致,不臆造成本)
            double price = num(l.get("单价"));
            if (price > 0) {
                item.put("单价", price);
                item.put("金额", round4(price * num(l.get("数量"))));
            }
            item.put("明细备注", "生产退料:退自领料单 " + str(l.get("来源领料单号"))
                    + "(工单 " + t.woNo() + " 第 " + t.line() + " 行)");
            backItems.add(item);
        }
        Map<String, Object> backForm = new LinkedHashMap<>();
        backForm.put("单据日期", today);
        // 🔴 2026-11-24 用户口径:「生产退料要补单号,生产退料没有单号,生产领料才有。」
        //   改造前这里传的是 `单据编号 = ""` —— 那是**面板字段**,不是 saveDoc 认的单据标识:
        //   运气好按钮服务自己补号,运气不好(字段名对不上/被清空)落库就是空号,
        //   打印纸面的「No」也是空的。现在与生产领料单**同一口径**:先生成号再建单,
        //   单号当场回给手机端(抬头「退料单号」+ 提交即打印都用它)。
        String backNo = formNo.next(panelPrefix(PANEL_BACK, "TL"), user);
        backForm.put("编号", backNo);
        backForm.put("业务类型", BIZ_BACK);
        // 🔴 2026-11-13 用户口径「生产退料要有工单号和工单行号」:
        //   ⚠ 面板显示名是「工单号」(物理列仍是 加工单号),而 ButtonService.save 是**按面板标签**取值的
        //   ⇒ 这里必须写 "工单号";写 "加工单号" 会被静默丢弃(实测存进去是 NULL)。
        backForm.put("工单号", t.woNo());
        backForm.put("工单行号", t.line());
        // 2026-12-01 用户口径「这个名字要对齐」:领用人存**姓名**(与其他退料那条链路一致),
        //   经手人编码存**员工编码**(bs_emp,转ERP 用),不再把账号塞进这两列。
        String backEmpName = realNameOf(user);
        backForm.put("领用人", backEmpName);
        String backEmpCode = empCodeOf(backEmpName);
        if (!backEmpCode.isEmpty()) backForm.put("经手人编码", backEmpCode);
        // 退料部门 = **当前账号所属部门**(2026-11-24 用户口径「扫码填表关联领料部门,
        //   领料部门根据账号所属部门来填入」)。标签是「退料部门」,物理列仍是 部门编码(参照 DEPT)。
        Dept backDept = deptOf(user);
        if (backDept.present()) {
            backForm.put("退料部门", backDept.code());
            backForm.put("部门id", String.valueOf(backDept.id()));
        }
        // 备注按用户口径「写好备注」;2026-12-11:合并了多张领料单时**列出全部来源单号**(方案 §3.6)
        backForm.put("备注", "【生产退料】退自领料单 " + String.join(",", srcNos)
                + ";工单 " + t.woNo() + " 第 " + t.line() + " 行"
                + ";本次退料 " + lines.size() + " 行,合计 " + fmtQty(total));
        backForm.put("detail", Map.of("items", backItems));

        String savedNo = saveDoc(PANEL_BACK, backForm);
        // 兜底:按钮服务若因任何原因没沿用预取号,以它实际落库的号为准(两组号不会同时存在)
        if (savedNo != null && !savedNo.isBlank()) backNo = savedNo;

        // ③ 🔴 2026-11-18 用户口径「生产退料单怎么自动审批了,所有生成的单都要是草稿状态」:
        //   手机提交只生成**草稿**,审核是仓管在「生产退料单」面板点「审核」时的事,
        //   过账(`StockLedgerService.postIn(MATERIAL_RET,…)`)仍在那一步发生。
        //   ⇒ 不要在这里恢复智能审核:草稿被作废时 {@code ButtonService.voidDoc} 会把下面
        //     第 ④ 步写的退料台账一并放回可退量。

        // ④ 退料台账:一行 = 一次退料(这是"已退数量"的唯一真源)
        //   ⚠ 写在这里(而不是审核时):手机端"可退量 = 已领 − 已退"必须**提交即扣**,
        //     否则两个操作员能先后把同一批料各退一遍。仓管作废这张草稿时台账会被放回。
        //   领料单号 = **该笔实际退自哪张单**(跨批次/多轮时可能各不同;方案 §3.6 要点 5)。
        for (Map<String, Object> l : lines) {
            jdbc.update("INSERT INTO dbo.wo_pick_return"
                            + " (领料单号, 工单号, 工单行号, 物料编码, 物料名称, 计量单位, 仓库, 批号,"
                            + "  退料数量, 退料单号, 退料人, 退料时间, 备注,"
                            + "  asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),?,?,SYSDATETIME(),?,SYSDATETIME(),'N')",
                    str(l.get("来源领料单号")), t.woNo(), t.line(), str(l.get("编码")), str(l.get("名称")),
                    str(l.get("单位")), str(l.get("仓库")), str(l.get("批号")),
                    num(l.get("数量")), backNo, user,
                    "退自领料单 " + str(l.get("来源领料单号")), user, user);
        }

        // ⑤ 单据上挂个退料单号,让人从这张领料单能看到"退过料了"
        //    (台账 wo_pick_doc 的退料单号:多次退料就追加,用逗号分隔)。
        //    2026-12-11:同一工单行可能有多张台账 ⇒ **每张都挂**,否则只有第一张显示含退料。
        for (WoPickDocService.PickDoc d : docs.listActive(t.woNo(), t.line())) {
            docs.appendReturnNo(d.id(), backNo, user);
        }

        // ⑥ 回执:剩余可退(按物料汇总,逐行的明细在「批次明细」里)
        List<Map<String, Object>> remain = new ArrayList<>();
        Map<String, Boolean> done = new LinkedHashMap<>();
        for (Map<String, Object> l : lines) {
            String code = str(l.get("编码"));
            if (done.containsKey(code)) continue;
            done.put(code, true);
            double picked = 0, returned = 0;
            for (Map<String, Object> x : auditedOutLines(t.woNo(), t.line(), code)) {
                picked += num(x.get("数量"));
                returned += returnedQtyOfTarget(t.woNo(), t.line(), code,
                        str(x.get("仓库")), str(x.get("批号")));
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("编码", code);
            m.put("已领数量", round4(picked));
            m.put("已退数量", round4(returned));
            m.put("可退数量", round4(Math.max(0, picked - returned)));
            remain.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("退料单号", backNo);
        out.put("工单号", t.woNo());
        out.put("工单行号", t.line());
        out.put("明细", lines);
        out.put("来源领料单号", srcNos);
        out.put("合计数量", total);
        out.put("剩余", remain);
        out.put("单据状态", "草稿");
        out.put("说明", "已生成生产退料单 " + backNo + "(草稿,待仓管在「生产退料单」里审核后入库)");
        return ApiResult.ok(out);
    }

    /**
     * 生产领料单是否已被审核(仓管审批过)。
     *
     * <p>判据取 {@code yj_doc_status.shr}(审核人)非空 —— 那是全系统审核的唯一留痕口径;
     * 不能只看单据存不存在:提交后单子就存在了,但还没审批。
     *
     * <p>2026-12-11 起退料改为按**工单行**判定(见 {@link #auditedOutLines}),
     * 「一单已审核」这个单点判据只剩退料校验的底层与 {@code /doc} 的「出库已审批」在用。
     */
    private boolean isMaterialOutAudited(String outNo) {
        if (outNo == null || outNo.isBlank()) return false;
        try {
            List<String> shr = jdbc.queryForList(
                    "SELECT ISNULL(shr,N'') FROM dbo.yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                    String.class, PANEL_OUT, outNo);
            return !shr.isEmpty() && !shr.get(0).isBlank();
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** 领料单里找某一物料的明细行 */
    private Map<String, Object> pickLineOf(String outNo, String code) {
        Map<String, Object> hit = null;
        for (Map<String, Object> it : linesOf(outNo, "pick")) {
            if (code.equals(str(it.get("编码")))) { hit = it; break; }
        }
        return hit;
    }

    /**
     * 该领料单上某物料**已退多少**(累计;领料详情页「领料明细」的 已退数量 用它)。
     *
     * <p>唯一真源 = {@code wo_pick_return}(作废的退料不计)。**不查退料单明细** ——
     * 那是物料的账面流水,按 (领料单, 物料) 去数它既慢又容易被手改的单据带偏。
     *
     * <p>⚠ 2026-12-11:退料改为按**工单行**核销后,权威判据是
     * {@link #returnedQtyOfTarget}(工单号+行号+物料+仓库+批号);本方法只用于**领料详情页**按单显示,
     * 退料页与可退量一律走 target 口径 —— 两处口径不能混(按单核会漏算从别的批次退回来的同一批料)。
     */
    private double returnedQtyOf(String outNo, String code) {
        if (outNo == null || outNo.isBlank()) return 0;
        try {
            Double n = jdbc.queryForObject(
                    "SELECT ISNULL(SUM(退料数量),0) FROM dbo.wo_pick_return"
                            + " WHERE 领料单号 = ? AND 物料编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Double.class, outNo, code);
            return round4(n == null ? 0 : n);
        } catch (RuntimeException e) {
            log.debug("退料台账不可用(迁移未执行?)已退数量按 0 计:{}", e.getMessage());
            return 0;
        }
    }

    /**
     * 某物料在**某仓库某批次上**已退多少(累计;2026-11-24 拆行后按行核销)。
     *
     * <p>唯一真源 = {@code wo_pick_return}(作废的退料不计)。仓库/批号按**名称**匹配 ——
     * 出库行与退料台账写的是同一个仓库名({@code 仓库}),批号可以是空串(无批次物料)。
     */
    private double returnedQtyOfLine(String outNo, String code, String wh, String lot) {
        if (outNo == null || outNo.isBlank()) return 0;
        try {
            Double n = jdbc.queryForObject(
                    "SELECT ISNULL(SUM(退料数量),0) FROM dbo.wo_pick_return"
                            + " WHERE 领料单号 = ? AND 物料编码 = ?"
                            + "   AND ISNULL(仓库,N'') = ? AND ISNULL(批号,N'') = ?"
                            + "   AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Double.class, outNo, code, wh == null ? "" : wh, lot == null ? "" : lot);
            return round4(n == null ? 0 : n);
        } catch (RuntimeException e) {
            log.debug("退料台账不可用(迁移未执行?)已退数量按 0 计:{}", e.getMessage());
            return 0;
        }
    }

    /** 部门编码 → 部门名称(单据详情显示"领料部门"用;查不到就回空串) */
    private String deptNameOf(String code) {
        if (code == null || code.isBlank()) return "";
        try {
            List<String> n = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(部门名称,N'') FROM dbo.bs_dept WHERE 部门编码 = ?", String.class, code);
            return n.isEmpty() ? "" : n.get(0);
        } catch (RuntimeException e) {
            return "";
        }
    }

    /** 逗号分隔的一串单号里的**最后一个**(退料单号多次退料时追加,取最近那张) */
    private static String lastOf(String csv) {
        if (csv == null || csv.isBlank()) return "";
        String last = "";
        for (String p : csv.split("[,，]")) if (!p.isBlank()) last = p.trim();
        return last;
    }

    /** 分配优先级:码里带了批号/仓库 ⇒ 匹配的排最前(0),其余原序(1) */
    private static int rankOf(Map<String, Object> line, String preferLot, String preferWh) {
        boolean lotOk = preferLot.isEmpty() || preferLot.equals(str(line.get("批号")));
        boolean whOk = preferWh.isEmpty() || preferWh.equals(str(line.get("仓库")));
        return lotOk && whOk ? 0 : 1;
    }

    /** 一组明细里某键的合计(只用于提示文案) */
    private static double sumOf(List<Map<String, Object>> list, String key) {
        double t = 0;
        for (Map<String, Object> r : list) t += num(r.get(key));
        return round4(t);
    }
    /**
     * 把「批次串」并进原有的明细备注,而不是覆盖它。
     *
     * <p>原备注里可能带着生单时写的 **BOM 需求**(「…(需求 3)」),那是 {@link #bomUsageOf} 的取数依据 ——
     * 一旦被批次串冲掉,前端默认领用数量就会退化成库存上限(2026-10-30 实测:需求 3 → 默认 12000)。
     *
     * <p>幂等:原备注里已经有同一条批次串(或前缀相同)时**替换而不是追加**,
     * 否则反复写入会越堆越长(用户改几次数量就变成长串)。
     *
     * @param old  原备注
     * @param note 本次的批次串(如「领料批次:无批次=3」)
     * @return 合并后的备注:「原备注;批次串」
     */
    /**
     * 把实领数量写进**领料明细**(wo_pick_line),并把本次的 **仓库+批号 分摊**
     * 逐笔落进批次台账 {@code wo_pick_batch}(2026-11-24)。
     *
     * <p>只用于**未完成**的领料单 —— 这时还没有生产领料单,明细的唯一载体就是这张表。
     * 提交时 {@link #submit} 会据此生成正式的生产领料单,并**按分摊拆成多行明细**。
     *
     * <p>🔴 2026-11-24 用户口径:「出库单和入库单要做到不同批次号和仓库是分开记录明细的」
     * ⇒ 以前这里只把**第一条批号**写进「批号」列、其余批次串成一串塞进「明细备注」,
     * 于是审核过账时只有第一个批次的账被扣、其它批次/仓库的货纹丝不动(现场表现:
     * "料领了但库存没扣"或"另一个仓的货被算少了")。现在分摊逐笔存表,提交时逐笔行。
     *
     * @param outNo      领料单号(wo_pick_doc.领料单号)
     * @param line       行号
     * @param qty        实领数量(分摊合计必须等于它)
     * @param note       批次串(写进明细备注留痕,人看的)
     * @param allocs     本次分摊 [{仓库,仓库编码,批号,数量}];空 = 按本行仓库一整笔
     * @param code       物料编码(兜底定位:行号对不上时按物料找)
     */
    private void writeQtyToPickLine(String outNo, String line, double qty, String note,
                                    List<Map<String, Object>> allocs, String code) {
        // 先定位这一行(行号优先;老数据行号可能不规范,退回按物料编码)
        List<Map<String, Object>> hit = jdbc.queryForList(
                "SELECT TOP 1 x.id, ISNULL(x.单头id,0) AS 单头id, ISNULL(x.明细备注,N'') AS 备注,"
                        + " ISNULL(x.仓库,N'') AS 仓库, ISNULL(x.仓库编码,N'') AS 仓库编码"
                        + " FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id"
                        + " WHERE d.领料单号 = ? AND ISNULL(x.asp_cancel,'N') <> 'Y'"
                        + "   AND (x.行号 = ? OR x.物料编码 = ?)"
                        + " ORDER BY CASE WHEN x.行号 = ? THEN 0 ELSE 1 END, x.id",
                outNo, line, code, line);
        if (hit.isEmpty()) return;
        Map<String, Object> row = hit.get(0);
        long lineId = toLong(row.get("id"));
        long docId = toLong(row.get("单头id"));
        String oldNote = str(row.get("备注"));
        String merged = mergeNote(oldNote, note);

        // 批号列:拆批后本行只记第一条(完整分摊在 wo_pick_batch;单据明细提交时才逐批拆行)
        String lot = "";
        for (Map<String, Object> a : allocs) {
            String l = str(a.get("批号"));
            if (!l.isEmpty()) { lot = l; break; }
        }
        if (lot.isEmpty()) {
            jdbc.update("UPDATE dbo.wo_pick_line SET 实领数量 = ?, 明细备注 = ?,"
                    + " asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                    qty, merged, currentUserName(), lineId);
        } else {
            jdbc.update("UPDATE dbo.wo_pick_line SET 实领数量 = ?, 明细备注 = ?, 批号 = ?,"
                    + " asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                    qty, merged, lot, currentUserName(), lineId);
        }

        // 分摊:没有批次信息(老前端/没扫到批号)时按"本行仓库 + 无批号"记一整笔,
        // 这样提交时至少有一条明细、数量对得上(与改造前行为一致)。
        List<Map<String, Object>> effective = allocs.isEmpty()
                ? List.of(allocOf(str(row.get("仓库")), str(row.get("仓库编码")), "", qty))
                : allocs;
        pickBatches.replace(lineId, docId, code, effective, currentUserName());
    }

    /** 分摊项(与前端 batches 同键名) */
    private static Map<String, Object> allocOf(String wh, String whCode, String lot, double qty) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("仓库", wh);
        m.put("仓库编码", whCode);
        m.put("批号", lot);
        m.put("数量", qty);
        return m;
    }

    /**
     * 前端传来的 {@code batches} → 分摊列表(过滤数量 ≤0、去重同 仓库+批号 相加)。
     *
     * <p>⚠ 合计**必须等于**本次写入的数量:不等就是前端拆批算错了,宁可让现场重扫一遍,
     * 也不能把"领 10 件只记了 6 件的批次"这种账写进库(那种账事后谁也说不清)。
     */
    private List<Map<String, Object>> parseAllocs(Object batchesRaw, double qty, String code) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (!(batchesRaw instanceof List<?> list) || list.isEmpty()) return out;
        Map<String, Map<String, Object>> byKey = new LinkedHashMap<>();
        for (Object o : list) {
            if (!(o instanceof Map)) continue;
            @SuppressWarnings("unchecked")
            Map<String, Object> b = (Map<String, Object>) o;
            double q = num(b.get("数量"));
            if (q <= 0) continue;
            String wh = str(b.get("仓库"));
            String whCode = str(b.get("仓库编码"));
            String lot = str(b.get("批号"));
            String key = wh + "\u0001" + lot;
            Map<String, Object> exist = byKey.get(key);
            if (exist == null) {
                byKey.put(key, allocOf(wh, whCode, lot, q));
            } else {
                exist.put("数量", round4(num(exist.get("数量")) + q));
            }
        }
        out.addAll(byKey.values());
        double sum = 0;
        for (Map<String, Object> a : out) sum += num(a.get("数量"));
        if (!out.isEmpty() && Math.abs(round4(sum) - round4(qty)) > 0.0001) {
            throw new IllegalStateException("物料 " + code + " 的批次分摊合计 " + fmtQty(sum)
                    + " 与本次领料数量 " + fmtQty(qty) + " 不一致:请重新扫码(批次可能已被别人占用),再填数量");
        }
        return out;
    }

    private static String mergeNote(String old, String note) {
        String base = old == null ? "" : old.trim();
        if (note == null || note.isBlank()) return base;
        // 去掉旧备注里已有的同前缀批次段(领料批次: / 退料批次:)
        String prefix = note.startsWith("退料批次:") ? "退料批次:" : "领料批次:";
        StringBuilder keep = new StringBuilder();
        for (String seg : base.split("[;；]")) {
            String s = seg.trim();
            if (s.isEmpty()) continue;
            if (s.startsWith(prefix)) continue;     // 旧的批次段丢掉,用这次的
            if (keep.length() > 0) keep.append("; ");
            keep.append(s);
        }
        keep.append(keep.length() > 0 ? "; " : "").append(note);
        String out = keep.toString();
        // 明细备注列宽有限(nvarchar 长度视表而定),超长截前段保住需求那一截
        return out.length() > 400 ? out.substring(0, 400) : out;
    }

    /** 打/重打工单二维码:只记打印次数,内容由前端按 woQrText 同口径渲染 */
    @PostMapping("/reprint")
    public ApiResult<Map<String, Object>> reprint(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        perm.requireAnyPerm(PANEL_SELF, "打印", "print");
        requireLedger();
        long id = toLong(body.get("id"));
        WoPickDocService.PickDoc d = docs.byId(id);
        if (d == null) throw new IllegalArgumentException("没有找到这张单据(可能已作废)");
        docs.bumpPrint(id, currentUserName());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("打印", printPayload(d.woNo(), d.woLine(), d.productName(), "", d.id()));
        return ApiResult.ok(out);
    }

    /** 工单二维码内容(与 print-formats.woQrText 同一口径:公司代码@工单号@1000+行号) */
    @PostMapping("/printAck")
    public ApiResult<Void> printAck(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL_SELF);
        requireLedger();
        long id = toLong(body.get("id"));
        if (id > 0) docs.bumpPrint(id, currentUserName());
        return ApiResult.ok(null);
    }

    // ══════════════════════════ 内部取数/写数 ══════════════════════════

    /** 台账表没跑迁移时给出可读提示(不要抛成 500) */
    private void requireLedger() {
        if (!docs.tableReady()) {
            throw new IllegalStateException("配对台账表 wo_pick_doc 还没建:请先执行迁移 "
                    + "tools/migrate-wo-pick-doc-20261030.sql(两个账套都要跑)");
        }
    }

    /**
     * 已经开过单时的返回(重复扫同一工单行走这里,**不再新建**,但照样给打印载荷)。
     *
     * <p>🔴 2026-11-06 用户口径:「现在扫码后已存在的领料单,是不在打印的。但是现在是需要给他打印,
     * 只是不生成领料单」⇒ 以前这里 {@code 打印 = null},重复扫码什么都不打;
     * 现在把**那张已存在单据**的打印载荷原样返回(明细取 wo_pick_line / 生产领料单,
     * 与新建时同一个 {@code printPayload}),前端就能"只打印、不生单"。
     */
    private Map<String, Object> existingResult(WoPickDocService.PickDoc d, String woNo, int line,
                                               Map<String, Object> wo, boolean wantPrint) {
        return existingResult(d, woNo, line, wo, wantPrint, "");
    }

    /**
     * 同上,但按**领料类型**过滤 {@code 单据}(2026-12-02)。
     *
     * <p>现场只选了「组装」/「混料」其中一种时,重复扫码只要那一张 ——
     * 否则会把另一种也列进结果、还跟着打印/重打,等于又"两张一起"了。
     *
     * @param kindFilter 空 = 不过滤(老行为);否则只返回该类型的单
     */
    private Map<String, Object> existingResult(WoPickDocService.PickDoc d, String woNo, int line,
                                               Map<String, Object> wo, boolean wantPrint, String kindFilter) {
        String filter = kindFilter == null ? "" : kindFilter.trim();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("领料单号", d.outNo());
        out.put("退料单号", d.backNo());
        out.put("领料类型", d.pickKind());
        out.put("状态", d.state());
        out.put("物料项数", d.itemCount());
        out.put("重复", true);      // 前端据此提示"该工单行已经开过单,已帮你打开(并重打这张单)"
        out.put("打印", wantPrint && wo != null
                ? printPayload(woNo, line, str(wo.get("产品名称")), str(wo.get("规格型号")), d.id())
                : null);
        // 2026-11-18:同一工单行可能有**两张**单(组装 + 混料) —— 一并带回去,
        // 前端据此把两张都列出来、都能点进去(用户口径)。
        // 🔴 2026-11-18(第二轮用户报障「生成工单领料扫码时,只有组装领料自动打印,混料领料没打印出来」):
        //   这里以前只给**顶层**一个打印载荷(那是组装那张),{@code 单据} 数组里的每张单**没有**载荷
        //   ⇒ 重复扫码(已开过单)走这条路径时,前端拿不到混料那张的纸面,重打只能打组装。
        //   现在逐张给:每张单一个 {@code printPayload}(标题/领料类型/明细都按**自己**那张单取)。
        String pName = wo == null ? "" : str(wo.get("产品名称"));
        String pSpec = wo == null ? "" : str(wo.get("规格型号"));
        List<Map<String, Object>> made = new ArrayList<>();
        for (WoPickDocService.PickDoc x : docs.listActive(woNo, line)) {
            if (!filter.isEmpty() && !filter.equals(x.pickKind())) continue;   // 只列现场选的那一种
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", x.id());
            m.put("领料单号", x.outNo());
            m.put("领料类型", x.pickKind());
            m.put("状态", x.state());
            m.put("物料项数", x.itemCount());
            m.put("已领项数", x.doneCount());
            m.put("重复", true);
            m.put("打印", wantPrint && wo != null ? printPayload(woNo, line, pName, pSpec, x.id()) : null);
            made.add(m);
        }
        out.put("单据", made);
        return out;
    }

    /**
     * 解析工单行。
     *
     * <p>行号优先(用户口径「我的工单二维码带有行号的,只生成那一行的就行」);
     * 没带行号时取该工单的第一行(与工序报工 context 接口同一退化口径)。
     */
    private Map<String, Object> resolveWoLine(String woNo, int line) {
        String sql = "SELECT TOP 1 p.pl_no AS 工单号, p.pl_xc AS 工单行号, p.id AS 行id, ISNULL(p.dm,N'') AS 物料编码,"
                + " ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.jldw,N'') AS 计量单位,"
                + " ISNULL(p.scx,N'') AS 生产线, ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.lot_no,N'') AS 批号,"
                + " ISNULL(p.完工状态,N'') AS 完工状态"
                + " FROM dbo.plang p WHERE p.pl_no = ? AND ISNULL(p.asp_cancel,'N') <> 'Y'"
                + (line > 0 ? " AND p.pl_xc = ?" : "") + " ORDER BY p.pl_xc";
        List<Map<String, Object>> rows = line > 0
                ? jdbc.queryForList(sql, woNo, line)
                : jdbc.queryForList(sql, woNo);
        if (rows.isEmpty()) {
            throw new IllegalArgumentException(line > 0
                    ? "工单 " + woNo + " 没有第 " + line + " 行(或该行已作废),请核对工单二维码"
                    : "没有找到工单 " + woNo + "(已作废的单查不到)");
        }
        Map<String, Object> wo = new LinkedHashMap<>(rows.get(0));
        wo.put("仓库", "");   // plang 无仓库列:仓库由生产领料单明细的行仓库决定
        return wo;
    }

    // ⚠ 2026-11-13:原 private latestAsmBom(...) / bomDetail(...) 已删除 —— BOM 取数收口到
    //   {@link WorkOrderBomService}(临时工单用料 wo_bom 优先 → 标准组装 BOM 兜底),避免本类与
    //   WorkReportController 各写一套排序/单位兜底(2026-11-04 出过两端取到不同 BOM 版本的事故)。
    //   历史注释与口径留档见 {@link WorkOrderBomService#standardOf(String)}。

    /**
     * 保存一张草稿单,返回单号(空单号由 FormNoService 生成)。
     *
     * <p>⚠ 单号键名是 {@code 编号}:{@code ButtonService.save} 走的是
     * {@code result(no, status)} → {@code {编号, 单据状态}}(实测字段,不是「单据编号」)。
     * 三个键都兜一下,免得以后有人改了 result() 这里静默取不到单号。
     */
    @SuppressWarnings("unchecked")
    private String saveDoc(String panelCode, Map<String, Object> form) {
        Map<String, Object> res = buttons.callButton(panelCode, "保存", form, null);
        Object no = null;
        if (res != null) {
            no = res.get("编号");
            if (no == null) no = res.get("单据编号");
            if (no == null) no = res.get("docNo");
        }
        String s = no == null ? "" : String.valueOf(no).trim();
        if (s.isEmpty()) {
            throw new IllegalStateException(panelCode + " 保存成功但没有返回单号,无法建立配对台账 "
                    + "(ButtonService.save 的返回应含「编号」键)");
        }
        return s;
    }

    /**
     * 读单据明细行(领料/退料统一形态)。
     *
     * @param no 单据编号
     * @param side pick=领料 / back=退料(bl_material_ret,2026-11-13 起)
     *
     * <p>🔴 2026-11-01 改造:领料明细**按单据状态分两个数据源** ——
     * <ul>
     *   <li><b>未完成</b>(生单后、提交前):明细在 {@code wo_pick_line},
     *       此时**还没有生产领料单**(用户口径「提交后才生成生产领料单」);</li>
     *   <li><b>已完成</b>(提交后):明细就是 {@code bl_material_out}(生产领料单已生成),
     *       退料/查看都读它,历史数据也照旧。</li>
     * </ul>
     * 这样上层所有调用(扫码、写数量、提交、打印)都不用改,只换数据源。
     */
    private List<Map<String, Object>> linesOf(String no, String side) {
        if (no == null || no.isBlank()) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        if ("back".equals(side)) {
            // 2026-11-13:退料单改为「生产退料单」MATERIAL_RET ⇒ 明细读 bl_material_ret(列名与生产领料单同族)
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT id, 行号 AS 行号, ISNULL(材料编码,N'') AS 编码, ISNULL(材料名称,N'') AS 名称,"
                            + " ISNULL(规格型号,N'') AS 规格, ISNULL(计量单位,N'') AS 单位,"
                            + " ISNULL(仓库,N'') AS 仓库, ISNULL(仓库编码,N'') AS 仓库编码,"
                            + " ISNULL(数量,0) AS 数量, ISNULL(批号,N'') AS 批号, ISNULL(明细备注,N'') AS 明细备注"
                            + " FROM dbo.bl_material_ret WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST(行号 AS int), id", no)) {
                out.add(normalizeLine(r, "行号", "材料编码"));
            }
        } else if (isDraftPick(no)) {
            // 未完成:读领料明细表(此时还没有生产领料单)
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT x.id, x.行号, ISNULL(x.物料编码,N'') AS 编码, ISNULL(x.物料名称,N'') AS 名称,"
                            + " ISNULL(x.规格型号,N'') AS 规格, ISNULL(x.计量单位,N'') AS 单位,"
                            + " ISNULL(x.仓库,N'') AS 仓库, ISNULL(x.仓库编码,N'') AS 仓库编码,"
                            + " ISNULL(x.实领数量,0) AS 数量, ISNULL(x.批号,N'') AS 批号,"
                            + " ISNULL(x.明细备注,N'') AS 明细备注, ISNULL(x.需求数量,0) AS 需求数量"
                            + " FROM dbo.wo_pick_line x"
                            + " JOIN dbo.wo_pick_doc d ON d.id = x.单头id"
                            + " WHERE d.领料单号 = ? AND ISNULL(x.asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST(x.行号 AS int), x.id", no)) {
                out.add(normalizeLine(r, "行号", "物料编码"));
            }
            // 2026-11-24:每行挂上「批次明细」(本次领料跨了哪些 仓库+批号、各多少)。
            // 界面上照着它显示,提交时后端按同一份分摊拆生产领料单的明细行 —— 两处同源。
            Map<String, List<WoPickBatchService.Alloc>> allocs = pickBatches.byOutNo(no);
            for (Map<String, Object> it : out) {
                List<WoPickBatchService.Alloc> list = allocs.get(str(it.get("编码")));
                List<Map<String, Object>> view = new ArrayList<>();
                if (list != null) for (WoPickBatchService.Alloc a : list) view.add(WoPickBatchService.toView(a));
                it.put("批次明细", view);
            }
        } else {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT id, 行号, ISNULL(材料编码,N'') AS 编码, ISNULL(材料名称,N'') AS 名称,"
                            + " ISNULL(规格型号,N'') AS 规格, ISNULL(计量单位,N'') AS 单位,"
                            + " ISNULL(仓库,N'') AS 仓库, ISNULL(仓库编码,N'') AS 仓库编码,"
                            + " ISNULL(数量,0) AS 数量, ISNULL(批号,N'') AS 批号, ISNULL(明细备注,N'') AS 明细备注,"
                            + " ISNULL(单价,0) AS 单价"
                            + " FROM dbo.bl_material_out WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST(行号 AS int), id", no)) {
                out.add(normalizeLine(r, "行号", "材料编码"));
            }
        }
        return out;
    }

    /**
     * 这张领料单是否还处于「未完成」(生单后、提交前)。
     *
     * <p>它是选择明细数据源的开关:未完成 ⇒ wo_pick_line(尚无生产领料单);
     * 其余(已完成/已作废)⇒ 走 bl_material_out 的历史口径。
     */
    private boolean isDraftPick(String outNo) {
        if (outNo == null || outNo.isBlank()) return false;
        List<String> st = jdbc.queryForList(
                "SELECT ISNULL(状态,N'') FROM dbo.wo_pick_doc WHERE 领料单号 = ?", String.class, outNo);
        return !st.isEmpty() && WoPickDocService.STATE_OPEN.equals(st.get(0));
    }

    private Map<String, Object> normalizeLine(Map<String, Object> r, String lineCol, String codeCol) {
        Map<String, Object> m = new LinkedHashMap<>();
        Object rawLine = r.get(lineCol);
        m.put("行号", rawLine == null ? "" : String.valueOf(rawLine));
        m.put("原始行号", rawLine == null ? "" : String.valueOf(rawLine));
        m.put("编码", r.get("编码"));
        m.put("名称", r.get("名称"));
        m.put("规格", r.get("规格"));
        m.put("单位", r.get("单位"));
        m.put("仓库", r.get("仓库"));
        m.put("仓库编码", r.get("仓库编码"));
        m.put("数量", r.get("数量"));
        m.put("批号", r.get("批号"));
        m.put("明细备注", r.get("明细备注"));
        // 2026-11-13:退料单要按领料行的**出库单价**记金额(金蝶 inv_pick_ret 行有 price/cost),
        //   领料行没这一列时返回 null ⇒ 退料金额留 0(不臆造成本)。
        m.put("单价", r.get("单价"));
        // BOM 需求用量 —— 前端扫物料码时用它做**默认领用数量**。
        //
        // 🔴 2026-11-01:未完成的单已经改读 wo_pick_line,那里有独立的「需求数量」列,
        //   直接用它(比从备注解析可靠);已完成的历史单没有这一列,退回解析备注。
        Object needCol = r.get("需求数量");
        m.put("BOM用量", needCol != null ? num(needCol) : bomUsageOf(str(r.get("明细备注"))));
        // 半成品标记(2026-11-16):前端据此把这一行显示成「半成品·免领」、不参与进度、不可填数量
        m.put("半成品", isSemiFinished(m.get("编码")));
        // 2026-11-24:明细行主键(未完成的单 = wo_pick_line.id)。提交生成生产领料单时
        //   按它取 wo_pick_batch 的批次分摊 —— 同一物料多行时只按物料编码会张冠李戴。
        m.put("明细id", r.get("id"));
        m.put("codeCol", codeCol);
        return m;
    }

    /**
     * 从明细备注里取 BOM 需求用量。
     *
     * <p>为什么从备注解析而不是加列:领料单明细表 {@code bl_material_out} 是金蝶同步口径的表,
     * 加自有列会与 ERP 字段对账打架;而"需求多少"是**生单那一刻的快照**,写进备注正好留痕
     * (明细备注本来就允许自由文本,且现场在生产领料单里也看得到)。
     *
     * @return 需求用量;备注里没有或解析不出 → 0
     */
    private static double bomUsageOf(String note) {
        if (note == null || note.isBlank()) return 0;
        // 🔴 2026-10-30 修:正则**不能要求「需求」前面是左括号**。
        //   备注格式已经变成「…(用量 1 × 工单 300 = 需求 300)」—— 括号在最前面,
        //   「需求」前面是「= 」;旧正则 `\(需求\s*N\s*\)` 因此全部匹配失败,
        //   前端拿到 BOM用量=0 就退回库存上限(实测需求 3 变成 12000、默认领满)。
        //   改为只认「需求 <数字>)」，「需求」前不限字符,兼容新旧两种写法。
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("需求\\s*([0-9]+(?:\\.[0-9]+)?)\\s*\\)").matcher(note);
        if (!m.find()) return 0;
        try {
            return round4(Double.parseDouble(m.group(1)));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * 该物料的**可用量**批次行(2026-10-30 口径改造)。
     *
     * <h3>为什么不再是"实时结存"</h3>
     * 用户口径(本轮):「判断库存的计算是不是其他入库和材料出库审核后才可以计算的」——
     * 对,{@code kucun} 只在**审核过账**时变动(StockLedgerService),草稿不动库存。
     * 但那样一来,两张未审核的草稿可以各自领到同一个数字,审核时才突然发现不够。
     * ⇒ 显示给现场的是**可用量** = 实时结存 − **其他未审核草稿**已占用的量。
     *
     * <h3>口径</h3>
     * <ul>
     *   <li>基数:{@code v_stock_pick}(= kucun 三键结存,已过账的真账);</li>
     *   <li>扣减:同物料、同仓库、**状态为草稿**(即还没审核)的生产领料单明细数量合计;
     *       ⚠ 要排除**本单自己** —— 否则自己已填的数量会把自己挤掉,越领越少;</li>
     *   <li>不退到负数:最多减到 0(已填满的单会让可用量显示 0,不会显示负数)。</li>
     * </ul>
     *
     * <p>批次行仍按 (物料,仓库,批号) 给,{@code 现存量} 字段放的是**可用量**;
     * 批号级的占用量按"同批号优先抵扣,不够再顺延"分摊,保证各行可用量加起来等于总量。
     *
     * <p>🔴 2026-11-24 用户口径「这个手机端会涉及到多个批次号和仓库出库的问题,重点修复」:
     * 改造前这里按**领料行预填的那个仓**过滤(`AND 仓库 = ?`)⇒ 物料在别的仓有货也看不到,
     * 现场只能从这一个仓领,多仓出库等于不存在。现在**一律返回全部仓的批次行**,
     * 只把"本行仓库"排在前面(FIFO 仍按批号日期)——前端据此可以跨仓拆批。
     *
     * @param code    物料编码
     * @param wh      优先仓库(只影响排序,不再过滤;空 = 不排前)
     * @param selfNo  本单编号(排除本单自己的占用量;null/空 = 不排除)
     */
    private List<Map<String, Object>> stockRows(String code, String wh, String selfNo) {
        String sql = "SELECT 存货编码, 存货名称, 规格型号, 计量单位, 仓库, 仓库编码, 批号, 现存量"
                + " FROM dbo.v_stock_pick WHERE 存货编码 = ? AND 现存量 > 0"
                + (wh == null || wh.isBlank() ? "" : " ORDER BY CASE WHEN 仓库 = ? OR 仓库编码 = ? THEN 0 ELSE 1 END, 批号")
                + (wh == null || wh.isBlank() ? " ORDER BY 批号" : "");
        List<Map<String, Object>> rows = (wh == null || wh.isBlank())
                ? jdbc.queryForList(sql, code)
                : jdbc.queryForList(sql, code, wh, wh);

        // 其他未审核草稿已占用的量(按 **仓库+批号** 分组:2026-11-24 起多仓出库,
        // 同一批号可能同时躺在两个仓里,按批号合并会把 A 仓的占用扣到 B 仓上)
        Map<String, Double> occupied = new LinkedHashMap<>();
        try {
            String osql = "SELECT ISNULL(l.仓库,N'') AS wh, ISNULL(l.批号,N'') AS lot, SUM(ISNULL(l.数量,0)) AS qty"
                    + " FROM dbo.bl_material_out l"
                    + " JOIN dbo.bd_material_out h ON h.单据编号 = l.单据编号"
                    + " WHERE l.材料编码 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                    + "   AND ISNULL(l.数量,0) > 0"
                    + "   AND ISNULL(h.单据编号, N'') <> ?"
                    // 未审核 = 还没在 yj_doc_status 里写审核人(shr)。已审核的已经在 kucun 里扣过了,不能再扣一次。
                    + "   AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s"
                    + "                    WHERE s.panel_code = N'MATERIAL_OUT' AND s.doc_no = h.单据编号"
                    + "                      AND ISNULL(s.shr, N'') <> N'')"
                    + " GROUP BY ISNULL(l.仓库,N''), ISNULL(l.批号,N'')";
            for (Map<String, Object> r : jdbc.queryForList(osql, code, selfNo == null ? "" : selfNo)) {
                occupied.put(str(r.get("wh")) + "\u0001" + str(r.get("lot")), num(r.get("qty")));
            }
        } catch (RuntimeException e) {
            // 占用查询失败不阻断:退化为实时结存(宁可显示宽一点,也不要让扫码直接报错)
            log.debug("可用量占用查询失败,退化为实时结存:{}", e.getMessage());
        }

        // 逐行抵扣:先扣同 (仓库,批号) 的占用,再按顺序扣空批号/其它批号的剩余占用
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String lot = str(r.get("批号"));
            String whKey = str(r.get("仓库"));
            String key = whKey + "\u0001" + lot;
            double avail = num(r.get("现存量"));
            double occ = occupied.getOrDefault(key, 0d);
            if (occ > 0) {
                double take = Math.min(occ, avail);
                avail = round4(avail - take);
                occupied.put(key, round4(occ - take));
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("批号", r.get("批号"));
            m.put("仓库", r.get("仓库"));
            m.put("仓库编码", r.get("仓库编码"));
            m.put("现存量", round4(Math.max(0, avail)));
            out.add(m);
        }
        return out;
    }

    /**
     * 把某一行明细的数量写回去(草稿单可改)。
     *
     * <p>批次留痕写进明细备注(用户口径「批次处理也保留之前的」:沿用先进先出拆批,
     * 具体扣了哪些批次写在备注里,过账时按 (物料,仓库,批号) 核销)。
     */
    @SuppressWarnings("unchecked")
    private void writeQty(String panel, String no, String line, String rawLine,
                          double qty, Map<String, Object> body, String side, String code) {
        String note = "";
        Object batchesRaw = body.get("batches");
        if (batchesRaw instanceof List<?> list && !list.isEmpty()) {
            List<String> parts = new ArrayList<>();
            for (Object o : list) {
                if (!(o instanceof Map)) continue;
                Map<String, Object> b = (Map<String, Object>) o;
                double q = num(b.get("数量"));
                if (q <= 0) continue;
                parts.add((str(b.get("批号")).isEmpty() ? "无批次" : str(b.get("批号"))) + "=" + q);
            }
            if (!parts.isEmpty()) note = ("back".equals(side) ? "退料批次:" : "领料批次:") + String.join(", ", parts);
        }

        // 🔴 2026-11-01:未完成的领料单,数量写进 **wo_pick_line.实领数量**
        //   (此时还没有生产领料单,不能写 bl_material_out —— 那张单要等提交才生成)。
        // 2026-11-24:本次的 仓库+批号 分摊一并逐笔落 wo_pick_batch,提交时按它拆明细行。
        if (!"back".equals(side) && isDraftPick(no)) {
            writeQtyToPickLine(no, line, qty, note, parseAllocs(batchesRaw, qty, code), code);
            return;
        }

        // 2026-11-13:退料单已是「生产退料单」(bl_material_ret),行号列同领料单叫「行号」
        String table = "back".equals(side) ? "bl_material_ret" : "bl_material_out";
        String lineCol = "行号";
        if (note.isEmpty()) {
            jdbc.update("UPDATE dbo." + table + " SET 数量 = ? WHERE 单据编号 = ? AND " + lineCol + " = ?",
                    qty, no, line);
        } else {
            // 🔴 2026-10-30 修:**必须在原备注后面追加,不能整块覆盖**。
            //   生单时把「BOM 需求」写进了明细备注(如「生产领料·组装工艺清单 AP-STG-03(需求 3)」),
            //   而这里原来 `SET 明细备注 = ?` 直接盖成「领料批次:…」⇒ **需求被冲掉**,
            //   之后 bomUsageOf 解析不到,前端默认数量退化成库存上限
            //   (实测:需求 3 的 OPP袋,扫码后数量框默认 12000)。改为读原备注再拼接。
            List<String> curNotes = jdbc.queryForList(
                    "SELECT ISNULL(明细备注,N'') FROM dbo." + table + " WHERE 单据编号 = ? AND " + lineCol + " = ?",
                    String.class, no, line);
            String old = curNotes.isEmpty() ? "" : curNotes.get(0);
            jdbc.update("UPDATE dbo." + table + " SET 数量 = ?, 明细备注 = ? WHERE 单据编号 = ? AND " + lineCol + " = ?",
                    qty, mergeNote(old, note), no, line);
        }
        // 批号列:拆批后本行只记第一条批号(多批次在明细备注里),保持"单据上能看见批号"
        if (batchesRaw instanceof List<?> list && !list.isEmpty()) {
            for (Object o : list) {
                if (!(o instanceof Map)) continue;
                String lot = str(((Map<String, Object>) o).get("批号"));
                if (!lot.isEmpty()) {
                    jdbc.update("UPDATE dbo." + table + " SET 批号 = ? WHERE 单据编号 = ? AND " + lineCol + " = ?",
                            lot, no, line);
                    break;
                }
            }
        }
    }

    /** 打印载荷:工单二维码内容 + 抬头信息(前端按这个渲染标签/走打印站点) */
    /**
     * 打印载荷(纸面「领料单」用的全量数据)。
     *
     * <p>🔴 2026-11-02 用户口径:「改成图片的样式,二维码放在红框内;打印大小中一刀,A4 一半,横打」——
     * 给的样张是一张**纸质领料单**:左上角红框放码、标题「领 料 单」+ No 单号、
     * 表格(订单号/物料编码/材料名称/规格/单位/请领数量/实发数量/备注)、底部四栏签名。
     * 所以载荷除了抬头与二维码,**必须带明细行** —— 否则打出来只是一张空表头的纸。
     *
     * @param docId 台账主键;非空时按它取明细(请领=BOM需求,实发=已领)。生单/重打都传,
     *              只有在还没有台账的极少数路径下才为空(那时明细为空,纸面就是空白表)
     */
    private Map<String, Object> printPayload(String woNo, int line, String productName, String spec, Long docId) {
        return printPayload(woNo, line, productName, spec, docId, "");
    }

    /**
     * 同上,但按**某一轮**的出库单打(2026-12-11,方案 §4.1 第 4 条 / §6 打印)。
     *
     * <p>为什么混料必须按轮打:混料是"一张台账多轮领",每轮一张材料出库单、一个号。
     * 若还按台账打,纸面上永远是**首轮**那个单号与**全部**明细 —— 现场拿着一张写着
     * 1 kg 的单去领 800 kg,对不上。所以:
     * <ul>
     *   <li>纸面「No」= **本轮**单号;</li>
     *   <li>明细 = 本轮出库单({@code bl_material_out})的行,不是台账行;</li>
     *   <li>二维码追加**第 5 段单号**(`0@WO@1001@M@LL-…`),扫出来能定位到具体那一轮。</li>
     * </ul>
     *
     * @param outNoOverride 要打的出库单号(空 = 按台账打,老行为)
     */
    private Map<String, Object> printPayload(String woNo, int line, String productName, String spec,
                                             Long docId, String outNoOverride) {
        WoPickDocService.PickDoc d = docId == null ? null : docs.byId(docId);
        // 领料类型:拿不到台账时按组装算(极少数"还没有台账"的路径)
        String kind = d == null || d.pickKind() == null || d.pickKind().isBlank() ? KIND_ASSEMBLY : d.pickKind();
        boolean mix = KIND_MIX.equals(kind);
        String roundNo = str(outNoOverride);

        Map<String, Object> m = new LinkedHashMap<>();
        // 公司代码@工单号@(1000+行号)**@领料标记**[@本轮单号](2026-11-18 用户口径:
        //   「混料和组装的二维码是一样的,需要在二维码上多一位作为混料领料还是组装领料的标记」)
        //   ⇒ 第 4 段 **A = 组装领料 / M = 混料领料**。前 3 段口径不变(工单码解析照旧能用):
        //   scanCode.splitScan 只取工单号+行号,parseWorkOrderQr 只读前 3 段,多一段不影响。
        // 2026-12-11:混料每轮一张单 ⇒ 追加**第 5 段单号**,扫出来定位到那一轮(方案 §4.1 第 4 条)。
        StringBuilder qr = new StringBuilder("0@" + woNo + "@" + (1000 + Math.max(1, line)) + "@" + (mix ? "M" : "A"));
        if (!roundNo.isEmpty()) qr.append("@").append(roundNo);
        m.put("二维码内容", qr.toString());
        m.put("领料标记", mix ? "M" : "A");
        m.put("轮次单号", roundNo);
        m.put("工单号", woNo);
        m.put("工单行号", line);
        m.put("产品名称", productName);
        m.put("规格型号", spec);
        // 纸面标题:两种都是「生产领料单」,后面括号注明这张是组装还是混料(2026-11-18 用户口径)
        m.put("标题", "生产领料单（" + (mix ? "混料" : "组装") + "）");
        // 纸面抬头的「No」= 领料单号、「日期」= 单据日期
        Map<String, String> head = new LinkedHashMap<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        if (d != null) {
            m.put("领料单号", roundNo.isEmpty() ? d.outNo() : roundNo);
            m.put("状态", roundNo.isEmpty() ? d.state() : "草稿(本轮)");
            m.put("领料类型", kind);
            if (mix) m.put("批次号", d.batchNo());
            m.put("打印日期", java.time.LocalDate.now().toString());
            // 纸面抬头「领料部门」(2026-11-30 用户口径「没有带领料部门,需要带入领料部门」):
            //   ① 台账上那份(生成时=账号部门,手机端可能改过);
            //   ② 老台账没记 + 已有生产领料单 ⇒ 读单头部门编码换名称;
            //   ③ 都取不到 ⇒ 当前登录账号所属部门。
            // 纸面印的是**部门名称**(照片上那栏写的是"成型1线"这种),不是编码。
            String deptName = str(d.deptName());
            if (deptName.isEmpty() && !str(d.deptCode()).isEmpty()) deptName = deptNameOf(str(d.deptCode()));
            if (deptName.isEmpty() && d.outNo() != null && !d.outNo().isBlank()) {
                List<Map<String, Object>> h = jdbc.queryForList(
                        "SELECT TOP 1 ISNULL(部门编码,N'') AS 编码 FROM dbo.bd_material_out WHERE 单据编号 = ?",
                        d.outNo());
                if (!h.isEmpty() && !str(h.get(0).get("编码")).isEmpty()) {
                    deptName = deptNameOf(str(h.get(0).get("编码")));
                }
            }
            if (deptName.isEmpty()) deptName = deptOf(currentUserName()).name();
            m.put("领料部门", deptName);
            // 明细:按本轮出库单打(混料) / 与页面同源(未完成读 wo_pick_line,已完成读生产领料单)
            List<Map<String, Object>> src = roundNo.isEmpty()
                    ? linesOf(d.outNo(), "pick")
                    : materialOutLines(roundNo);
            for (Map<String, Object> it : src) {
                Map<String, Object> row = new LinkedHashMap<>();
                // 2026-12-03 用户口径:「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」
                //   ⇒ 纸面第二列(订单号之后)印物料编码。编码就是页面明细上那个 {@code 编码}(存货编码),
                //   组装/混料两种台账行的键都是它(见 {@link #linesOf});后端不给的话
                //   代理与浏览器打印层那一格只能空着 —— 现场凭编码核对料,空着等于白加一列。
                row.put("物料编码", str(it.get("编码")));
                row.put("材料名称", str(it.get("名称")));
                row.put("规格", str(it.get("规格")));
                row.put("单位", str(it.get("单位")));
                // 请领数量:按本轮打时读的是出库单明细,没有"需求"列 ⇒ 用本行数量当请领(纸面不自相矛盾)
                row.put("请领数量", roundNo.isEmpty() ? num(it.get("BOM用量")) : num(it.get("数量")));
                row.put("实发数量", num(it.get("数量")));
                row.put("备注", str(it.get("批号")));
                rows.add(row);
            }
        }
        m.put("明细", rows);
        return m;
    }

    private Map<String, Object> printPayload(String woNo, int line, String productName, String spec) {
        return printPayload(woNo, line, productName, spec, null);
    }

    /**
     * **一张材料出库单**的明细行(不退化成台账口径)。
     *
     * <p>为什么要单独一个取数:混料每轮一张单,而台账的 {@code 领料单号} 只存**首轮**的号。
     * 走 {@link #linesOf} 时,首轮的单号恰好等于台账单号 ⇒ {@code isDraftPick} 判成"未完成"
     * ⇒ 它去读 {@code wo_pick_line}(本轮数量提交后已清零),纸上「实发数量」全是 0。
     * 打纸面必须直接读那张出库单自己的明细。
     */
    private List<Map<String, Object>> materialOutLines(String outNo) {
        String no = str(outNo);
        if (no.isEmpty()) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT id, 行号, ISNULL(材料编码,N'') AS 编码, ISNULL(材料名称,N'') AS 名称,"
                        + " ISNULL(规格型号,N'') AS 规格, ISNULL(计量单位,N'') AS 单位,"
                        + " ISNULL(仓库,N'') AS 仓库, ISNULL(仓库编码,N'') AS 仓库编码,"
                        + " ISNULL(数量,0) AS 数量, ISNULL(批号,N'') AS 批号, ISNULL(明细备注,N'') AS 明细备注,"
                        + " ISNULL(单价,0) AS 单价"
                        + " FROM dbo.bl_material_out WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY TRY_CAST(行号 AS int), id", no)) {
            out.add(normalizeLine(r, "行号", "材料编码"));
        }
        return out;
    }

    /**
     * 该物料的默认出库仓库 = **有库存、且库存最多的那个仓**。
     *
     * <p>为什么必须预填:生产领料单审核过账走 {@code StockLedgerService.apply},它按
     * (物料, 仓库, 批号) 写 {@code kucun};仓库为空会抛
     * 「仓库档案不存在:[null],请先在基础档案-仓库中建立」—— 生单能成、**提交才炸**,
     * 现场看到的症状是"料都领完了却提交不了"(2026-10-30 实测踩到)。
     *
     * <p>排序口径:
     * <ol>
     *   <li>只取 {@code 现存量 > 0} 的仓(没货的仓不该被预填);</li>
     *   <li>**不良品仓排最后**(编码/名称含「不良」「废」)——不良品不是可领用料;</li>
     *   <li>其余按库存量倒序,库存最多的优先(现场最常见的主料仓)。</li>
     * </ol>
     *
     * @return {仓库名, 仓库编码};该物料完全没有库存时返回 {"", ""}(不猜仓,让现场自己选)
     */
    private String[] defaultWarehouseOf(String invCode) {
        if (invCode == null || invCode.isBlank()) return new String[]{"", ""};
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(仓库,N'') AS 仓库, ISNULL(仓库编码,N'') AS 仓库编码, ISNULL(现存量,0) AS 现存量"
                        + " FROM dbo.v_stock_pick WHERE 存货编码 = ? AND 现存量 > 0", invCode.trim());
        String bestName = "", bestCode = "";
        double bestQty = -1;
        int bestRank = Integer.MAX_VALUE;
        for (Map<String, Object> r : rows) {
            String name = str(r.get("仓库"));
            if (name.isEmpty()) continue;
            int rank = (name.contains("不良") || name.contains("废")) ? 1 : 0;
            double qty = num(r.get("现存量"));
            // 先比"是不是不良品仓",再比库存量
            if (rank < bestRank || (rank == bestRank && qty > bestQty)) {
                bestRank = rank;
                bestQty = qty;
                bestName = name;
                bestCode = str(r.get("仓库编码"));
            }
        }
        return new String[]{bestName, bestCode};
    }

    // ── 小工具 ──

    /** 空值转占位串(拼备注时用,避免出现 "产品 null") */
    private static String nz(String s) {
        return s == null || s.isBlank() ? "—" : s.trim();
    }

    /** 数量展示:整数不带小数点,小数最多 4 位(与 decimal(18,4) 同口径) */
    private static String fmtQty(double v) {
        double r = round4(v);
        return r == Math.rint(r) ? String.valueOf((long) r) : String.valueOf(r);
    }

    /**
     * callButton 的单据载荷:单号键必须是「编号」。
     *
     * <p>{@code ButtonService.requireNo} 只读 {@code formData.get("编号")},而保存返回的也是
     * {@code {编号, 单据状态}} —— 两处键名一致。写「单据编号」会报"缺少表单编号"(实测)。
     *
     * <p>⚠ 当前**没有调用点**:2026-11-18 起手机端提交退料不再自动审核(生成的单保持草稿,
     * 由仓管在面板上审)。保留它是因为将来若要恢复"提交即审核",单号必须按这个键传。
     */
    @SuppressWarnings("unused")
    private static Map<String, Object> docNoForm(String no) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("编号", no);
        return f;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int toInt(Object o) {
        if (o == null) return 0;
        try { return (int) Double.parseDouble(String.valueOf(o).trim()); } catch (RuntimeException e) { return 0; }
    }

    private static long toLong(Object o) {
        if (o == null) return 0;
        try { return (long) Double.parseDouble(String.valueOf(o).trim()); } catch (RuntimeException e) { return 0; }
    }

    private static double num(Object o) {
        if (o == null) return 0;
        try { return round4(Double.parseDouble(String.valueOf(o).trim())); } catch (RuntimeException e) { return 0; }
    }

    private static double round4(double v) {
        return Math.round(v * 10000d) / 10000d;
    }

    private String currentUserName() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : "system";
    }

    /**
     * 账号 → **姓名**(yj_user.real_name;查不到退回账号)。
     *
     * <p>2026-12-01 用户口径「这个名字要对齐,生产退料和其他退料来的不一样」:
     * 其他退料那条链路写的是姓名(蒋小刚),生产领料/生产退料写的是账号(jxg) ⇒ 同一列两种值。
     * 单据上的「领用人 / 经手人」是**人**,统一写姓名;账号只用来查档案。
     */
    private String realNameOf(String user) {
        String u = user == null ? "" : user.trim();
        if (u.isEmpty()) return user;
        try {
            List<String> n = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(real_name,N'') FROM dbo.yj_user WHERE username = ?", String.class, u);
            String name = n.isEmpty() ? "" : n.get(0).trim();
            return name.isEmpty() ? u : name;
        } catch (RuntimeException e) {
            return u;
        }
    }

    /**
     * 姓名 → **员工编码**(bs_emp)。单据的「经手人编码」列是给转ERP 用的编码,
     * 之前这里塞的是账号(甚至别的链路塞姓名)⇒ 金蝶查不到。查不到就回空串(推送时按姓名再解析)。
     */
    private String empCodeOf(String userName) {
        String n = userName == null ? "" : userName.trim();
        if (n.isEmpty()) return "";
        try {
            List<String> c = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(员工编码,N'') FROM dbo.bs_emp WHERE LTRIM(RTRIM(ISNULL(员工名称,N''))) = ?",
                    String.class, n);
            return c.isEmpty() ? "" : c.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }
}


