package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 采购订单「材料码打印」—— 供应商自行打码场景的**批次号登记与预约**(2026-10-04,
 * 方案见 docs/plans/2026-10-04-采购订单材料码批次号方案.md)。
 *
 * <h3>为什么有这张表</h3>
 * 批次号原本是**生单那一刻**取的(见 {@link BatchService#nextBatchNo}),而供应商自己贴码时,
 * 标签上必须印批次号 —— 打印发生在生单之前,于是"打印时还没有号"。本服务把批次号**前移**到打印时:
 * 打印记录即该采购订单上批次号的**权威登记处**,生单只是**消费**它,不再按公式重算
 * (标签已贴在实物上,系统只能服从)。
 *
 * <h3>口径(用户 2026-10-04 拍板,含当日追加的「一次可多行、但一行一张单」修订)</h3>
 * <ul>
 *   <li>批次号 = **按该行物料取号** `yyyyMMdd-NN`(2026-12-15 口径,与生单共用号池;不同物料可以是
 *       同一个号),一行一张单 ⇒ 一个号只属于一个物料,
 *   <li><b>生产日期</b>(2026-10-23 用户口径「在批次号后面加个生产日期,填写后打印的材料码会加上生产日期」):
 *       弹窗在批次号右边填,**打印时与批次号一起登记在单头** {@code bd_pu_label.[生产日期]},
 *       标识卡卡面「生产日期」栏印这个值;重打按单头读数原样带出(与批次号同一条路径);</li>
 *   <li>**打印即预约**:未生单的预约量从「剩余可送 / 可送上限」里扣减;</li>
 *   <li><b>一次可以勾多行,但**每行各出一张单**</b>(用户 2026-10-04 两条口径合起来:「打印需要是每次一行,
 *       不能多行否则作废就全部作废了」+「一次是可以打印多行的」)⇒ 弹窗上多选,落库时**一行一张头**,
 *       粒度钉在"单"上(作废按单作);唯一索引 {@code uq_bd_pu_label_order_batch}(订单+批次号)已按同一口径
 *       **废掉**(见 tools/migrate-pu-label-one-line-per-print.sql),否则同号打第二行会被唯一键顶掉;</li>
 *   <li>**重打**走 {@link #reprint}:同一张纸原样再打一遍,只把 打印次数 +1,**不新增任何预约**
 *       (原先靠"复用头"实现的"重打不重复占用",现在由这个显式入口承担);</li>
 *   <li>作废打印记录 = 软删(asp_cancel='Y'),预约**立即释放**;一行一张单 ⇒ 作废只影响那一行;</li>
 *   <li>**不建面板**(用户明确不要):不插 yj_panel/yj_field、不进菜单、不配权限。</li>
 * </ul>
 *
 * <h3>「已生单量」不落表,由 form_flow_link 派生(核心设计)</h3>
 * <pre>
 *   已生单量(订单行 × 批次号) = Σ form_flow_link.linked_quantity
 *        WHERE source_line_key = "{采购订单号}#{行id}" AND batch_no = 该批次号 AND link_status='ACTIVE'
 *   未生单预约量 = bl_pu_label.打印数量 − 已生单量
 * </pre>
 * 好处:下游单作废/删除时 {@link VoucherFlowService#release} 把 link 置 RELEASED ⇒ 预约**自动回落**,
 * 零额外回滚代码,且与「余量」口径同一真源(不会出现"预约说已生单、link 说没生"的两套账)。
 * 前置条件(2026-10-04 已具备):生单时把批次号写进 link,见
 * {@code PushGenerateHandler.generateBatch} 里那句 {@code UPDATE form_flow_link SET batch_no=...}。
 */
@Service
public class PuLabelService {
    private static final Logger log = LoggerFactory.getLogger(PuLabelService.class);


    /** 单号前缀:材料码 → MQ-yyyy-MM-nnnn(走 s_allno 号池,零面板成本) */
    private static final String PREFIX = "MQ";
    /** 批次号列宽对齐(与 sl_recv/bd_purchase_in 的 nvarchar(100) 同口径;超长先拦,免得落库被静默截断) */
    private static final int BATCH_NO_MAX = 100;
    /** 采购订单面板码 / 单头表 / 行表(本服务只服务这一条链) */
    private static final String PANEL = "PU_ORDER";
    private static final String HEAD_TABLE = "bd_pu_order";
    private static final String LINE_TABLE = "bl_pu_order";

    private final JdbcTemplate jdbc;
    private final FormNoService formNoService;
    private final BatchService batchService;
    /**
     * 供应商门户服务:用于「按历史送货单打材料码」时认会话供应商(归属核对)。
     * 打印上限已不再从它取比例 —— 2026-12-22 起固定不允许超送(上限=订单数量)。
     */
    private final SupplierPortalService supplierPortal;

    public PuLabelService(JdbcTemplate jdbc, FormNoService formNoService, BatchService batchService,
                          SupplierPortalService supplierPortal) {
        this.jdbc = jdbc;
        this.formNoService = formNoService;
        this.batchService = batchService;
        this.supplierPortal = supplierPortal;
    }

    /** 当前生效的最高超额比例:固定 0(2026-12-22 起供应商打印不允许超送,打印上限=订单数量) */
    private double printOverRatio() {
        return 0d;
    }

    // ==================== ① 打印弹窗取数 ====================

    /**
     * 打印弹窗的一次性取数:订单行 + 每行的可打印量 + 预填批次号 + **本订单已有的打印记录**。
     * 「已有打印记录」就是方案里取代"查询面板"的反查入口(用户明确不要新加面板)——
     * 打开弹窗即能看到这批标签打过几次、还压着多少余量,并就地作废。
     */
    public Map<String, Object> dialog(String orderNo) {
        if (orderNo == null || orderNo.isBlank()) throw new IllegalArgumentException("缺少采购订单号");
        Map<String, Object> head = firstRow("SELECT TOP 1 [单据编号] AS no, ISNULL([供应商编码],N'') AS supplierCode,"
                + " ISNULL([供应商],N'') AS supplier, CONVERT(varchar(10),[单据日期],120) AS docDate"
                + " FROM " + HEAD_TABLE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", orderNo);
        if (head == null) throw new IllegalArgumentException("采购订单不存在:" + orderNo);
        String supplierCode = str(head.get("supplierCode"));

        double ratio = printOverRatio();
        Map<String, Double> returnedByLine = batchService.returnedByOrderLine(orderNo);
        List<Map<String, Object>> labels = labelRows(orderNo);
        var balances = PurchasePrintBalance.load(jdbc, orderNo);
        Map<Integer, List<Map<String, Object>>> byLine = groupByLine(labels);
        // 每箱数量预填(2026-11-11):取该订单行**最近一次打印**填过的值 —— 同一个物料包装规格不变,
        // 每次重新抄一遍纯属重复劳动;从没填过的行给 0(前端按"未填"处理,卡面回退本次打印数量)。
        Map<Integer, Double> lastBox = lastBoxQtyByLine(orderNo);
        // 已生单批次明细(补登用):每个「订单行 × 已生单批次号」的已收量
        List<Map<String, Object>> supplements = supplementRows(orderNo, labels);

        // 2026-12-22:材料码打印与送货单对齐 —— 也受「生单占用」限制,已完成/被占用满的行不可打印
        // (只可打开查看)。占用与生单/选单同源(OrderLinePending),可用数量 = 金蝶未入库 − 在途占用。
        Map<String, OrderLinePending.Occ> pendingByLine = OrderLinePending.load(jdbc, List.of(orderNo));
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> it : jdbc.queryForList(
                "SELECT id, [行号] AS 行号, [物料编码] AS 物料编码, [物料名称] AS 物料名称, [规格型号] AS 规格型号,"
                        + " [单位] AS 计量单位, ISNULL([数量],0) AS 数量,"
                        + " [行未执行数量] AS 金蝶未入库数量, [行已执行数量] AS 已执行数量"
                        + " FROM " + LINE_TABLE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", orderNo)) {
            int lineId = (int) num(it.get("id"));
            double qty = num(it.get("数量"));
            // 该行单位精度(2026-11-09):超送/可打上限按它取整(个/卷=整数,kg/米=3 位)
            int nd = batchService.unitDecimals(str(it.get("计量单位")));
            double used = balances.getOrDefault(lineId, PurchasePrintBalance.EMPTY).sent();
            double ret = returnedByLine.getOrDefault(BatchService.normLineNo(str(it.get("行号"))), 0d);
            List<Map<String, Object>> mine = byLine.getOrDefault(lineId, List.of());
            double reserved = sumPending(mine);                                   // 已打印未生单(不含补登)
            double printed = mine.stream().filter(r -> !isSupplement(r)).mapToDouble(r -> num(r.get("打印数量"))).sum();
            double marked = mine.stream().filter(PuLabelService::isSupplement)
                    .mapToDouble(r -> num(r.get("打印数量"))).sum();              // 已补登打印量
            double allowed = batchService.overAllowance(qty, used, BatchService.effectiveReturned(used, ret), ratio, nd);   // 该行还能收多少(2026-12-22 起不允许超送)
            Map<String, Object> guard = new LinkedHashMap<>();
            guard.put("行号", it.get("行号"));
            guard.put("金蝶未入库数量", it.get("金蝶未入库数量"));
            OrderLinePending.apply(guard, pendingByLine, orderNo);
            Map<String, Object> row = new LinkedHashMap<>();
            PurchasePrintBalance.decorate(row, guard, balances.getOrDefault(lineId, PurchasePrintBalance.EMPTY),
                    qty, ret, it.get("已执行数量"));
            boolean done = OrderLinePending.isDone(guard);
            Object availObj = guard.get("可用数量");
            double limitBase = availObj == null ? allowed : Math.min(allowed, Math.max(0d, num(availObj)));
            row.put("id", lineId);
            row.put("行号", it.get("行号"));
            row.put("物料编码", it.get("物料编码"));
            row.put("物料名称", it.get("物料名称"));
            row.put("规格型号", it.get("规格型号"));
            row.put("计量单位", it.get("计量单位"));
            row.put("小数位数", nd);
            row.put("数量", qty);
            row.put("已送数量", UnitPrecision.roundTo(used, nd));
            row.put("已退回数量", UnitPrecision.roundTo(ret, nd));
            row.put("已打印数量", UnitPrecision.roundTo(printed, nd));            // 累计待生单打印(不含补登)
            row.put("已补登数量", UnitPrecision.roundTo(marked, nd));              // 已生单补登打印量
            row.put("未生单预约", UnitPrecision.roundTo(reserved, nd));
            row.put("金蝶未入库数量", it.get("金蝶未入库数量"));
            row.put("在途占用数量", guard.get("在途占用数量"));
            row.put("占用单据", guard.get("占用单据"));
            row.put("占用单数", guard.get("占用单数"));
            row.put("可用数量", guard.get("可用数量"));
            row.put("占用满", Boolean.TRUE.equals(guard.get("占用满")));
            row.put("已完成", done);
            row.put("行状态", done ? "已完成" : "可加入");
            // 剩余可打 = min(该行头寸, 金蝶未入库 − 生单在途占用) − 已被预约占住的部分;
            // 已完成(含被占用满)归 0;负数归 0。上限**向下取整到单位精度**。
            row.put("剩余可打", done ? 0d
                    : UnitPrecision.floorTo(Math.max(0d, limitBase - reserved), nd));
            // 每箱数量(2026-11-11):卡面「数量」印的是它;0 = 该行还没填过(前端空着,出纸回退本次打印数量)
            row.put("每箱数量", lastBox.getOrDefault(lineId, 0d));
            // 可补登 = 该行**已收(已生单)但还没打码**的量 = 已送 − 已补登(不按批次拆的口径,仅用于概览)
            row.put("可补登数量", UnitPrecision.roundTo(Math.max(0d, used - marked), nd));
            // 本行批次号在**循环后统一填**(整单一个号,见下面 prefBatchNo)
            rows.add(row);
        }
        // 批次号(2026-12-09 用户口径「一张送货单就算一个批次号,跟采购订单无关」):**整单共用一个号** ——
        // 预览按单内**首个物料**在号池里取下一个 `yyyyMMdd-NN`(只预告不占号),
        // 弹窗顶部用它预填、可改;真号在 print() 落库那一刻定。
        // 保留 prefBatchNo 键(前端预填用);lines[].批次号 也填这个号,便于老前端/表格直接显示。
        String pref = rows.isEmpty() ? "" : batchService.peekBatchNo(str(rows.get(0).get("物料编码")));
        for (Map<String, Object> r : rows) r.put("批次号", pref);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("采购订单号", orderNo);
        out.put("供应商编码", supplierCode);
        out.put("供应商", head.get("supplier"));
        out.put("单据日期", head.get("docDate"));
        out.put("overRatio", ratio);
        // 材料码上限用「供应商权限配置」里的最高超额比例(2026-12-15;所有账号都限额)
        out.put("限额", true);
        // 预填批次号(2026-12-09):**整单一个号** —— 弹窗顶部预填它、可改(号池按「物料 + 当天」,
        // 与生单同一号池);真号在登记那一刻落库(print()),并把真号回在 批次号/批次号列表。
        out.put("prefBatchNo", pref);
        // 预填生产日期(2026-10-23):**不猜**,默认空由人工填 —— 生产日期是事实,不能由系统编,
        // 缺值时卡面该栏留空白手填线(与原行为一致)。前端只认 yyyy-MM-dd 字符串。
        out.put("生产日期", "");
        // 已用过的「采购订单打印记录」(2026-11-09):界面把对应按钮置灰,不能重复打码
        List<Map<String, Object>> usedSrc = jdbc.queryForList(
                "SELECT DISTINCT [来源打印单号] AS no FROM bd_pu_label"
                        + " WHERE [采购订单号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' AND [来源打印单号] IS NOT NULL",
                orderNo);
        List<String> usedSrcNos = new ArrayList<>();
        for (Map<String, Object> u : usedSrc) if (u.get("no") != null) usedSrcNos.add(str(u.get("no")));
        out.put("已打码打印单", usedSrcNos);
        out.put("lines", rows);
        out.put("补登行", supplements);             // 下层表「已生单可补打」:按订单行×已生单批次号
        out.put("records", records(labels));      // 已有打印记录(取代查询面板的反查入口)
        return out;
    }

    /** 打印行是否「已生单补登」(Y=给已收的量补打码:不预约、不出隔离行) */
    private static boolean isSupplement(Map<String, Object> labelRow) {
        return "Y".equalsIgnoreCase(str(labelRow.get("补登")));
    }

    /**
     * 下层表「已生单可补打」的数据:每个「订单行 × 已生单批次号」一行。
     *
     * <pre>
     *   已收量(该行该批次)  = Σ form_flow_link.linked_quantity
     *        WHERE source_line_key = "{采购订单号}#{行id}"(**不含隔离行键**) AND batch_no = 该批次号 AND ACTIVE
     *   已补登量            = Σ bl_pu_label.打印数量 WHERE 补登='Y' AND 同一行同一批次号
     *   可补登量            = 已收量 − 已补登量
     * </pre>
     *
     * 为什么按批次拆:补登的码必须印**该批货单据上的那个批次号**(标签与实物/单据同号),
     * 而同一订单行的货可能是分几批收的、批次号各不相同。
     */
    private List<Map<String, Object>> supplementRows(String orderNo, List<Map<String, Object>> labels) {
        Map<String, Map<String, Object>> received = new LinkedHashMap<>();
        try {
            jdbc.query("SELECT source_line_key AS k, ISNULL(batch_no, N'') AS b, SUM(COALESCE(linked_quantity,0)) AS q,"
                            + " MAX(target_form_no) AS t"
                            + " FROM form_flow_link"
                            + " WHERE source_panel_code = ? AND source_form_no = ? AND link_status = 'ACTIVE'"
                            + "   AND source_line_key NOT LIKE N'%@%' AND ISNULL(batch_no, N'') <> N''"
                            + " GROUP BY source_line_key, ISNULL(batch_no, N'')",
                    rs -> {
                        String key = rs.getString("k");
                        String batch = str(rs.getString("b"));
                        int hash = key == null ? -1 : key.lastIndexOf('#');
                        if (hash < 0 || batch.isEmpty()) return;
                        String lineId = key.substring(hash + 1).trim();
                        received.put(lineId + "\u0001" + batch, new LinkedHashMap<>(Map.of(
                                "lineId", lineId, "批次号", batch,
                                "已收数量", rs.getDouble("q"),
                                "去向单据", str(rs.getString("t")))));
                    }, PANEL, orderNo);
        } catch (Exception ignore) { /* 表未建:退化为没有可补登的行 */ }

        // 已补登量:按 (行id, 批次号) 聚合
        Map<String, Double> marked = new LinkedHashMap<>();
        for (Map<String, Object> r : labels) {
            if (!isSupplement(r)) continue;
            String k = intOf(r.get("采购订单行id")) + "\u0001" + str(r.get("批次号"));
            marked.merge(k, num(r.get("打印数量")), Double::sum);
        }

        List<Map<String, Object>> out = new ArrayList<>();
        Map<Integer, Double> lastBox = lastBoxQtyByLine(orderNo);
        for (Map<String, Object> it : jdbc.queryForList(
                "SELECT id, [行号] AS 行号, [物料编码] AS 物料编码, [物料名称] AS 物料名称, [规格型号] AS 规格型号,"
                        + " [单位] AS 计量单位 FROM " + LINE_TABLE
                        + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", orderNo)) {
            int lineId = (int) num(it.get("id"));
            int nd = batchService.unitDecimals(str(it.get("计量单位")));
            for (Map<String, Object> rec : received.values()) {
                if (!String.valueOf(lineId).equals(str(rec.get("lineId")))) continue;
                String batch = str(rec.get("批次号"));
                double got = num(rec.get("已收数量"));
                double done = marked.getOrDefault(lineId + "\u0001" + batch, 0d);
                double can = Math.max(0d, got - done);
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("采购订单行id", lineId);
                row.put("行号", it.get("行号"));
                row.put("物料编码", it.get("物料编码"));
                row.put("物料名称", it.get("物料名称"));
                row.put("规格型号", it.get("规格型号"));
                row.put("计量单位", it.get("计量单位"));
                row.put("小数位数", nd);
                row.put("批次号", batch);
                row.put("去向单据", rec.get("去向单据"));
                row.put("已收数量", UnitPrecision.roundTo(got, nd));
                row.put("已补登数量", UnitPrecision.roundTo(done, nd));
                row.put("可补登数量", UnitPrecision.roundTo(can, nd));      // 本次最多能补登这么多
                // 每箱数量(2026-11-11):补登表同样按"该行最近一次打印填过的值"预填
                row.put("每箱数量", lastBox.getOrDefault(lineId, 0d));
                out.add(row);
            }
        }
        return out;
    }

    /** 已有打印记录(按头聚合;未生单合计 = 还压着多少余量;带 lines 供「重打」原样再打) */
    private List<Map<String, Object>> records(List<Map<String, Object>> labels) {
        Map<String, Map<String, Object>> byDoc = new LinkedHashMap<>();
        for (Map<String, Object> r : labels) {
            String docNo = str(r.get("单据编号"));
            Map<String, Object> rec = byDoc.computeIfAbsent(docNo, k -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("单据编号", docNo);
                m.put("批次号", r.get("批次号"));
                m.put("生产日期", r.get("生产日期"));       // 2026-10-23:打印时填的,记录表里一并可查
                m.put("打印人", r.get("打印人"));
                m.put("打印时间", r.get("打印时间"));
                m.put("打印次数", r.get("打印次数"));
                m.put("行数", 0);
                m.put("打印量合计", 0d);
                m.put("已生单合计", 0d);
                m.put("未生单合计", 0d);
                // 标签张数 / 零头箱(2026-11-11 用户口径「还要记录的打印里面对零头箱做标记」):
                // 张数 = Σ⌈打印数量 ÷ 每箱数量⌉(零头单独一张);零头箱 = Σ余数,>0 即"这批里有零头卡"
                m.put("标签张数", 0);
                m.put("零头箱", 0d);
                m.put("lines", new ArrayList<Map<String, Object>>());
                m.put("补登", true);                 // 下面按行累积,全为补登才是补登单
                return m;
            });
            rec.put("行数", (int) rec.get("行数") + 1);
            rec.put("补登", boolOf(rec.get("补登")) && isSupplement(r));
            rec.put("打印量合计", labelQty(num(rec.get("打印量合计")) + num(r.get("打印数量"))));
            rec.put("已生单合计", labelQty(num(rec.get("已生单合计")) + num(r.get("已生单量"))));
            rec.put("未生单合计", labelQty(num(rec.get("未生单合计")) + num(r.get("未生单量"))));
            // 张数与零头:每箱数量为空的历史单按"一张卡印整批"折算(0 零头)
            double lineQty = num(r.get("打印数量"));
            double lineBox = num(r.get("每箱数量"));
            int lineCards;
            double lineOdd;
            if (lineBox > 0) {
                long full = (long) Math.floor(lineQty / lineBox + 1e-9);
                lineOdd = Math.max(0d, labelQty(lineQty - full * lineBox));
                lineCards = (int) full + (lineOdd > 0 ? 1 : 0);
            } else {
                lineOdd = 0d;
                lineCards = lineQty > 0 ? 1 : 0;
            }
            rec.put("标签张数", (int) rec.get("标签张数") + lineCards);
            rec.put("零头箱", labelQty(num(rec.get("零头箱")) + lineOdd));
            // 「重打」要用:该单每行的物料与数量(一次一行 ⇒ 实际只有一行,历史单可能多行,故按列表给)
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> lines = (List<Map<String, Object>>) rec.get("lines");
            Map<String, Object> lb = new LinkedHashMap<>();
            lb.put("行号", r.get("采购订单行号"));
            lb.put("物料编码", r.get("物料编码"));
            lb.put("物料名称", r.get("物料名称"));
            lb.put("规格型号", r.get("规格型号"));
            lb.put("计量单位", r.get("计量单位"));
            lb.put("打印数量", r.get("打印数量"));
            lines.add(lb);
        }
        return new ArrayList<>(byDoc.values());
    }

    // ==================== ② 登记打印(一次可多行,但**每行各出一张单**) ====================

    /**
     * 登记一次打印:接受**一行或多行**,并**每行新建一张**材料码打印单(头 + 行),
     * 返回本次生成的单号列表与逐行数量(前端据此出纸)。
     *
     * <p><b>为什么"一次可以打多行,却要每行一张单"</b>(用户 2026-10-04 两条口径合起来):
     * 先提「打印需要是每次一行,不能多行否则作废就全部作废了」,再补「一次是可以打印多行的」——
     * 即:**弹窗上可以一次勾多行**(操作便利),但落到库里必须**一行一张单**,
     * 因为作废是按**单据编号**整张作的:{@code voidDoc} 一作废就是一张单里的所有行。
     * 所以粒度钉在"单"上:勾 3 行 ⇒ 3 张单(同一个批次号、3 个单号),作废其中一张只影响它那一行。
     *
     * <p><b>重打</b>请走 {@link #reprint}:同一张单原样再打一遍,只累加 打印次数、不新增预约。
     *
     * <p><b>上限(服务端重算,不信前端)</b>:逐行
     * {@code 打印数量 ≤ 该行头寸 − 其它存活打印行的未生单量}。同一请求里若有重复行,直接拒
     * (否则两段数量会各按"未含对方"的额度算,合起来可能超)。
     *
     * @param rows [{采购订单行id, 打印数量}] —— 一行或多行,但**每行一张单**
     * @param prodDate 生产日期(yyyy-MM-dd,**可空**) —— 2026-10-23 用户口径:批次号旁边填,
     *                 打印后印到材料码卡面「生产日期」栏;空 = 不登记,卡面该栏留空白手填线
     */
    @Transactional
    public Map<String, Object> print(String orderNo, String batchNo, List<Map<String, Object>> rows, String user) {
        return print(orderNo, batchNo, "", rows, user);
    }

    /**
     * 登记一次打印(带生产日期,2026-10-23)。语义同 {@link #print(String, String, List, String)},
     * 多出的 {@code prodDate} 落在**单头** {@code bd_pu_label.[生产日期]}:
     * 一张打印单 = 一个批次号 = 一批货 ⇒ 一个生产日期,与批次号同级(行表不放,免得同一张单的多行各写各的)。
     */
    @Transactional
    public Map<String, Object> print(String orderNo, String batchNo, String prodDate,
                                     List<Map<String, Object>> rows, String user) {
        return print(orderNo, batchNo, prodDate, "", rows, user);
    }

    /**
     * 登记一次打印(带来源打印记录,2026-11-09 用户口径
     * 「按这个打印后,要把这个按钮变灰,不能重复打;而且只要记录有金额」)。
     *
     * <p>{@code sourcePrintNo} = 材料码是按哪张**采购订单打印记录(有金额)**带出来的:
     * <ul>
     *   <li>必须是本订单、存活、且版式为「有金额」的记录;</li>
     *   <li>同一张记录只允许打一次材料码(按 bd_pu_label.[来源打印单号] 判重,作废后可重来);</li>
     *   <li>落库到单头 {@code [来源打印单号]},界面据此把对应按钮置灰。</li>
     * </ul>
     */
    @Transactional
    public Map<String, Object> print(String orderNo, String batchNo, String prodDate, String sourcePrintNo,
                                     List<Map<String, Object>> rows, String user) {
        if (orderNo == null || orderNo.isBlank()) throw new IllegalArgumentException("缺少采购订单号");
        String no = str(batchNo);
        PurchasePrintBalance.lock(jdbc, orderNo);
        String srcPrint = str(sourcePrintNo);
        LocalDate prod = parseDate(prodDate);   // 格式不对直接拒(张冠李戴的日期比空值更坏)
        // 来源打印记录校验(2026-11-09):只认本订单的「有金额」版式,且只能打一次
        if (!srcPrint.isEmpty()) {
            Map<String, Object> srcHead = firstRow(
                    "SELECT [采购订单号] AS orderNo, [打印版式] AS fmt FROM bd_pu_print"
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", srcPrint);
            if (srcHead == null) throw new IllegalArgumentException("采购订单打印记录不存在或已作废:" + srcPrint);
            if (!orderNo.equals(str(srcHead.get("orderNo")))) {
                throw new IllegalArgumentException("该打印记录不属于这张采购订单:" + srcPrint);
            }
            if (!"有金额".equals(str(srcHead.get("fmt")))) {
                throw new IllegalArgumentException("只有「有金额」的采购订单打印记录才能带出材料码:" + srcPrint);
            }
            Integer used = jdbc.queryForObject("SELECT COUNT(*) FROM bd_pu_label"
                    + " WHERE [来源打印单号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, srcPrint);
            if (used != null && used > 0) {
                throw new IllegalArgumentException("该采购订单打印记录已经打过材料码,不能重复打印:" + srcPrint);
            }
        }
        // 顶部批次号可以为空 —— 只要**每一行都自带批次号**(补登行必须自带:它要跟已生单单据同号)。
        // 逐行的空值在下面的循环里判,避免"只勾补登行"被顶部的空号误伤。
        if (no.length() > BATCH_NO_MAX) throw new IllegalArgumentException("批次号过长(最多 " + BATCH_NO_MAX + " 个字符):" + no);
        // 撞号闸(2026-12-09 预填可改;2026-12-15 按物料口径修正):
        //   · 批次号按「物料 + 当天」流水,不同物料**可以**有相同批次号(用户口径「根据不同的物料编码来识别」),
        //     所以不能再拿批次号全表查重(旧实现还误用了采购订单头表 bd_pu_order,该表没有「批次号」列 ⇒
        //     每次打印材料码都 500「列名 '批次号' 无效」);
        //   · 判据改为:**同一物料**的存活打印单里已有这个号 ⇒ 拒;不同物料共用同号 ⇒ 放行;
        //   · 补登行自带已生单的号(本就是要复用),不走这条闸。
        // 校验落在循环内、拿到本行解析后的 rowBatch + 物料编码之后(见下面「每行一张单」之前)。
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("请至少勾选一行并填写本次打印数量");
        java.util.Set<Integer> seen = new java.util.HashSet<>();
        for (Map<String, Object> r : rows) {
            if (!seen.add((int) num(r.get("采购订单行id")))) {
                throw new IllegalArgumentException("同一订单行在一次打印里出现了两次:行id " + (int) num(r.get("采购订单行id"))
                        + "(请合并成一行,或分两次打印)");
            }
        }

        Map<String, Object> head = firstRow("SELECT TOP 1 ISNULL([供应商编码],N'') AS supplierCode FROM " + HEAD_TABLE
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", orderNo);
        if (head == null) throw new IllegalArgumentException("采购订单不存在:" + orderNo);

        Map<String, Double> sentByKey = PurchasePrintBalance.totals(batchService.sentByLineKey(PANEL, orderNo));
        Map<String, Double> returnedByLine = batchService.returnedByOrderLine(orderNo);
        double ratio = printOverRatio();
        List<Map<String, Object>> orderLines = jdbc.queryForList(
                "SELECT id, [行号] AS 行号, [物料编码] AS 物料编码, [物料名称] AS 物料名称, [规格型号] AS 规格型号,"
                        + " [单位] AS 计量单位, ISNULL([数量],0) AS 数量,"
                        + " [行未执行数量] AS 金蝶未入库数量"
                        + " FROM " + LINE_TABLE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", orderNo);
        List<Map<String, Object>> labels = labelRows(orderNo);
        // 2026-12-22:材料码与送货单同一口径 —— 已完成(含被生单占用满)不可打印,额度同时受可用数量约束
        Map<String, OrderLinePending.Occ> pendingByLine = OrderLinePending.load(jdbc, List.of(orderNo));
        // 补登行的上限 = 该行该批次的「已收 − 已补登」;先按 (行id,批次号) 备好
        Map<String, Double> supCan = new LinkedHashMap<>();
        Map<String, String> supDoc = new LinkedHashMap<>();
        for (Map<String, Object> s : supplementRows(orderNo, labels)) {
            String k = intOf(s.get("采购订单行id")) + "\u0001" + str(s.get("批次号"));
            supCan.put(k, num(s.get("可补登数量")));
            supDoc.put(k, str(s.get("去向单据")));
        }
        List<Map<String, Object>> outRows = new ArrayList<>();
        List<String> docNos = new ArrayList<>();
        List<String> over = new ArrayList<>();
        // 同一物料重复使用旧批次号:只提示、不拦截(用户口径 2026-12-15「可以重复生同一个批次号」)
        List<String> batchTips = new ArrayList<>();
        // 本次请求里已经提示过的「批次号 + 物料」组合:同一物料多个订单行共用同一个号时只提示一次
        java.util.Set<String> seenBatchMaterial = new java.util.HashSet<>();
        for (Map<String, Object> r : rows) {
            int lineId = (int) num(r.get("采购订单行id"));
            double qty = num(r.get("打印数量"));
            boolean supplement = boolOf(r.get("补登"));
            // 补登行必须自带批次号(要跟已生单单据同号);常规行可用顶部输入框的号
            String rowBatch = str(r.get("批次号"));
            if (rowBatch.isEmpty()) rowBatch = no;
            if (rowBatch.length() > BATCH_NO_MAX) {
                throw new IllegalArgumentException("批次号过长(最多 " + BATCH_NO_MAX + " 个字符):" + rowBatch);
            }
            Map<String, Object> line = orderLines.stream().filter(x -> (int) num(x.get("id")) == lineId).findFirst().orElse(null);
            if (line == null) throw new IllegalArgumentException("采购订单行不存在或已作废:行 id " + lineId);
            // 2026-12-15:没带号的行按**该行物料**现取号 `yyyyMMdd-NN`(号池与生单共用,打印即占用)——
            // 用户口径「根据不同的物料编码来识别,不同物料可以是相同的批次号」。
            // 补登行例外:它必须自带号(要跟已生单单据上的号一致),绝不在这里发新号。
            if (rowBatch.isEmpty() && !supplement) {
                rowBatch = batchService.nextBatchNo(str(line.get("物料编码")));
            }
            if (rowBatch.isEmpty()) {
                throw new IllegalArgumentException((supplement ? "「已生单补打」行必须带批次号(取该批货单据上的号)"
                        : "批次号不能为空") + ":行 " + str(line.get("行号")));
            }
            if (qty <= 0) continue;
            // 每箱数量(2026-11-11 用户口径「每箱数量才等于标识卡上的数量」+ 同日「这个设计为必填」):
            // 卡面「数量」印它、**标签张数 = ⌈本次打印数量 ÷ 每箱数量⌉** 也靠它算 ⇒ 必须填。
            //   · 缺失/0 = 必填项没填,拒(说不出该出几张纸);
            //   · 大于本次打印数量 = 一整箱比整批还多,逻辑矛盾,拒;
            //   · 记到行表(= 打印时的快照,重打原样重现同一批卡)。
            double boxQty = num(r.get("每箱数量"));
            if (!(boxQty > 0)) {
                over.add("第 " + str(line.get("行号")) + " 行:请填写每箱数量(必填)"
                        + "(标识卡上的数量按它印、标签张数按「本次打印数量 ÷ 每箱数量」算)");
                continue;
            }
            if (boxQty > qty + 0.000001) {
                over.add("第 " + str(line.get("行号")) + " 行:每箱数量 " + trim(boxQty)
                        + " 大于本次打印数量 " + trim(qty) + "(每箱装得比整批还多,请核对)");
                continue;
            }
            if (supplement) {
                // ★ 已生单补登:只为**已收(已生单)**的量补打码 —— 不预约、不出隔离行,上限 = 已收 − 已补登
                double capSup = supCan.getOrDefault(lineId + "\u0001" + rowBatch, -1d);
                if (capSup < 0d) {
                    over.add("第 " + str(line.get("行号")) + " 行:批次号 " + rowBatch
                            + " 上没有已生单(已收)的量,不能按「已生单补打」打印");
                    continue;
                }
                if (qty > capSup + 0.000001) {
                    over.add("第 " + str(line.get("行号")) + " 行:批次号 " + rowBatch + " 补打 " + trim(qty)
                            + " 超出可补打量 " + trim(capSup) + "(已收 " + trim(num(supCan.get(lineId + "\u0001" + rowBatch)))
                            + " − 已补登 —— 已经打过码的那部分不再重复补)");
                    continue;
                }
            } else {
                double orderQty = num(line.get("数量"));
                double used = sentByKey.getOrDefault(orderNo + "#" + lineId, 0d);
                double ret = returnedByLine.getOrDefault(BatchService.normLineNo(str(line.get("行号"))), 0d);
                // 上限按该行单位精度取整(2026-11-09):计件单位整数、kg/米 3 位 —— 与弹窗显示同源
                int nd = batchService.unitDecimals(str(line.get("计量单位")));
                double allowed = batchService.overAllowance(orderQty, used, BatchService.effectiveReturned(used, ret), ratio, nd);
                Map<String, Object> guard = new LinkedHashMap<>();
                guard.put("行号", line.get("行号"));
                guard.put("金蝶未入库数量", line.get("金蝶未入库数量"));
                OrderLinePending.apply(guard, pendingByLine, orderNo);
                if (OrderLinePending.isDone(guard)) {
                    String why = Boolean.TRUE.equals(guard.get("占用满"))
                            ? "金蝶未入库量已被生单占用(" + str(guard.get("占用单据")) + ")"
                            : "金蝶未入库量已为 0";
                    over.add("第 " + str(line.get("行号")) + " 行已完成(" + why
                            + "),不能打印材料码(可打开查看,不能勾选打印)");
                    continue;
                }
                Object availObj = guard.get("可用数量");
                double limitBase = availObj == null ? allowed
                        : Math.min(allowed, Math.max(0d, num(availObj)));
                // 其它存活**待生单**打印行压着的量(补登行不预约,不算;本次请求里前面几行是别的订单行)
                double others = 0d;
                for (Map<String, Object> lb : labels) {
                    if ((int) num(lb.get("采购订单行id")) != lineId || isSupplement(lb)) continue;
                    others += num(lb.get("未生单量"));
                }
                double cap = UnitPrecision.floorTo(limitBase - others, nd);
                if (qty > cap + 0.000001) {
                    over.add("第 " + str(line.get("行号")) + " 行:本次打印 " + trim(qty) + " 超出可打印量 " + trim(cap)
                            + "(不允许超送:订单数量 " + trim(orderQty) + " − 已送 "
                            + trim(used) + " + 已退回 " + trim(ret) + " − 其它打印记录已预约 "
                            + trim(others) + "; 金蝶未入库 " + trim(num(guard.get("金蝶未入库数量")))
                            + " − 生单占用 " + trim(num(guard.get("在途占用数量"))) + ")");
                    continue;
                }
            }
            // ★ 批次号复用提示(2026-12-15 按物料):同一物料以前用过这个号 ⇒ **只提示、不拦截**,
            //   本次仍按该号继续打印(用户口径「可以重复生同一个批次号」);不同物料共用同号提示不误伤;
            //   补登行自带老号不查(它本来就是给已生单那批补打);
            //   同一请求里同一物料多行共用同一个号时只提示一次。
            if (!supplement) {
                String itemCode = str(line.get("物料编码"));
                String pair = rowBatch + "\u0001" + itemCode;
                if (seenBatchMaterial.add(pair)) {
                    String prior = batchService.priorBatchDoc(itemCode, rowBatch);
                    if (!prior.isEmpty()) {
                        batchTips.add("批次号 " + rowBatch + " 已被物料 " + itemCode + " 的 " + prior
                                + " 用过，本次仍按该批次号继续打印（同一批次号允许重复使用）");
                    }
                }
            }
            // ★ 每行一张单:各自取号、各自建头(作废时才互不牵连)
            String docNo = formNoService.next(PREFIX, user);
            jdbc.update("INSERT INTO bd_pu_label ([单据编号],[单据日期],[采购订单号],[供应商编码],[批次号],[生产日期],"
                            + " [来源打印单号],[打印人],[打印时间],[打印次数],asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,SYSDATETIME(),1,?,SYSDATETIME(),'N')",
                    docNo, LocalDate.now(), orderNo, str(head.get("supplierCode")), rowBatch,
                    prod == null ? null : java.sql.Date.valueOf(prod),
                    srcPrint.isEmpty() ? null : srcPrint, user, user);
            jdbc.update("INSERT INTO bl_pu_label ([单据编号],[采购订单行号],[采购订单行id],[物料编码],[物料名称],"
                            + " [规格型号],[计量单位],[打印数量],[每箱数量],[补登],[去向单据],asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                    docNo, line.get("行号"), lineId, line.get("物料编码"), line.get("物料名称"),
                    line.get("规格型号"), line.get("计量单位"), qty,
                    boxQty > 0 ? boxQty : null, supplement ? "Y" : "N",
                    supplement ? supDoc.get(lineId + "\u0001" + rowBatch) : null, user);
            docNos.add(docNo);
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("单据编号", docNo);
            o.put("采购订单行id", lineId);
            o.put("行号", line.get("行号"));
            o.put("物料编码", line.get("物料编码"));
            o.put("物料名称", line.get("物料名称"));
            o.put("规格型号", line.get("规格型号"));
            o.put("计量单位", line.get("计量单位"));
            o.put("打印数量", qty);
            o.put("每箱数量", boxQty > 0 ? boxQty : null);   // 出纸用:卡面「数量」印它(空 ⇒ 前端回退打印数量)
            o.put("批次号", rowBatch);
            o.put("补登", supplement);
            outRows.add(o);
        }
        if (!over.isEmpty()) {
            // 有超限行 → 整笔回滚(事务),把问题行一次说清,而不是只报第一条
            throw new IllegalStateException(String.join(";", over));
        }
        if (outRows.isEmpty()) throw new IllegalStateException("本次没有可打印的数量(各行打印数量均为 0)");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", docNos.get(0));       // 兼容单行调用:就是它
        out.put("单据编号列表", docNos);
        out.put("张数", docNos.size());
        // 批次号(2026-12-15):号在**明细行**,每行一张单 ⇒ 各行一个号。整单唯一的那个才回在顶层键上,
        // 多行(多号)时顶层为空、逐号看 lines[].批次号 —— 前端成功提示据此列出真号。
        java.util.Set<String> rowNos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> o : outRows) if (o.get("批次号") != null) rowNos.add(String.valueOf(o.get("批次号")));
        out.put("批次号", rowNos.size() == 1 ? rowNos.iterator().next() : "");
        out.put("批次号列表", new ArrayList<>(rowNos));
        if (!batchTips.isEmpty()) out.put("提示", new ArrayList<>(batchTips));
        out.put("生产日期", prod == null ? "" : prod.toString());   // 出纸卡面直接印它(空=留手填线)
        out.put("采购订单号", orderNo);
        out.put("供应商编码", str(head.get("supplierCode")));
        out.put("打印次数", 1);
        out.put("lines", outRows);
        return out;
    }

    /**
     * 重打:把**同一张**材料码打印单原样再打一遍(纸卡了/打歪了),只把 打印次数 +1。
     *
     * <p>**不新增任何预约** —— 这正是原先"复用同一张头"承担的语义(重打不重复占量),
     * 改成"一次一行一张单"之后必须由本入口承担,否则重打会被当成新打印而重复扣量。
     * 返回该单的行(物料/规格/数量/每箱数量),前端据此重新出纸(含尾箱)。
     * 已作废的单不能重打。
     */
    @Transactional
    public Map<String, Object> reprint(String docNo, String user) {
        return reprint(docNo, user, 1);
    }

    /**
     * 重打/补打(2026-12-22 用户口径):同一张材料码打印单一次补打 copies 份(1~50),
     * 打印次数累加 copies;纸面仍按每箱数量摊卡(尾箱数量低于每箱数量时单独一张),
     * 不新增预约、不改行数量/批次号。
     */
    @Transactional
    public Map<String, Object> reprint(String docNo, String user, int copies) {
        String no = str(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印单号");
        int n = copies <= 0 ? 1 : Math.min(copies, 50);
        Map<String, Object> head = firstRow("SELECT TOP 1 [采购订单号] AS orderNo, [批次号] AS batchNo,"
                + " [供应商编码] AS supplierCode, CONVERT(varchar(10),[生产日期],120) AS prodDate"
                + " FROM bd_pu_label WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT [采购订单行号] AS 行号, [物料编码] AS 物料编码, [物料名称] AS 物料名称,"
                        + " [规格型号] AS 规格型号, [计量单位] AS 计量单位, ISNULL([打印数量],0) AS 打印数量,"
                        + " [每箱数量] AS 每箱数量"
                        + " FROM bl_pu_label WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        if (lines.isEmpty()) throw new IllegalStateException("该打印单没有存活行,无法重打:" + no);
        for (Map<String, Object> l : lines) l.put("每箱数量", num(l.get("每箱数量")));   // null → 0(未填)
        jdbc.update("UPDATE bd_pu_label SET [打印人] = ?, [打印时间] = SYSDATETIME(),"
                + " [打印次数] = ISNULL([打印次数],0) + ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE [单据编号] = ?", user, n, user, no);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        out.put("批次号", head.get("batchNo"));
        out.put("生产日期", str(head.get("prodDate")));      // 重打按单头原样带出(与批次号同一条路径)
        out.put("采购订单号", head.get("orderNo"));
        out.put("供应商编码", str(head.get("supplierCode")));
        out.put("打印次数", (int) num(firstRow("SELECT ISNULL([打印次数],0) AS t FROM bd_pu_label WHERE [单据编号]=?", no).get("t")));
        out.put("本次份数", n);
        out.put("lines", lines);
        return out;
    }

    // ==================== ②-2 从「历史送货单」打材料码(2026-12-15) ====================

    /**
     * 从一张**历史送货单**(「打印订单无金额 / 合单送货单」落下的报表打印记录 MP-…)给它的行打材料码。
     *
     * <p>用户口径(2026-12-15):
     *   「供应商打印的时候,对应有个历史送货单打印……选择对应送货单,进去可以打印对应的材料码,
     *     然后也有记录」+「只能打印一次,填写每箱数量后就能打印出来,并且可以正常作废。
     *     在打印材料码那里也有占位记录」。
     *
     * <p>口径:
     * <ol>
     *   <li>**一张送货单只许打一次**:按 {@code bd_pu_label.[来源打印单号]} 判重(存活记录存在即拒),
     *       作废后可以重来 —— 与 2026-11-09「有金额记录只能打一次」同一条规则;</li>
     *   <li>数量 = 送货单行上的**本次送货数量**({@code bl_pu_print.[打印数量]}),不接受前端改数,
     *       前端只传「每箱数量」(必填、≤ 送货数量),张数由它算;</li>
     *   <li>批次号 = 按该行**物料**现取 {@code yyyyMMdd-NN}(与生单/打码共用一个号池,打印即占用);</li>
     *   <li>落库带 {@code [来源打印单号] = 送货单号} ⇒ 在「打印材料码」的占位记录里也看得见
     *       (它照样占用订单行余量,不许重复打)。</li>
     * </ol>
     *
     * @param deliveryNo 送货单号(MP-…)
     * @param rows       [{送货单号?, 采购订单行id, 每箱数量}](空 = 该送货单全部行;建单张只是 printFromDeliveries 的一元特例)
     * @param rows       [{采购订单行id, 每箱数量}](空 = 该送货单全部行)
     */
    @Transactional
    public Map<String, Object> printFromDelivery(String deliveryNo, String prodDate,
                                                 List<Map<String, Object>> rows, String user) {
        String no = str(deliveryNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少送货单号");
        return printFromDeliveries(List.of(no), prodDate, rows, user);
    }

    /**
     * 从**一批历史送货单**给它们的行打材料码(2026-12-15 第二轮用户口径「合单后的一批单要可以一起打印材料码」)。
     *
     * <p>「合单送货单」一次落 N 张 MP 记录(每张采购订单一份)、纸上却是一张纸 ⇒ 打码也必须能整批一次出。
     * 口径与单张完全一致,只是多了"一批"这一层:
     * <ol>
     *   <li>**每一张送货单各自只许打一次**(按 {@code bd_pu_label.[来源打印单号]} 判重,存活记录存在即拒);</li>
     *   <li>整批一个事务:**任一单不合法/超量 ⇒ 整批回滚**,不会出现"前三张打了、第四张失败";</li>
     *   <li>数量仍取该单行的送货数量({@code bl_pu_print.[打印数量]}),前端只传"行 + 每箱数量";</li>
     *   <li>行归属:前端可带 {@code 送货单号},不带就按行 id 在所选单里就近匹配(同一行被两张单各送一次时以带 docNo 的为准)。</li>
     * </ol>
     *
     * @param deliveryNos 送货单号列表(MP-…)
     * @param prodDate    生产日期(yyyy-MM-dd,可空)
     * @param rows        [{送货单号?, 采购订单行id, 每箱数量}](空 = 所选每张单的全部行)
     */
    @Transactional
    public Map<String, Object> printFromDeliveries(List<String> deliveryNos, String prodDate,
                                                   List<Map<String, Object>> rows, String user) {
        // 去重 + 去空
        List<String> docs = new ArrayList<>();
        for (String d : deliveryNos == null ? List.<String>of() : deliveryNos) {
            String no = str(d);
            if (!no.isEmpty() && !docs.contains(no)) docs.add(no);
        }
        if (docs.isEmpty()) throw new IllegalArgumentException("缺少送货单号");
        // ① 逐单校验(存在 / 无金额 / 未打过料码) —— 任一条不合法整批拒
        Map<String, Map<String, Object>> heads = new LinkedHashMap<>();
        for (String no : docs) {
            Map<String, Object> head = firstRow("SELECT [采购订单号] AS orderNo, ISNULL([供应商编码],N'') AS supplierCode,"
                    + " [打印版式] AS fmt FROM bd_pu_print WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
            if (head == null) throw new IllegalArgumentException("送货单不存在或已作废:" + no);
            if (!"无金额".equals(str(head.get("fmt")))) throw new IllegalArgumentException("只有送货单(无金额)可以按单打材料码:" + no);
                        // 2026-12-15 第四轮:整单「只能打一次」取消 ⇒ 改成按行判断(支持部分补打;整单每行都打过才拒),
            // 逐行校验见下面 picks 循环里的 lineUsed。
            heads.put(no, head);
        }
        // ① 供应商会话:只能给自己供应商的送货单打码(防猜单号越权);
        // ② 2026-12-22 用户口径「供应商打印材料码必须根据送货单来打印」:数量就取送货单行
        //    (送货单本身在打印时已按订单数量封顶),不再拿订单剩余可打二次卡 —— 否则单据已送/已收后,
        //    历史送货单会因「剩余可打=0」而打不出材料码。
        String sessionSupplier = supplierPortal.currentSupplierCode();
        if (sessionSupplier != null && sessionSupplier.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用,请联系采购部");
        }
        if (sessionSupplier != null) {
            for (String no : docs) {
                if (!sessionSupplier.equals(str(heads.get(no).get("supplierCode")))) {
                    throw new org.springframework.security.access.AccessDeniedException("该送货单不属于当前供应商:" + no);
                }
            }
        }
        LocalDate prod = parseDate(prodDate);
        heads.values().stream().map(h -> str(h.get("orderNo"))).distinct().sorted()
                .forEach(no -> PurchasePrintBalance.lock(jdbc, no));
        // ② 取所选单的全部行(键 = 送货单号 + 行id —— 同一订单行可能被两张送货单各送一次)
        String in = String.join(",", java.util.Collections.nCopies(docs.size(), "?"));
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT l.[单据编号] AS docNo, l.[采购订单行id] AS lineId, l.[行号] AS 行号,"
                        + " l.[物料编码] AS 物料编码, l.[物料名称] AS 物料名称, l.[规格型号] AS 规格型号,"
                        + " l.[单位] AS 计量单位, ISNULL(l.[打印数量],0) AS 送货数量,"
                        + " ISNULL(o.[数量],0) AS 订单数量, o.[行未执行数量] AS 金蝶未入库数量,"
                        + " o.[行号] AS 订单行号, o.[单位] AS 订单单位"
                        + " FROM bl_pu_print l"
                        + " LEFT JOIN bl_pu_order o ON o.id = l.[采购订单行id] AND ISNULL(o.asp_cancel,'N') <> 'Y'"
                        + " WHERE l.[单据编号] IN (" + in + ") AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY l.[单据编号], l.id", docs.toArray());
        if (lines.isEmpty()) throw new IllegalArgumentException("所选送货单没有明细行");
        Map<String, Map<String, Object>> byKey = new LinkedHashMap<>();
        Map<Integer, String> firstDocOfLine = new HashMap<>();
        for (Map<String, Object> l : lines) {
            byKey.put(str(l.get("docNo")) + "|" + (int) num(l.get("lineId")), l);
            firstDocOfLine.putIfAbsent((int) num(l.get("lineId")), str(l.get("docNo")));
        }
        // ③ 攒 pick:未指定行 = 全部行;指定了就以带 docNo 的为准,没带就就近匹配
        List<Map<String, Object>> picks = new ArrayList<>();
        if (rows == null || rows.isEmpty()) {
            for (Map<String, Object> l : lines) {
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("送货单号", l.get("docNo"));
                p.put("采购订单行id", (int) num(l.get("lineId")));
                picks.add(p);
            }
        } else {
            picks.addAll(rows);
        }
        List<String> over = new ArrayList<>();
        // 对应采购订单行存在性缓存 + 2026-12-22:按历史送货单打材料码也要受
        // 「生单占用」限制、已完成明细不可打印(与送货单/材料码弹窗同一口径)。
        Map<String, Map<String, Object>> orderLineCache = new HashMap<>();
        Map<String, Map<String, OrderLinePending.Occ>> pendingByOrder = new HashMap<>();
        Map<String, Map<String, Double>> returnedByOrder = new HashMap<>();
        Map<String, List<Map<String, Object>>> labelsByOrder = new HashMap<>();
        Map<String, Map<Integer, PurchasePrintBalance.Line>> balances = new HashMap<>();
        Map<String, Double> requested = new HashMap<>();
        // ④ 逐行落库(每行一张材料码打印单;单头带来源送货单号)
        List<Map<String, Object>> outRows = new ArrayList<>();
        List<String> docNos = new ArrayList<>();
        java.util.Set<String> orderNos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : picks) {
            int lineId = (int) num(r.get("采购订单行id"));
            String docNo = str(r.get("送货单号"));
            if (docNo.isEmpty()) docNo = firstDocOfLine.getOrDefault(lineId, "");
            Map<String, Object> line = byKey.get(docNo + "|" + lineId);
            if (line == null) { over.add("行 id " + lineId + " 不在所选的送货单里"); continue; }
            Map<String, Object> head = heads.get(docNo);
            double qty = num(line.get("送货数量"));
            double boxQty = num(r.get("每箱数量"));
            String lineNo = str(line.get("行号"));
            if (!(qty > 0)) { over.add("送货单 " + docNo + " 第 " + lineNo + " 行:送货数量为 0,不需要打码"); continue; }
            if (!(boxQty > 0)) { over.add("送货单 " + docNo + " 第 " + lineNo + " 行:请填写每箱数量(必填)"); continue; }
            if (boxQty > qty + 0.000001) {
                over.add("送货单 " + docNo + " 第 " + lineNo + " 行:每箱数量 " + trim(boxQty) + " 大于送货数量 " + trim(qty));
                continue;
            }
            // 批次号:弹窗里预填 + 必填,用户可改 ⇒ 传了就用传的,没传才自动取号(2026-12-15)
            String batchIn = str(r.get("批次号"));
            if (!batchIn.isEmpty() && batchIn.length() > BATCH_NO_MAX) {
                over.add("送货单 " + docNo + " 第 " + lineNo + " 行:批次号超过 " + BATCH_NO_MAX + " 字");
                continue;
            }
            String batch = batchIn.isEmpty() ? batchService.nextBatchNo(str(line.get("物料编码"))) : batchIn;
            // 这一行已经打过材料码 ⇒ 跳过并报出来(部分补打时只打没打过的行)
            Integer lineUsed = jdbc.queryForObject("SELECT COUNT(*) FROM bl_pu_label l"
                    + " JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号] AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                    + " WHERE h.[来源打印单号]=? AND l.[采购订单行id] = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'",
                    Integer.class, docNo, lineId);
            if (lineUsed != null && lineUsed > 0) {
                over.add("送货单 " + docNo + " 第 " + lineNo + " 行已打过材料码(要重打请先作废那张打印单)");
                continue;
            }
            String orderNo = str(head.get("orderNo"));
            String orderLineKey = orderNo + "|" + lineId;
            Map<String, Object> ol = orderLineCache.get(orderLineKey);
            if (ol == null) {
                ol = firstRow("SELECT id FROM bl_pu_order"
                        + " WHERE id = ? AND [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", lineId, orderNo);
                if (ol == null) {
                    over.add("送货单 " + docNo + " 第 " + lineNo + " 行:对应采购订单行不存在或已作废,不能打印材料码");
                    continue;
                }
                orderLineCache.put(orderLineKey, ol);
            }
            // 生单占用 + 已完成判定(与送货单/材料码弹窗口径一致)
            String orderLineNo = str(line.get("订单行号"));
            if (orderLineNo.isEmpty()) orderLineNo = lineNo;
            Map<String, Object> guard = new LinkedHashMap<>();
            guard.put("行号", orderLineNo);
            guard.put("金蝶未入库数量", line.get("金蝶未入库数量"));
            OrderLinePending.apply(guard,
                    pendingByOrder.computeIfAbsent(orderNo, k -> OrderLinePending.load(jdbc, List.of(k))), orderNo);
            if (OrderLinePending.isDone(guard)) {
                String why = Boolean.TRUE.equals(guard.get("占用满"))
                        ? "金蝶未入库量已被生单占用(" + str(guard.get("占用单据")) + ")"
                        : "金蝶未入库量已为 0";
                over.add("送货单 " + docNo + " 第 " + lineNo + " 行已完成(" + why
                        + "),不能打印材料码(可打开查看,不能勾选打印)");
                continue;
            }
            // 数量取送货单行,但仍要与「订单剩余 / 可用数量 − 其它打印记录已预约」核对:
            // 不允许超送,已被生单在途占用/其它材料码预约吃掉的量不能重复打印。
            {
                String unit = str(line.get("订单单位"));
                if (unit.isEmpty()) unit = str(line.get("计量单位"));
                int nd = batchService.unitDecimals(unit);
                double orderQty = num(line.get("订单数量"));
                var paper = balances.computeIfAbsent(orderNo, k -> PurchasePrintBalance.load(jdbc, k))
                        .getOrDefault(lineId, PurchasePrintBalance.EMPTY);
                Map<String, Double> retMap = returnedByOrder.computeIfAbsent(orderNo, k -> batchService.returnedByOrderLine(k));
                double used = paper.sent();
                double ret = retMap.getOrDefault(BatchService.normLineNo(orderLineNo), 0d);
                double allowed = batchService.overAllowance(orderQty, used, BatchService.effectiveReturned(used, ret), printOverRatio(), nd);
                Object availObj = guard.get("可用数量");
                double limitBase = availObj == null ? allowed : Math.min(allowed, Math.max(0d, num(availObj)));
                double others = 0d;
                for (Map<String, Object> lb : labelsByOrder.computeIfAbsent(orderNo, k -> labelRows(k))) {
                    if ((int) num(lb.get("采购订单行id")) != lineId || isSupplement(lb)) continue;
                    others += num(lb.get("未生单量"));
                }
                others += requested.getOrDefault(orderLineKey, 0d);
                double cap = UnitPrecision.floorTo(Math.min(limitBase - others,
                        paper.waiting().getOrDefault(docNo, 0d)), nd);
                requested.merge(orderLineKey, qty, Double::sum);
                if (qty > cap + 0.000001) {
                    over.add("送货单 " + docNo + " 第 " + lineNo + " 行:送货数量 " + trim(qty)
                            + " 超出可打印量 " + trim(cap)
                            + "(不允许超送:订单数量 " + trim(orderQty) + " − 已送 " + trim(used)
                            + " + 已退回 " + trim(ret) + " − 其它材料码已预约 " + trim(others)
                            + "; 金蝶未入库 " + trim(num(guard.get("金蝶未入库数量")))
                            + " − 生单占用 " + trim(num(guard.get("在途占用数量"))) + ")");
                    continue;
                }
            }
            String labelDoc = formNoService.next(PREFIX, user);
            jdbc.update("INSERT INTO bd_pu_label ([单据编号],[单据日期],[采购订单号],[供应商编码],[批次号],[生产日期],"
                            + " [来源打印单号],[打印人],[打印时间],[打印次数],asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,SYSDATETIME(),1,?,SYSDATETIME(),'N')",
                    labelDoc, LocalDate.now(), str(head.get("orderNo")), str(head.get("supplierCode")), batch,
                    prod == null ? null : java.sql.Date.valueOf(prod), docNo, user, user);
            jdbc.update("INSERT INTO bl_pu_label ([单据编号],[采购订单行号],[采购订单行id],[物料编码],[物料名称],"
                            + " [规格型号],[计量单位],[打印数量],[每箱数量],[补登],asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                    labelDoc, line.get("行号"), lineId, line.get("物料编码"), line.get("物料名称"),
                    line.get("规格型号"), line.get("计量单位"), qty, boxQty, "N", user);
            docNos.add(labelDoc);
            orderNos.add(str(head.get("orderNo")));
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("单据编号", labelDoc);
            o.put("来源送货单号", docNo);
            o.put("采购订单行id", lineId);
            o.put("行号", line.get("行号"));
            o.put("物料编码", line.get("物料编码"));
            o.put("物料名称", line.get("物料名称"));
            o.put("规格型号", line.get("规格型号"));
            o.put("计量单位", line.get("计量单位"));
            o.put("打印数量", qty);
            o.put("每箱数量", boxQty);
            o.put("批次号", batch);
            outRows.add(o);
        }
        if (!over.isEmpty()) throw new IllegalStateException(String.join(";", over));
        if (outRows.isEmpty()) throw new IllegalStateException("本次没有可打印的数量");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", docNos.get(0));
        out.put("单据编号列表", docNos);
        out.put("张数", docNos.size());
        java.util.Set<String> rowNos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> o : outRows) rowNos.add(String.valueOf(o.get("批次号")));
        out.put("批次号", rowNos.size() == 1 ? rowNos.iterator().next() : "");
        out.put("批次号列表", new ArrayList<>(rowNos));
        out.put("生产日期", prod == null ? "" : prod.toString());
        out.put("采购订单号", String.join("、", orderNos));
        Map<String, Object> h0 = heads.get(docs.get(0));
        out.put("供应商编码", str(h0.get("supplierCode")));
        out.put("来源送货单号", docs.size() == 1 ? docs.get(0) : String.join("、", docs));
        out.put("配送单数", docs.size());
        out.put("打印次数", 1);
        out.put("lines", outRows);
        return out;
    }

    // ==================== ③ 作废(软删,预约自动释放) ====================

    /**
     * 作废一张材料码打印单:头 + 行一并软删(asp_cancel='Y')。
     * 预约量因此立刻从余量里**释放**(预约是"存活打印行"派生出来的,软删即消失)——
     * 这是方案里"打印即占用"必须配的释放出口:打错了、货不来了都能回到可送状态。
     *
     * <p>**号池回收(2026-12-15 第二轮用户口径)**:作废时若该号正是该物料当天的**最后一个号**,
     * 号池退 1(下一个号复用它);若该料当天已经发出过更大的号(如作废 03 但 04 已在),
     * **不退**(见 {@link BatchService#reclaimBatchNo})—— 下一个号只能从 04 往上加。
     * 台账/已发出的号一律不动(与 {@link BatchService#RECYCLE_ON_RELEASE} 是两件事)。
     */
    @Transactional
    public Map<String, Object> voidDoc(String docNo, String user) {
        String no = str(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印单号");
        Map<String, Object> row = firstRow("SELECT TOP 1 [采购订单号] AS orderNo, [批次号] AS batchNo FROM bd_pu_label"
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (row == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        // 号池回收要按「物料」认(批次号是按物料各算各的):取这张单第一行的物料编码
        Map<String, Object> firstLine = firstRow("SELECT TOP 1 [物料编码] FROM bl_pu_label WHERE [单据编号] = ?"
                + " ORDER BY id", no);
        String itemCode = firstLine == null ? "" : str(firstLine.get("物料编码"));
        int n = jdbc.update("UPDATE bl_pu_label SET asp_cancel='Y', asp_user2=?, asp_time2=SYSDATETIME()"
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, no);
        jdbc.update("UPDATE bd_pu_label SET asp_cancel='Y', asp_user2=?, asp_time2=SYSDATETIME() WHERE [单据编号] = ?", user, no);
        boolean reclaimed = false;
        try {
            reclaimed = batchService.reclaimBatchNo(itemCode, str(row.get("batchNo")));
        } catch (Exception e) {
            // 回收失败不影响作废本身(单已作废、预约已释放);号池最多保持"不复用",不会发重号
            log.warn("[pu-label] 号池回收失败(不影响作废):单号={} 批次号={} 物料={} 原因={}",
                    no, row.get("batchNo"), itemCode, e.getMessage());
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        out.put("采购订单号", row.get("orderNo"));
        out.put("批次号", row.get("batchNo"));
        out.put("作废行数", n);
        out.put("号已回收", reclaimed);
        return out;
    }

    // ==================== ④ 预约 / 已生单量(供 batchLines 与生单校验) ====================

    /**
     * 该订单**全部存活打印行**,每行带派生出来的 已生单量 / 未生单量。
     * 字段:单据编号 / 批次号 / 采购订单行id / 采购订单行号 / 物料编码 / 物料名称 / 规格型号 / 计量单位 /
     * 打印数量 / 已生单量 / 未生单量 / 打印时间 / 打印次数。
     *
     * <p>⚠ **已生单量按「隔离行的专属 lineKey」派生**({@code {采购订单号}#{行id}@{本行id}}):
     * 生单时那一行走的是自己的键(见 PushGenerateHandler.isolatedLineKey 的注释 —— 否则用同一个
     * 批次号混单时会把"原行送的"也算进"已打印行送的")。所以这里必须用同一个键去数 link,
     * 两处口径必须一致,改一处就得改另一处。
     */
    /**
     * 每个采购订单行**最近一次**填过的「每箱数量」(2026-11-11)。
     *
     * <p>用途:弹窗再次打开时预填 —— 同一物料的包装规格不变,每次重抄纯属重复劳动。
     * 只认存活打印行里 &gt; 0 的值;从没填过(含本需求之前的历史行 NULL)⇒ 不在表里,
     * 前端按"未填"处理(卡面回退印本次打印数量,与旧版行为一致)。
     */
    private Map<Integer, Double> lastBoxQtyByLine(String orderNo) {
        Map<Integer, Double> out = new LinkedHashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT l.[采购订单行id] AS lineId, l.[每箱数量] AS box FROM bl_pu_label l"
                        + " JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号]"
                        + " WHERE h.[采购订单号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND l.[每箱数量] IS NOT NULL AND l.[每箱数量] > 0 ORDER BY l.id", orderNo)) {
            int lineId = intOf(r.get("lineId"));
            // 按 l.id 升序读,后写覆盖前写 ⇒ 留下的就是最近一次
            if (lineId > 0) out.put(lineId, num(r.get("box")));
        }
        return out;
    }

    public List<Map<String, Object>> labelRows(String orderNo) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT l.id AS 行id, l.[采购订单行id] AS 采购订单行id, l.[采购订单行号] AS 采购订单行号,"
                        + " l.[物料编码] AS 物料编码, l.[物料名称] AS 物料名称, l.[规格型号] AS 规格型号,"
                        + " l.[计量单位] AS 计量单位, ISNULL(l.[打印数量],0) AS 打印数量,"
                        + " l.[每箱数量] AS 每箱数量,"
                        + " ISNULL(l.[补登], N'N') AS 补登, l.[去向单据] AS 去向单据,"
                        + " h.[单据编号] AS 单据编号, h.[批次号] AS 批次号,"
                        + " CONVERT(varchar(10), h.[生产日期], 120) AS 生产日期,"
                        + " h.[打印人] AS 打印人, CONVERT(varchar(19), h.[打印时间], 120) AS 打印时间,"
                        + " ISNULL(h.[打印次数],0) AS 打印次数,"
                        // 已生单量:**派生**,不落表 —— 下游单作废/删除时 link 置 RELEASED,这里自动回落
                        + " ISNULL((SELECT SUM(COALESCE(f.linked_quantity,0)) FROM form_flow_link f"
                        + "         WHERE f.source_panel_code = 'PU_ORDER'"
                        + "           AND f.source_line_key = h.[采购订单号] + N'#' + CAST(l.[采购订单行id] AS nvarchar(20))"
                        + "                                 + N'@' + CAST(l.id AS nvarchar(20))"
                        + "           AND f.link_status = 'ACTIVE'), 0) AS 已生单量"
                        + " FROM bl_pu_label l JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号]"
                        + " WHERE h.[采购订单号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY h.[批次号], l.[采购订单行号], l.id", orderNo);
        for (Map<String, Object> r : rows) {
            double printed = num(r.get("打印数量"));
            double generated = num(r.get("已生单量"));
            boolean sup = isSupplement(r);
            r.put("打印数量", labelQty(printed));
            r.put("每箱数量", labelQty(num(r.get("每箱数量"))));   // 2026-11-11:重打/记录展示用(0=未填)
            r.put("已生单量", labelQty(generated));
            // 补登行**恒为 0**:它是给已经收完的货补打的码,从来不等生单(不产生隔离行)
            r.put("未生单量", sup ? 0d : labelQty(Math.max(0d, printed - generated)));
        }
        return rows;
    }

    // ==================== ⑤ 打印明细生成的单据:批次号锁定的判定 ====================

    /**
     * 该单据的批次号是否**不可修改**(用户口径「只要有关打印明细生成的单据都不可以修改批次号」)。
     *
     * <p>判据 = 这张单的来源链里有没有**隔离行键**(`{订单号}#{行id}@{打印行id}`)的 ACTIVE link:
     * 有 ⇒ 它是由材料码(打印明细)生出来的,标签上已经印着那个批次号,系统只能服从、不许再改。
     *
     * <p>为什么不用"批次号与某条打印记录相同"来判:常规生单的公式号(供应商-日期)与打印号**经常同名**,
     * 那样会把普通单据也误锁。来源行键有没有 `@` 才是**唯一可靠**的出身标记。
     *
     * @return {锁定: boolean, 批次号: 该单的批次号, 依据: 说明文字}
     */
    public Map<String, Object> batchLock(String panelCode, String docNo) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("锁定", false);
        out.put("批次号", "");
        out.put("依据", "");
        if (panelCode == null || panelCode.isBlank() || docNo == null || docNo.isBlank()) return out;
        try {
            Map<String, Object> row = firstRow("SELECT TOP 1 batch_no AS b, source_line_key AS k FROM form_flow_link"
                    + " WHERE target_panel_code = ? AND target_form_no = ? AND link_status = 'ACTIVE'"
                    + "   AND source_line_key LIKE N'%@%'", panelCode, docNo);
            if (row == null) return out;
            out.put("锁定", true);
            out.put("批次号", str(row.get("b")));
            out.put("依据", "本单由材料码打印明细生成(标签上已印此批次号),批次号不可修改");
        } catch (Exception ignore) { /* 表未建/无 link:不锁 */ }
        return out;
    }

    // ==================== 小工具 ====================

    private static Map<Integer, List<Map<String, Object>>> groupByLine(List<Map<String, Object>> rows) {
        Map<Integer, List<Map<String, Object>>> out = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) out.computeIfAbsent((int) num(r.get("采购订单行id")), k -> new ArrayList<>()).add(r);
        return out;
    }

    /** 若干打印行的未生单量合计(打印弹窗按行展示"还压着多少"用) */
    private static double sumPending(List<Map<String, Object>> rows) {
        double v = 0d;
        for (Map<String, Object> r : rows) v += num(r.get("未生单量"));
        return labelQty(v);
    }

    private Map<String, Object> firstRow(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private static double num(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        if (o == null || String.valueOf(o).isBlank()) return 0d;
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return 0d; }
    }

    private static int intOf(Object o) {
        if (o instanceof Number n) return n.intValue();
        if (o == null || String.valueOf(o).isBlank()) return 0;
        try { return (int) Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return 0; }
    }

    private static boolean boolOf(Object o) {
        if (o instanceof Boolean b) return b;
        String s = str(o);
        return "true".equalsIgnoreCase(s) || "Y".equalsIgnoreCase(s) || "是".equals(s) || "1".equals(s);
    }

    // 采购订单和材料码允许四位数量，预览及生单占用都保留原始数量精度。
    private static double labelQty(double v) { return UnitPrecision.roundTo(v, UnitPrecision.MAX_DECIMALS); }

    /**
     * 解析前端传来的生产日期(yyyy-MM-dd / yyyy/MM/dd,也接受 yyyyMMdd)。
     * 空 → null(不登记,卡面留手填线);格式不对 → 直接抛,宁可拒也不把"看不懂的日期"落库
     * (生产日期是会印到实物标签上的事实,错一个字符就是整批货的身份错了)。
     */
    private static LocalDate parseDate(String s) {
        String v = str(s).replace('/', '-');
        if (v.isEmpty()) return null;
        try {
            if (v.length() == 8 && !v.contains("-")) {
                return LocalDate.parse(v.substring(0, 4) + "-" + v.substring(4, 6) + "-" + v.substring(6, 8));
            }
            return LocalDate.parse(v);
        } catch (Exception e) {
            throw new IllegalArgumentException("生产日期格式不正确(应为 yyyy-MM-dd):" + s);
        }
    }

    /** 数量展示:整数不带小数点(与前端口径一致) */
    private static String trim(double v) {
        return Math.abs(v - Math.rint(v)) < 1e-9 ? String.valueOf((long) Math.rint(v)) : String.valueOf(labelQty(v));
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o).trim(); }
}
