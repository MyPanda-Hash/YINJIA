package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 采购订单分批送料:批次台账 / 送料量统计 / **批次号取号与自洽**(P0,2026-09-20)。
 *
 * 口径(2026-12-15 用户定稿,**取代 2026-10-19 的"纯日期共号"**):
 * - 批次号 = **`yyyyMMdd-NN`**,序号按 **(物料编码, 日期)** 各算各的(如 20261215-01、20261215-02):
 *   用户原话「采购订单生单和打印的批次号改为:日期-01。根据不同物料编码来识别,不同物料可以是相同的
 *   批次号。如果一个料早上来一次第一次就是 -01,第二次就是 -02 以此类推」;
 *   所以**同一天不同物料可以是同一个号**,同一物料不会重号;
 * - 号**落在明细行**(用户口径「明细行带批次号,单头不带」):多物料单的单头留空,
 *   单物料单仍把同一个号写回单头(老观感不变);
 * - **取号时机** = 两个入口共用一个号池(表 `yj_batch_no_seq`):①材料码打印(标签先印,号即事实);
 *   ②采购订单生单(未打印的行现取号;已打印的行沿用标签上的号)。下游各站(暂收→检验→入库/退回)
 *   **逐行继承**,不重新取号;
 * - **不再有回填机制**:批次号在链路头一跳就写进明细行,下游照搬;
 * - **头行一致已废止**(2026-12-15):`syncBatchNo` 只补空行、绝不拿单头盖全行 —— 那是多物料串号的根源;
 * - 历史批次号(YJ-…. / 20260921 / WR-20261019)原样保留,只对新单生效。
 *
 * 台账生命周期:
 *   createBatch(链路头一跳生单时插一行 **ACTIVE 且已带批次号** 的台账,返回行 id 作「批次键」)
 *     → bind(生成成功:绑定目标单与本次送料量;失败由外层事务整体回滚)
 *   (旧的 PENDING/待编号中间态已取消:号在生单时就有,不存在"待编号"批次。)
 * 「批次键」= yj_doc_batch.id,写进 sl_recv/qc_insp/bd_purchase_in 的 [批次键] 列与
 * form_flow_link.batch_id —— 逐站继承同一个键,按批次反查/链路终点解析都用它,不靠单号字符串匹配。
 */
@Service
public class BatchService {

    private static final Logger log = LoggerFactory.getLogger(BatchService.class);

    /** 系统参数键:收料超送比例 */
    public static final String KEY_OVER_RATIO = "receive_over_ratio";

    /**
     * 作废/弃审是否回收**台账批次号**:否(2026-09-21 用户口径,2026-10-04 口径下依然成立)。
     * 批次号在**生单**那一刻就定了,回收会让"已编号批次"重号(用户口径:作废不回收,会跳号但绝不重号)。
     * 保留开关(而非直接删旧 SQL)是为了口径需要回退时一处可切。
     *
        log.info("[batch-no] 作废回收号池:物料={} 号={} ⇒ 当前流水回到 {}", code, no, seq - 1);
     * 退回(见 {@link #reclaimBatchNo}),台账行与已发出的号一律不动。
     */
    public static final boolean RECYCLE_ON_RELEASE = false;

    /** 批次号列名(链路四单同名同列) */
    private static final String BATCH_COL = "批次号";
    /** 链路身份列:有它才算批次号链路成员(见 syncBatchNo 的取号判定与缺列守卫) */
    private static final String BATCH_KEY_COL = "批次键";

    /** 超送比例上限(2026-09-22 用户口径:**最高 50%**)——弹窗覆盖与系统参数一律钳在 0~0.5 */
    public static final double MAX_OVER_RATIO = 0.5d;

    /**
     * 行的「可送上限」(2026-09-22 口径:**按全部数量算**)—— 订单数量×(1+超送比例) − 已送 + 已退回,负数归 0。
     * 旧口径 剩余×(1+比例) 的问题:每批只给"当批剩余"的比例额,分批越多超送额度越算越少,
     * 累计超送永远到不了订单总量的比例额;正确语义是"整张订单行**累计**最多收 数量×(1+比例)"。
     * 前端同公式:core/selection/batchSendLines.js 的 overAllowance(纯函数,有单测)。
     *
     * <p>⚠ 本重载**不按单位取整**(保留给"不知道单位"的老调用方)。凡是有明细行的调用,
     * 一律用 {@link #overAllowance(double, double, double, double, int)} 传单位精度 ——
     * 否则计件单位(个/卷)会算出 4.799999999999997 这种小数(2026-11-09 用户报障)。
     *
     * <p>2026-10-04 从 PushGenerateHandler 迁入本类:材料码预约(供应商自行打码)也要按同一口径算上限,
     * 而「送料批次口径」的家本来就在 BatchService —— 两处各写一份迟早对不上。
     */
    public static double overAllowance(double orderQty, double sent, double returned, double ratio) {
        double r = Math.max(0d, Math.min(MAX_OVER_RATIO, ratio));
        double v = orderQty * (1 + r) - sent + returned;
        return v > 0 ? v : 0d;
    }

    /**
     * 按**计量单位精度**算的可送上限(2026-11-09 用户口径「要根据单位确定超送是否需要小数,
     * 如果需要小数要确定位数」)。
     *
     * <p>两步:
     * <ol>
     *   <li>超送量 = 订单数量 × 比例,**按单位精度向下取整**(计件单位 → 整数;kg/米 → 3 位小数)
     *       —— 收 24 个按 20% 超送只能收 4 个(4.8 取整),不能收 5 个(20.8% 已超比例);</li>
     *   <li>上限 = 订单数量 + 超送量 − 已送 + 已退回,再落到同一精度(抹掉浮点尾差)。</li>
     * </ol>
     *
     * @param decimals 该行单位的小数位数(见 {@link #unitDecimals(String)})
     */
    public static double overAllowance(double orderQty, double sent, double returned, double ratio, int decimals) {
        double r = Math.max(0d, Math.min(MAX_OVER_RATIO, ratio));
        int nd = UnitPrecision.clamp(decimals);
        double extra = UnitPrecision.floorTo(orderQty * r, nd);          // 超送量:不超比例
        double v = orderQty + extra - sent + returned;
        return v > 0 ? UnitPrecision.floorTo(v, nd) : 0d;
    }

    /**
     * 计量单位的小数位数(超送取整用):**优先 `bs_uom.[小数位数]`**(金蝶同步,个/卷/张=0、kg/米=3),
     * 查不到再按 {@link UnitPrecision#guess} 兜底;30 秒缓存(与比例缓存同量级,改单位档案很快生效)。
     *
     * <p>为什么先查库:精度是**单位档案的事实**,写死在代码里迟早与金蝶/档案对不上;
     * 但 bs_uom 里还有一批建面板时手填的种子行(如 U01/U02)没有精度,
     * 那些只能靠兜底分类(计件 0 / 计量 3 / 未知 2)。
     */
    public int unitDecimals(String unit) {
        String u = unit == null ? "" : unit.trim();
        if (u.isEmpty()) return UnitPrecision.DEFAULT_DECIMALS;
        Integer fromDb = unitDecimalsMap().get(u.toLowerCase(java.util.Locale.ROOT));
        if (fromDb != null) return UnitPrecision.clamp(fromDb);
        return UnitPrecision.guess(u);
    }

    /** 单位 → 小数位数快照(下发给前端:数量输入/显示按单位精度;键=单位名/编码小写) */
    public Map<String, Integer> unitDecimalsSnapshot() {
        return new LinkedHashMap<>(unitDecimalsMap());
    }

    /** 单位 → 小数位数(来自 bs_uom;名称与编码都收,键统一小写) */
    private Map<String, Integer> unitDecimalsMap() {
        long now = System.currentTimeMillis();
        Map<String, Integer> m = unitDecimalsCache;
        if (m != null && now - unitDecimalsAt < UNIT_DECIMALS_TTL_MS) return m;
        Map<String, Integer> fresh = new HashMap<>();
        try {
            jdbc.query("SELECT [计量单位名称] AS n, [计量单位编码] AS c, [小数位数] AS d FROM bs_uom"
                            + " WHERE ISNULL(asp_cancel,'N') <> 'Y' AND [小数位数] IS NOT NULL",
                    rs -> {
                        int d = rs.getInt("d");
                        String n = rs.getString("n");
                        String c = rs.getString("c");
                        if (n != null && !n.isBlank()) fresh.put(n.trim().toLowerCase(java.util.Locale.ROOT), d);
                        if (c != null && !c.isBlank()) fresh.put(c.trim().toLowerCase(java.util.Locale.ROOT), d);
                    });
        } catch (RuntimeException e) {
            // bs_uom 不可用:全部走兜底分类,不阻断开单
            fresh.clear();
        }
        unitDecimalsCache = fresh;
        unitDecimalsAt = now;
        return fresh;
    }

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;

    /** 超送比例缓存(30 秒,与 PanelRegistry TTL 同量级,避免每次生单查库) */
    private volatile double ratioCache = 0d;
    private volatile long ratioAt = 0L;

    /** 计量单位精度缓存(2026-11-09,同 30 秒;键=单位名/编码小写) */
    private static final long UNIT_DECIMALS_TTL_MS = 30_000L;
    private volatile Map<String, Integer> unitDecimalsCache = null;
    private volatile long unitDecimalsAt = 0L;

    public BatchService(JdbcTemplate jdbc, PanelRegistry registry) {
        this.jdbc = jdbc;
        this.registry = registry;
    }

    // ==================== 参数 ====================

    /**
     * 收料超送比例(0~1;参数缺失按 0 处理)。
     * 2026-09-22 用户口径:**最高 50%** —— 库里存得再大也钳到 0.5(旧口径 v>5 视为非法归 0,
     * 现改为夹紧,避免有人存 0.6/1.0 时口径漂移);负数仍按 0。
     */
    public double overRatio() {
        long now = System.currentTimeMillis();
        if (now - ratioAt < 30_000) return ratioCache;
        double v = 0d;
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT setting_value FROM yj_app_setting WHERE setting_key = ?", String.class, KEY_OVER_RATIO);
            if (!rows.isEmpty() && rows.get(0) != null) v = Double.parseDouble(rows.get(0).trim());
        } catch (Exception ignore) { /* 表未建等场景按 0 */ }
        if (v < 0) v = 0;
        if (v > 0.5d) v = 0.5d;   // 超送比例上限 50%(2026-09-22 用户口径)
        ratioCache = v;
        ratioAt = now;
        return v;
    }

    /**
     * 保存收料超送比例(0~0.5;**改完立即生效**)。
     *
     * 用户口径(2026-10-04):「超送应该更改后会自动保存」—— 生单对话框里改的比例要**落库**,
     * 下次打开(以及打印材料码的可打上限)都按这个新比例算,而不是每次都退回系统默认 5%。
     *
     * 落库位置就是 {@link #overRatio()} 的**同一个参数**(`yj_app_setting.receive_over_ratio`),
     * 存字符串小数(如 `0.08`);参数行不在时补插一行(带 remark,便于后来人知道这行是干什么的)。
     * 存完**立刻刷新缓存**:overRatio() 有 30 秒缓存,不刷的话刚改完还按旧值校验(用户体验像"没保存")。
     *
     * @param ratio 比例(0~1 的小数;超出 50% 夹到 0.5,负数归 0 —— 与 overRatio() 同一钳制口径)
     * @return 真正生效的比例
     */
    @Transactional
    public double saveOverRatio(double ratio, String user) {
        double v = ratio;
        if (Double.isNaN(v) || v < 0d) v = 0d;
        if (v > MAX_OVER_RATIO) v = MAX_OVER_RATIO;
        String val = v == Math.rint(v) ? String.valueOf((long) Math.rint(v)) : String.valueOf(v);
        int n = jdbc.update("UPDATE yj_app_setting SET setting_value = ?, asp_user1 = COALESCE(?, asp_user1),"
                + " asp_time2 = SYSDATETIME() WHERE setting_key = ?", val, user, KEY_OVER_RATIO);
        if (n == 0) {
            jdbc.update("INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,SYSDATETIME())", KEY_OVER_RATIO, val,
                    "收料允许超送比例(0~1;0=不允许)。分批送料/材料码打印校验:本次量 ≤ 剩余量 ×(1+比例)。"
                            + "由生单对话框「超送比例」改动自动保存(2026-10-04)", user);
        }
        ratioCache = v;                          // 立刻生效(不吃 30s 缓存)
        ratioAt = System.currentTimeMillis();
        return v;
    }

    // ==================== 分批送料:登记已编号台账 ====================

    /**
     * 分批送料**头一跳**生单时登记一行台账(status='ACTIVE'、batch_no 已在生单时定稿),
     * 返回该行 id 作为「批次键」写入目标单头。
     * batch_seq = 该**来源单**名下第几批(**内部计数**,不拼进号里)。
     * ⚠ 必须按「来源单」整体取下一个序号,**不能**再按 batch_no 过滤:筛选唯一索引
     * `UX_yj_doc_batch_active` 的键是 (source_panel_code, source_form_no, batch_seq) WHERE status='ACTIVE' ——
     * 按 batch_no 过滤时新号查不到历史行 ⇒ seq 从 1 重来 ⇒ 与同订单已有的 ACTIVE 行撞唯一键
     * (实测报「不能在具有唯一索引 UX_yj_doc_batch_active 的对象中插入重复键的行」)。
     * 生成失败不需要"回收":本方法随调用方事务回滚(@Transactional 由 generateBatch 承担)。
     *
     * @param batchNo 生单时按「供应商编码 + 当天」取好的批次号(非空)
     */
    @Transactional
    public int createBatch(String srcPanel, String srcNo, String targetPanel, String batchNo, String user) {
        String no = str(batchNo);
        if (no.isEmpty()) throw new IllegalStateException("生单批次号为空:" + srcPanel + " " + srcNo);
        Integer seq = jdbc.queryForObject(
                "SELECT ISNULL(MAX(batch_seq), 0) + 1 FROM yj_doc_batch WITH (UPDLOCK, HOLDLOCK)"
                        + " WHERE source_panel_code = ? AND source_form_no = ?", Integer.class, srcPanel, srcNo);
        String sql = "INSERT INTO yj_doc_batch (source_panel_code, source_form_no, batch_seq, batch_no, batch_qty,"
                + " status, target_panel_code, create_by, create_time, remark)"
                + " VALUES (?,?,?,?,0,'ACTIVE',?,?,SYSDATETIME(),N'分批送料 · 生单取号')";
        org.springframework.jdbc.support.GeneratedKeyHolder kh = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(con -> {
            java.sql.PreparedStatement ps = con.prepareStatement(sql, java.sql.Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, srcPanel);
            ps.setString(2, srcNo);
            ps.setInt(3, seq == null ? 1 : seq);
            ps.setString(4, no);
            ps.setString(5, targetPanel);
            ps.setString(6, user);
            return ps;
        }, kh);
        for (Map<String, Object> keys : kh.getKeyList()) {
            for (Object v : keys.values()) if (v instanceof Number n) return n.intValue();
        }
        throw new IllegalStateException("批次台账登记失败(未取得行 id):" + srcPanel + " " + srcNo);
    }

    /** 生成成功:绑定目标单据与本次送料数量合计(只更新本次行,历史行不动) */
    public void bind(int batchId, String targetPanel, String targetFormNo, double qty) {
        jdbc.update("UPDATE yj_doc_batch SET target_panel_code=?, target_form_no=?, batch_qty=? WHERE id=?",
                targetPanel, targetFormNo, qty, batchId);
        // 2026-12-09 用户口径「**需要每一行都要登记台账**」——合单生单/一单多行不再只登记首行:
        // 生单时台账先按「整单一行」建出来(表头批次键要用它的 id),链接写完、bind 到目标单之后
        // 在这里**按来源明细行补登记**:原行留给第一行,其余行各插一行(同批号/同去向单),链接指回各自的行。
        // ⚠ 失败只 warn,绝不抛:台账是登记簿,不能因为它把生单卡死。
        try {
            splitByLines(batchId);
        } catch (Exception e) {
            log.warn("[批次台账] 按明细行补登记失败(不影响生单): 批次键={} 目标={} {} 原因={}",
                    batchId, targetPanel, targetFormNo, e.getMessage());
        }
    }

    /**
     * 把一张生单的台账从「整单一行」拆成「每个来源明细行一行」(2026-12-09)。
     *
     * <p><b>为什么</b>:合单生单把多张采购订单并进一张暂收单,台账却只写了 1 行、{@code source_form_no}
     * 记的是第一张订单 ⇒ 其它订单去查台账**一行都查不到**,前端只好用 {@code appendOrphanRows} 合成一行
     * 标「未登记台账」(实例 {@code SL-2026-12-0077} 三条行只登记了 {@code YJ-20261127-02})。
     *
     * <p><b>怎么拆</b>:按 {@code form_flow_link} 的 {@code (source_form_no, source_line_key)} 分组;
     * 第一组沿用原行(id 不能变 —— 单据表头「批次键」存的就是它),其余组复用/新插一行,
     * 再把该组的链接 {@code batch_id} 指过去。第二遍进来时各组已一一对应,不会再动(幂等)。
     *
     * <p><b>数量</b> = 该行占用合计 + 该行赠品数量(赠品不占额度,所以不在 link 里,按目标行上的
     * 「赠品数量」补回来,否则拆完合计会比单据少)。
     */
    private void splitByLines(int batchId) {
        List<Map<String, Object>> grp = jdbc.queryForList(
                "SELECT f.source_form_no AS src, ISNULL(f.source_line_key, N'') AS lk,"
                        + " CONVERT(decimal(18,4), SUM(COALESCE(f.linked_quantity, 0))) AS qty,"
                        + " MIN(f.id) AS minLink, MIN(f.target_line_key) AS tlk"
                        + " FROM form_flow_link f WHERE f.batch_id = ?"
                        + " GROUP BY f.source_form_no, ISNULL(f.source_line_key, N'')"
                        + " ORDER BY MIN(f.id)", batchId);
        if (grp.isEmpty()) return;

        List<Map<String, Object>> hdr = jdbc.queryForList(
                "SELECT TOP 1 id, source_panel_code AS panel, batch_no AS bno, status AS st,"
                        + " target_panel_code AS tgtP, target_form_no AS tgtNo, create_by AS cby,"
                        + " create_time AS ct FROM yj_doc_batch WHERE id = ?", batchId);
        if (hdr.isEmpty()) return;
        Map<String, Object> h = hdr.get(0);
        String panel = str(h.get("panel"));
        String tgtP = str(h.get("tgtP"));
        String tgtNo = str(h.get("tgtNo"));
        String bno = str(h.get("bno"));

        int i = 0;
        for (Map<String, Object> g : grp) {
            String src = str(g.get("src"));
            String lk = str(g.get("lk"));
            double q = doubleOf(g.get("qty")) + giftOf(tgtP, str(g.get("tlk")));
            if (i == 0) {
                jdbc.update("UPDATE yj_doc_batch SET source_form_no=?, batch_seq=?, source_line_key=?, batch_qty=?"
                                + " WHERE id=?",
                        src, freeSeq(panel, src, batchId), lk.isEmpty() ? null : lk, q, batchId);
            } else {
                Integer reuse = firstInt("SELECT TOP 1 id FROM yj_doc_batch"
                                + " WHERE source_panel_code=? AND source_form_no=? AND ISNULL(source_line_key, N'')=?"
                                + "   AND ISNULL(batch_no, N'')=ISNULL(?, N'')"
                                + "   AND ISNULL(target_form_no, N'')=ISNULL(?, N'')"
                                + " ORDER BY id",
                        panel, src, lk, bno, tgtNo);
                int rowId = reuse != null ? reuse : insertLineRow(panel, src, lk, bno, q, h, tgtP, tgtNo);
                jdbc.update("UPDATE form_flow_link SET batch_id=? WHERE batch_id=? AND source_form_no=?"
                        + " AND ISNULL(source_line_key, N'')=?", rowId, batchId, src, lk);
            }
            i++;
        }
    }

    /** 该 (来源单) 下一个空闲 batch_seq(唯一索引 UX_yj_doc_batch_active 只约束 ACTIVE) */
    private int freeSeq(String panel, String src, Integer excludeId) {
        // ⚠ 不要写成 `(? IS NULL OR id<>?)` 再传 null:SQL Server 推断不出参数类型会直接报错
        Integer max = excludeId == null
                ? jdbc.queryForObject("SELECT ISNULL(MAX(batch_seq), 0) FROM yj_doc_batch WITH (UPDLOCK, HOLDLOCK)"
                                + " WHERE source_panel_code=? AND source_form_no=?",
                        Integer.class, panel, src)
                : jdbc.queryForObject("SELECT ISNULL(MAX(batch_seq), 0) FROM yj_doc_batch WITH (UPDLOCK, HOLDLOCK)"
                                + " WHERE source_panel_code=? AND source_form_no=? AND id<>?",
                        Integer.class, panel, src, excludeId);
        int seq = (max == null ? 0 : max) + 1;
        while (true) {
            Integer clash = jdbc.queryForObject("SELECT COUNT(*) FROM yj_doc_batch"
                            + " WHERE source_panel_code=? AND source_form_no=? AND batch_seq=? AND status='ACTIVE'",
                    Integer.class, panel, src, seq);
            if (clash == null || clash == 0) return seq;
            seq++;
        }
    }

    /** 补一行按明细行登记的台账(同批号/同去向单/同状态),返回新行 id */
    private int insertLineRow(String panel, String src, String lk, String bno, double qty,
                              Map<String, Object> hdr, String tgtP, String tgtNo) {
        String sql = "INSERT INTO yj_doc_batch (source_panel_code, source_form_no, batch_seq, batch_no, batch_qty,"
                + " status, target_panel_code, target_form_no, create_by, create_time, remark, source_line_key)"
                + " VALUES (?,?,?,?,?,?,?,?,?,ISNULL(?,SYSDATETIME()),N'按明细行登记(2026-12-09)',?)";
        String st = str(hdr.get("st"));
        org.springframework.jdbc.support.GeneratedKeyHolder kh = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(con -> {
            java.sql.PreparedStatement ps = con.prepareStatement(sql, java.sql.Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, panel);
            ps.setString(2, src);
            ps.setInt(3, freeSeq(panel, src, null));
            ps.setString(4, bno);
            ps.setBigDecimal(5, java.math.BigDecimal.valueOf(qty));
            ps.setString(6, st.isEmpty() ? "ACTIVE" : st);
            ps.setString(7, tgtP);
            ps.setString(8, tgtNo);
            ps.setString(9, str(hdr.get("cby")));
            ps.setTimestamp(10, toTs(hdr.get("ct")));
            ps.setString(11, lk.isEmpty() ? null : lk);
            return ps;
        }, kh);
        for (Map<String, Object> keys : kh.getKeyList()) {
            for (Object v : keys.values()) if (v instanceof Number n) return n.intValue();
        }
        throw new IllegalStateException("按明细行登记台账失败:" + panel + " " + src + " " + lk);
    }

    /**
     * 该目标行上的「赠品数量」(没有该字段/查不到按 0)。
     * 赠品不建占用链接(不占可送额度),所以按明细行拆台账时要从目标行补回来。
     */
    private double giftOf(String tgtPanel, String targetLineKey) {
        if (tgtPanel.isEmpty() || targetLineKey.isEmpty() || !targetLineKey.contains("#")) return 0d;
        String idPart = targetLineKey.substring(targetLineKey.lastIndexOf('#') + 1).trim();
        int id;
        try { id = Integer.parseInt(idPart); } catch (NumberFormatException e) { return 0d; }
        String lineTable = firstStr("SELECT line_table FROM yj_panel WHERE panel_code=?", tgtPanel);
        if (lineTable == null || lineTable.isBlank()) return 0d;
        String col = firstStr("SELECT col_name FROM yj_field WHERE panel_code=? AND label=N'赠品数量'", tgtPanel);
        if (col == null || col.isBlank()) return 0d;
        try {
            Double v = jdbc.queryForObject("SELECT COALESCE(TRY_CAST([" + col + "] AS decimal(18,4)), 0)"
                    + " FROM " + lineTable + " WHERE id=?", Double.class, id);
            return v == null ? 0d : v;
        } catch (Exception e) {
            return 0d;
        }
    }

    private static double doubleOf(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o)); } catch (Exception e) { return 0d; }
    }

    private static java.sql.Timestamp toTs(Object o) {
        if (o instanceof java.sql.Timestamp ts) return ts;
        if (o instanceof java.time.LocalDateTime dt) return java.sql.Timestamp.valueOf(dt);
        return null;
    }

    // ==================== 批次号取号 / 自洽 ====================

    /** 批次号的日期段格式:8 位 `yyyyMMdd`(与 20261019 同族,不改成带横线的日期) */
    private static final java.time.format.DateTimeFormatter BATCH_DAY =
            java.time.format.DateTimeFormatter.BASIC_ISO_DATE;

    /**
     * 拼号:批次号 = **`yyyyMMdd-NN`**(2026-12-15 用户口径,取代 2026-10-19 的"纯日期共号")。
     *
     * <p>用户原话:「采购订单生单和打印的批次号改为:**日期-01**。根据**不同物料编码**来识别,
     * 不同物料可以是相同的批次号。如果一个料早上来一次第一次就是 -01,第二次就是 -02 以此类推」。
     * 例:2026-12-15 该物料当天第一车 ⇒ {@code 20261215-01},第二车 ⇒ {@code 20261215-02};
     * 同一天另一种物料的第一车**也是** {@code 20261215-01}(流水按物料各算各的)。
     *
     * @param day 取号日期(null 按今天)
     * @param seq 该物料当天的第几个(从 1 起;两位起,过 99 自然扩位)
     */
    public static String formatBatchNo(java.time.LocalDate day, int seq) {
        java.time.LocalDate d = day == null ? java.time.LocalDate.now() : day;
        return d.format(BATCH_DAY) + "-" + String.format("%02d", Math.max(1, seq));
    }

    /**
     * 取号(按物料):该物料当天下一个批次号 {@code yyyyMMdd-NN}。
     *
     * <p>号池 = 表 {@code yj_batch_no_seq(物料编码, 日期, 当前流水)}(2026-12-15 新增),原子自增:
     * {@code UPDATE … OUTPUT} 拿号,并发首插由主键兜底 —— 与 {@link LotSeqService} 同一套写法,
     * 差别只在**键含物料编码**(那是入库批号 3 位流水的按日池,两者互不影响)。
     *
     * <p>为什么号池必须落表、不能按已有单据推:批次号在**两个地方**产生 ——
     * 「材料码打印」(标签先印)和「采购订单生单」(未打印的量现取号),两条路径共用同一池才不会撞号;
     * 作废/弃审**不回收**号(2026-09-21 口径延续:会跳号,但绝不重号)。
     *
     * @param itemCode 物料编码(空值按空串作键;不影响取号,只是这类行的流水会归到一起)
     */
    @Transactional
    public String nextBatchNo(String itemCode) {
        return nextBatchNo(itemCode, java.time.LocalDate.now());
    }

    /**
     * 取号(指定日期);补录历史日期时用 {@link #formatBatchNo} 同一天段。见 {@link #nextBatchNo(String)}
     */
    @Transactional
    public String nextBatchNo(String itemCode, java.time.LocalDate day0) {
        java.time.LocalDate day = day0 == null ? java.time.LocalDate.now() : day0;
        String code = itemCode == null ? "" : itemCode.trim();
        String dayKey = day.toString();
        try {
            jdbc.update("IF NOT EXISTS (SELECT 1 FROM yj_batch_no_seq WHERE 物料编码 = ? AND 日期 = ?)"
                    + " INSERT INTO yj_batch_no_seq (物料编码, 日期, 当前流水) VALUES (?, ?, 0)",
                    code, dayKey, code, dayKey);
        } catch (org.springframework.dao.DuplicateKeyException race) {
            // 并发首插:另一事务已插,忽略(接着自增即可)
        }
        Integer fromPool = jdbc.queryForObject(
                "UPDATE yj_batch_no_seq SET 当前流水 = 当前流水 + 1 OUTPUT INSERTED.当前流水"
                        + " WHERE 物料编码 = ? AND 日期 = ?", Integer.class, code, dayKey);
        int seq = fromPool == null ? 1 : fromPool;
        // 2026-12-15 第二轮用户口径:「作废后编号回收,但是如果有更后置位的编号,如回收了03,但已经有04了,
        //   批次号只能在04上增加」⇒ 取号**永远不低于该物料当天已发出的最大号**:
        //   号池被回收(或被人手改)到 3、而标签/单据上已经出现过 4 ⇒ 本次发 5,并把池对齐到 5。
        //   这是一道无条件的兜底(正常路径下 pool 单调,查到的 maxIssued 恒等于 pool-1,不会改动任何东西)。
        int maxIssued = maxIssuedSeq(code, day);
        if (seq <= maxIssued) {
            seq = maxIssued + 1;
            jdbc.update("UPDATE yj_batch_no_seq SET 当前流水 = ? WHERE 物料编码 = ? AND 日期 = ?"
                    + " AND 当前流水 < ?", seq, code, dayKey, seq);
            log.warn("[batch-no] 号池流水落后于已发出的号:物料={} 日期={} 已发出最大={} ⇒ 本次发 {}"
                    + "(2026-12-15 口径:回收不得压到已有号之下)", code, dayKey, maxIssued, seq);
        }
        return formatBatchNo(day, seq);
    }

    /**
     * 该物料当天**仍在使用**的最大流水(2026-12-15 第二轮口径的兜底依据)。
     *
     * <p>取数口径 = 材料码打印单:号在**单头** `bd_pu_label.[批次号]`,物料在**行** `bl_pu_label.[物料编码]`,
     * 两者按单据编号关联。
     *
     * <p>⚠ **作废的行不算**(2026-12-15 实操校对后的收口):用户口径是「作废后编号回收」——
     * 若把作废行也算"发出过",回收就永远不生效(号池退回去、取号又被最大值顶回来)。
     * 所以这里只数**存活**的材料码打印单;作废的号由 {@link #reclaimBatchNo} 按"是否最后一个号"决定回收,
     * 取号这道兜底只保证**不压到别人还在用的号之下**(作废 03 但 04 还在 ⇒ 下一个 05)。
     *
     * @return 没有存活的号时返回 0
     */
    private int maxIssuedSeq(String itemCode, java.time.LocalDate day) {
        String prefix = day.format(BATCH_DAY) + "-%";
        try {
            // ⚠ CASE 不能省(2026-12-09):老号是 8 位纯日期(`20261130`,没有 '-'),
            //   `RIGHT(x, CHARINDEX('-', REVERSE(x)) - 1)` 在无 '-' 时长度是 **-1** ⇒ SQL Server 直接报
            //   「传递给 RIGHT 函数的长度参数无效」。LIKE 过滤看着能挡住,但执行计划可能先把表达式算出来。
            //   现在 peekBatchNo 也会走这里(每开一次材料码弹窗一次),所以用 CASE 显式短路。
            Integer v = jdbc.queryForObject(
                    "SELECT ISNULL(MAX(CASE WHEN CHARINDEX('-', h.[批次号]) > 0"
                            + "  THEN TRY_CAST(RIGHT(h.[批次号], CHARINDEX('-', REVERSE(h.[批次号])) - 1) AS int) END), 0)"
                            + " FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]"
                            + " WHERE ISNULL(l.[物料编码], N'') = ? AND h.[批次号] LIKE ?"
                            + "   AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'",
                    Integer.class, itemCode == null ? "" : itemCode.trim(), prefix);
            return v == null ? 0 : Math.max(0, v);
        } catch (Exception e) {
            // 表未建/异常时退回 0(不影响正常发号;兜底失效也只是回到"号池单调"的老行为)
            log.warn("[batch-no] 查已发出最大号失败(按 0 处理):物料={} 日期={} 原因={}",
                    itemCode, day, e.getMessage());
            return 0;
        }
    }

    /**
     * 作废材料码打印单时**回收号池**(2026-12-15 第二轮用户口径:「作废后编号回收,但是如果有更后置位的
     * 编号…批次号只能在04上增加」)。
     *
     * <p>规则(只退"最后一个号"):
     * <ol>
     *   <li>解析号 `yyyyMMdd-NN`,拿到物料 + 日期;</li>
     *   <li>号池里该 (物料, 日期) 的当前流水**必须正好等于 NN** —— 说明它就是最后一个发出去的号 ⇒ 退 1,
     *       下一个号可以复用;</li>
     *   <li>号池比 NN 大(已经有 04 了,作废的是 03)⇒ **不退**,回 false:03 这个号作废掉,
     *       下一个号只能从 04 往上加(取号时另有"不得低于已发出最大号"的兜底,见 {@link #nextBatchNo})。</li>
     * </ol>
     *
     * @return true = 真的退池了(下一个号会复用它);false = 没退(号已作废、下一个号顺延)
     */
    @Transactional
    public boolean reclaimBatchNo(String itemCode, String batchNo) {
        String no = batchNo == null ? "" : batchNo.trim();
        int dash = no.lastIndexOf('-');
        if (dash <= 0) return false;
        java.time.LocalDate day;
        int seq;
        try {
            day = java.time.LocalDate.parse(no.substring(0, dash), BATCH_DAY);
            seq = Integer.parseInt(no.substring(dash + 1));
        } catch (Exception bad) {
            return false;   // 老号(20260921 / WR-…)不参与回收
        }
        String code = itemCode == null ? "" : itemCode.trim();
        Integer pool = null;
        try {
            pool = jdbc.queryForObject("SELECT 当前流水 FROM yj_batch_no_seq WHERE 物料编码 = ? AND 日期 = ?",
                    Integer.class, code, day.toString());
        } catch (org.springframework.dao.EmptyResultDataAccessException none) {
            return false;
        } catch (Exception ignore) {
            return false;
        }
        if (pool == null || seq <= 0 || seq != pool) return false;   // 不是最后一个号 ⇒ 不退池
        jdbc.update("UPDATE yj_batch_no_seq SET 当前流水 = 当前流水 - 1"
                + " WHERE 物料编码 = ? AND 日期 = ? AND 当前流水 = ?", code, day.toString(), seq);
        log.info("[batch-no] 作废回收号池:物料={} 号={} ⇒ 当前流水回到 {}(", code, no, seq - 1);
        return true;
    }

    /**
     * 预告下一个号(**不占用**):生单/打印对话框在出纸/落库前先把"将得到什么号"显示给用户。
     *
     * <p>只是预览 —— 并发下可能被别人抢先(最终号以 {@link #nextBatchNo} 落库那一刻为准),
     * 因此对话框一定要在生成结果里回显**真号**,不能拿预览值当事实。
     *
     * <p>2026-12-09:号**可手改**(材料码弹窗整单一个号、预填可改)⇒ 池里可能落后于"已经发出去的号"
     * (有人手填了 -05,池还在 3)。预览也走 {@link #maxIssuedSeq} 兜底,免得预填出一个已经用过的号、
     * 用户一提交就撞"该号已被占"。
     */
    public String peekBatchNo(String itemCode) {
        return peekBatchNo(itemCode, java.time.LocalDate.now());
    }

    public String peekBatchNo(String itemCode, java.time.LocalDate day0) {
        java.time.LocalDate day = day0 == null ? java.time.LocalDate.now() : day0;
        String code = itemCode == null ? "" : itemCode.trim();
        Integer cur = null;
        try {
            cur = jdbc.queryForObject("SELECT 当前流水 FROM yj_batch_no_seq WHERE 物料编码 = ? AND 日期 = ?",
                    Integer.class, code, day.toString());
        } catch (org.springframework.dao.EmptyResultDataAccessException none) {
            cur = null;
        } catch (Exception ignore) {
            cur = null;   // 表未建/其它异常:预览退回 01,不阻断界面
        }
        // 不低于该物料当天**仍在使用**的最大号(手填号/回收都可能让池落后)
        int issued = maxIssuedSeq(code, day);
        return formatBatchNo(day, Math.max(cur == null ? 0 : cur, issued) + 1);
    }

    /**
     * 该面板是否属「批次号链路」(= 表头注册了「批次号」字段,与 PanelConfigService.batchFlow /
     * PushGenerateHandler.isBatchTarget 同一判据;送料暂收单/来料检验单/暂收退回单/采购入库单四张)。
     */
    public boolean isBatchPanel(String panelCode) {
        if (panelCode == null || panelCode.isBlank()) return false;
        try {
            return registry.panel(panelCode).fieldsAt("header").stream()
                    .anyMatch(f -> BATCH_COL.equals(f.label()));
        } catch (Exception ignore) { /* 面板不存在等场景不阻断 */ return false; }
    }

    /**
     * 批次号自洽(保存/审核收尾):**只补空、不覆盖,号落在明细行**(2026-12-15 用户口径
     * 「明细行带批次号,单头不带」)。
     *
     * <ol>
     *   <li><b>空则取号(逐行)</b>:明细行批次号为空(手工新建的链路单、口径上线前的老单)时,
     *       按该行**物料编码 + 当天**取 {@code yyyyMMdd-NN} 写回 —— 号由
     *       {@link #nextBatchNo(String)} 统一发,与材料码打印共用一个号池;</li>
     *   <li><b>已有号一律不动</b>:行上的号是生单/打印那一刻定的(标签可能已经贴在实物上),
     *       本方法**不再**像 2026-10-04 那样"拿单头盖全行" —— 那样多物料单会被盖成同一个号;</li>
     *   <li><b>单头</b>:仅当**全单只有一个号**且单头还空着时补上(单物料单保持老观感);
     *       多物料单的单头**留空**,界面上没有"一个号代表全单"这回事;(老单已有的头号不删不改);</li>
     *   <li><b>台账补齐</b>:该单挂的批次键(yj_doc_batch.id)若还没号(口径上线前的 PENDING 行),
     *       用本单第一个号补上并置 ACTIVE —— 老单顺链自愈,不必跑历史数据订正。</li>
     * </ol>
     * 非批次链路面板 / 无单头表 / 单头无「批次号」列的,直接返回,不做任何写入。
     *
     * @return 该单最终生效的**单头**批次号(多物料留空;未接管时返回空串)
     */
    @Transactional
    public String syncBatchNo(PanelRegistry.PanelDef def, String docNo, String user) {
        if (def == null || docNo == null || docNo.isBlank() || !def.hasHeadTable()) return "";
        if (!isBatchPanel(def.code())) return "";
        String head = def.headTable(), gc = def.groupCol();
        if (head == null || gc == null || colMissing(head, BATCH_COL)) return "";
        // 「批次键」= 链路身份列(form_flow_link / yj_doc_batch 都按它挂台账),**有它才算链路成员**。
        // ⚠ 只注册了「批次号」而没有它的面板必须整段跳过取号(2026-10-04 修):
        //   · QC_JJF 紧急放行申请单的「批次号」是业务值(来料批次),被自动盖成 '20261003' 是写坏数据;
        //   · QC_JJF / QC_RETURN 也没有该物理列 —— 本方法下面那句台账查询此前**未加 colMissing 守卫**,
        //     于是这两张单一保存就 500(列名 '批次键' 无效。实测:JJF-2026-10-0003 / TH-2026-10-0001)。
        //   本方法自述的契约是"缺列跳过、不抛错不阻断保存",这两处以它为准。
        boolean chainMember = !colMissing(head, BATCH_KEY_COL);
        String headNo = str(firstValue("SELECT TOP 1 [" + BATCH_COL + "] FROM " + head + " WHERE [" + gc + "] = ?", docNo));

        // ① 明细行:空号按「物料 + 当天」各自取号;已有号不动(逐行号码是生单/打印定的,不能覆盖)
        String line = def.lineTable();
        if (line != null && !line.isBlank() && !colMissing(line, BATCH_COL) && !colMissing(line, gc)) {
            String codeCol = itemCodeCol(def);
            List<Map<String, Object>> blanks = jdbc.queryForList("SELECT id, " + (codeCol == null ? "NULL" : "[" + codeCol + "]")
                    + " AS code FROM " + line + " WHERE [" + gc + "] = ? AND ISNULL([" + BATCH_COL + "], N'') = N''"
                    + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", docNo);
            for (Map<String, Object> b : blanks) {
                String no = nextBatchNo(str(b.get("code")));
                jdbc.update("UPDATE " + line + " SET [" + BATCH_COL + "] = ? WHERE id = ?", no, b.get("id"));
            }
            // ② 单头:**单物料单**且号唯一、头还空着才写(多物料 = 头留空)
            //    判据看"物料只有一个"而不只是"号只有一个" —— 用户口径「不同物料可以是相同的批次号」,
            //    两种料撞成同一个号时,单头照样不能带(否则单头替整单认了一个批)。
            if (headNo.isEmpty()) {
                List<String> nos = jdbc.queryForList("SELECT DISTINCT ISNULL([" + BATCH_COL + "], N'') FROM " + line
                        + " WHERE [" + gc + "] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, docNo);
                int materials = 1;
                if (codeCol != null) {
                    Integer m = jdbc.queryForObject("SELECT COUNT(DISTINCT [" + codeCol + "]) FROM " + line
                            + " WHERE [" + gc + "] = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " AND ISNULL([" + codeCol + "], N'') <> N''", Integer.class, docNo);
                    materials = m == null ? 0 : m;
                }
                if (nos.size() == 1 && materials <= 1 && !str(nos.get(0)).isEmpty()) {
                    headNo = str(nos.get(0));
                    jdbc.update("UPDATE " + head + " SET [" + BATCH_COL + "] = ? WHERE [" + gc + "] = ?", headNo, docNo);
                }
            }
        }
        // ③ 台账补齐(顺批次键;只补没号的行,不动已有号)
        Integer key = chainMember
                ? intValue(firstValue("SELECT TOP 1 [" + BATCH_KEY_COL + "] FROM " + head + " WHERE [" + gc + "] = ?", docNo))
                : null;
        if (key != null && key > 0) {
            String fill = !headNo.isEmpty() ? headNo : firstLineBatchNo(def, docNo);
            if (!fill.isEmpty()) {
                jdbc.update("UPDATE yj_doc_batch SET batch_no = ?, status = 'ACTIVE', release_time = NULL,"
                                + " remark = N'分批送料 · 批次号自洽(' + ISNULL(?, N'system') + N')'"
                                + " WHERE id = ? AND ISNULL(batch_no, N'') = N''",
                        fill, user, key);
            }
        }
        return headNo;
    }

    /** 明细行表里代表「物料编码」的列(标签可能是 物料编码/存货编码/产品编码/材料编码;取不到返回 null) */
    private static String itemCodeCol(PanelRegistry.PanelDef def) {
        for (String label : new String[]{"物料编码", "存货编码", "产品编码", "材料编码"}) {
            for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) {
                if (label.equals(f.label()) && f.col() != null && !f.col().isBlank()) return f.col();
            }
        }
        return null;
    }

    /** 该单第一个非空明细批次号(台账补齐用;没有返回空串) */
    private String firstLineBatchNo(PanelRegistry.PanelDef def, String docNo) {
        String line = def.lineTable(), gc = def.groupCol();
        if (line == null || line.isBlank() || gc == null || colMissing(line, BATCH_COL)) return "";
        try {
            return str(firstValue("SELECT TOP 1 [" + BATCH_COL + "] FROM " + line
                    + " WHERE [" + gc + "] = ? AND ISNULL([" + BATCH_COL + "], N'') <> N'' ORDER BY id", docNo));
        } catch (Exception ignore) { return ""; }
    }

    /** 表/列存在性(缺失返回 true = 当"没有该列"处理,调用方跳过;不抛错不阻断保存) */
    private boolean colMissing(String table, String col) {
        if (table == null || table.isBlank() || col == null || col.isBlank()) return true;
        try {
            Integer n = jdbc.queryForObject("SELECT COL_LENGTH(?, ?)", Integer.class, "dbo." + table, col);
            return n == null || n == 0;
        } catch (Exception ignore) { return true; }
    }

    private Object firstValue(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
        return rows.isEmpty() ? null : rows.get(0).values().iterator().next();
    }

    private static Integer intValue(Object o) {
        if (o instanceof Number n) return n.intValue();
        if (o == null || String.valueOf(o).isBlank()) return null;
        try { return Integer.valueOf(String.valueOf(o).trim()); } catch (NumberFormatException e) { return null; }
    }

    // ==================== 释放(口径:不回收) ====================

    /**
     * 下游单作废/删除时的台账释放。**口径:不回收** —— 批次号与台账 status 一律保留,
     * 因为批次号在**生单那一刻**就定了,回收会让"已编号批次"重号(用户口径:弃审/作废不回收批次号,
     * 因此会跳号,但绝不重号)。
     * 保留本方法(而非删掉调用点)是为了让"作废不回收"这一口径集中在一处可查、可回退(见 RECYCLE_ON_RELEASE)。
     */
    public void releaseByTarget(String targetPanel, String targetFormNo) {
        if (!RECYCLE_ON_RELEASE) return;
        try {
            jdbc.update("UPDATE yj_doc_batch SET status='RELEASED', release_time=SYSDATETIME()"
                    + " WHERE target_panel_code=? AND target_form_no=? AND status='ACTIVE'", targetPanel, targetFormNo);
        } catch (Exception ignore) { /* 表未建等场景不阻断删除 */ }
    }

    // ==================== 查询 ====================

    /** 某来源单的批次清单(默认只列有效批次:ACTIVE 已编号 + 历史 PENDING 待编号;含历史释放行见 includeReleased) */
    public List<Map<String, Object>> batches(String srcPanel, String srcNo) {
        return batches(srcPanel, srcNo, false);
    }

    /**
     * 批次清单:只列 ACTIVE/PENDING;includeReleased=true 连历史释放行一起列(反查/审计用)。
     * PENDING 是**口径上线前**的遗留态(那时号在入库审核才取),新单一律生单即 ACTIVE;
     * 这些历史行由 {@link #syncBatchNo} 在该单再次保存/审核时顺键补号并转 ACTIVE。
     * 每行的 targetPanel/targetFormNo = **链路终点单据**(由 resolveEndTarget 解析,见其注释);
     * 台账登记时的原始目标单另存在 firstTargetPanel/firstTargetFormNo,不丢信息。
     */
    public List<Map<String, Object>> batches(String srcPanel, String srcNo, boolean includeReleased) {
        List<Map<String, Object>> out = new ArrayList<>();
        try {
            out = jdbc.queryForList("SELECT id AS batchId, batch_no AS batchNo, batch_seq AS batchSeq, batch_qty AS batchQty,"
                    + " status, target_panel_code AS targetPanel, target_form_no AS targetFormNo,"
                    + " CONVERT(varchar(19), create_time, 120) AS createTime,"
                    + " source_panel_code AS sourcePanel, source_form_no AS sourceFormNo,"
                    + " source_line_key AS sourceLineKey"
                    + " FROM yj_doc_batch WHERE source_panel_code=? AND source_form_no=?"
                    + (includeReleased ? "" : " AND status IN ('ACTIVE','PENDING')")
                    + " ORDER BY batch_seq, id", srcPanel, srcNo);
        } catch (Exception ignore) { /* 表未建 */ }
        for (Map<String, Object> row : out) {
            row.put("orphan", false);
            fillBatchMaterial(row);
            resolveEndTarget(row);
        }
        appendOrphanRows(srcPanel, srcNo, out);
        return out;
    }

    /**
     * 补「孤儿占用」行(2026-11-25,客户问「关联的单据不应该都能看到吗」)。
     *
     * <p><b>为什么需要它</b>:上面只列 {@code yj_doc_batch} 台账行,而台账行不是每条占用都有:
     * <ul>
     *   <li><b>统一生单/选单/手工</b>建出来的暂收单走的是 {@code linkBatch(..., batchId=null)},
     *       只写 {@code form_flow_link} 占用、**不建台账行** ⇒ 它算进「已送」,浮层里永远没有它;</li>
     *   <li>台账行被释放(RELEASED)或与单据的批次键对不上时,同样被过滤掉
     *       (生产实例:订单 {@code YJ-20260921-10} ↔ 暂收单 {@code SL-2026-10-0053},
     *       占用 ACTIVE、单据已审核,但批次键 240 的台账行不在 ACTIVE/PENDING,浮层只剩另一批);</li>
     * </ul>
     * 于是出现"已送 35000/35000/5000、浮层却只有 2 批且都没有这张单"的怪象 —— 有量、没记录。
     *
     * <p><b>口径</b>:凡本来源单 {@code link_status='ACTIVE'} 的目标单据,若在**已列出的台账行**里
     * 找不到同一个目标单号(按台账登记的首跳单号 firstTargetFormNo 比对),就合成一行:
     * 批次号取占用上的 {@code batch_no}(可能为空)、数量 = 该单 Σlinked_quantity、
     * 日期 = 最早占用时间、{@code status='UNREGISTERED'}(前端显示「未登记台账」)、
     * 去向单号 = 该单(再沿链走到终点,与台账行同一套 {@link #resolveEndTarget})。
     *
     * <p>纯展示语义:**只读、不写库**、不参与按量占用/剩余量/生单校验,也不影响取号
     * (nextBatchNo 与 batch_seq 都不看这些合成行)。
     */
    private void appendOrphanRows(String srcPanel, String srcNo, List<Map<String, Object>> out) {
        if (srcNo == null || srcNo.isBlank() || out == null) return;
        Set<String> known = new LinkedHashSet<>();
        for (Map<String, Object> r : out) {
            String no = str(r.get("firstTargetFormNo"));
            if (!no.isEmpty()) known.add(no);
            String tgt = str(r.get("targetFormNo"));
            if (!tgt.isEmpty()) known.add(tgt);
        }
        List<Map<String, Object>> orphans;
        try {
            orphans = jdbc.queryForList("SELECT target_panel_code AS targetPanel, target_form_no AS targetFormNo,"
                    + " SUM(COALESCE(linked_quantity,0)) AS batchQty, MAX(batch_no) AS batchNo,"
                    + " CONVERT(varchar(19), MIN(create_time), 120) AS createTime, COUNT(*) AS linkCount"
                    + " FROM form_flow_link"
                    + " WHERE source_panel_code=? AND source_form_no=? AND link_status='ACTIVE'"
                    + "   AND target_panel_code IS NOT NULL AND target_form_no IS NOT NULL"
                    + "   AND LTRIM(RTRIM(target_form_no))<>''"
                    + " GROUP BY target_panel_code, target_form_no"
                    + " ORDER BY MIN(create_time), target_form_no", srcPanel, srcNo);
        } catch (Exception e) {
            log.warn("[批次台账] {} {} 读孤儿占用失败(跳过):{}", srcPanel, srcNo, e.getMessage());
            return;
        }
        for (Map<String, Object> o : orphans) {
            String tgtNo = str(o.get("targetFormNo"));
            if (tgtNo.isEmpty() || known.contains(tgtNo)) continue;   // 台账里已有这单:正常行已覆盖
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("batchId", null);
            row.put("batchNo", str(o.get("batchNo")));
            row.put("batchSeq", 0);
            row.put("batchQty", o.get("batchQty"));
            row.put("status", "UNREGISTERED");
            row.put("targetPanel", str(o.get("targetPanel")));
            row.put("targetFormNo", tgtNo);
            row.put("createTime", o.get("createTime"));
            row.put("linkCount", o.get("linkCount"));
            row.put("orphan", true);
            resolveEndTarget(row);                                    // 去向单号 = 链路终点(与台账行同口径)
            out.add(row);
            known.add(tgtNo);
        }
    }

    // ==================== 台账去向单号 = 链路终点(2026-09-21) ====================

    /**
     * 链路前进站优先级(同一站数有多条 ACTIVE 下游时取前者):主链 采购入库 → 退货 → 不合格品处理单 → 检验 → 暂收。
     * 不合格品处理单(QC_TC_IN,2026-11-28 前叫「特采单」)排在入库/退回之后:它只是中转站
     * (2026-11-28 起由「检验数据记录判不合格 → 自动生成」;审批通过回填检验单「特采」:
     * 特采=是 → 采购入库(让步接收),否则 → 暂收退回),终点仍是采购入库单 / 暂收退回单。
     * 只影响「同一站数」的分支取舍,不改变"站数多者优先"的终点口径。
     */
    private static final List<String> CHAIN_PRIORITY = List.of("PURCHASE_IN", "QC_RETURN", "QC_TC_IN", "QC_INSP", "QC_RECV");

    /** 链路最大前进站数(正常 暂收→检验→入库 共 2 跳;限制站数防脏数据成环/超长链) */
    private static final int MAX_CHAIN_HOPS = 8;

    /**
     * 解析该台账行的**终点单据**(用户口径 2026-09-21:去向单号要随链路前进,不能停在生成时那张单):
     * - 起点 = 台账行登记的 target_panel_code/target_form_no(通常是送料暂收单,也可能是免检直达的采购入库单);
     * - 沿 form_flow_link(**link_status='ACTIVE'**)广搜前进:QC_RECV → QC_INSP → PURCHASE_IN / QC_RETURN
     *   (优先同批次 batch_id 的链路;该批次无链路时放宽为按单号匹配,兼容未写 batch_id 的历史链路);
     * - **终止条件**:没有 ACTIVE 下游了(或已到 MAX_CHAIN_HOPS/已成环)—— 取**站数最多**的那一站;
     * - **作废回退**:yj_doc_status.canceled='Y' / deleting='Y',或单据表 asp_cancel='Y',或单头表里
     *   根本没有这张单(不存在)的单据**不能当终点**,在可达链上取「站数最多的有效单据」
     *   (例:入库单已作废 → 终点回到检验单;退料单已作废 → 终点回到检验单);
     * - **整链皆无效**(含起点在内全部作废/已删除/不存在):**不把作废单号当去向** ——
     *   targetPanel/targetFormNo 置空 + 新增 `targetInvalid=true`(前端「查看」禁用、去向列显示「已作废」),
     *   起点仍在 firstTarget* 里保留供排查。
     *   2026-09-21 修复:此前"整链皆作废时兜底回起点"会把**已作废的暂收单**当去向单号,
     *   而列表面板按单据状态过滤(QueryService 排除 yj_doc_status.canceled='Y'),`?docNo=` 定位不到 → 面板空白;
     * - 结果写回 targetPanel/targetFormNo(前端「查看」据此跳转),起点另存 firstTarget* 并附 targetHops(跳数)。
     *
     * **2026-12-18**:台账已按来源明细行拆行 ⇒ 去向也先按**本行**的来源链路解析,
     * 不能用整张暂收单的其它行兜底(否则同单已入库的行会把 PI 套到还没入库的行上);
     * 老台账缺 source_line_key 时才退回整单口径。
     *
     * 只在展示/反查路径(batches)调用,**不参与**按量占用、剩余量、linksOfBatch、/batchFlow/generate。
     */
    private void resolveEndTarget(Map<String, Object> row) {
        String startPanel = str(row.get("targetPanel"));
        String startNo = str(row.get("targetFormNo"));
        row.put("firstTargetPanel", startPanel);
        row.put("firstTargetFormNo", startNo);
        row.put("targetInvalid", false);
        if (startPanel.isEmpty() || startNo.isEmpty()) return;   // 未绑定目标单:保持原值
        int batchId = row.get("batchId") instanceof Number n ? n.intValue() : 0;

        // 2026-12-18:按本行的来源明细行找链路终点(找不到首跳行键才走旧整单口径)
        List<Map<String, Object>> starts = firstHopLineStates(row, startPanel, startNo, batchId);
        if (!starts.isEmpty()) {
            resolveEndTargetByLine(row, startPanel, startNo, batchId, starts);
            return;
        }

        // ① 广搜:站点键 "panel|no" → 单号对;站数 0 = 起点
        Map<String, String[]> docs = new LinkedHashMap<>();
        Map<String, Integer> depth = new HashMap<>();
        ArrayDeque<String[]> queue = new ArrayDeque<>();
        String startKey = startPanel + "|" + startNo;
        docs.put(startKey, new String[]{startPanel, startNo});
        depth.put(startKey, 0);
        queue.add(new String[]{startPanel, startNo});
        while (!queue.isEmpty()) {
            String[] cur = queue.poll();
            int d = depth.getOrDefault(cur[0] + "|" + cur[1], 0);
            if (d >= MAX_CHAIN_HOPS) continue;
            for (String[] nxt : downstream(cur[0], cur[1], batchId)) {
                String k = nxt[0] + "|" + nxt[1];
                if (docs.containsKey(k)) continue;               // 已成环/重复站:不再入队
                docs.put(k, nxt);
                depth.put(k, d + 1);
                queue.add(nxt);
            }
        }

        writeEndTarget(row, docs, depth);
    }

    /**
     * 台账行的**首跳**行键:从本行来源明细(source_line_key)找到它落到的目标行(target_line_key)。
     * 例:采购订单行 {@code YJ-...#10910} → 暂收行 {@code SL-2026-11-0005#582}。
     * 只有拿到这一行的行键,后续才能只沿这一行的链路向前,而不是整张暂收单一起走。
     */
    private List<Map<String, Object>> firstHopLineStates(Map<String, Object> row,
                                                         String startPanel, String startNo, int batchId) {
        List<Map<String, Object>> out = new ArrayList<>();
        String sourcePanel = str(row.get("sourcePanel"));
        String sourceNo = str(row.get("sourceFormNo"));
        String sourceLineKey = str(row.get("sourceLineKey"));
        if (sourcePanel.isEmpty() || sourceNo.isEmpty() || sourceLineKey.isEmpty()) return out;
        String base = "SELECT DISTINCT target_line_key AS lineKey FROM form_flow_link"
                + " WHERE source_panel_code=? AND source_form_no=? AND source_line_key=?"
                + " AND target_panel_code=? AND target_form_no=? AND link_status='ACTIVE'"
                + " AND target_line_key IS NOT NULL AND LTRIM(RTRIM(target_line_key))<>''";
        try {
            List<Map<String, Object>> rows;
            if (batchId > 0) {
                rows = jdbc.queryForList(base + " AND batch_id=?",
                        sourcePanel, sourceNo, sourceLineKey, startPanel, startNo, batchId);
                if (rows.isEmpty()) rows = jdbc.queryForList(base,
                        sourcePanel, sourceNo, sourceLineKey, startPanel, startNo);
            } else {
                rows = jdbc.queryForList(base, sourcePanel, sourceNo, sourceLineKey, startPanel, startNo);
            }
            Set<String> seen = new LinkedHashSet<>();
            for (Map<String, Object> r : rows) {
                String lk = str(r.get("lineKey"));
                if (lk.isEmpty() || !seen.add(lk)) continue;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("lineKey", lk);
                out.add(m);
            }
        } catch (Exception ignore) { /* 表未建/列缺失:退回旧整单口径 */ }
        return out;
    }

    /** 按首跳行键逐行走链路,终点取本行可达的最远有效单据。 */
    private void resolveEndTargetByLine(Map<String, Object> row, String startPanel, String startNo,
                                        int batchId, List<Map<String, Object>> starts) {
        Map<String, String[]> docs = new LinkedHashMap<>();
        Map<String, Integer> depth = new HashMap<>();
        String startKey = startPanel + "|" + startNo;
        docs.put(startKey, new String[]{startPanel, startNo});
        depth.put(startKey, 0);

        ArrayDeque<String[]> queue = new ArrayDeque<>();
        Set<String> seen = new LinkedHashSet<>();
        for (Map<String, Object> s : starts) {
            String lk = str(s.get("lineKey"));
            if (lk.isEmpty()) continue;
            String stateKey = startKey + "|" + lk;
            if (seen.add(stateKey)) queue.add(new String[]{startPanel, startNo, lk});
        }
        while (!queue.isEmpty()) {
            String[] cur = queue.poll();
            int d = depth.getOrDefault(cur[0] + "|" + cur[1], 0);
            if (d >= MAX_CHAIN_HOPS) continue;
            for (String[] nxt : downstreamByLine(cur[0], cur[1], cur[2], batchId)) {
                String docKey = nxt[0] + "|" + nxt[1];
                boolean newDoc = !docs.containsKey(docKey);
                if (newDoc) {
                    docs.put(docKey, new String[]{nxt[0], nxt[1]});
                    depth.put(docKey, d + 1);
                }
                String lk = nxt[2];
                String stateKey = docKey + "|" + lk;
                if (seen.add(stateKey)) queue.add(new String[]{nxt[0], nxt[1], lk});
            }
        }
        writeEndTarget(row, docs, depth);
    }

    /** 终点收敛:站数最多的有效单据;整链无效则置空 + targetInvalid(与旧口径一致)。 */
    private void writeEndTarget(Map<String, Object> row, Map<String, String[]> docs,
                                Map<String, Integer> depth) {
        String[] end = null;
        int endDepth = -1;
        for (Map.Entry<String, String[]> e : docs.entrySet()) {
            String[] doc = e.getValue();
            if (!docAlive(doc[0], doc[1])) continue;
            int d = depth.getOrDefault(e.getKey(), 0);
            if (d > endDepth) { endDepth = d; end = doc; }
        }
        if (end == null) {
            // 整条可达链(含起点)全部作废/已删除/不存在 —— 不给作废单号:
            // 置空 + targetInvalid=true,行照旧出现在浮层里,前端据此禁用「查看」并显示「已作废」
            row.put("targetPanel", "");
            row.put("targetFormNo", "");
            row.put("targetHops", -1);
            row.put("targetInvalid", true);
            return;
        }
        row.put("targetPanel", end[0]);
        row.put("targetFormNo", end[1]);
        row.put("targetHops", endDepth);
    }

    /**
     * 按**指定行键**找下一站,返回 {panel, no, targetLineKey};行键为空时回退整单口径
     * (兼容迁移前缺 source_line_key 的老台账)。同批次链路优先,没有则放宽到不限批次。
     */
    private List<String[]> downstreamByLine(String panel, String no, String lineKey, int batchId) {
        List<String[]> out = new ArrayList<>();
        if (lineKey == null || lineKey.isBlank()) {
            for (String[] t : downstream(panel, no, batchId)) out.add(new String[]{t[0], t[1], ""});
            return out;
        }
        List<Map<String, Object>> rows = linkTargetsByLine(panel, no, lineKey, batchId);
        for (String p : CHAIN_PRIORITY) {
            for (Map<String, Object> r : rows) {
                String tp = str(r.get("panel"));
                String tn = str(r.get("no"));
                String tl = str(r.get("lineKey"));
                if (tp.equals(p) && !tn.isEmpty() && !outContains3(out, tp, tn, tl)) {
                    out.add(new String[]{tp, tn, tl});
                }
            }
        }
        for (Map<String, Object> r : rows) {
            String tp = str(r.get("panel"));
            String tn = str(r.get("no"));
            String tl = str(r.get("lineKey"));
            if (!tp.isEmpty() && !tn.isEmpty() && !outContains3(out, tp, tn, tl)) {
                out.add(new String[]{tp, tn, tl});
            }
        }
        return out;
    }

    private static boolean outContains3(List<String[]> list, String panel, String no, String lineKey) {
        for (String[] a : list) {
            if (a[0].equals(panel) && a[1].equals(no) && a[2].equals(lineKey)) return true;
        }
        return false;
    }

    /** 指定来源行的 ACTIVE 下游行(含 target_line_key;同批次优先、无则放宽) */
    private List<Map<String, Object>> linkTargetsByLine(String panel, String no, String lineKey, int batchId) {
        String base = "SELECT DISTINCT target_panel_code AS panel, target_form_no AS no,"
                + " ISNULL(target_line_key,N'') AS lineKey FROM form_flow_link"
                + " WHERE source_panel_code=? AND source_form_no=? AND source_line_key=?"
                + " AND link_status='ACTIVE'"
                + " AND target_panel_code IS NOT NULL AND target_form_no IS NOT NULL"
                + " AND LTRIM(RTRIM(target_form_no))<>''";
        try {
            if (batchId > 0) {
                List<Map<String, Object>> rows = jdbc.queryForList(base + " AND batch_id=?",
                        panel, no, lineKey, batchId);
                if (!rows.isEmpty()) return rows;
            }
            return jdbc.queryForList(base, panel, no, lineKey);
        } catch (Exception ignore) { /* 表未建 */ return new ArrayList<>(); }
    }

    /** 台账行补物料编码:从来源订单行使取;老行缺 source_line_key 时按 batch_id 回查链路。 */
    private void fillBatchMaterial(Map<String, Object> row) {
        String code = "";
        try {
            String sourcePanel = str(row.get("sourcePanel"));
            String sourceNo = str(row.get("sourceFormNo"));
            String lineKey = str(row.get("sourceLineKey"));
            int batchId = row.get("batchId") instanceof Number n ? n.intValue() : 0;
            if (lineKey.isEmpty() && batchId > 0) {
                Map<String, Object> link = firstLinkOfBatch(sourcePanel, sourceNo, batchId);
                if (link != null) {
                    lineKey = str(link.get("lineKey"));
                    if (!lineKey.isEmpty()) row.put("sourceLineKey", lineKey);
                    code = str(link.get("inventoryCode"));
                }
            }
            if (code.isEmpty() && "PU_ORDER".equals(sourcePanel) && !lineKey.isEmpty()) {
                Integer lineId = lineIdFromKey(lineKey, sourceNo);
                if (lineId != null) {
                    String c = firstStr("SELECT TOP 1 物料编码 FROM bl_pu_order WHERE 单据编号=? AND id=?",
                            sourceNo, lineId);
                    if (c != null) code = c.trim();
                }
            }
            if (code.isEmpty() && batchId > 0) {
                String c = firstStr("SELECT TOP 1 inventory_code FROM form_flow_link"
                        + " WHERE link_status='ACTIVE' AND source_panel_code=? AND source_form_no=?"
                        + " AND batch_id=? AND ISNULL(inventory_code,N'')<>'' ORDER BY id",
                        sourcePanel, sourceNo, batchId);
                if (c != null) code = c.trim();
            }
        } catch (Exception e) {
            log.warn("[批次台账] 物料编码回填失败(不影响台账):{}", e.getMessage());
        }
        row.put("materialCode", code);
    }

    /** 老台账行没有 source_line_key 时,按批次键回查来源行键与物料编码(取首条占用) */
    private Map<String, Object> firstLinkOfBatch(String sourcePanel, String sourceNo, int batchId) {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 source_line_key AS lineKey, inventory_code AS inventoryCode"
                            + " FROM form_flow_link WHERE link_status='ACTIVE' AND batch_id=?"
                            + " AND source_panel_code=? AND source_form_no=? ORDER BY id",
                    batchId, sourcePanel, sourceNo);
            return rows.isEmpty() ? null : rows.get(0);
        } catch (Exception ignore) { return null; }
    }

    /** 从「单号#行id[@标签]」取采购订单行 id;非数字返回 null(不抛错) */
    private static Integer lineIdFromKey(String lineKey, String formNo) {
        if (lineKey == null || lineKey.isBlank()) return null;
        String s = lineKey.trim();
        if (formNo != null && !formNo.isBlank() && s.startsWith(formNo + "#")) {
            s = s.substring(formNo.length() + 1);
        } else {
            int h = s.lastIndexOf('#');
            if (h >= 0) s = s.substring(h + 1);
        }
        int at = s.indexOf('@');
        if (at >= 0) s = s.substring(0, at);
        try { return Integer.valueOf(s.trim()); } catch (Exception ignore) { return null; }
    }

    /**
     * 下一站:该单的 ACTIVE 下游(排除已访问站点),按 CHAIN_PRIORITY 排序。
     * 优先取**同批次**(batch_id=该台账行 id)的链路;该批次一条都没有时放宽为不限批次。
     */
    private List<String[]> downstream(String panel, String no, int batchId) {
        List<Map<String, Object>> rows = linkTargets(panel, no, batchId);
        if (rows.isEmpty() && batchId > 0) rows = linkTargets(panel, no, 0);
        List<String[]> out = new ArrayList<>();
        for (String p : CHAIN_PRIORITY) {
            for (Map<String, Object> r : rows) {
                String tp = str(r.get("panel"));
                String tn = str(r.get("no"));
                if (tp.equals(p) && !tn.isEmpty() && !outContains(out, tp, tn)) out.add(new String[]{tp, tn});
            }
        }
        for (Map<String, Object> r : rows) {                      // 优先级表外的面板(兜底,保持可前进)
            String tp = str(r.get("panel"));
            String tn = str(r.get("no"));
            if (!tp.isEmpty() && !tn.isEmpty() && !outContains(out, tp, tn)) out.add(new String[]{tp, tn});
        }
        return out;
    }

    private static boolean outContains(List<String[]> list, String panel, String no) {
        for (String[] a : list) if (a[0].equals(panel) && a[1].equals(no)) return true;
        return false;
    }

    /** 某单的 ACTIVE 下游单号(batchId>0 时只取该批次的链路) */
    private List<Map<String, Object>> linkTargets(String panel, String no, int batchId) {
        String sql = "SELECT DISTINCT target_panel_code AS panel, target_form_no AS no FROM form_flow_link"
                + " WHERE source_panel_code=? AND source_form_no=? AND link_status='ACTIVE'"
                + " AND target_panel_code IS NOT NULL AND target_form_no IS NOT NULL"
                + " AND LTRIM(RTRIM(target_form_no))<>''"
                + (batchId > 0 ? " AND batch_id=?" : "");
        try {
            return batchId > 0 ? jdbc.queryForList(sql, panel, no, batchId) : jdbc.queryForList(sql, panel, no);
        } catch (Exception ignore) { /* 表未建 */ return new ArrayList<>(); }
    }

    /** 单据有效性三态:有效=可当终点;已作废/已删除=软删或表内删除标记;不存在=单头表里查不到这张单 */
    private static final int DOC_VALID = 0;
    private static final int DOC_VOID = 1;
    private static final int DOC_MISSING = 2;

    /**
     * 单据是否**有效**(可当终点):yj_doc_status.canceled/deleting='Y' 或单据表 asp_cancel='Y'
     * 或单头表里没有这张单 → 无效。
     * 单头表/列缺失等**查询失败**的情况按「有效」处理(不阻断,保持加这道校验之前的行为)。
     */
    private boolean docAlive(String panel, String no) {
        return docState(panel, no) == DOC_VALID;
    }

    private int docState(String panel, String no) {
        try {
            List<Map<String, Object>> st = jdbc.queryForList(
                    "SELECT ISNULL(canceled,'N') AS c, ISNULL(deleting,'N') AS d"
                            + " FROM yj_doc_status WHERE panel_code=? AND doc_no=?", panel, no);
            for (Map<String, Object> r : st) {
                if ("Y".equalsIgnoreCase(str(r.get("c"))) || "Y".equalsIgnoreCase(str(r.get("d")))) return DOC_VOID;
            }
        } catch (Exception ignore) { /* 表未建 */ }
        String table = headTable(panel);
        if (table != null) {
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT TOP 1 ISNULL(asp_cancel,'N') AS a FROM " + table + " WHERE 单据编号=?", no);
                if (rows.isEmpty()) return DOC_MISSING;      // 单头表里没有这张单 = 不存在(如链路指向已物理删除的单号)
                if ("Y".equalsIgnoreCase(str(rows.get(0).get("a")))) return DOC_VOID;
            } catch (Exception ignore) { /* 列/表缺失:不阻断(视为有效,保持旧口径) */ }
        }
        return DOC_VALID;
    }

    /** 面板单头表(取自面板元数据;面板不存在/未配单头表 → null,则跳过期表内作废标记) */
    private String headTable(String panelCode) {
        try {
            String t = registry.panel(panelCode).headTable();
            return t == null || t.isBlank() ? null : t;
        } catch (Exception ignore) { return null; }
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o).trim(); }

    private Integer firstInt(String sql, Object... args) {
        try {
            List<Integer> l = jdbc.queryForList(sql, Integer.class, args);
            return l.isEmpty() ? null : l.get(0);
        } catch (Exception e) {
            return null;
        }
    }

    private String firstStr(String sql, Object... args) {
        try {
            List<String> l = jdbc.queryForList(sql, String.class, args);
            return l.isEmpty() ? null : l.get(0);
        } catch (Exception e) {
            return null;
        }
    }

    /** 反查:某批次号的台账行(历史格式号与同号留痕取最近一次使用) */
    public Map<String, Object> batchOf(String batchNo) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 source_panel_code AS sourcePanel, source_form_no AS sourceFormNo, batch_seq AS batchSeq,"
                        + " batch_qty AS batchQty, status, target_panel_code AS targetPanel, target_form_no AS targetFormNo"
                        + " FROM yj_doc_batch WHERE batch_no=? ORDER BY id DESC", batchNo);
        return rows.isEmpty() ? null : rows.get(0);
    }

    // ==================== 占用自洽(2026-11-24) ====================

    /** 送料暂收单行表(分批送料链的头一跳) */
    private static final String RECV_LINE_TABLE = "sl_recv_detail";
    /** 暂收单行的数量列(= 本次送料量的事实) */
    private static final String RECV_LINE_QTY_COL = "数量";

    /**
     * 把「采购订单 → 送料暂收单」的**占用**与单据实际数量对齐(2026-11-24 客户报障修复)。
     *
     * <p><b>病根</b>:占用({@code form_flow_link.linked_quantity})和批次台账({@code yj_doc_batch.batch_qty})
     * 只在**生单那一刻**按「本次送料量」写一次(见 {@link VoucherFlowService#linkBatch})。
     * 之后在草稿里把暂收单行的「数量」改掉(或多送改少送),**没有任何路径回写占用** ⇒
     * 该订单行的「已送」永远停在生单时的数,「剩余」被吃光。
     * 生产实例:订单 {@code YJ-20261103-06} 行6 二十寸纸箱,生单 4000 后单据被改成 200,
     * 结果对话框显示「数量 4000 / 已送 4000 / 剩余 0」,而暂收单 {@code SL-2026-11-0028}
     * 和入库单 {@code PI-2026-11-0034} 都只有 200 —— 客户看到的就是"生单 4000,这里只有 200"。</p>
     *
     * <p><b>口径</b>(每次保存暂收单后跑一遍,幂等):
     * <ol>
     *   <li>该单每条 ACTIVE 占用 → 行还在:占用 = 行「数量」;行已软删/不存在 ⇒ 占用置 RELEASED(释放额度);</li>
     *   <li>涉及的批次台账 {@code batch_qty} 重算 = 该批次所有 ACTIVE 占用对应行的数量合计
     *       (台账语义就是"这一批实际送了多少",改单后必须跟着走)。</li>
     * </ol>
     * 只碰 {@code target_panel_code='QC_RECV'} 的占用;**不动**「检验→入库/退回」那条链的占用语义
     * (那是合格/不合格数量,由检验单审核侧维护)。</p>
     *
     * @return 被修正的占用行数(0 = 本来就一致,不产生任何写入)
     */
    @Transactional
    public int syncReceiptLinks(String docNo, String user) {
        if (docNo == null || docNo.isBlank()) return 0;
        List<Map<String, Object>> links;
        try {
            links = jdbc.queryForList("SELECT id, target_line_key, linked_quantity, batch_id"
                    + " FROM form_flow_link WHERE target_panel_code='QC_RECV' AND target_form_no=?"
                    + " AND link_status='ACTIVE'", docNo);
        } catch (RuntimeException e) {
            log.warn("[分批送料自洽] {} 读占用失败(跳过):{}", docNo, e.getMessage());
            return 0;
        }
        if (links.isEmpty()) return 0;
        int fixed = 0;
        Set<Integer> batchIds = new LinkedHashSet<>();
        for (Map<String, Object> link : links) {
            Object batchIdObj = link.get("batch_id");
            if (batchIdObj instanceof Number n) batchIds.add(n.intValue());
            Long rowId = rowIdOfLineKey(str(link.get("target_line_key")));
            if (rowId == null) continue;
            Double qty = null;
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT [" + RECV_LINE_QTY_COL + "] AS qty, ISNULL(asp_cancel,'N') AS cx"
                                + " FROM " + RECV_LINE_TABLE + " WHERE id=?", rowId);
                if (!rows.isEmpty() && !"Y".equalsIgnoreCase(str(rows.get(0).get("cx")))) {
                    qty = num(rows.get(0).get("qty"));
                }
            } catch (RuntimeException e) {
                log.warn("[分批送料自洽] {} 行 {} 读数量失败(跳过):{}", docNo, rowId, e.getMessage());
                continue;
            }
            if (qty == null) {
                // 行已删除/作废:把占用还回去,否则这条订单行的额度被永久占死
                int n = jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                        + " WHERE id=? AND link_status='ACTIVE'", link.get("id"));
                if (n > 0) {
                    fixed++;
                    log.info("[分批送料自洽] {} 行 {} 已删除 → 释放占用", docNo, rowId);
                }
                continue;
            }
            double linked = num(link.get("linked_quantity"));
            if (Math.abs(linked - qty) <= 0.00005) continue;
            jdbc.update("UPDATE form_flow_link SET linked_quantity=? WHERE id=?", qty, link.get("id"));
            fixed++;
            log.info("[分批送料自洽] {} 行 {} 占用 {} → {}(按单据实际数量回写,操作人 {})",
                    docNo, rowId, linked, qty, user);
        }
        for (Integer batchId : batchIds) syncBatchQty(batchId, docNo);
        return fixed;
    }

    /** 批次台账 batch_qty = 该批次下所有 ACTIVE 占用对应的暂收行数量合计(改单后重算) */
    private void syncBatchQty(Integer batchId, String docNo) {
        if (batchId == null) return;
        try {
            List<Map<String, Object>> links = jdbc.queryForList(
                    "SELECT target_line_key FROM form_flow_link WHERE batch_id=? AND link_status='ACTIVE'"
                            + " AND target_panel_code='QC_RECV'", batchId);
            if (links.isEmpty()) return;
            double sum = 0d;
            for (Map<String, Object> link : links) {
                Long rowId = rowIdOfLineKey(str(link.get("target_line_key")));
                if (rowId == null) continue;
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT [" + RECV_LINE_QTY_COL + "] AS qty FROM " + RECV_LINE_TABLE
                                + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", rowId);
                if (!rows.isEmpty()) sum += num(rows.get(0).get("qty"));
            }
            Double cur = jdbc.queryForObject("SELECT ISNULL(CAST(batch_qty AS decimal(18,4)),0)"
                    + " FROM yj_doc_batch WHERE id=?", Double.class, batchId);
            if (cur != null && Math.abs(cur - sum) <= 0.00005) return;
            jdbc.update("UPDATE yj_doc_batch SET batch_qty=? WHERE id=?", sum, batchId);
            log.info("[分批送料自洽] {} 批次台账 {} batch_qty {} → {}(按该批次实际送料量重算)",
                    docNo, batchId, cur, sum);
        } catch (RuntimeException e) {
            log.warn("[分批送料自洽] {} 批次台账 {} 重算失败(跳过):{}", docNo, batchId, e.getMessage());
        }
    }

    /** 「单号#行id」→ 行 id;格式不符返回 null(不猜、不抛) */
    private static Long rowIdOfLineKey(String key) {
        if (key == null) return null;
        int i = key.lastIndexOf('#');
        if (i < 0 || i >= key.length() - 1) return null;
        try {
            return Long.valueOf(key.substring(i + 1).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static double num(Object v) {
        if (v == null) return 0d;
        if (v instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0d;
        }
    }

    /**
     * 查同一物料以前是否用过这个批次号(材料码打印单 / 送料暂收单)。
     * 只用于「同一批次号可以重复使用」的**提示**(不拦截):返回之前那张单的单据编号,没有返回空串。
     */
    public String priorBatchDoc(String itemCode, String batchNo) {
        String code = str(itemCode);
        String batch = str(batchNo);
        if (code.isEmpty() || batch.isEmpty()) return "";
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 docNo FROM ("
                            + " SELECT h.[单据编号] AS docNo FROM bd_pu_label h"
                            + " JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + "   AND l.[物料编码] = ? AND h.[批次号] = ?"
                            + " UNION ALL"
                            + " SELECT h.[单据编号] AS docNo FROM sl_recv h"
                            + " JOIN sl_recv_detail l ON l.[单据编号] = h.[单据编号]"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + "   AND l.[物料编码] = ? AND l.[批次号] = ?"
                            + ") t", code, batch, code, batch);
            return rows.isEmpty() ? "" : str(rows.get(0).get("docNo"));
        } catch (Exception e) {
            log.warn("[batch-reuse-tip] 查历史批次号失败 物料={} 批次号={} 原因={}", code, batch, e.getMessage());
            return "";
        }
    }

    // ==================== 行级数量统计 ====================
    /** 该来源单各来源行的**已送量**:form_flow_link.source_line_key → Σlinked_quantity(仅 ACTIVE) */
    public Map<String, Double> sentByLineKey(String srcPanel, String srcNo) {
        Map<String, Double> out = new LinkedHashMap<>();
        if ("PU_ORDER".equals(srcPanel)) {
            for (var link : PurchaseReceiptLinks.load(jdbc, List.of(srcNo), false)) {
                if (link.key() != null) out.merge(link.key(), link.qty(), Double::sum);
            }
            return out;
        }
        try {
            jdbc.query("SELECT source_line_key, SUM(COALESCE(linked_quantity,0)) FROM form_flow_link"
                            + " WHERE source_panel_code=? AND source_form_no=? AND link_status='ACTIVE'"
                            + " GROUP BY source_line_key",
                    rs -> { out.put(rs.getString(1), rs.getDouble(2)); }, srcPanel, srcNo);
        } catch (Exception ignore) { /* 表未建 */ }
        return out;
    }

    /**
     * 退货回冲的**有效量**:退货量最多只抵掉「本系统已经生单占用的量」。
     *
     * <p>【为什么必须夹这一道·2026-12-08】退货可以只冲掉一部分、也可以冲掉本系统没占用的部分:
     * 现场常见「金蝶里直接收货 + 直接退货」的单据,MES 根本没有对应占用 ⇒ 若把金蝶退货量原样加进
     * 「已退回」,剩余会被放大到**超过订单数量**(实测 {@code YJ-20261012-07} 行2:订单 1200、
     * 已生单 1200、金蝶退货 1909 ⇒ 剩余一度算出 1909),进而可送上限虚高、按它生单转ERP 必被金蝶拒。
     *
     * <p>夹紧后保持一条硬不变量:**剩余 ≤ 订单数量**。退货冲掉本系统没占用的部分不产生额外额度
     * (那部分本来就没占,不需要"退回")。
     *
     * @param used     本系统该行已生单量(form_flow_link 占用)
     * @param returned 原始退货回冲量(MES 暂收退回单 + 金蝶采购退货单)
     */
    public static double effectiveReturned(double used, double returned) {
        double u = Math.max(0d, used);
        double r = Math.max(0d, returned);
        return Math.min(r, u);
    }

    /**
     * 采购订单行号归一化:去掉小数尾零,让「3」「3.0000」算同一行。
     *
     * <p>【为什么要它·2026-12-08】**两侧物理列类型不同,实测取值形态不一致**:
     * {@code bl_pu_order.行号} 存的是 {@code "1.0000" / "2.0000"}（也有一批存 {@code "5"}），
     * 而 {@code qc_return_detail.采购订单行号} 存的是 {@code "1" / "3"}（无小数）。
     * 退货回冲是拿「行号」当 Map 键**精确匹配**的 ⇒ 只要订单行是 {@code "1.0000"} 那一类,
     * 与退回行的 {@code "1"} 永远对不上 ⇒ 回冲**静默失效为 0**。
     *
     * <p>⚠ 证据边界:本地账套里现存 MES 暂收退回单**全部未审核**,而回冲只认已审核
     * ({@code yj_doc_status.shr} 非空)⇒ 无法在现网数据上直接复现"曾经漏算"的金额;
     * 但两个列的取值形态差异是**实测**的(见
     * tools/archive/_pi-2026120006-erp-check-20261208/README.md),属结构性隐患,
     * 一旦有已审核退回单就会踩。归一化两侧同键,顺带修掉这类格式不一致。
     */
    public static String normLineNo(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return "";
        // 形如 12.0000 / 12.50 / -3.000 → 12 / 12.5 / -3(只吃纯数字,其它原样返回)
        if (!s.matches("[+-]?\\d+(\\.\\d+)?")) return s;
        try {
            java.math.BigDecimal d = new java.math.BigDecimal(s).stripTrailingZeros();
            return d.toPlainString();
        } catch (NumberFormatException e) {
            return s;
        }
    }

    /**
     * 退货回冲:采购订单行号 → 退货数量合计。**两个来源相加**:
     * <ol>
     *   <li><b>MES 暂收退回单</b>({@code QC_RETURN}):只认已审核且未作废的 ——
     *       草稿退回还没定论,不应提前把额度放回去;</li>
     *   <li><b>金蝶采购退货单</b>({@code erp_pur_ret_line},2026-12-08 新增):现场经常直接在金蝶里
     *       对已转ERP 的入库单做整张退货,那种退货**从不经过 MES**;不把它算进来,
     *       form_flow_link 的占用就永远退不掉,订单行会一直「已生单满、剩余 0」而无法重新生单
     *       (实例 PI-2026-12-0006 → CGTH-20261203-00129,取证见
     *       tools/archive/_pi-2026120006-erp-check-20261208/)。</li>
     * </ol>
     *
     * <p>兜底:退货行没写「采购订单行号」时按订单行号为空分组(不参与任何行,避免错回冲)。
     *
     * <p>⚠ 2026-11-13(合单/全链行级订单号):匹配口径从"退回单**表头** 采购订单号 = 订单号"
     * 改为"退回行**行级** 采购单号 = 订单号",表头只作兜底 ——
     * 合单之后一张退回单可能跨多张采购订单,表头是"订单1、订单2"的人读串,
     * 拿它等值匹配会**一条都匹配不上** ⇒ 退货回冲额度放不回去(可送上限虚低)。
     * 老单据没有行级采购单号(该列 2026-11-13 前恒空),故仍要退回表头判断。
     */
    public Map<String, Double> returnedByOrderLine(String srcNo) {
        return returnedByOrders(List.of(srcNo)).getOrDefault(srcNo, new LinkedHashMap<>());
    }

    /** 批量版与生单预览共用退货去重规则；调用方按 500 张分组。 */
    Map<String, Map<String, Double>> returnedByOrders(List<String> numbers) {
        Map<String, Map<String, Double>> out = new LinkedHashMap<>();
        if (numbers.isEmpty()) return out;
        String marks = String.join(",", java.util.Collections.nCopies(numbers.size(), "?"));
        String order = "COALESCE(NULLIF(LTRIM(RTRIM(d.采购单号)), N''), r.采购订单号)";
        try {
            jdbc.query("SELECT " + order + ", LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50)))) ln,"
                            + " SUM(COALESCE(TRY_CAST(d.退货数量 AS decimal(18,4)),0))"
                            + " FROM qc_return_detail d JOIN qc_return r ON r.单据编号 = d.单据编号"
                            + " WHERE " + order + " IN (" + marks + ")"
                            + "   AND ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'"
                            + "   AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN'"
                            + "               AND s.doc_no = r.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y')"
                            + " GROUP BY " + order + ", LTRIM(RTRIM(CAST(d.采购订单行号 AS nvarchar(50))))",
                    rs -> {
                        String k = normLineNo(rs.getString(2));
                        if (!k.isEmpty()) out.computeIfAbsent(rs.getString(1).trim(), ignored -> new LinkedHashMap<>())
                                .merge(k, rs.getDouble(3), Double::sum);
                    }, numbers.toArray());
        } catch (Exception e) {
            log.warn("[退货回冲] 读 MES 暂收退回单失败(按 0 处理): 订单={} 原因={}", numbers, e.getMessage());
        }
        // 金蝶采购退货单(erp_pur_ret_line):只算已解出采购订单行的;
        // 表不存在(未跑迁移)⇒ 跳过,不让"没跑迁移"变成"生不了单"。
        // 【2026-12-09 口径】金蝶单据状态**不再只认 C** —— 用户口径:「只要金蝶那边有退货单就返回已退回,
        //   不管审核没有,不要影响生单」。依据:金蝶对采购退货单是**保存即回冲订单执行量**(订单行 in_qty 归 0、
        //   un_out_qty 回原数量),审核才动库存(实测同单三行对照 CGRK-20261206-03980:没退货的两行 in_qty 超收、
        //   被退货那行 in_qty=0 而退货单是 Z,现存量却仍是 1204;取证 tools/archive/_po-send-close-20261209/)。
        //   只认 C 会让 MES 停在一个金蝶已不存在的事实上(已退回 0 / 剩余 0),据此生单要么送不出去、
        //   要么只剩超送额度。回冲只**放大剩余与可送上限**,不卡生单。
        try {
            // 去重(2026-12-08):MES 暂收退回单自己也能转ERP(QC_RETURN 在 ERP_PANELS 里),
            // 那种退货在金蝶侧会另生成一张 pur_ret,若两边都算 ⇒ 同一笔退货被回冲两次
            // ⇒ 可送上限虚高 ⇒ 超收。判据:金蝶退货单号已被某张 qc_return.ERP单号 认领过 ⇒ 归 MES 那条口径。
            jdbc.query("SELECT e.采购订单号, LTRIM(RTRIM(ISNULL(e.采购订单行号, N''))) ln,"
                            + " SUM(COALESCE(TRY_CAST(e.退货数量 AS decimal(18,4)),0))"
                            + " FROM erp_pur_ret_line e"
                            + " WHERE LTRIM(RTRIM(ISNULL(e.采购订单号, N''))) IN (" + marks + ")"
                            + "   AND LTRIM(RTRIM(ISNULL(e.金蝶单据状态, N'C'))) IN (N'C', N'Z')"
                            + "   AND ISNULL(e.asp_cancel,'N')<>'Y'"
                            + "   AND NOT EXISTS (SELECT 1 FROM qc_return q"
                            + "                    WHERE LTRIM(RTRIM(ISNULL(q.ERP单号, N''))) = LTRIM(RTRIM(e.退货单号)))"
                            + " GROUP BY e.采购订单号, LTRIM(RTRIM(ISNULL(e.采购订单行号, N'')))",
                    rs -> {
                        String k = normLineNo(rs.getString(2));
                        if (!k.isEmpty()) out.computeIfAbsent(rs.getString(1).trim(), ignored -> new LinkedHashMap<>())
                                .merge(k, rs.getDouble(3), Double::sum);
                    }, numbers.toArray());
        } catch (Exception e) {
            // 缺表是预期情况(未跑迁移),只记一条 warn 带上订单号,避免"静默失败"被当成功
            log.warn("[退货回冲] 读金蝶采购退货镜像失败(按 0 处理,确认已跑 migrate-erp-purchase-return-20261208.sql): 订单={} 原因={}",
                    numbers, e.getMessage());
        }
        return out;
    }

    /** 该批次号涉及的下游单据(form_flow_link,含已释放) —— 按批次反查用 */
    public List<Map<String, Object>> linksOfBatch(String batchNo) {
        List<Map<String, Object>> out = new ArrayList<>();
        try {
            out = jdbc.queryForList("SELECT DISTINCT source_panel_code AS sourcePanel, source_form_no AS sourceFormNo,"
                    + " target_panel_code AS targetPanel, target_form_no AS targetFormNo, link_status AS linkStatus"
                    + " FROM form_flow_link WHERE batch_no=?", batchNo);
        } catch (Exception ignore) { /* 表未建 */ }
        return out;
    }
}
