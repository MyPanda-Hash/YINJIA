package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 选单流转引擎(对齐 PANDA「选单弹窗T+对齐补丁」的占用语义,适配本项目 JDBC 架构):
 * - sources:已审核来源单据 + form_flow_link 占用过滤(行级 _lineKey/已生单数量/剩余数量)
 * - link:生单后写占用(ACTIVE),来源行不再出现在选单列表;批量分批场景用 linkBatch(带批次号 + 本次量)
 * - release:删除/作废下游单据时释放(RELEASED),来源行重新可选(ButtonService.delete 钩子调用)
 *
 * 2026-09-20 分批送料(P0,docs/方案-采购订单分批送料与批次号.md):
 * - 已送量按**来源单**汇总(不再按"来源→目标"限定),否则同一采购订单既走暂收又走直接入库会重复计量;
 * - 剩余量 = 订单行数量 − Σ有效批次送料量 + **Σ已审核退回单的退货数量**(退货回冲,决策 4);
 * - 另给 可送上限 = 订单数量×(1 + 超送比例)− 已送 + 已退回(2026-09-22 口径:**按全部数量算**,
 *   比例最高 50%),供分批生单与选单界面校验(决策 2)。
 */
@Service
public class VoucherFlowService {

    /** 数量字段候选(按面板习惯命名,命中即用) */
    private static final String[] QTY_FIELDS = {"数量", "实收数量", "计划数量", "派工数量", "需用数量", "领料数量", "样品数量"};
    /** 存货编码字段候选 */
    private static final String[] INV_FIELDS = {"存货编码", "产品编码", "材料编码", "物料代码"};
    /** 来源行号字段候选(退货回冲按订单行号匹配) */
    private static final String[] LINE_NO_FIELDS = {"行号", "采购订单行号", "源单行号"};

    private final JdbcTemplate jdbc;
    private final QueryService queryService;
    private final PanelRegistry registry;
    private final BatchService batchService;
    /** 送货单选单「已打印数量」列:统计无金额版式的打印记录 */
    private final PuPrintService puPrint;

    public VoucherFlowService(JdbcTemplate jdbc, QueryService queryService, PanelRegistry registry,
                              BatchService batchService, PuPrintService puPrint) {
        this.jdbc = jdbc;
        this.queryService = queryService;
        this.registry = registry;
        this.batchService = batchService;
        this.puPrint = puPrint;
    }

    /** 选单来源:已审核 + 未完全占用的行(带 _lineKey/已生单数量/已退回数量/剩余数量/可送上限) */
    public Map<String, Object> sources(String sourcePanel, String targetPanel,
                                       Map<String, Object> condition, int pageNo, int pageSize) {
        return sources(sourcePanel, targetPanel, condition, pageNo, pageSize, null);
    }

    /**
     * 选单来源(带**关键字模糊搜索**,2026-11-24 用户口径「合单生单选择时……支持模糊搜索」)。
     *
     * <p>keyword 直通 {@code queryFormDataList} 的 broad-OR 搜索:单据头各列 + 明细行各列都 LIKE
     * (见 QueryService.appendDocFilters),于是"敲物料名/供应商片段/单号片段"都能命中 ——
     * 与列表页右上角那个搜索框同一口径,不再只能按单号查。
     *
     * <p>【分页语义·2026-12-02 用户报障「这个不能界面翻页」】
     * 返回体三个与翻页相关的键:
     * <ul>
     *   <li>{@code list}:本页**可加入**的单据(已审核 + 还有未送量/超送额度),条数可能少于 pageSize;</li>
     *   <li>{@code totalSize}:本页可加入的张数(旧语义,保留给不翻页的调用方);</li>
     *   <li>{@code rawTotalSize}:过滤**前**的候选总张数 —— 前端翻页只能按它算页数
     *       (原因见方法内注释,用本页条数判"有没有下一页"会把列表锁在第一页)。</li>
     * </ul>
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> sources(String sourcePanel, String targetPanel,
                                       Map<String, Object> condition, int pageNo, int pageSize,
                                       String keyword) {
        return sources(sourcePanel, targetPanel, condition, pageNo, pageSize, keyword, true);
    }

    /**
     * 同上,外加 {@code includeDone}(2026-12-04 用户口径):
     * <pre>「合单生单也要做一个单据被标记为全部完成后,选单就默认看不到了,除非勾选不过滤」</pre>
     *
     * <p>{@code false} = **剔除「全部完成」的单据**:该单的每一行都已在金蝶侧收满
     * ({@code 已完成},行未执行数量 ≤ 0)或本系统已送完且超送额度用尽 ⇒ 一行都加不进来,
     * 留在选单里只会让人误点(拿它生单转ERP 必被金蝶拒)。{@code true} = 老行为(照旧返回并打「已完成」标)。
     *
     * <p>默认值由调用方决定:控制器缺省 **true**(其它选单入口行为一字不变),
     * 合单生单弹窗显式传自己的「不过滤」勾选值(默认不勾 ⇒ false)。
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> sources(String sourcePanel, String targetPanel,
                                       Map<String, Object> condition, int pageNo, int pageSize,
                                       String keyword, boolean includeDone) {
        // 单据状态不作为 SQL 列条件(状态由工作流注册表推导,物理列可能滞后);
        // 先全量查询,再按 loadDocs 合并出的单据状态在 Java 侧过滤"已审核"。
        Map<String, Object> cond = new LinkedHashMap<>(condition == null ? Map.of() : condition);
        cond.remove("单据状态");
        Map<String, Object> result = queryService.queryFormDataList(sourcePanel, keyword, cond, pageNo, pageSize);
        // 过滤前的候选总张数(= queryFormDataList 的 totalSize:符合查询条件的单据数,含未审核/已送完)。
        // 【为什么必须回给前端·2026-12-02】本方法是 **先分页、再在 Java 侧过滤**,所以
        //   `list` 的条数 ≤ pageSize 且**不代表没有下一页**:一页 20 张里只要有 1 张未审核
        //   或已送完,返回的就只有 19 张。前端原来用「本页条数 < pageSize」判下一页
        //   ⇒ 第一页 15 张(实测截图)就再也不能往下翻,后面 2000+ 张已审核订单根本选不到。
        //   翻页只能按**候选总张数**算页数,故单独给一个 rawTotalSize(与 totalSize 语义分开,
        //   免得把"本页可加入张数"和"候选总张数"混成一个数)。
        int rawTotal = result.get("totalSize") instanceof Number n ? n.intValue() : -1;
        double overRatio = batchService.overRatio();
        // 送货单选单(targetPanel 为空、且来源是采购订单)多回一列「已打印数量」;
        // 合单生单选单(targetPanel=QC_RECV)与其他来源面板不带,避免无谓的打印记录查询。
        boolean deliveryPicker = (targetPanel == null || targetPanel.isBlank())
                && ("PU_ORDER".equals(sourcePanel) || "SUPPLIER_PU_ORDER".equals(sourcePanel));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : (List<Object>) result.getOrDefault("list", List.of())) {
            if (!(o instanceof Map)) continue;
            Map<String, Object> doc = (Map<String, Object>) o;
            if (!"已审核".equals(String.valueOf(doc.get("单据状态")))) continue;
            String no = String.valueOf(doc.get("编号"));
            Map<String, Double> sent = deliveryPicker ? Map.of() : batchService.sentByLineKey(sourcePanel, no);
            if ("PU_ORDER".equals(sourcePanel)) sent = PurchasePrintBalance.totals(sent);
            Map<String, Double> returned = deliveryPicker ? Map.of() : batchService.returnedByOrderLine(no);
            Map<String, Map<String, Object>> deliveryRows = new LinkedHashMap<>();
            if (deliveryPicker) {
                for (var q : puPrint.quotaRows(no, "无金额")) deliveryRows.put(q.get("采购订单行id").toString(), q);
            }
            List<Map<String, Object>> items = detailItems(doc);
            // 2026-12-12:这一单的行还欠多少,要扣掉 MES 已生单未转ERP 的在途量(见 OrderLinePending)
            Map<String, OrderLinePending.Occ> pendingByLine = deliveryPicker ? Map.of() : OrderLinePending.load(jdbc, List.of(no));
            List<Map<String, Object>> remain = new ArrayList<>();
            // 本单里有没有**还能加**的行(2026-12-04):有 ⇒ 这张单值得留在选单里;
            // 一行都没有 ⇒ 整张单都"全部完成"(见方法注释 includeDone),默认不给选。
            boolean anyPickable = false;
            for (Map<String, Object> item : items) {
                String lineKey = lineKey(no, item);
                item.put("_lineKey", lineKey);
                if (deliveryPicker) {
                    var q = deliveryRows.get(String.valueOf(item.get("id")));
                    if (q == null) continue;
                    item.putAll(q);
                    item.put("已生单数量", q.get("已送数量"));
                    item.put("剩余数量", q.get("剩余可打"));
                    item.put("可送上限", q.get("剩余可打"));
                    anyPickable |= ((Number) q.get("剩余可打")).doubleValue() > 0;
                    remain.add(item);
                    continue;
                }
                OrderLinePending.apply(item, pendingByLine, no);
                double qty = qtyOf(item);
                double used = sent.getOrDefault(lineKey, 0.0);
                // 2026-12-08:退货回冲夹在「本系统已生单量」以内(剩余 ≤ 订单数量,见 BatchService.effectiveReturned)
                double ret = BatchService.effectiveReturned(used, returned.getOrDefault(lineNoOf(item), 0.0));
                double left = qty - used + ret;
                // 可送上限(2026-09-22 口径):**按订单全部数量算** = 数量×(1+超送比例)−已送+已退回,
                // 超送比例最高 50%;2026-11-09 起**按该行单位精度取整**(计件单位整数、kg/米 3 位),
                // 与 PushGenerateHandler.batchRows / 前端 overAllowance 同口径。
                Object unit = item.get("计量单位") != null ? item.get("计量单位") : item.get("单位");
                int nd = batchService.unitDecimals(unit == null ? "" : String.valueOf(unit));
                item.put("小数位数", nd);
                double cap = BatchService.overAllowance(qty, used, ret, overRatio, nd);
                item.put("已生单数量", round(used));
                item.put("已退回数量", round(ret));
                item.put("剩余数量", round(Math.max(0, left)));
                item.put("可送上限", cap);
                // 2026-11-28 客户口径:「采购订单中已完成的明细,给他标记从可加入变为已完成,
                // 这样就可以避免已完成明细影响转erp」。判定 = 金蝶侧该行已收满(行未执行数量 ≤ 0,
                // 与 PushGenerateHandler.markKdDone / KingdeePushService.warnPoLineQuota 同源)。
                // 已完成的行进"可送量 0",但**保留在列表里**并打标 —— 现场要看得见"这行为什么不能加了"。
                Double kdLeft = kdUnInbound(item);
                // 2026-12-12:金蝶还欠多少 **减去** 已生单未转ERP 的在途量 —— 减到 ≤0 就一样不能再生单
                // (否则造出来的单推到金蝶必被拒,实例 PI-2026-12-0082)。
                Object availObj = item.get("可用数量");
                double effective = availObj instanceof Number nAvail ? nAvail.doubleValue()
                        : (kdLeft == null ? 0d : kdLeft);
                // 可送量**不封顶**:超送比例、剩余量按原口径(客户口径:只判"是否全部占用",不改上限)
                boolean done = kdLeft != null && effective <= 0.000001;
                boolean occupied = done && Boolean.TRUE.equals(item.get("占用满"));
                if (kdLeft != null) {
                    item.put("已完成", done);
                    item.put("占用满", occupied);
                    item.put("行状态", done ? "已完成" : "可加入");
                }
                if (done) {
                    item.put("剩余数量", 0.0);
                    item.put("可送上限", 0.0);
                    remain.add(item);        // 已完成的行仍然返回(给界面打「已完成」),但没有任何可送量
                    continue;
                }
                // 行保留条件:还有剩余,或超送额度没用完(剩余=0 仍可收 订单数量×比例)
                if (qty <= 0 || left > 0.000001 || cap > 0.000001) {
                    remain.add(item);
                    // 只有"真能加"的行才算可加入(qty<=0 的占位行只为看得见,不能加)
                    if (qty > 0 && (left > 0.000001 || cap > 0.000001)) anyPickable = true;
                }
            }
            if (remain.isEmpty()) continue;
            // 全部完成 ⇒ 默认不进选单(见 includeDone 注释);勾了「不过滤」才照旧返回并打「已完成」标
            if (!includeDone && !anyPickable) continue;
            doc.put("detail", Map.of("items", remain));
            out.add(doc);
        }
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("totalSize", out.size());
        // 翻页用的总张数(见方法内 rawTotal 注释):服务端过滤不掉的那部分也必须算进页数,
        // 否则「本页不满一页」会被前端当成"没有下一页"。缺值时退回本页条数(旧行为)。
        resp.put("rawTotalSize", Math.max(rawTotal, out.size()));
        resp.put("pageNo", pageNo);
        resp.put("pageSize", pageSize);
        resp.put("list", out);
        return resp;
    }

    /** 生单后写占用:按 targetOffset 把来源行与目标行一一对应落 link(整行量语义,非分批链路沿用) */
    public void link(String sourcePanel, String sourceNo, String sourceKey,
                     String targetPanel, String targetNo, String targetKey,
                     int targetOffset, String businessType) {
        List<Map<String, Object>> sourceItems = detailItems(loadDoc(sourcePanel, sourceNo));
        List<Map<String, Object>> targetItems = detailItems(loadDoc(targetPanel, targetNo));
        String user = currentUser();
        for (int i = 0; i < sourceItems.size(); i++) {
            Map<String, Object> src = sourceItems.get(i);
            Map<String, Object> tgt = targetOffset + i < targetItems.size() ? targetItems.get(targetOffset + i) : null;
            double qty = qtyOf(src);
            jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_detail_key, source_line_key,"
                            + " target_panel_code, target_form_no, target_detail_key, target_line_key,"
                            + " inventory_code, source_quantity, linked_quantity, link_status, create_by)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?)",
                    sourcePanel, sourceNo, sourceKey, lineKey(sourceNo, src),
                    targetPanel, targetNo, targetKey, tgt == null ? null : lineKey(targetNo, tgt),
                    invCodeOf(src), qty, qty, user);
        }
    }

    /**
     * 分批送料占用(2026-09-20 P0):按调用方给出的「来源行 → 本次送料量 → 目标行」逐行落 link,并带批次号。
     * 关键差异:`linked_quantity` = **本次实际送料量**(不是来源行整行量),这样剩余量能按批次逐次核减。
     * 2026-09-21 取号时机迁移:生成时批次号还没取(采购入库单审核时才取),batchNo 传 null,
     * 由 **batchId(批次键)** 兜住 —— 取号后 `UPDATE form_flow_link SET batch_no=? WHERE batch_id=?` 一并回填。
     */
    public void linkBatch(String sourcePanel, String sourceNo, String targetPanel, String targetNo,
                          String batchNo, Integer batchId, List<BatchLine> lines) {
        String user = currentUser();
        for (BatchLine l : lines) {
            // 2026-12-15:批次号**逐行**落 link(一条明细行一个号);行上没带号时才退回调用方给的整单号
            String rowBatch = l.batchNo() == null || l.batchNo().isBlank() ? batchNo : l.batchNo();
            jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                            + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                            + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?)",
                    sourcePanel, sourceNo, l.sourceLineKey(), targetPanel, targetNo, l.targetLineKey(),
                    l.inventoryCode(), l.sourceQty(), l.qty(), rowBatch, batchId, user);
        }
    }

    /** 分批占用的一行:来源行键 / 目标行键 / 存货编码 / 来源行订单量 / 本次送料量 / 该行的批次号(可空) */
    public record BatchLine(String sourceLineKey, String targetLineKey, String inventoryCode,
                            double sourceQty, double qty, String batchNo) {
        /** 老调用方(整单一个号)的兼容构造:号由 linkBatch 的 batchNo 兜 */
        public BatchLine(String sourceLineKey, String targetLineKey, String inventoryCode,
                         double sourceQty, double qty) {
            this(sourceLineKey, targetLineKey, inventoryCode, sourceQty, qty, null);
        }
    }

    /**
     * 行级占用:来源单据的**某一条明细行** → 目标单据(单行)。
     * 用于「按订单行 1:1 生成工单」的排产口径(参考库 plang_pc:一张工单=一条订单行,可分批增量排产),
     * 与 {@link #link} 的整单批量映射并存;行键沿用 lineKey(docNo#行id) 约定,选单过滤据此识别已排产行。
     * (2026-09-24 随生产域「订单结转/排产工作台」下拉)
     */
    public void linkLine(String sourcePanel, String sourceNo, String sourceLineKey, String inventoryCode, double qty,
                         String targetPanel, String targetNo, String targetLineKey, String businessType) {
        jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_detail_key, source_line_key,"
                        + " target_panel_code, target_form_no, target_detail_key, target_line_key,"
                        + " inventory_code, source_quantity, linked_quantity, link_status, create_by)"
                        + " VALUES (?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?)",
                sourcePanel, sourceNo, null, sourceLineKey,
                targetPanel, targetNo, null, targetLineKey,
                inventoryCode, qty, qty, currentUser());
    }

    /** 释放占用(删除/作废下游单据):link 置 RELEASED,来源行重新可选。
     *  2026-09-21 取号时机迁移:批次台账**不再回收**(批次号在采购入库单审核时已定,回收会重号,
     *  用户口径「弃审/作废不回收批次号」)—— batchService.releaseByTarget 现为不回收实现。 */
    public void release(String targetPanel, String targetFormNo) {
        try {
            jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                            + " WHERE target_panel_code = ? AND target_form_no = ? AND link_status = 'ACTIVE'",
                    targetPanel, targetFormNo);
        } catch (Exception ignore) { /* 表未建等场景不阻断删除 */ }
        batchService.releaseByTarget(targetPanel, targetFormNo);
    }

    /**
     * **按目标行**释放占用(2026-11-13 生产工单删除用)。
     *
     * <p>与 {@link #release} 的区别:{@link #release} 按「目标单号」释放该单**全部行**的占用;
     * 生产工单的「一张工单」可有多行(不同订单行并进同一工单号),删除其中一行时只能释放
     * 该行自己的 SO→PLANG 占用(target_line_key = 工单号#工单行号),不能把同工单其它行也放掉
     * (那会让别人的订单行凭空"可再转单"、出现重复转单)。
     *
     * <p>不回收批次台账(与 {@link #release} 同一口径:批次号一经生成不再回收,避免重号)。
     *
     * @return 实际释放的行数(0 = 本来没有有效占用,如手工新增工单)
     */
    public int releaseLine(String targetPanel, String targetFormNo, String targetLineKey) {
        try {
            return jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                            + " WHERE target_panel_code = ? AND target_form_no = ? AND target_line_key = ?"
                            + "   AND link_status = 'ACTIVE'",
                    targetPanel, targetFormNo, targetLineKey);
        } catch (Exception ignore) {
            return 0;   /* 表未建/列缺失等场景不阻断删除主流程 */
        }
    }

    // ============ 内部 ============

    private Map<String, Object> loadDoc(String panelCode, String docNo) {
        return queryService.loadOneDoc(registry.panel(panelCode), docNo);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> detailItems(Map<String, Object> doc) {
        Object d = doc == null ? null : doc.get("detail");
        if (!(d instanceof Map)) return List.of();
        Object items = ((Map<String, Object>) d).get("items");
        if (!(items instanceof List)) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : (List<Object>) items) {
            if (o instanceof Map) out.add((Map<String, Object>) o);
        }
        return out;
    }

    /**
     * 来源行的行号(退货回冲按「采购订单行号」匹配;无行号返回空串=不回冲)。
     *
     * <p>【2026-12-08 必须归一化】{@code bl_pu_order.行号} 实测存 {@code "1.0000"} 一类，
     * 而退回单/金蝶退货镜像的 采购订单行号 存 {@code "1"} —— 原样比对对不上，回冲静默失效。
     * 见 {@link BatchService#normLineNo}。
     */
    private String lineNoOf(Map<String, Object> item) {
        for (String f : LINE_NO_FIELDS) {
            Object v = item.get(f);
            if (v != null && !String.valueOf(v).isBlank()) return BatchService.normLineNo(String.valueOf(v));
        }
        return "";
    }

    private String lineKey(String docNo, Map<String, Object> item) {
        Object id = item.get("id");
        return docNo + "#" + (id == null ? String.valueOf(System.identityHashCode(item)) : String.valueOf(id));
    }

    private double qtyOf(Map<String, Object> item) {
        for (String f : QTY_FIELDS) {
            Object v = item.get(f);
            if (v instanceof Number) return ((Number) v).doubleValue();
            if (v != null) {
                try { return Double.parseDouble(String.valueOf(v).trim()); } catch (Exception ignore) { }
            }
        }
        return 0;
    }

    private String invCodeOf(Map<String, Object> item) {
        for (String f : INV_FIELDS) {
            Object v = item.get(f);
            if (v != null && !String.valueOf(v).isBlank()) return String.valueOf(v);
        }
        return null;
    }

    private double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    /**
     * 金蝶侧该订单行的**未入库量**(面板标签「金蝶未入库数量」→ 物理列 {@code bl_pu_order.行未执行数量})。
     *
     * <p>返回 {@code null} = 没有这项数据(非采购订单来源 / 旧库缺列)⇒ 调用方不做"已完成"判定。
     * 数据来源:sync-core 与 {@code deploy/inbound-watch.mjs} 按金蝶采购入库单回填的订单行执行量
     * (客户 2026-11-28 口径「通过采购入库单的回填拉取」指的正是这条链)。
     */
    private Double kdUnInbound(Map<String, Object> item) {
        Object v = item == null ? null : item.get("金蝶未入库数量");
        if (v == null || String.valueOf(v).isBlank()) return null;
        try { return Double.parseDouble(String.valueOf(v).trim()); } catch (NumberFormatException e) { return null; }
    }

    private String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
