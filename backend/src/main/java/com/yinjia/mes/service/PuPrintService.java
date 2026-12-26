package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 采购订单「报表打印记录」—— 有金额 / 无金额两个报表的打印留痕、重打与作废(2026-11-07)。
 *
 * <h3>为什么有这张表(用户口径)</h3>
 * 用户问「弹窗有对已经打印的做记录吗」后选「像材料码那样」:
 * 每次打印存一份快照(版式 / 勾了哪几行 / 每行本次数量 / 合计 / 打印人 / 时间),
 * 弹窗底部列出来,可重打(原样再出纸、打印次数+1)、可作废(只作废这张纸)。
 *
 * <h3>与材料码({@link PuLabelService})的区别 —— 别混用</h3>
 * <ul>
 *   <li>材料码:一张单 = 一个批次号,<b>打印即预约</b>订单余量,作废要释放预约;</li>
 *   <li>本服务:一次打印 = 一组「哪几行 × 各自数量」的<b>报表快照</b>,
 *       <b>不占用订单量、不产生预约</b>，作废只是软删这张纸的记录;</li>
 *   <li>两者表、接口、单号前缀(MQ / MP)都分开,避免报表打印污染材料码的预约口径。</li>
 * </ul>
 *
 * <h3>口径</h3>
 * <ul>
 *   <li>「确定并打印」先落库再出纸:纸上内容 = 落库快照(见 {@link #print});</li>
 *   <li>改过数量的行,小计 = 单价 × 本次数量(4 位小数);
 *       <b>没改数量的行沿用订单原金额</b>(可能含折扣/整单分摊,不能被打印这一步抹掉);</li>
 *   <li>重打只把 {@code 打印次数 + 1},不新增记录、不改任何数量;</li>
 *   <li>作废 = 软删(asp_cancel='Y'),**没有预约要释放**;</li>
 *   <li><b>不建面板</b>(同材料码):只在采购订单打印弹窗里反查;权限由 PxController 按
 *       内部账号面板权 / 供应商逐单归属把关。</li>
 * </ul>
 */
@Service
public class PuPrintService {

    /** 单号前缀:报表打印记录 → MP-yyyy-MM-nnnn(走 s_allno 号池;FormNoService 已登记本表) */
    private static final String PREFIX = "MP";
    /** 合并批次号的日期段(2026-12-15):MB-yyyyMMddHHmmss-NNNN,合单一次 N 张记录共用一个 */
    private static final DateTimeFormatter MERGE_BATCH_FMT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    /** 采购订单面板码 / 订单头表 / 订单行表 */
    private static final String PANEL = "PU_ORDER";
    private static final String ORDER_HEAD = "bd_pu_order";
    private static final String ORDER_LINE = "bl_pu_order";
    /** 本服务的打印记录头 / 行 */
    private static final String HEAD = "bd_pu_print";
    private static final String LINE = "bl_pu_print";
    /** 版式取值:与前端「打印版式」两个单选一致(中文数据键,ADR-0001) */
    public static final String FMT_AMOUNT = "有金额";
    public static final String FMT_NO_AMOUNT = "无金额";
    /** 需方联系人候选的系统参数键 / 兜底默认 / 条数上限(2026-11-11) */
    private static final String BUYER_CONTACTS_KEY = "pu_order.buyer_contacts";
    private static final String BUYER_CONTACTS_DEFAULT = "孙郝聪|13718162430";
    private static final int BUYER_CONTACTS_MAX = 12;

    private final JdbcTemplate jdbc;
    private final FormNoService formNoService;
    /**
     * 超送比例 + 计量单位精度(2026-11-09 用户口径:「打印的时候没有和材料码一样考虑到超送问题」)。
     * 采购订单**打印**也要有上限:本次打印数量 ≤ 订单数量 ×(1 + 超送比例),
     * 超送量按该行单位精度向下取整(个/卷=整数、kg/米=3 位),与材料码「剩余可打」同一套取整函数。
     */
    private final BatchService batchService;
    /**
     * 2026-12-22 用户口径「供应商打印不能设置超送,必须等于订单数量,赠品保留」:
     * 送货单(无金额)的打印上限固定 = 订单数量(不再乘 1+最高超额比例)。
     * 有金额版式仍按 2026-12-07 口径不设额度。
     * (构造参数 supplierPortal 保留仅为兼容既有探针/调用方,打印已不再从它取比例。)
     */
    @SuppressWarnings("unused")
    private final SupplierPortalService supplierPortal;

    public PuPrintService(JdbcTemplate jdbc, FormNoService formNoService, BatchService batchService,
                          SupplierPortalService supplierPortal) {
        this.jdbc = jdbc;
        this.formNoService = formNoService;
        this.batchService = batchService;
        this.supplierPortal = supplierPortal;
    }

    /** 当前生效的最高超额比例:固定 0(不允许超送,打印上限=订单数量) */
    private double printOverRatio() {
        return 0d;
    }

    // ==================== ① 已打印记录(弹窗反查) ====================
    /**
     * 某张采购订单的打印记录(新的在上)。
     *
     * <p>只回**存活**记录(作废的软删行不再出现,与材料码弹窗同口径)。
     * 字段:单据编号 / 打印版式 / 打印人 / 打印时间 / 打印次数 / 行数 / 数量合计 / 金额合计。
     */
    public List<Map<String, Object>> records(String orderNo) {
        String no = str(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少采购订单号");
        return jdbc.queryForList(
                "SELECT [单据编号] AS 单据编号, [打印版式] AS 打印版式, ISNULL([打印人],N'') AS 打印人,"
                        + " CONVERT(varchar(19), [打印时间], 120) AS 打印时间, ISNULL([打印次数],0) AS 打印次数,"
                        + " ISNULL([行数],0) AS 行数, ISNULL([数量合计],0) AS 数量合计, [金额合计] AS 金额合计,"
                        + " [对应单号] AS 对应单号, CONVERT(varchar(10),[送货日期],23) AS 送货日期, [送货地址] AS 送货地址"
                        + " FROM " + HEAD
                        + " WHERE [采购订单号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY ISNULL([打印时间], CAST('1900-01-01' AS datetime2)) DESC, id DESC", no);
    }

    // ==================== ①-2 打印额度(超送) ====================

    /**
     * 每行的「剩余可打」—— 2026-11-09 用户口径:
     * 「打印的时候没有和材料码一样考虑到超送问题」→「和材料码一样,这些都要有」(截图:订单数量/已送/已打印/剩余可打)。
     *
     * <p>口径与材料码弹窗**同一套**(2026-12-22 起不允许超送,比例固定 0):
     * <pre>剩余可打 = 订单数量 − 已送 + 已退回 − 已打印</pre>
     * 其中:
     * <ul>
     *   <li>已送 / 已退回 取 {@link BatchService#sentByLineKey} / {@link BatchService#returnedByOrderLine} —— 与材料码同源;</li>
     *   <li>已打印 = 本订单该行**存活打印记录**(bd_pu_print/bl_pu_print,作废的不算)的打印数量合计 ——
     *       等价于材料码的「已打印预约」:打过的量已经从这张订单里划走了,再打就超了(要原样再出一张用「重打」);</li>
     *   <li><b>按版式隔离(2026-11-09 用户口径「有金额和无金额切换打印同一个不一样,不要有版本限制」)</b>:
     *       「已打印」只统计**同一打印版式**的记录 —— 有金额与无金额是两张不同的纸,
     *       各打各的额度,打无金额不会吃掉有金额的剩余可打(反之亦然);</li>
     *   <li>上限按该行计量单位精度向下取整(个/卷=整数、kg/米=3 位),负数归 0。</li>
     *   <li>不允许超送(2026-12-22 用户口径):超送比例固定 0,上限就是订单数量(滚动扣减已送/已退回/已打印)。</li>
     * </ul>
     *
     * @param format {@link #FMT_AMOUNT} / {@link #FMT_NO_AMOUNT};null/空 = 不按版式隔离(汇总全部版式)
     * @return { 超送比例: 0, 打印版式: ..., lines: [{采购订单行id, 行号, 单位, 小数位数, 订单数量,
     *          已送数量, 已退回数量, 已打印数量, 剩余可打, 可打印上限}] }
     */
    public Map<String, Object> quotas(String orderNo, String format) {
        String no = str(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少采购订单号");
        String fmt = normalizeFormat(format);
        double ratio = printOverRatio();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("超送比例", ratio);
        out.put("打印版式", fmt);
        // 限额:送货单(无金额)对所有账号封顶(2026-12-15 第二轮「内部账号也做限制」);
        // 有金额版式仍按 2026-12-07「不设额度」。
        out.put("限额", FMT_NO_AMOUNT.equals(fmt));
        out.put("最高超额比例", ratio);
        out.put("lines", quotaRows(no, fmt, ratio));
        return out;
    }

    /** 兼容旧调用(不按版式隔离) */
    public Map<String, Object> quotas(String orderNo) {
        return quotas(orderNo, null);
    }

    /**
     * 已打印量(按采购订单行):只统计**指定版式**、未作废的打印记录。
     * 选单列表「已打印数量」列用(2026-12-07 用户口径:送货单选单只显示采购订单数量 + 已打印数量)。
     */
    public Map<Integer, Double> printedByLine(String orderNo, String format) {
        String no = str(orderNo);
        String fmt = normalizeFormat(format);
        Map<Integer, Double> out = new HashMap<>();
        List<Object> args = new ArrayList<>();
        args.add(no);
        StringBuilder sql = new StringBuilder(
                "SELECT l.[采购订单行id] AS id, SUM(l.[打印数量]) AS q FROM " + LINE + " l"
                        + " JOIN " + HEAD + " h ON h.[单据编号] = l.[单据编号]"
                        + " WHERE h.[采购订单号] = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(h.asp_cancel,'N') <> 'Y' AND l.[采购订单行id] IS NOT NULL");
        if (fmt != null) {
            sql.append(" AND h.[打印版式] = ?");
            args.add(fmt);
        }
        sql.append(" GROUP BY l.[采购订单行id]");
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            out.put((int) num(r.get("id")), num(r.get("q")));
        }
        return out;
    }

    /**
     * 额度行(内部/公开共用):口径见 {@link #quotas(String, String)};print() 校验也用它,保证弹窗与校验同源。
     *
     * @param format 只统计该打印版式的已打印量;null = 全部版式合计
     */
    public List<Map<String, Object>> quotaRows(String orderNo, String format) {
        return quotaRows(orderNo, format, printOverRatio());
    }

    /**
     * 额度行(带指定比例):2026-12-22 起调用方一律传 0(不允许超送,上限=订单数量)。
     */
    private List<Map<String, Object>> quotaRows(String orderNo, String format, double ratio) {
        String no = str(orderNo);
        String fmt = normalizeFormat(format);
        Map<String, Double> sentByKey = batchService.sentByLineKey("PU_ORDER", no);
        Map<String, Double> returnedByLine = batchService.returnedByOrderLine(no);
        Map<Integer, Double> printedByLine = new HashMap<>();
        List<Object> args = new ArrayList<>();
        args.add(no);
        StringBuilder sql = new StringBuilder(
                "SELECT l.[采购订单行id] AS id, SUM(l.[打印数量]) AS q FROM " + LINE + " l"
                        + " JOIN " + HEAD + " h ON h.[单据编号] = l.[单据编号]"
                        + " WHERE h.[采购订单号] = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(h.asp_cancel,'N') <> 'Y' AND l.[采购订单行id] IS NOT NULL");
        if (fmt != null) {
            sql.append(" AND h.[打印版式] = ?");
            args.add(fmt);
        }
        sql.append(" GROUP BY l.[采购订单行id]");
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            printedByLine.put((int) num(r.get("id")), num(r.get("q")));
        }
        // 2026-12-22:打印额度同时按下述三项约束 —
        //   ① 原口径:订单数量 − 已送 + 已退回(按单位精度取整);
        //   ② 生单占用:可用数量 = 金蝶未入库 − 在途占用(OrderLinePending,与生单/选单同源);
        //   ③ 当前版式已经打印过的量(同版式存活记录)。
        // 取 min(①, ②) 再减 ③:数据一致时 ① 与 ② 相等(不重复扣),链接缺失时由 ② 兜住;
        // 可用数量 ≤ 0 ⇒ 已完成(含被在途单占满),剩余可打归 0 且前端不可勾选。
        Map<String, OrderLinePending.Occ> pendingByLine = OrderLinePending.load(jdbc, List.of(no));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT id, [行号] AS 行号, [单位] AS 单位, ISNULL([数量],0) AS 数量,"
                        + " [行未执行数量] AS 金蝶未入库数量"
                        + " FROM " + ORDER_LINE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no)) {
            int lineId = (int) num(r.get("id"));
            int nd = batchService.unitDecimals(str(r.get("单位")));
            double qty = num(r.get("数量"));
            String lno = str(r.get("行号"));
            double used = sentByKey.getOrDefault(no + "#" + lineId, 0d);
            double ret = returnedByLine.getOrDefault(lno, 0d);
            double printed = printedByLine.getOrDefault(lineId, 0d);
            Map<String, Object> guard = new LinkedHashMap<>();
            guard.put("行号", r.get("行号"));
            guard.put("金蝶未入库数量", r.get("金蝶未入库数量"));
            OrderLinePending.apply(guard, pendingByLine, no);
            boolean done = OrderLinePending.isDone(guard);
            double allowed = BatchService.overAllowance(qty, used, ret, ratio, nd);      // 含超送的头寸
            Object availObj = guard.get("可用数量");
            double limitBase = availObj == null ? allowed : Math.min(allowed, Math.max(0d, num(availObj)));
            double remain = done ? 0d : UnitPrecision.floorTo(Math.max(0d, limitBase - printed), nd);  // 减去已打印的纸
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("采购订单行id", lineId);
            row.put("行号", r.get("行号"));
            row.put("单位", r.get("单位"));
            row.put("小数位数", nd);
            row.put("订单数量", qty);
            row.put("已送数量", UnitPrecision.roundTo(used, nd));
            row.put("已退回数量", UnitPrecision.roundTo(ret, nd));
            row.put("已打印数量", UnitPrecision.roundTo(printed, nd));
            row.put("金蝶未入库数量", r.get("金蝶未入库数量"));
            row.put("在途占用数量", guard.get("在途占用数量"));
            row.put("占用单据", guard.get("占用单据"));
            row.put("占用单数", guard.get("占用单数"));
            row.put("可用数量", guard.get("可用数量"));
            row.put("占用满", Boolean.TRUE.equals(guard.get("占用满")));
            row.put("已完成", done);
            row.put("行状态", done ? "已完成" : "可加入");
            row.put("剩余可打", remain);
            row.put("可打印上限", remain);
            out.add(row);
        }
        return out;
    }

    // ==================== ② 登记一次打印(先落库,再出纸) ====================

    /**
     * 登记一次打印:按「勾选的行 + 本次打印数量」落一份**快照**(1 条头 + N 条行),返回落纸行。
     *
     * <p>服务端**不信前端传的数量/金额**,一律回订单行重算:
     * <ul>
     *   <li>数量 = 前端本次填写值(必须 &gt; 0,否则拒 —— 不想打印的行应该取消勾选);</li>
     *   <li>小计 = 数量改过 ? 单价 × 数量 : 订单行原金额(见类注释);</li>
     *   <li>物料/规格/单位/税率/交期/备注 取订单行当前值做快照(订单以后改了不影响历史纸面)。</li>
     * </ul>
     *
     * @param orderNo 采购订单号
     * @param format  {@link #FMT_AMOUNT} / {@link #FMT_NO_AMOUNT}(其它值按有金额处理)
     * @param rows    [{采购订单行id, 打印数量}]
     * @param user    操作人
     * @return 落纸所需:单据编号 / 打印版式 / 行数 / 数量合计 / 金额合计 / lines(纸面键:数量=本次打印数量、金额=小计)
     */
    @Transactional
    public Map<String, Object> print(String orderNo, String format, List<Map<String, Object>> rows, String user) {
        return print(orderNo, format, rows, user, Map.of());
    }

    @Transactional
    public Map<String, Object> print(String orderNo, String format, List<Map<String, Object>> rows,
                                     String user, Map<String, Object> body) {
        return printInternal(orderNo, format, rows, user, true, null, DeliveryHeader.from(str(format), body));
    }

    /**
     * 打印主逻辑(单张订单;合单/互打共用):打印限额固定按订单数量,不允许超送。
     *
     * @param linkTwin 是否做「有金额 ↔ 无金额」互相对应(单张打印要;合单送货单不要 ——
     *                 合单是几张订单各落一份无金额记录,不该跟别的纸配成一对)
     * @param mergeBatch 合单批次号(2026-12-15:合单一次落 N 张记录写同一个号;单张打印传 null)
     */
    private Map<String, Object> printInternal(String orderNo, String format, List<Map<String, Object>> rows,
                                              String user, boolean linkTwin, String mergeBatch, DeliveryHeader delivery) {
        String no = str(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少采购订单号");
        String fmt = FMT_NO_AMOUNT.equals(str(format)) ? FMT_NO_AMOUNT : FMT_AMOUNT;
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("请至少勾选一行明细");
        Map<String, Object> order = firstRow(
                "SELECT [单据编号] AS no, ISNULL([供应商编码],N'') AS supplierCode,"
                        + " CONVERT(varchar(10), [交货日期], 120) AS 交货日期"
                        + " FROM " + ORDER_HEAD + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (order == null) throw new IllegalArgumentException("采购订单不存在:" + no);

        List<Map<String, Object>> orderLines = jdbc.queryForList(
                "SELECT id, [行号] AS 行号, [物料编码] AS 物料编码, [物料名称] AS 物料名称, [规格型号] AS 规格型号,"
                        + " [单位] AS 单位, ISNULL([数量],0) AS 数量, [单价] AS 单价, [金额] AS 金额,"
                        + " ISNULL([税率%],0) AS 税率, ISNULL([备注],N'') AS 备注,"
                        + " [行未执行数量] AS 金蝶未入库数量,"
                        + " CONVERT(varchar(10), [预计到货日期], 120) AS 预计到货日期"
                        + " FROM " + ORDER_LINE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        Map<Integer, Map<String, Object>> byId = new LinkedHashMap<>();
        for (Map<String, Object> l : orderLines) byId.put((int) num(l.get("id")), l);
        // 2026-12-22:送货单也被「生单占用」限制 + 已完成明细不能打印(可查看)。
        // 在途占用与生单/选单同源(OrderLinePending),可用数量 = 金蝶未入库 − 在途占用。
        Map<String, OrderLinePending.Occ> pendingByLine = OrderLinePending.load(jdbc, List.of(no));

        // 打印送货单(无金额)封顶 = 订单数量(2026-12-22 用户口径「供应商打印不能设置超送,
        // 必须等于订单数量,赠品保留」):**所有账号**的无金额版式都不允许超送,
        // 不再读取/使用「最高超额比例」;有金额版式仍不设额度。赠品数量照旧单独计、不占本上限。
        boolean printLimit = FMT_NO_AMOUNT.equals(fmt);
        double ratio = printOverRatio();   // 固定 0
        Map<String, Double> limitSent = null;
        Map<String, Double> limitReturned = null;
        Map<Integer, Double> limitPrinted = null;
        if (printLimit) {
            limitSent = batchService.sentByLineKey(PANEL, no);
            limitReturned = batchService.returnedByOrderLine(no);
            limitPrinted = printedByLine(no, fmt);
        }

        Set<Integer> seen = new LinkedHashSet<>();
        List<Map<String, Object>> outLines = new ArrayList<>();
        double qtyTotal = 0d;
        double amtTotal = 0d;
        // 赠品数量(2026-12-07 用户口径「送货单也需要考虑赠品数量」):按行手工填,不计价、
        // 只并入数量合计;单张验收两条路(单张/合单)在出纸前都由服务端按行落快照。
        double giftTotal = 0d;
        boolean hasAmt = false;
        for (Map<String, Object> r : rows) {
            int lineId = (int) num(r.get("采购订单行id"));
            double qty = num(r.get("打印数量"));
            // 赠品数量(2026-12-07):与本行数量并列的第二个量,可空/0;负数当 0,不挡打印。
            double gift = Math.max(0d, num(r.get("赠品数量")));
            if (lineId <= 0) throw new IllegalArgumentException("打印行缺少采购订单行id");
            if (!seen.add(lineId)) {
                throw new IllegalArgumentException("同一订单行在一次打印里出现了两次:行id " + lineId + "(请合并成一行)");
            }
            Map<String, Object> line = byId.get(lineId);
            if (line == null) throw new IllegalArgumentException("采购订单行不存在或已作废:行id " + lineId);
            if (!(qty > 0)) {
                throw new IllegalArgumentException("第 " + str(line.get("行号")) + " 行的本次打印数量必须大于 0(不打印的行请取消勾选)");
            }
            // 2026-12-07 用户口径「采购订单有金额和无金额的打印不要有打印额度限制」:
            // 打印数量不再按「剩余可打」封顶(仍必须 > 0);已送/已打印/剩余可打仅作弹窗参考列。
            double orderQty = num(line.get("数量"));
            if (printLimit) {
                // 2026-12-22:先判「已完成」—— 金蝶已收满 或 余量已被生单在途占用吃光,
                // 两者都不允许再打印送货单(弹窗仍列出、可查看;前端禁用勾选)。
                Map<String, Object> guard = new LinkedHashMap<>();
                guard.put("行号", line.get("行号"));
                guard.put("金蝶未入库数量", line.get("金蝶未入库数量"));
                OrderLinePending.apply(guard, pendingByLine, no);
                if (OrderLinePending.isDone(guard)) {
                    String why = Boolean.TRUE.equals(guard.get("占用满"))
                            ? "金蝶未入库量已被生单占用(" + str(guard.get("占用单据")) + ")"
                            : "金蝶未入库量已为 0";
                    throw new IllegalArgumentException("第 " + str(line.get("行号")) + " 行已完成(" + why
                            + "),不能打印送货单(可打开查看,不能勾选打印)");
                }
                // 送货单:累计打印量(同版式存活记录)不得超
                // min(订单数量 − 已送 + 已退回, 金蝶未入库 − 生单在途占用);不允许超送。
                int nd = batchService.unitDecimals(str(line.get("单位")));
                String lno = str(line.get("行号"));
                double used = limitSent.getOrDefault(no + "#" + lineId, 0d);
                double ret = limitReturned.getOrDefault(lno, 0d);
                double allowed = BatchService.overAllowance(orderQty, used, ret, ratio, nd);
                Object availObj = guard.get("可用数量");
                double limitBase = availObj == null ? allowed
                        : Math.min(allowed, Math.max(0d, num(availObj)));
                double printedQty = limitPrinted.getOrDefault(lineId, 0d);
                double remain = UnitPrecision.floorTo(Math.max(0d, limitBase - printedQty), nd);
                if (qty > remain + 0.000001) {
                    throw new IllegalArgumentException("第 " + lno + " 行:本次送货数量 " + fmtNum(qty)
                            + " 超出可打印量 " + fmtNum(remain) + "(不允许超送:订单数量 " + fmtNum(orderQty)
                            + " − 已送 " + fmtNum(used) + " + 已退回 " + fmtNum(ret)
                            + "; 金蝶未入库 " + fmtNum(num(guard.get("金蝶未入库数量")))
                            + " − 生单占用 " + fmtNum(num(guard.get("在途占用数量")))
                            + " − 已打印 " + fmtNum(printedQty) + ")");
                }
            }
            boolean changed = Math.abs(qty - orderQty) > 1e-9;
            Double subtotal = null;
            if (changed) {
                double price = num(line.get("单价"));
                subtotal = round4(price * qty);
            } else if (line.get("金额") != null) {
                subtotal = round4(num(line.get("金额")));
            }
            String due = str(line.get("预计到货日期"));
            if (due.isEmpty()) due = str(order.get("交货日期"));

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("采购订单行id", lineId);
            row.put("行号", line.get("行号"));
            row.put("物料编码", line.get("物料编码"));
            row.put("物料名称", line.get("物料名称"));
            row.put("规格型号", line.get("规格型号"));
            row.put("单位", line.get("单位"));
            row.put("订单数量", round4(orderQty));
            row.put("数量", round4(qty));          // 纸面「数量」列 = 本次打印数量
            row.put("单价", line.get("单价"));
            row.put("金额", subtotal);             // 纸面「小计」列
            row.put("税率%", line.get("税率"));
            row.put("预计到货日期", due);           // 纸面「交期要求」列
            row.put("赠品数量", round4(gift));      // 纸面「赠品数量」列(只有该版式/合单才印)
            // 2026-12-07 合单送货单「双击行添加备注,不引用行备注」:请求行带了 备注 就用请求的,
            // 没带(单张打印/老调用方)仍取订单行当前备注。
            Object remarkIn = r.get("备注");
            row.put("备注", remarkIn == null ? str(line.get("备注")) : str(remarkIn));
            outLines.add(row);
            qtyTotal += qty;
            giftTotal += gift;
            if (subtotal != null) { amtTotal += subtotal; hasAmt = true; }
        }

        String docNo = formNoService.next(PREFIX, user);
        double qtySum = round4(qtyTotal);
        Double amtSum = (FMT_AMOUNT.equals(fmt) && hasAmt) ? round4(amtTotal) : null;
        jdbc.update("INSERT INTO " + HEAD + " ([单据编号],[单据日期],[采购订单号],[供应商编码],[打印版式],"
                        + " [打印人],[打印时间],[打印次数],[行数],[数量合计],[金额合计],[合并批次],[送货日期],[送货地址],asp_user1,asp_time1,asp_cancel)"
                        + " VALUES (?,?,?,?,?,?,SYSDATETIME(),1,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                docNo, LocalDate.now(), no, str(order.get("supplierCode")), fmt, user,
                outLines.size(), qtySum, amtSum, mergeBatch, delivery.date(), delivery.address(), user);
        for (Map<String, Object> l : outLines) {
            jdbc.update("INSERT INTO " + LINE + " ([单据编号],[采购订单行id],[行号],[物料编码],[物料名称],"
                            + " [规格型号],[单位],[订单数量],[打印数量],[赠品数量],[单价],[小计],[税率%],[交期要求],[备注],"
                            + " asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),'N')",
                    docNo, l.get("采购订单行id"), l.get("行号"), l.get("物料编码"), l.get("物料名称"),
                    l.get("规格型号"), l.get("单位"), l.get("订单数量"), l.get("数量"), l.get("赠品数量"),
                    l.get("单价"), l.get("金额"), l.get("税率%"), l.get("预计到货日期"), l.get("备注"), user);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", docNo);
        out.put("采购订单号", no);
        out.put("打印版式", fmt);
        delivery.writeTo(out);
        // 相互记录(2026-11-09 用户口径「有各自份额,但是要互相记录对方的对应信息,可以相互对着打印」):
        // 取**另一版式最近一张存活记录**做对照,双向写「对应单号」。
        List<String> twins = jdbc.queryForList(
                "SELECT TOP 1 [单据编号] FROM " + HEAD
                        + " WHERE [采购订单号] = ? AND [打印版式] <> ? AND [单据编号] <> ?"
                        + "   AND ISNULL(asp_cancel,'N') <> 'Y'"
                        // 只跟**还没配对**的对方记录配(一对一):否则会把别人已配好的对照抢过来
                        + "   AND [对应单号] IS NULL"
                        + " ORDER BY ISNULL([打印时间], CAST('1900-01-01' AS datetime2)) DESC, id DESC",
                String.class, no, fmt, docNo);
        String twin = (linkTwin && !twins.isEmpty()) ? twins.get(0) : null;
        if (twin != null && !twin.isBlank()) {
            // 一对一:先把别人指向 twin / docNo 的旧引用清掉,再互写,避免出现"两张都指着同一张"
            jdbc.update("UPDATE " + HEAD + " SET [对应单号] = NULL WHERE [对应单号] = ? AND [单据编号] <> ?", twin, docNo);
            jdbc.update("UPDATE " + HEAD + " SET [对应单号] = NULL WHERE [对应单号] = ? AND [单据编号] <> ?", docNo, twin);
            jdbc.update("UPDATE " + HEAD + " SET [对应单号] = ? WHERE [单据编号] = ?", twin, docNo);
            jdbc.update("UPDATE " + HEAD + " SET [对应单号] = ? WHERE [单据编号] = ?", docNo, twin);
        }
        out.put("对应单号", twin);
        out.put("打印人", user);
        out.put("行数", outLines.size());
        out.put("数量合计", qtySum);
        out.put("赠品合计", round4(giftTotal));
        out.put("金额合计", amtSum);
        out.put("打印次数", 1);
        out.put("lines", outLines);
        return out;
    }

    // ==================== ②-1b 合单送货单(2026-12-07) ====================

    /**
     * 采购订单「无金额打印(送货单)」的**合单**入口(2026-12-07 用户口径):
     * 「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。
     * (并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,
     * 不能够打开,每个供应商只能看自己的】)」
     *
     * <p>口径:
     * <ul>
     *   <li>**按单落账、按纸出纸**:N 张订单各落一份「无金额」打印记录(额度、重打、作废仍按单,
     *       与单张送货单完全同源),但**只出一张纸** —— 返回的 {@code lines} 把各单的落纸行合并,
     *       每行多一个 `来源订单号`;</li>
     *   <li>**同一供应商**:混了别家直接拒(与合单生单同一条闸门;服务端也兜一次,不信前端);</li>
     *   <li>**赠品数量**:每行随行传入(可空/0),落 {@code bl_pu_print.赠品数量},只并入数量、不计价;</li>
     *   <li>**不配对**({@code linkTwin=false}):合单是几张单各打一张无金额纸,不该与别的有金额纸互写「对应单号」。</li>
     * </ul>
     *
     * @param orders [{ orderNo, lines: [{采购订单行id, 打印数量, 赠品数量}] }]
     * @return 纸面:打印版式 / 单据编号s(各单记录号)/ 供应商编码 / 供应商 / lines(合并,带来源订单号)/ 数量合计 / 赠品合计
     */
    @Transactional
    public Map<String, Object> printMerged(List<Map<String, Object>> orders, String user) {
        return printMerged(orders, user, Map.of());
    }

    @Transactional
    public Map<String, Object> printMerged(List<Map<String, Object>> orders, String user, Map<String, Object> body) {
        DeliveryHeader delivery = DeliveryHeader.from(FMT_NO_AMOUNT, body);
        if (orders == null || orders.isEmpty()) throw new IllegalArgumentException("请至少选择一张采购订单");
        List<Map<String, Object>> combined = new ArrayList<>();
        List<String> heads = new ArrayList<>();
        // 合并批次(2026-12-15 用户口径「合单后的一批单要可以一起打印材料码」):
        //   这一批 N 张 MP 记录写同一个号,历史送货单打印页据此成组多选、一次出整批标签
        String mergeBatch = "MB-" + LocalDateTime.now().format(MERGE_BATCH_FMT)
                + "-" + String.format("%04d", java.util.concurrent.ThreadLocalRandom.current().nextInt(10000));
        String supplierCode = "";
        String supplierName = "";
        double qtyTotal = 0d;
        double giftTotal = 0d;
        Set<String> seen = new LinkedHashSet<>();
        for (Map<String, Object> group : orders) {
            String orderNo = str(group.get("orderNo"));
            if (orderNo.isEmpty()) throw new IllegalArgumentException("合单送货单缺少采购订单号");
            if (!seen.add(orderNo)) throw new IllegalArgumentException("同一张采购订单在合单里出现了两次:" + orderNo);
            List<Map<String, Object>> lines = new ArrayList<>();
            if (group.get("lines") instanceof List<?> list) {
                for (Object o : list) {
                    if (o instanceof Map<?, ?> m) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> mm = new LinkedHashMap<>((Map<String, Object>) m);
                        lines.add(mm);
                    }
                }
            }
            if (lines.isEmpty()) throw new IllegalArgumentException("采购订单 " + orderNo + " 没有任何要打印的明细行");
            Map<String, Object> head = firstRow(
                    "SELECT ISNULL([供应商编码],N'') AS c, ISNULL([供应商],N'') AS n FROM " + ORDER_HEAD
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", orderNo);
            if (head == null) throw new IllegalArgumentException("采购订单不存在:" + orderNo);
            if (supplierCode.isEmpty()) {
                supplierCode = str(head.get("c"));
                supplierName = str(head.get("n"));
            } else if (!supplierCode.equals(str(head.get("c")))) {
                throw new IllegalArgumentException("合单送货单只能选同一供应商的采购订单:" + orderNo);
            }
            Map<String, Object> one = printInternal(orderNo, FMT_NO_AMOUNT, lines, user, false, mergeBatch, delivery);
            heads.add(str(one.get("单据编号")));
            for (Object o : (List<?>) one.get("lines")) {
                @SuppressWarnings("unchecked")
                Map<String, Object> line = new LinkedHashMap<>((Map<String, Object>) o);
                line.put("来源订单号", orderNo);
                combined.add(line);
                qtyTotal += num(line.get("数量"));
                giftTotal += num(line.get("赠品数量"));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("打印版式", FMT_NO_AMOUNT);
        out.put("单据编号s", heads);
        delivery.writeTo(out);
        out.put("供应商编码", supplierCode);
        out.put("供应商", supplierName);
        out.put("单据日期", LocalDate.now().toString());
        out.put("lines", combined);
        out.put("件数", combined.size());
        out.put("数量合计", round4(qtyTotal));
        out.put("赠品合计", round4(giftTotal));
        return out;
    }

    /** 合单送货单的候选行里,前端要按行校验「哪张单、哪个行 id」—— 服务端逐单归属核对时用 */
    public List<String> orderNosOf(List<Map<String, Object>> orders) {
        List<String> out = new ArrayList<>();
        if (orders == null) return out;
        for (Map<String, Object> g : orders) {
            String no = str(g.get("orderNo"));
            if (!no.isEmpty()) out.add(no);
        }
        return out;
    }

    // ==================== ②-2 对着另一版式打(数量/行取现有记录) ====================

    /**
     * 对着另一版式打印(2026-11-09 用户口径「可以相互对着打印」):
     * 按这张记录的行与数量,用**另一个打印版式**再出一张(有金额 ↔ 无金额),
     * 并把两张纸的「对应单号」互相写上 —— 新纸的额度仍按目标版式自己的剩余可打校验。
     *
     * @param printNo 现有打印记录单号
     * @return 与 {@link #print} 同结构(落纸行 + 对应单号)
     */
    @Transactional
    public Map<String, Object> twinPrint(String printNo, String user) {
        return twinPrint(printNo, user, Map.of());
    }

    @Transactional
    public Map<String, Object> twinPrint(String printNo, String user, Map<String, Object> body) {
        String no = str(printNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        Map<String, Object> head = firstRow(
                "SELECT [采购订单号] AS 采购订单号, [打印版式] AS 打印版式"
                        + " FROM " + HEAD + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        String orderNo = str(head.get("采购订单号"));
        String srcFmt = str(head.get("打印版式"));
        String target = FMT_NO_AMOUNT.equals(srcFmt) ? FMT_AMOUNT : FMT_NO_AMOUNT;
        List<Map<String, Object>> lines = linesOf(no);
        if (lines.isEmpty()) throw new IllegalStateException("该打印记录没有存活行,无法对着打印:" + no);
        List<Map<String, Object>> req = new ArrayList<>();
        for (Map<String, Object> l : lines) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("采购订单行id", (int) num(l.get("采购订单行id")));
            r.put("打印数量", num(l.get("数量")));
            req.add(r);
        }
        Map<String, Object> out = print(orderNo, target, req, user, body);
        String newNo = str(out.get("单据编号"));
        // print() 会按「另一版式最近存活且未配对」自动找对照;这里按来源单**写死**,并清掉别的记录
        // 指向新单的悬空/抢占引用(保证一对一,不会出现两张无金额都写"已打印成"同一张有金额)
        jdbc.update("UPDATE " + HEAD + " SET [对应单号] = NULL WHERE [对应单号] = ? AND [单据编号] <> ?", newNo, no);
        jdbc.update("UPDATE " + HEAD + " SET [对应单号] = NULL WHERE [对应单号] = ? AND [单据编号] <> ?", no, newNo);
        jdbc.update("UPDATE " + HEAD + " SET [对应单号] = ? WHERE [单据编号] = ?", no, newNo);
        jdbc.update("UPDATE " + HEAD + " SET [对应单号] = ? WHERE [单据编号] = ?", newNo, no);
        out.put("对应单号", no);
        return out;
    }

    // ==================== ③ 重打(同一张记录原样再打,只累加次数) ====================

    /**
     * 重打:把**同一张**打印记录原样再出纸(纸卡了/打歪了),只把 打印次数 +1。
     *
     * <p>不新增记录、不改数量/金额 —— 内容一律取落库快照(见 {@link #linesOf});
     * 已作废的记录不能重打。
     */
    @Transactional
    public Map<String, Object> reprint(String printNo, String user) {
        return reprint(printNo, user, 1);
    }

    /**
     * 重打/补打(2026-12-22 用户口径「图三可以补打印几张」):
     * 同一张打印记录一次补打 {@code copies} 份(1~50),打印次数累加 copies,
     * 纸面内容仍是落库快照;不新增记录、不改数量/金额。
     */
    @Transactional
    public Map<String, Object> reprint(String printNo, String user, int copies) {
        String no = str(printNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        int n = copies <= 0 ? 1 : Math.min(copies, 50);
        Map<String, Object> head = firstRow(
                "SELECT [采购订单号] AS 采购订单号, [打印版式] AS 打印版式, ISNULL([供应商编码],N'') AS 供应商编码,"
                        + " CONVERT(varchar(10),[送货日期],23) AS 送货日期, [送货地址] AS 送货地址"
                        + " FROM " + HEAD + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        List<Map<String, Object>> lines = linesOf(no);
        if (lines.isEmpty()) throw new IllegalStateException("该打印记录没有存活行,无法重打:" + no);
        jdbc.update("UPDATE " + HEAD + " SET [打印人] = ?, [打印时间] = SYSDATETIME(),"
                + " [打印次数] = ISNULL([打印次数],0) + ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE [单据编号] = ?", user, n, user, no);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        out.put("采购订单号", head.get("采购订单号"));
        out.put("打印版式", head.get("打印版式"));
        out.put("送货日期", head.get("送货日期"));
        out.put("送货地址", head.get("送货地址"));
        Map<String, Object> counts = firstRow("SELECT ISNULL([打印次数],0) AS t, ISNULL([数量合计],0) AS q,"
                + " [金额合计] AS a, ISNULL([行数],0) AS n FROM " + HEAD + " WHERE [单据编号] = ?", no);
        out.put("打印次数", counts == null ? n : (int) num(counts.get("t")));
        out.put("本次份数", n);
        out.put("数量合计", counts == null ? 0d : round4(num(counts.get("q"))));
        out.put("金额合计", counts == null ? null : counts.get("a"));
        out.put("行数", counts == null ? lines.size() : (int) num(counts.get("n")));
        out.put("lines", lines);
        return out;
    }

    /**
     * 历史送货单打印页「补打送货单」(2026-12-26 用户口径):
     * 按选中的一张送货单(合并送货单 = 共用「合并批次」的 N 张 MP 记录)原样重打,
     * 纸面内容取落库快照;只把每张记录的打印次数累加 copies,不新增记录、不改数量。
     *
     * <p>权限:内部账号由控制器校验「供应商采购打印」查看权;供应商会话传
     * {@code sessionSupplierCode ≠ null},这里逐单核对供应商编码(别人的单一律拒绝)。
     * 多张记录一起补打时必须是同一供应商、且属于同一「合并批次」。
     *
     * @param docNos 送货单记录号(MP-…)
     * @param user   操作人
     * @param copies 份数(1~50)
     * @param sessionSupplierCode 供应商会话的供应商编码;内部账号传 null
     * @return 纸面数据:打印版式=无金额 / 单据编号s / 供应商 / 送货日期 / 送货地址 / lines(带来源订单号)
     */
    @Transactional
    public Map<String, Object> reprintDeliveryNote(List<String> docNos, String user, int copies,
                                                   String sessionSupplierCode) {
        List<String> nos = new ArrayList<>();
        if (docNos != null) {
            for (String raw : docNos) {
                String no = str(raw);
                if (!no.isEmpty() && !nos.contains(no)) nos.add(no);
            }
        }
        if (nos.isEmpty()) throw new IllegalArgumentException("缺少送货单号");
        int n = copies <= 0 ? 1 : Math.min(copies, 50);
        List<Map<String, Object>> heads = new ArrayList<>();
        String supplierCode = null;
        String mergeBatch = null;
        for (String no : nos) {
            Map<String, Object> h = firstRow(
                    "SELECT [单据编号] AS docNo, ISNULL([采购订单号],N'') AS orderNo,"
                            + " ISNULL([供应商编码],N'') AS supplierCode, [打印版式] AS fmt,"
                            + " CONVERT(varchar(10),[送货日期],23) AS 送货日期, [送货地址] AS 送货地址,"
                            + " ISNULL([合并批次],N'') AS mergeBatch,"
                            + " CONVERT(varchar(10),[单据日期],120) AS 单据日期"
                            + " FROM " + HEAD + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
            if (h == null) throw new IllegalStateException("送货单不存在或已作废:" + no);
            if (!FMT_NO_AMOUNT.equals(str(h.get("fmt")))) {
                throw new IllegalArgumentException("只有送货单(无金额)可以在这里补打:" + no);
            }
            String sc = str(h.get("supplierCode"));
            if (sessionSupplierCode != null && !sessionSupplierCode.equals(sc)) {
                throw new org.springframework.security.access.AccessDeniedException("该送货单不属于当前供应商:" + no);
            }
            if (supplierCode == null) supplierCode = sc;
            else if (!supplierCode.equals(sc)) {
                throw new IllegalArgumentException("一次补打的送货单必须属于同一供应商:" + no);
            }
            String mb = str(h.get("mergeBatch"));
            if (mergeBatch == null) mergeBatch = mb;
            else if (nos.size() > 1 && !mergeBatch.equals(mb)) {
                throw new IllegalArgumentException("所选记录不是同一张合并送货单,不能一起补打:" + no);
            }
            heads.add(h);
        }
        if (nos.size() > 1 && (mergeBatch == null || mergeBatch.isEmpty())) {
            throw new IllegalArgumentException("所选记录没有合并批次号,不能一起补打");
        }
        // 先把所有记录的行读出来(空记录直接拒),再统一累加打印次数,保证整批一个事务
        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> h : heads) {
            List<Map<String, Object>> ls = linesOf(str(h.get("docNo")));
            if (ls.isEmpty()) throw new IllegalStateException("该送货单没有存活行,无法补打:" + h.get("docNo"));
            String orderNo = str(h.get("orderNo"));
            for (Map<String, Object> l : ls) {
                Map<String, Object> m = new LinkedHashMap<>(l);
                m.put("来源订单号", orderNo);
                lines.add(m);
            }
        }
        for (Map<String, Object> h : heads) {
            jdbc.update("UPDATE " + HEAD + " SET [打印人] = ?, [打印时间] = SYSDATETIME(),"
                            + " [打印次数] = ISNULL([打印次数],0) + ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                            + " WHERE [单据编号] = ?", user, n, user, str(h.get("docNo")));
        }
        String supplierName = "";
        try {
            List<String> names = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(o.[供应商],N'') FROM bd_pu_print p"
                            + " JOIN bd_pu_order o ON o.[单据编号] = p.[采购订单号]"
                            + " WHERE p.[单据编号] = ? AND ISNULL(o.asp_cancel,'N') <> 'Y'",
                    String.class, nos.get(0));
            if (!names.isEmpty() && names.get(0) != null) supplierName = names.get(0).trim();
        } catch (Exception ignore) { /* 名称查不到回退编码,不影响补打 */ }
        if (supplierName.isEmpty()) supplierName = supplierCode == null ? "" : supplierCode;
        double qtyTotal = 0d;
        double giftTotal = 0d;
        for (Map<String, Object> l : lines) {
            qtyTotal += num(l.get("数量"));
            giftTotal += num(l.get("赠品数量"));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("打印版式", FMT_NO_AMOUNT);
        out.put("单据编号", String.join("、", nos));
        out.put("单据编号s", nos);
        out.put("供应商编码", supplierCode == null ? "" : supplierCode);
        out.put("供应商", supplierName);
        out.put("送货日期", heads.get(0).get("送货日期"));
        out.put("送货地址", heads.get(0).get("送货地址"));
        out.put("单据日期", heads.get(0).get("单据日期"));
        out.put("lines", lines);
        out.put("行数", lines.size());
        out.put("数量合计", round4(qtyTotal));
        out.put("赠品合计", round4(giftTotal));
        out.put("本次份数", n);
        return out;
    }

    /** 某张打印记录的行(纸面键口径:数量=打印数量、金额=小计、预计到货日期=交期要求) */
    private List<Map<String, Object>> linesOf(String printNo) {
        List<Map<String, Object>> raw = jdbc.queryForList(
                "SELECT [采购订单行id] AS 采购订单行id, [行号] AS 行号, [物料编码] AS 物料编码,"
                        + " [物料名称] AS 物料名称, [规格型号] AS 规格型号, [单位] AS 单位,"
                        + " ISNULL([订单数量],0) AS 订单数量, ISNULL([打印数量],0) AS 打印数量,"
                        + " ISNULL([赠品数量],0) AS 赠品数量,"
                        + " [单价] AS 单价, [小计] AS 小计, ISNULL([税率%],0) AS 税率,"
                        + " ISNULL([交期要求],N'') AS 交期要求, ISNULL([备注],N'') AS 备注"
                        + " FROM " + LINE + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", printNo);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : raw) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("采购订单行id", r.get("采购订单行id"));
            m.put("行号", r.get("行号"));
            m.put("物料编码", r.get("物料编码"));
            m.put("物料名称", r.get("物料名称"));
            m.put("规格型号", r.get("规格型号"));
            m.put("单位", r.get("单位"));
            m.put("订单数量", round4(num(r.get("订单数量"))));
            m.put("数量", r.get("打印数量"));
            m.put("赠品数量", round4(num(r.get("赠品数量"))));
            m.put("单价", r.get("单价"));
            m.put("金额", r.get("小计"));
            m.put("税率%", r.get("税率"));
            m.put("预计到货日期", r.get("交期要求"));
            m.put("备注", r.get("备注"));
            out.add(m);
        }
        return out;
    }

    // ==================== ④ 作废(软删,不释放任何预约) ====================

    /**
     * 作废一张打印记录:头 + 行一并软删(asp_cancel='Y')。
     *
     * <p>报表打印**不占用订单量**,所以作废**没有预约要释放**——只是让这张纸不再出现在
     * 「已打印记录」里(与材料码作废的语义不同,别照抄那段释放逻辑)。
     */
    @Transactional
    public Map<String, Object> voidPrint(String printNo, String user) {
        String no = str(printNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        Map<String, Object> head = firstRow("SELECT [采购订单号] AS 采购订单号 FROM " + HEAD
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        int n = jdbc.update("UPDATE " + LINE + " SET asp_cancel='Y', asp_user2=?, asp_time2=SYSDATETIME()"
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, no);
        // 作废后把对方的「对应单号」清掉(否则会指向一张已作废的纸;2026-11-09 互相对应机制)
        List<String> twins = jdbc.queryForList(
                "SELECT [对应单号] FROM " + HEAD + " WHERE [单据编号] = ? AND [对应单号] IS NOT NULL", String.class, no);
        if (!twins.isEmpty() && twins.get(0) != null && !twins.get(0).isBlank()) {
            // 作废后**所有**指向这张纸的引用都清掉(可能不止一条,历史上有被抢占的对照)
            jdbc.update("UPDATE " + HEAD + " SET [对应单号] = NULL WHERE [对应单号] = ?", no);
        }
        jdbc.update("UPDATE " + HEAD + " SET asp_cancel='Y', asp_user2=?, asp_time2=SYSDATETIME() WHERE [单据编号] = ?", user, no);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        out.put("采购订单号", head.get("采购订单号"));
        out.put("作废行数", n);
        return out;
    }

    // ==================== ⑤ 归属反查(重打/作废的权限闸门用) ====================

    /**
     * 按打印记录单号反查它属于哪张采购订单(查不到/已作废 → 空串)。
     * 用途:重打/作废接口收的是 MP-… 单号,供应商会话要据此核对归属。
     */
    public String orderNoOf(String printNo) {
        String no = str(printNo);
        if (no.isEmpty()) return "";
        try {
            String orderNo = jdbc.queryForObject(
                    "SELECT TOP 1 ISNULL([采购订单号],N'') FROM " + HEAD
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, no);
            return orderNo == null ? "" : orderNo.trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    // ==================== ⑥ 记录明细(点记录行查看) ====================

    /**
     * 一张打印记录的明细(只读):单头汇总 + 落纸行。
     *
     * <p>用户口径(2026-11-09):「这一行我想要点击可以看到明细」—— 弹窗里点「已打印记录」的任一行,
     * 能看到这次打印**具体打了哪几行、每行多少**(行号/物料/订单数量/本次打印数量/单价/小计/交期/备注)。
     * 只读,不改打印次数(重打是另一颗按钮)。
     */
    public Map<String, Object> detail(String printNo) {
        String no = str(printNo);
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        Map<String, Object> head = firstRow(
                "SELECT [采购订单号] AS 采购订单号, [打印版式] AS 打印版式, ISNULL([打印人],N'') AS 打印人,"
                        + " CONVERT(varchar(19), [打印时间], 120) AS 打印时间, ISNULL([打印次数],0) AS 打印次数,"
                        + " ISNULL([行数],0) AS 行数, ISNULL([数量合计],0) AS 数量合计, [金额合计] AS 金额合计,"
                        + " [对应单号] AS 对应单号"
                        + " FROM " + HEAD + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head == null) throw new IllegalStateException("打印记录不存在或已作废:" + no);
        head.put("单据编号", no);
        head.put("lines", linesOf(no));
        return head;
    }

    // ==================== ⑥ 需方联系人候选(2026-11-11) ====================

    /**
     * 采购订单「有金额」打印前弹窗里的**需方联系人**候选。
     *
     * <p>用户口径(2026-11-11):「还有需方的联系人和联系方式改为打印前先弹窗。下拉选择名字和联系方式。可以新增」
     * ⇒ 存**系统参数** {@code yj_app_setting.pu_order.buyer_contacts}(格式 `姓名|联系方式;姓名|联系方式`),
     * 不建表、不建面板:它只是"打印时填哪个人"的候选名单,改一处全公司生效。
     *
     * <p>库里没有该参数时回落到**历史硬编码**的那一组(孙郝聪 / 13718162430),老行为不丢。
     */
    public List<Map<String, Object>> buyerContacts() {
        return parseContacts(rawContacts());
    }

    /**
     * 新增一条需方联系人候选(用户口径「可以新增」)。
     *
     * <p>幂等语义:同「姓名 + 联系方式」已存在就直接返回现有名单(不重复落库);
     * 数量上限 {@value #BUYER_CONTACTS_MAX} 条 —— 参数列只有 400 字符,超了会被截断,
     * 与其静默截断不如明确报错让人先删不用的。
     */
    @Transactional
    public List<Map<String, Object>> addBuyerContact(String name, String phone, String user) {
        String nm = str(name);
        String ph = str(phone);
        if (nm.isEmpty()) throw new IllegalArgumentException("请填写需方联系人姓名");
        List<Map<String, Object>> list = parseContacts(rawContacts());
        for (Map<String, Object> c : list) {
            if (nm.equals(str(c.get("姓名"))) && ph.equals(str(c.get("联系方式")))) return list;
        }
        if (list.size() >= BUYER_CONTACTS_MAX) {
            throw new IllegalArgumentException("需方联系人最多保留 " + BUYER_CONTACTS_MAX + " 条,请先清理不用的再新增");
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("姓名", nm);
        m.put("联系方式", ph);
        list.add(m);
        writeContacts(list, user);
        return list;
    }

    /**
     * 整份保存候选名单(2026-11-11 用户口径:「没有删除按钮吗,输错了怎么办」)。
     *
     * <p>只提供「加」而不提供「改/删」时,一旦把名字或电话打错进名单,下拉里就永久留着错的那条,
     * 条数上限(12)满了还会彻底卡死 —— 用户明确要能删掉。所以改成**整份覆盖**:
     * 前端把管理弹窗里的当前名单整份发上来,这里做清洗(去空行/去重/条数上限/长度上限)后落库。
     *
     * <p>顺序按前端给的保留(下拉里就是按这个顺序显示),姓名必填、联系方式可空。
     * 传空数组 = 一条都不剩 ⇒ 拒绝:全清掉的话存量单据打印时就没有默认需方联系人,
     * 与 {@link #BUYER_CONTACTS_DEFAULT} 的兜底语义冲突(要恢复默认请把那条重新加回来)。
     */
    @Transactional
    public List<Map<String, Object>> saveBuyerContacts(List<Map<String, Object>> items, String user) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (items != null) {
            for (Map<String, Object> it : items) {
                if (it == null) continue;
                String nm = str(it.get("姓名"));
                String ph = str(it.get("联系方式"));
                if (nm.isEmpty()) continue;
                boolean dup = false;
                for (Map<String, Object> c : list) {
                    if (nm.equals(str(c.get("姓名"))) && ph.equals(str(c.get("联系方式")))) { dup = true; break; }
                }
                if (dup) continue;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("姓名", nm);
                m.put("联系方式", ph);
                list.add(m);
            }
        }
        if (list.isEmpty()) throw new IllegalArgumentException("需方联系人至少要保留一条");
        if (list.size() > BUYER_CONTACTS_MAX) {
            throw new IllegalArgumentException("需方联系人最多保留 " + BUYER_CONTACTS_MAX + " 条");
        }
        writeContacts(list, user);
        return list;
    }

    /** 名单 → 参数(`姓名|联系方式;…`)并落库(有则 UPDATE、无则 INSERT;两账套 yj_app_setting 结构不同源,只碰这两列) */
    private void writeContacts(List<Map<String, Object>> list, String user) {
        StringBuilder sb = new StringBuilder();
        for (Map<String, Object> c : list) {
            if (sb.length() > 0) sb.append(';');
            sb.append(str(c.get("姓名"))).append('|').append(str(c.get("联系方式")));
        }
        String val = sb.toString();
        if (val.length() > 400) {
            throw new IllegalArgumentException("需方联系人保存失败:内容过长(参数列上限 400 字符)");
        }
        Integer cnt = jdbc.queryForObject("SELECT COUNT(*) FROM yj_app_setting WHERE setting_key = ?",
                Integer.class, BUYER_CONTACTS_KEY);
        if (cnt == null || cnt == 0) {
            jdbc.update("INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,SYSDATETIME())",
                    BUYER_CONTACTS_KEY, val,
                    "采购订单「有金额」打印·需方联系人候选(姓名|联系方式,分号分隔;打印弹窗下拉选,可增可改可删)", user);
        } else {
            jdbc.update("UPDATE yj_app_setting SET setting_value = ?, asp_time2 = SYSDATETIME() WHERE setting_key = ?",
                    val, BUYER_CONTACTS_KEY);
        }
    }

    /** 参数原值(库里没有/为空 ⇒ 历史默认那一条) */
    private String rawContacts() {
        Map<String, Object> row = firstRow(
                "SELECT TOP 1 setting_value AS v FROM yj_app_setting WHERE setting_key = ?", BUYER_CONTACTS_KEY);
        String v = row == null ? "" : str(row.get("v"));
        return v.isEmpty() ? BUYER_CONTACTS_DEFAULT : v;
    }

    /** `姓名|联系方式;姓名|联系方式` → [{姓名, 联系方式}](脏数据跳过,不抛错) */
    private static List<Map<String, Object>> parseContacts(String raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String part : str(raw).split("[;\\n]")) {
            String p = part.trim();
            if (p.isEmpty()) continue;
            int bar = p.indexOf('|');
            String nm = (bar < 0 ? p : p.substring(0, bar)).trim();
            String ph = bar < 0 ? "" : p.substring(bar + 1).trim();
            if (nm.isEmpty()) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("姓名", nm);
            m.put("联系方式", ph);
            out.add(m);
        }
        return out;
    }

    // ==================== 小工具 ====================

    private Map<String, Object> firstRow(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private static double num(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        if (o == null || String.valueOf(o).isBlank()) return 0d;
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return 0d; }
    }

    /** 4 位小数收口(与库内 decimal(18,4) 同口径) */
    private static double round4(double v) { return Math.round(v * 10000.0) / 10000.0; }

    /** 打印版式归一:空 → null(不按版式隔离);其它非「无金额」一律按「有金额」 */
    private static String normalizeFormat(String format) {
        String f = str(format);
        if (f.isEmpty()) return null;
        return FMT_NO_AMOUNT.equals(f) ? FMT_NO_AMOUNT : FMT_AMOUNT;
    }

    /** 数量显示:整数不带小数点,小数去掉尾随 0(错误提示里用,别出现 3600.0000) */
    private static String fmtNum(double v) {
        if (Math.abs(v - Math.rint(v)) < 1e-9) return String.valueOf((long) Math.rint(v));
        return new java.math.BigDecimal(String.valueOf(v)).stripTrailingZeros().toPlainString();
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o).trim(); }

    /** 本服务引用的面板码(权限闸门复用,PxController 里只写一处) */
    public static String panel() { return PANEL; }

    // ==================== 合单生单:『选择送货单』取数(2026-12-15) ====================

    /**
     * 「选择送货单」列表:按送货单(MP-…,无金额)分组,行上带**采购订单号/行号、本次送货数量、赠品数量,
     * 以及材料码打印记录里的批次号与生产日期**。
     *
     * <p>口径(用户 2026-12-15 原话):
     * <ul>
     *   <li>「生成过送料暂收单的就算(已生单),只是带入但没生成的不算」⇒ 已生单 = 该行沿
     *       {@code form_flow_link}(source_line_key = 订单号#行id,ACTIVE)有下游链接;</li>
     *   <li>「显示已打材料码」⇒ 默认只列**打过材料码**的送货单({@code hideUnlabeled=true});</li>
     *   <li>「没打印材料码的要给提醒,批次号/生产日期留空可手动补」⇒ 行上 {@code 未打料码=true} 时
     *       批次号与生产日期返回空串,由前端提醒;</li>
     *   <li>{@code hideOrdered=true}(默认)时整张单里**任一行**已生单就整张不出现(勾掉过滤才会出现)。</li>
     * </ul>
     */
    public Map<String, Object> deliverySources(String keyword, String supplier, String dateFrom,
                                               String dateTo, boolean hideOrdered, boolean hideUnlabeled,
                                               int pageNo, int pageSize) {
        StringBuilder where = new StringBuilder(
                " FROM bd_pu_print h WHERE h.[打印版式] = N'无金额' AND ISNULL(h.asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        String kw = str(keyword);
        if (!kw.isEmpty()) {
            where.append(" AND (h.[单据编号] LIKE ? OR ISNULL(h.[采购订单号],N'') LIKE ?)");
            args.add("%" + kw + "%");
            args.add("%" + kw + "%");
        }
        String sp = str(supplier);
        if (!sp.isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM bd_pu_order o WHERE o.[单据编号] = h.[采购订单号]"
                    + " AND ISNULL(o.asp_cancel,'N') <> 'Y' AND o.[供应商] LIKE ?)");
            args.add("%" + sp + "%");
        }
        String df = str(dateFrom);
        if (!df.isEmpty()) { where.append(" AND h.[单据日期] >= ?"); args.add(df); }
        String dt = str(dateTo);
        if (!dt.isEmpty()) { where.append(" AND h.[单据日期] <= ?"); args.add(dt); }
        if (hideUnlabeled) {
            where.append(" AND EXISTS (SELECT 1 FROM bd_pu_label b WHERE b.[来源打印单号] = h.[单据编号]"
                    + " AND ISNULL(b.asp_cancel,'N') <> 'Y')");
        }
        if (hideOrdered) {
            where.append(" AND NOT EXISTS (SELECT 1 FROM bl_pu_print l"
                    + "  JOIN bl_pu_order o2 ON o2.id = l.[采购订单行id]"
                    + "  JOIN form_flow_link f ON f.source_line_key = CONCAT(o2.[单据编号], '#', l.[采购订单行id])"
                    + "   AND f.link_status = 'ACTIVE'"
                    + " WHERE l.[单据编号] = h.[单据编号] AND ISNULL(l.asp_cancel,'N') <> 'Y')");
        }
        int size = Math.max(1, Math.min(200, pageSize));
        int page = Math.max(1, pageNo);
        Integer total = jdbc.queryForObject("SELECT COUNT(*)" + where, Integer.class, args.toArray());
        int totalSize = total == null ? 0 : total;
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT h.[单据编号] AS docNo, ISNULL(h.[采购订单号],N'') AS orderNo,"
                        + " CONVERT(varchar(10),h.[单据日期],120) AS docDate,"
                        + " ISNULL((SELECT TOP 1 o.[供应商] FROM bd_pu_order o WHERE o.[单据编号] = h.[采购订单号]"
                        + "   AND ISNULL(o.asp_cancel,'N') <> 'Y'),N'') AS supplier,"
                        + " ISNULL(h.[行数],0) AS lineCount, ISNULL(h.[数量合计],0) AS totalQty,"
                        + " (SELECT COUNT(*) FROM bd_pu_label b WHERE b.[来源打印单号] = h.[单据编号]"
                        + "   AND ISNULL(b.asp_cancel,'N') <> 'Y') AS labelDocs"
                        + where + " ORDER BY h.[单据编号] DESC"
                        + " OFFSET " + ((page - 1) * size) + " ROWS FETCH NEXT " + size + " ROWS ONLY",
                args.toArray());
        if (!heads.isEmpty()) {
            List<String> nos = new ArrayList<>();
            for (Map<String, Object> h : heads) nos.add(str(h.get("docNo")));
            String in = String.join(",", java.util.Collections.nCopies(nos.size(), "?"));
            List<Map<String, Object>> lines = jdbc.queryForList(
                    "SELECT l.[单据编号] AS docNo, ISNULL(l.[采购订单行id],0) AS lineId,"
                            + " ISNULL(l.[行号],N'') AS 行号, ISNULL(l.[物料编码],N'') AS 物料编码,"
                            + " ISNULL(l.[物料名称],N'') AS 物料名称, ISNULL(l.[规格型号],N'') AS 规格型号,"
                            + " ISNULL(l.[单位],N'') AS 计量单位, ISNULL(l.[打印数量],0) AS 送货数量,"
                            + " ISNULL(l.[赠品数量],0) AS 赠品数量,"
                            + " ISNULL(o.[单据编号], ISNULL(h2.[采购订单号],N'')) AS 采购订单号,"
                            + " ISNULL(o.[行号], l.[行号]) AS 订单行号,"
                            + " ISNULL(lb.[批次号],N'') AS 批次号,"
                            + " ISNULL(CONVERT(varchar(10),lb.[生产日期],120),N'') AS 生产日期,"
                            + " CASE WHEN lb.[单据编号] IS NULL THEN 1 ELSE 0 END AS 未打料码"
                            + " FROM bl_pu_print l"
                            + " JOIN bd_pu_print h2 ON h2.[单据编号] = l.[单据编号]"
                            + " LEFT JOIN bl_pu_order o ON o.id = l.[采购订单行id]"
                            + " OUTER APPLY (SELECT TOP 1 b.[单据编号], b.[批次号], b.[生产日期]"
                            + "   FROM bd_pu_label b JOIN bl_pu_label bl ON bl.[单据编号] = b.[单据编号]"
                            + "   WHERE b.[来源打印单号] = l.[单据编号] AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                            + "     AND ISNULL(bl.asp_cancel,'N') <> 'Y' AND bl.[采购订单行id] = l.[采购订单行id]"
                            + "   ORDER BY b.id DESC) lb"
                            + " WHERE l.[单据编号] IN (" + in + ") AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + " ORDER BY l.[单据编号], l.id", nos.toArray());
            Map<String, List<Map<String, Object>>> byDoc = new LinkedHashMap<>();
            for (Map<String, Object> l : lines) {
                byDoc.computeIfAbsent(str(l.get("docNo")), k -> new ArrayList<>()).add(l);
            }
            for (Map<String, Object> h : heads) {
                List<Map<String, Object>> ls = byDoc.getOrDefault(str(h.get("docNo")), List.of());
                h.put("lines", ls);
                boolean anyOrdered = false;
                for (Map<String, Object> l : ls) {
                    Object ordered = jdbc.queryForObject(
                            "SELECT CASE WHEN EXISTS (SELECT 1 FROM form_flow_link f"
                                    + " WHERE f.source_line_key = CONCAT(?, '#', ?) AND f.link_status = 'ACTIVE')"
                                    + " THEN 1 ELSE 0 END", Integer.class,
                            str(l.get("采购订单号")), l.get("lineId"));
                    l.put("已生单", ordered != null && ((Number) ordered).intValue() == 1);
                    if (Boolean.TRUE.equals(l.get("已生单"))) anyOrdered = true;
                }
                h.put("anyOrdered", anyOrdered);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", heads);
        out.put("total", totalSize);
        out.put("page", page);
        out.put("size", size);
        return out;
    }

}
