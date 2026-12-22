package com.yinjia.mes.service;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 「手机扫码 · 生产领料」配对台账服务(2026-10-30;2026-12-11 分批 + 混料多轮改造)。
 *
 * <p>用户口径(2026-10-30):「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』
 * (和生产计划平级)导航下。工序报工不变。生产领料重写。……先做一个『生成工单领料/退料单』,
 * 先扫工单号,然后根据这个工单的物料,去查询组织工艺清单的组织bom表。
 * 对应生成一条生产领料单和生产退料单的数据。」
 *
 * <h3>本类负责什么 / 不负责什么</h3>
 * 只负责 {@code wo_pick_doc} 这张**配对台账**的读写与状态机(未完成 → 已完成 / 已作废)。
 * <b>不写任何库存</b>:库存只由 {@link StockLedgerService} 在生产领料单 / 其他入库单**审核**时
 * 按 {@code kucun(物料,仓库,批号)} 写入。台账只记单号与进度,不碰数量与批次
 * (所以它不改变 `docs/development/上线前必验-库存批次追溯.md` §五 的任何验收口径)。
 *
 * <h3>2026-12-11 两类「多张」的区别(方案 v4.4 §3.3,必须分清)</h3>
 * <pre>
 *   组装领料:每批一张台账(批次号 1/2/3),索引 (工单号,工单行号,领料类型,批次号) WHERE 状态&lt;&gt;'已作废'
 *   混料领料:始终一张台账(需求是完整的),同一张单**反复领** —— 每次提交出一张材料出库单,
 *            轮次逐条落 {@code wo_pick_round}(见 {@link WoPickRoundService}),台账不封单
 * </pre>
 * 所以 {@link #listActive} 对一个工单行可能返回 2 张以上(组装第 1/2 批 + 混料),
 * 界面上**必须全都列出来** —— 用户 2026-12-11 报障「两张单没法被同时查看到,
 * 只能显示第一次生成的领料单种类」正是这里被 {@code TOP 1} 掐掉的。
 *
 * <h3>数量口径(方案 §2.4.1,唯一口径)</h3>
 * <ul>
 *   <li>本次录入 = {@code wo_pick_line.实领数量}(本轮现场填、还没提交);</li>
 *   <li>已提交待审核 = 已生成生产领料单、仓管还没审核({@code bl_material_out} 明细,单据为草稿);</li>
 *   <li>已审核过账 = 仓管已审核({@code yj_doc_status.shr} 非空);</li>
 *   <li><b>已领 = 已提交待审核 + 已审核过账</b>,未提交的实领**不计入**;
 *       汇总在 {@code MobilePickController.pickedQtyByCode} 里按领料类型分开算。</li>
 * </ul>
 */
@Service
public class WoPickDocService {

    /** 状态值(库里的中文值 = 业务状态,与旧面板口径一致;**不翻译**,见 ADR-0001) */
    public static final String STATE_OPEN = "未完成";
    public static final String STATE_DONE = "已完成";
    public static final String STATE_VOID = "已作废";

    /** 批量入口逐行捕获错误，每张混料申请的工单锁、取号、表头和明细各在同一个事务内。 */
    @org.springframework.transaction.annotation.Transactional
    public <T> T inMixOrderTransaction(java.util.function.Supplier<T> create) {
        return create.get();
    }

    // ── 完成方式(2026-12-11,方案 §2.4.2;数据键不翻译)──────────────────────────
    /** 组装批次 / 迁移前的老混料单:提交即完成 */
    public static final String FINISH_SUBMIT = "提交";
    /** 混料领满自动完成，出库单删除时可自动重开。 */
    public static final String FINISH_FULL = "领满";
    /** 混料手工结单 —— 现场明确"就领这些、不再领了",**不自动重开** */
    public static final String FINISH_CLOSE = "结单";

    // ── 领料类型(2026-11-18,数据键不翻译)──────────────────────────────────────
    /**
     * 组装领料:按**工单产品**的组装物料清单展开用料(原来唯一的领料单)。
     *
     * <p>用户口径(2026-11-18):「现在的生成工单领料需要生成两张领料单(一种就是现在的
     * 叫做组装领料,一种是混料领料(根据半成品的物料清单现在是空的))」。
     */
    public static final String KIND_ASSEMBLY = "组装";
    /**
     * 混料领料:按**半成品**(编码含 {@code **TB} 的那一行)自己的物料清单展开用料。
     *
     * <p>⚠ 用户口径:「有明细才生成」—— 半成品清单为空时**不产生空单**,
     * 所以同一工单行**不一定**有这张单。
     */
    public static final String KIND_MIX = "混料";

    private final JdbcTemplate jdbc;

    public WoPickDocService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 台账一行(领域对象;给调用方用,避免到处 Map 取值)。
     *
     * <p>{@code pickKind} = 领料类型({@link #KIND_ASSEMBLY} / {@link #KIND_MIX}):
     * 同一工单行可以有**两张以上**有效单,靠它 + {@code batchNo} 区分。
     *
     * <p>{@code deptCode / deptName} = 领料部门(2026-11-30 新增):生成时默认取**创建人账号
     * 所属部门**({@code yj_user.dept_id → bs_dept}),手机端单据页可改;
     * 《生产领料单》纸面抬头「领料部门」与提交生成的生产领料单头都用这一份。
     *
     * <p>2026-12-11 新增(分批 / 快照 / 回退;方案 §3.5、§2.4.2):
     * <ul>
     *   <li>{@code batchNo} —— 组装"第 N 批";混料恒 1;</li>
     *   <li>{@code prodQty} —— **本批生产数量**。可为 <b>null</b>:迁移前的旧组装台账没有这一列,
     *       而且无法可靠反推(老单只存了需求数量,当时用哪个 pl_sl 算的没留痕)。
     *       运行时按 {@code COALESCE(生产数量, pl_sl)} 计 = "整单占满",见
     *       {@link #sumBatchProdQty};</li>
     *   <li>{@code bomNo / bomVer} —— 本批依据的 BOM 快照(可追溯"这批按哪版领的");</li>
     *   <li>{@code finishMode} —— 提交 / 领满 / 结单(回退时区分自动完成与手工结单)。</li>
     * </ul>
     */
    public record PickDoc(long id, String woNo, int woLine, String productCode, String productName,
                          String outNo, String backNo, String pickKind, String state,
                          int itemCount, int doneCount,
                          int printCount, String creator, Timestamp createAt, String submitter, Timestamp submitAt,
                          String deptCode, String deptName,
                          int batchNo, Double prodQty, String bomNo, String bomVer, String finishMode) { }

    /** 台账表在不在(测试库可能还没跑迁移;不在时调用方要给出可读提示而不是 500) */
    public boolean tableReady() {
        Integer n = jdbc.queryForObject(
                "SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_doc','U') IS NULL THEN 0 ELSE 1 END", Integer.class);
        return n != null && n == 1;
    }

    /**
     * 查该工单行**当前有效**的那一对单据。
     *
     * <p>⚠ 2026-11-18 起一个工单行最多有**两张**单(组装 / 混料),2026-12-11 起组装还能有多批
     * ⇒ 本方法只返回**组装**那张(旧调用方的语义保持不变);要取全部用 {@link #listActive}。
     */
    public PickDoc findActive(String woNo, int woLine) {
        return findActive(woNo, woLine, KIND_ASSEMBLY);
    }

    /**
     * 查该工单行 + 该领料类型下**当前有效**的单据(多批时取"未完成优先、批号最大"的那张)。
     *
     * @param kind {@link #KIND_ASSEMBLY} / {@link #KIND_MIX}
     * @return 没有则 null
     */
    public PickDoc findActive(String woNo, int woLine, String kind) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return null;
        List<PickDoc> rows = jdbc.query(
                SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'"
                        + KIND_ASSEMBLY + "') = ? AND 状态 <> ?"
                        + " ORDER BY CASE WHEN 状态 = N'" + STATE_OPEN + "' THEN 0 ELSE 1 END, 批次号 DESC, id DESC",
                ROW_MAPPER,
                woNo.trim(), woLine, kind == null || kind.isBlank() ? KIND_ASSEMBLY : kind.trim(), STATE_VOID);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** 同类型下**未完成**的那一批(组装"还有一批在途"判据;混料同理) */
    public PickDoc findOpen(String woNo, int woLine, String kind) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return null;
        List<PickDoc> rows = jdbc.query(
                SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'"
                        + KIND_ASSEMBLY + "') = ? AND 状态 = ?"
                        + " ORDER BY 批次号 DESC, id DESC",
                ROW_MAPPER,
                woNo.trim(), woLine, kind == null || kind.isBlank() ? KIND_ASSEMBLY : kind.trim(), STATE_OPEN);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** 按主键取(单据详情页用) */
    public PickDoc byId(long id) {
        if (!tableReady()) return null;
        List<PickDoc> rows = jdbc.query(SQL_SELECT + " WHERE id = ?", ROW_MAPPER, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 该工单行下**所有**有效单(组装各批 + 混料),按 类型(组装在前)→ 批次 → 创建先后。
     *
     * <p>生产领料列表/扫码定位要一次看到全部单 —— 用户口径(2026-11-18):
     * 「一个工单行会同时出现两张单时都能列出、都能点进去」;
     * 2026-12-11 追加「分批之后同一类型会有第 2、3 批,弹窗选不到具体那张」⇒ 带批次一起列。
     */
    public List<PickDoc> listActive(String woNo, int woLine) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return List.of();
        String sql = SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND 状态 <> ?"
                + " ORDER BY CASE ISNULL(领料类型,N'" + KIND_ASSEMBLY + "')"
                + "   WHEN N'" + KIND_ASSEMBLY + "' THEN 0 ELSE 1 END, 批次号, id";
        return jdbc.query(sql, ROW_MAPPER, woNo.trim(), woLine, STATE_VOID);
    }

    /** 台账行的统一取数(所有按主键/条件查的地方共用,免得加一列要改三处) */
    private static final String SQL_SELECT =
            "SELECT id, 工单号, 工单行号, 产品编号, 产品名称, 领料单号, 退料单号,"
                    + " ISNULL(领料类型,N'" + KIND_ASSEMBLY + "') AS 领料类型, 状态,"
                    + " 物料项数, 已领项数, 打印次数, 创建人, 创建时间, 提交人, 提交时间,"
                    + " ISNULL(领料部门编码,N'') AS 领料部门编码, ISNULL(领料部门名称,N'') AS 领料部门名称,"
                    + " ISNULL(批次号,1) AS 批次号, 生产数量, ISNULL(BOM单据编号,N'') AS BOM单据编号,"
                    + " ISNULL(BOM版本号,N'') AS BOM版本号, ISNULL(完成方式,N'') AS 完成方式"
                    + " FROM dbo.wo_pick_doc";

    private static final org.springframework.jdbc.core.RowMapper<PickDoc> ROW_MAPPER =
            (rs, i) -> new PickDoc(rs.getLong("id"), rs.getString("工单号"), rs.getInt("工单行号"),
                    rs.getString("产品编号"), rs.getString("产品名称"),
                    rs.getString("领料单号"), rs.getString("退料单号"), rs.getString("领料类型"),
                    rs.getString("状态"),
                    rs.getInt("物料项数"), rs.getInt("已领项数"), rs.getInt("打印次数"),
                    rs.getString("创建人"), rs.getTimestamp("创建时间"),
                    rs.getString("提交人"), rs.getTimestamp("提交时间"),
                    rs.getString("领料部门编码"), rs.getString("领料部门名称"),
                    rs.getInt("批次号"), decimalOrNull(rs, "生产数量"),
                    rs.getString("BOM单据编号"), rs.getString("BOM版本号"), rs.getString("完成方式"));

    /** DECIMAL 列 → Double(空值保留 null;方案 §3.5:历史批次的 生产数量 必须能区分"没记"与"记了 0") */
    private static Double decimalOrNull(java.sql.ResultSet rs, String col) throws java.sql.SQLException {
        java.math.BigDecimal v = rs.getBigDecimal(col);
        return v == null ? null : v.doubleValue();
    }

    /**
     * 新建一对单据的台账行(生单成功后调用)。
     *
     * <p>⚠ 并发:同一工单行 + 同类型 + 同批次在两台手机同时扫时,唯一约束会让后到的那条抛
     * {@link DuplicateKeyException}。调用方必须捕获它并给出「该工单行已经开过这一批了」——
     * **不要**吞掉当成成功,否则会出现"库里一对单、台账一对单、界面却说生成了两对"。
     *
     * @param itemCount 按 BOM 表展开的物料项数(只数需要真领料的行,半成品不算)
     * @param pickKind  领料类型({@link #KIND_ASSEMBLY} / {@link #KIND_MIX})
     */
    public long insert(String woNo, int woLine, String productCode, String productName,
                       String outNo, String backNo, int itemCount, String user) {
        return insert(woNo, woLine, productCode, productName, outNo, backNo, itemCount, user, KIND_ASSEMBLY);
    }

    /**
     * 新建台账行(带领料类型;2026-11-18「一张工单行两张领料单」)—— 默认批次 1、无生产数量快照。
     *
     * <p>⚠ 并发与唯一约束:索引是 (工单号, 工单行号, 领料类型, 批次号) WHERE 状态&lt;&gt;'已作废',
     * **同类型同批次**再开一次才会撞;组装各批与混料各占一行,互不影响。
     */
    public long insert(String woNo, int woLine, String productCode, String productName,
                       String outNo, String backNo, int itemCount, String user, String pickKind) {
        return insert(woNo, woLine, productCode, productName, outNo, backNo, itemCount, user, pickKind, 1, null, "", "");
    }

    /**
     * 新建台账行(**带批次号 + 生产数量 + BOM 快照**;2026-12-11 分批生单用)。
     *
     * @param batchNo 批次号(组装"第 N 批";混料传 1)
     * @param prodQty 本批生产数量(null = 不记快照;混料不需要)
     * @param bomNo   BOM 单据编号快照(临时工单用料为空)
     * @param bomVer  BOM 版本号快照
     */
    public long insert(String woNo, int woLine, String productCode, String productName,
                       String outNo, String backNo, int itemCount, String user, String pickKind,
                       int batchNo, Double prodQty, String bomNo, String bomVer) {
        KeyHolder kh = new GeneratedKeyHolder();
        LocalDateTime now = LocalDateTime.now();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO dbo.wo_pick_doc"
                            + " (工单号, 工单行号, 产品编号, 产品名称, 领料单号, 退料单号, 状态,"
                            + "  物料项数, 已领项数, 打印次数, 创建人, 创建时间, 领料类型,"
                            + "  批次号, 生产数量, BOM单据编号, BOM版本号,"
                            + "  asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,?,?,?,?,?,'N')",
                    Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, woNo.trim());
            ps.setInt(2, woLine);
            ps.setString(3, blankToNull(productCode));
            ps.setString(4, blankToNull(productName));
            ps.setString(5, blankToNull(outNo));
            ps.setString(6, blankToNull(backNo));
            ps.setString(7, STATE_OPEN);
            ps.setInt(8, Math.max(0, itemCount));
            ps.setString(9, user);
            ps.setTimestamp(10, Timestamp.valueOf(now));
            ps.setString(11, pickKind == null || pickKind.isBlank() ? KIND_ASSEMBLY : pickKind.trim());
            ps.setInt(12, Math.max(1, batchNo));
            if (prodQty == null) ps.setNull(13, java.sql.Types.DECIMAL); else ps.setDouble(13, prodQty);
            ps.setString(14, blankToNull(bomNo));
            ps.setString(15, blankToNull(bomVer));
            ps.setString(16, user);
            ps.setTimestamp(17, Timestamp.valueOf(now));
            ps.setString(18, user);
            ps.setTimestamp(19, Timestamp.valueOf(now));
            return ps;
        }, kh);
        Number k = kh.getKey();
        if (k == null) throw new IllegalStateException("台账写入成功但取不到主键(wo_pick_doc)");
        return k.longValue();
    }

    /**
     * 该工单行 + 该领料类型下**下一个批次号** = 现有最大 + 1(2026-12-11 分批)。
     *
     * <p>⚠ 并发(方案 §13.1):调用方必须把本方法与 {@link #insert} 放在**同一个事务**里,
     * 且对工单行加锁({@code WITH (UPDLOCK, ROWLOCK)});撞唯一键就回退重取。
     * 这里只给"当前值",不做加锁。
     */
    public int nextBatchNo(String woNo, int woLine, String kind) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return 1;
        Integer n = jdbc.queryForObject(
                "SELECT ISNULL(MAX(批次号),0) + 1 FROM dbo.wo_pick_doc"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'" + KIND_ASSEMBLY + "') = ?",
                Integer.class, woNo.trim(), woLine, kind == null || kind.isBlank() ? KIND_ASSEMBLY : kind.trim());
        return n == null || n < 1 ? 1 : n;
    }

    /**
     * 该工单行**已排定的生产数量合计**(方案 §3.5 的 Σ)。
     *
     * <pre>
     *   Σ = Σ(该工单行 状态 &lt;&gt; '已作废' 的 wo_pick_doc.生产数量,空的按 Q 计)
     * </pre>
     *
     * <p>口径三条(逐条对应方案 §3.5 的表):
     * <ol>
     *   <li>未完成 / 已完成 的批次**都计入**(生产量已排定,不能再排给下一批);</li>
     *   <li>**已作废**的不计入 —— 没生产,剩余量要放回去,重新生单时自动回补;</li>
     *   <li>只统计 **组装**:混料台账不记生产数量(它的一张单吃整单需求),把它算进来会把
     *       组装的默认本批生产数量吃成 0。</li>
     * </ol>
     *
     * <p>历史批次没有生产数量(迁移前的老组装台账,见 {@link PickDoc#prodQty})⇒ 按
     * {@code fallbackQty}(= pl_sl)计,即"整单占满":默认本批 = 0,不会重复给整单量。
     *
     * @param fallbackQty 工单行排产数量 pl_sl
     */
    public double sumBatchProdQty(String woNo, int woLine, double fallbackQty) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return 0;
        Double n = jdbc.queryForObject(
                "SELECT ISNULL(SUM(COALESCE(生产数量, ?)),0) FROM dbo.wo_pick_doc"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'" + KIND_ASSEMBLY + "') = ?"
                        + "   AND 状态 <> ?",
                Double.class, fallbackQty, woNo.trim(), woLine,
                kindOf(KIND_ASSEMBLY), STATE_VOID);
        return n == null ? 0 : n;
    }

    /** 该工单行是否已有**未作废的组装批次**(用于"BOM 已变更"提示与重复扫判定) */
    public PickDoc firstAssemblyBatch(String woNo, int woLine) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return null;
        List<PickDoc> rows = jdbc.query(
                SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'"
                        + KIND_ASSEMBLY + "') = ? AND 状态 <> ? ORDER BY 批次号, id",
                ROW_MAPPER, woNo.trim(), woLine, KIND_ASSEMBLY, STATE_VOID);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 刷新领料进度(每次扫码核销 / 打开单据时调用)。
     *
     * @param done  已领到数量的物料项数
     * @param total 按 BOM 展开的物料项数
     */
    public void updateProgress(long id, int done, int total, String user) {
        jdbc.update("UPDATE dbo.wo_pick_doc SET 已领项数 = ?, 物料项数 = ?,"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                Math.max(0, done), Math.max(0, total), user, id);
    }

    /**
     * 记「领料部门」(2026-11-30)。
     *
     * <p>用户口径:「领料部门默认是账号的所在部门,可以修改。」部门的落点选在**台账**上:
     * 生成那一刻就会自动打印《生产领料单》,而真正的领料单本体要到提交才建,
     * 这中间现场如果要改部门,只能改台账 —— 纸面(补打印)与提交后的单头都跟着它。
     *
     * @param code 部门编码({@code bs_dept.部门编码});空串 = 清空
     * @param name 部门名称;空串时调用方可先查好再传
     * @return 是否真的更新了(已作废的台账不改)
     */
    public boolean setDept(long id, String code, String name, String user) {
        if (id <= 0 || !tableReady()) return false;
        return jdbc.update("UPDATE dbo.wo_pick_doc SET 领料部门编码 = ?, 领料部门名称 = ?,"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME()"
                        + " WHERE id = ? AND 状态 <> ?",
                blankToNull(code), blankToNull(name), user, id, STATE_VOID) > 0;
    }

    /** 按领料单号取台账(手机端「改领料部门」只拿到单号;已作废的不返回) */
    public PickDoc findByOutNo(String outNo) {
        String no = outNo == null ? "" : outNo.trim();
        if (no.isEmpty() || !tableReady()) return null;
        List<PickDoc> rows = jdbc.query(SQL_SELECT + " WHERE 领料单号 = ? AND 状态 <> ? ORDER BY id DESC",
                ROW_MAPPER, no, STATE_VOID);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 写回台账的**领料单号**(2026-12-11)。
     *
     * <p>两种情形会用到:
     * <ol>
     *   <li>上一张出库单作废 ⇒ 预留号被释放(清空),重新提交时另取新号 ⇒ 把新号写回台账;</li>
     *   <li>混料每一轮的首轮/后续轮号变化时,台账始终显示**首轮**的号(其余在 wo_pick_round)。</li>
     * </ol>
     *
     * @param outNo 新单号(空串 = 清空)
     */
    public boolean setOutNo(long id, String outNo, String user) {
        if (id <= 0 || !tableReady()) return false;
        return jdbc.update("UPDATE dbo.wo_pick_doc SET 领料单号 = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                        + " WHERE id = ? AND 状态 <> ?",
                blankToNull(outNo), user, id, STATE_VOID) > 0;
    }

    /**
     * 提交成功 → 已完成(记提交人/时间 + **完成方式**)。调用方负责在此之前真正建单。
     *
     * @param finishMode {@link #FINISH_SUBMIT} / {@link #FINISH_FULL} / {@link #FINISH_CLOSE}
     */
    public void markDone(long id, String finishMode, String user) {
        jdbc.update("UPDATE dbo.wo_pick_doc SET 状态 = ?, 提交人 = ?, 提交时间 = SYSDATETIME(),"
                        + " 完成方式 = ?, asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                STATE_DONE, user, finishMode == null || finishMode.isBlank() ? FINISH_SUBMIT : finishMode,
                user, id);
    }

    /** 兼容旧调用(不关心完成方式时按「提交」记) */
    public void markDone(long id, String user) {
        markDone(id, FINISH_SUBMIT, user);
    }

    /**
     * 出库单删除（作废）后重开台账。弃审仅退回草稿，保留台账状态和本轮额度。
     *
     * <p>只有**自动完成**的才自动重开:
     * <ul>
     *   <li>{@code 领满} ⇒ 置回未完成(领不满是因为那一轮的账被作废了);</li>
     *   <li>{@code 结单} ⇒ **不重开** —— 手工结单是现场明确"就领这些",要重开得走「撤销结单」;</li>
     *   <li>{@code 提交}(组装批次 / 迁移前的老混料单)⇒ 置回未完成(该批可重新提交)。</li>
     * </ul>
     *
     * @return 是否真的重开了
     */
    public boolean reopen(long id, String user) {
        if (id <= 0 || !tableReady()) return false;
        int n = jdbc.update("UPDATE dbo.wo_pick_doc SET 状态 = ?, 完成方式 = NULL,"
                        + " 提交人 = NULL, 提交时间 = NULL,"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME()"
                        + " WHERE id = ? AND 状态 = ? AND ISNULL(完成方式, N'') <> ?",
                STATE_OPEN, user, id, STATE_DONE, FINISH_CLOSE);
        if (n > 0) return true;
        // 完成方式为空的老数据(迁移前就已完成、且回填没覆盖到的)也允许按「提交」重开
        return jdbc.update("UPDATE dbo.wo_pick_doc SET 状态 = ?, 完成方式 = NULL,"
                        + " 提交人 = NULL, 提交时间 = NULL,"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME()"
                        + " WHERE id = ? AND 状态 = ? AND ISNULL(完成方式, N'') = N''",
                STATE_OPEN, user, id, STATE_DONE) > 0;
    }

    /**
     * 把台账各行的「本次(实领数量)」清零 —— **作废/删除回退时必做**(2026-12-11)。
     *
     * <p>🔴 用户报障:「电脑删除这张领料单后,手机端仍显示这项已经领了 50,刷新后可以再次提交,
     * 那个数量也没被刷掉」。根因是 {@link #reopen} 只把台账状态改回「未完成」,
     * 行上的 {@code 实领数量}(= 单据页的「本次」)仍是作废前填的那个数 ⇒
     * <ul>
     *   <li>手机端照样显示「已领 50」,而那张出库单已经不存在了(账实不符);</li>
     *   <li>「提交转生产领料单」按钮直接可点,不用重新扫码就能把同一批量再发一次。</li>
     * </ul>
     *
     * <p>出库单被作废/删除 = 这批料**根本没发出去** ⇒ 台账重开后必须重新扫码填数量。
     * 混料多轮不受影响:它的「本次」在提交时就已清零,累计量在 {@code 已提交数量} 上(不在这里)。
     */
    public void clearPickedQty(long id, String user) {
        if (id <= 0 || !tableReady()) return;
        jdbc.update("UPDATE dbo.wo_pick_line SET 实领数量 = 0, 批号=N'',实领物料编号=NULL,实领物料名称=NULL,"
                + " 替代规则ID=NULL,asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE 单头id = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, id);
        jdbc.update("UPDATE dbo.wo_pick_batch SET asp_cancel='Y',asp_user2=?,asp_time2=SYSDATETIME()"
                + " WHERE 单头id=? AND ISNULL(asp_cancel,'N')<>'Y'", user,id);
    }

    /** 作废(空单整单作废:退料没做、领料也放弃时)。作废后该工单行可重新生单(索引已带作废过滤)。 */
    public void markVoid(long id, String user) {
        jdbc.update("UPDATE dbo.wo_pick_doc SET 状态 = ?, asp_user2 = ?, asp_time2 = SYSDATETIME(),"
                        + " asp_cancel = 'Y' WHERE id = ?",
                STATE_VOID, user, id);
    }

    /**
     * 追加退料单号(2026-10-30 第三轮:退料改为在**已完成**的领料单上按需做,可分多次)。
     *
     * <p>一张领料单可能退好几次 ⇒ 退料单号**累加**(逗号分隔),让人从这张领料单一眼看到
     * "退过料了、退的是哪几张单"。真正的数量明细在 {@code wo_pick_return} 里,
     * 这里只是给人看的索引;重复提交同一单号不重复追加。
     *
     * <p>列宽注意:{@code 退料单号} 是 nvarchar(60);累加后可能超长,
     * 超了就只保留**最近几张**(更早的去退料台账查)。不抛错 —— 索引信息不值得阻断退料。
     */
    public void appendReturnNo(long id, String backNo, String user) {
        if (backNo == null || backNo.isBlank()) return;
        PickDoc d = byId(id);
        if (d == null) return;
        String cur = d.backNo() == null ? "" : d.backNo().trim();
        java.util.List<String> parts = new java.util.ArrayList<>();
        for (String p : cur.split("[,，]")) {
            String s = p.trim();
            if (!s.isEmpty()) parts.add(s);
        }
        if (parts.contains(backNo.trim())) return;
        parts.add(backNo.trim());
        // 超长裁剪:只留最近的几张(单号 60 以内)
        while (String.join(",", parts).length() > 58 && parts.size() > 1) parts.remove(0);
        jdbc.update("UPDATE dbo.wo_pick_doc SET 退料单号 = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE id = ?", String.join(",", parts), user, id);
    }

    /** 打印留痕:生单时自动打一次、单据里重打,每次 +1(用户口径「生成生产领料单的时候自动打印一次」) */
    public void bumpPrint(long id, String user) {
        jdbc.update("UPDATE dbo.wo_pick_doc SET 打印次数 = ISNULL(打印次数,0) + 1,"
                        + " 打印时间 = SYSDATETIME(), asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                user, id);
    }

    /**
     * 列表查询:未完成 / 已完成分组(用户口径「将已完成的单据,在生产领料的界面放到下面的已完成区,
     * 并且已完成和未完成都可以展开和收缩」)。
     *
     * <p>两组**分别来一条 SQL**,而不是一次全捞回来在前端分:一个车间跑久了未完成组会很长,
     * 已完成的更多 —— 一次捞回来前端分组等于把整表搬到手机上。
     *
     * <p>2026-12-11(方案 §4.1)卡片要能分清"同类型一行变多行(组装)、一单跑多轮(混料)":
     * 补 {@code 批次号} 与 {@code 已提交次数},并让 keyword **兼容任意一轮的领料单号**
     * (以前只查 {@code wo_pick_doc.领料单号},而它只存首轮 —— 第 2 轮的单号搜不到)。
     *
     * @param state     未完成 / 已完成(空 = 两组都算,仅内部使用)
     * @param keyword   工单号 / 领料单号(含轮次) / 退料单号 / 产品名称 的模糊匹配(空=不过滤)
     * @param pageSize  每组最多取多少行
     * @param kind      领料类型筛选(空 = 全部;方案 §4.1 "另建议加一个类型筛选")
     */
    public List<Map<String, Object>> list(String state, String keyword, int pageSize) {
        return list(state, keyword, pageSize, "");
    }

    public List<Map<String, Object>> list(String state, String keyword, int pageSize, String kind) {
        if (!tableReady()) return List.of();
        boolean hasRound = jdbc.queryForObject(
                "SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_round','U') IS NULL THEN 0 ELSE 1 END", Integer.class) == 1;
        // 🔴 2026-11-04 用户口径:「生产领料也要更新」——
        //   列表卡片原来只有 产品名称,规格型号与计量单位要回物料档案 bs_inv 取。
        //   用 LEFT JOIN:台账里存的是开单当时的编号快照,物料档案被删/改名也不该让单据消失。
        StringBuilder sql = new StringBuilder(
                "SELECT TOP (?) d.id, d.工单号, d.工单行号, d.产品编号, d.产品名称, d.领料单号, d.退料单号, d.状态,"
                        + " ISNULL(d.领料类型,N'" + KIND_ASSEMBLY + "') AS 领料类型,"
                        + " ISNULL(d.批次号,1) AS 批次号, d.生产数量,"
                        + " d.物料项数, d.已领项数, d.打印次数, d.创建人,"
                        + " CONVERT(varchar(19), d.创建时间, 120) AS 创建时间,"
                        + " d.提交人, CONVERT(varchar(19), d.提交时间, 120) AS 提交时间,"
                        + " ISNULL(d.完成方式,N'') AS 完成方式,"
                        // 已提交次数 = 该台账的**有效轮次**数(混料"已提交 N 次");没有轮次表时恒 0
                        + (hasRound
                            ? " (SELECT COUNT(*) FROM dbo.wo_pick_round r WHERE r.台账id = d.id"
                              + " AND ISNULL(r.asp_cancel,'N') <> 'Y') AS 已提交次数,"
                            : " 0 AS 已提交次数,")
                        + " ISNULL(i.规格型号,N'') AS 产品规格, ISNULL(i.计量单位,N'') AS 产品单位"
                        + " FROM dbo.wo_pick_doc d"
                        + " LEFT JOIN dbo.bs_inv i ON i.存货编码 = d.产品编号"
                        + " WHERE d.状态 = ?");
        List<Object> args = new ArrayList<>();
        args.add(Math.max(1, Math.min(pageSize, 500)));
        args.add(state);
        String kw = keyword == null ? "" : keyword.trim();
        String k = kind == null ? "" : kind.trim();
        if (!k.isEmpty()) {
            sql.append(" AND ISNULL(d.领料类型,N'").append(KIND_ASSEMBLY).append("') = ?");
            args.add(k);
        }
        if (!kw.isEmpty()) {
            String like = "%" + kw + "%";
            if (hasRound) {
                // 任意一轮的单号都要能搜到(方案 §4.1 第 3 条)
                sql.append(" AND (d.工单号 LIKE ? OR d.领料单号 LIKE ? OR d.退料单号 LIKE ?"
                        + "      OR ISNULL(d.产品名称,'') LIKE ? OR ISNULL(d.产品编号,'') LIKE ?"
                        + "      OR EXISTS (SELECT 1 FROM dbo.wo_pick_round r2 WHERE r2.台账id = d.id"
                        + "                  AND r2.领料单号 LIKE ?))");
                for (int i = 0; i < 6; i++) args.add(like);
            } else {
                sql.append(" AND (d.工单号 LIKE ? OR d.领料单号 LIKE ? OR d.退料单号 LIKE ?"
                        + "      OR ISNULL(d.产品名称,'') LIKE ? OR ISNULL(d.产品编号,'') LIKE ?)");
                for (int i = 0; i < 5; i++) args.add(like);
            }
        }
        // 🔴 2026-11-01 用户口径:「不管是生成的领料单还是已经完成的领料单,
        //   ……都要按生成单据的最新时间排序」⇒ 一律**最新的在上**。
        //
        // 改造前未完成是 `创建时间 ASC`(最早开单的先处理),结果刚生成的单排在最下面,
        // 现场要翻到底才找得到自己刚扫出来的那张 —— 用户报障的正是这个。
        //
        // 已完成取 `ISNULL(提交时间, 创建时间)`:已完成单的"最新"是它完成的时刻,
        // 用提交时间才能让刚提交的单浮上来;没有提交时间的(异常数据)退回创建时间。
        sql.append(STATE_DONE.equals(state)
                ? " ORDER BY ISNULL(d.提交时间, d.创建时间) DESC, d.id DESC"
                : " ORDER BY d.创建时间 DESC, d.id DESC");

        List<Map<String, Object>> raw = jdbc.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> out = new ArrayList<>(raw.size());
        for (Map<String, Object> r : raw) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("工单号", r.get("工单号"));
            m.put("工单行号", r.get("工单行号"));
            m.put("产品编号", r.get("产品编号"));
            m.put("产品名称", r.get("产品名称"));
            m.put("领料单号", r.get("领料单号"));
            m.put("退料单号", r.get("退料单号"));
            m.put("领料类型", r.get("领料类型"));
            // 2026-12-11:分批/多轮的可见性(方案 §4.1 第 1、2 条)
            m.put("批次号", r.get("批次号"));
            m.put("生产数量", r.get("生产数量"));
            m.put("已提交次数", r.get("已提交次数"));
            m.put("完成方式", r.get("完成方式"));
            m.put("状态", r.get("状态"));
            m.put("物料项数", r.get("物料项数"));
            m.put("已领项数", r.get("已领项数"));
            m.put("打印次数", r.get("打印次数"));
            m.put("创建人", r.get("创建人"));
            m.put("创建时间", r.get("创建时间"));
            m.put("提交人", r.get("提交人"));
            m.put("提交时间", r.get("提交时间"));
            // 规格型号 / 计量单位(2026-11-04,来自 bs_inv):列表卡片直接显示,与开单工作台同一口径
            m.put("产品规格", r.get("产品规格"));
            m.put("产品单位", r.get("产品单位"));
            out.add(m);
        }
        return out;
    }

    /** 两组各取多少行(给前端显示"还有更多"用) */
    public int countByState(String state) {
        if (!tableReady()) return 0;
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 状态 = ?",
                Integer.class, state);
        return n == null ? 0 : n;
    }

    private static String kindOf(String kind) {
        return kind == null || kind.isBlank() ? KIND_ASSEMBLY : kind.trim();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    /** 给控制器判断"是不是唯一约束撞了"用(Spring 把两种异常拆开抛) */
    public static boolean isDuplicate(RuntimeException e) {
        return e instanceof DuplicateKeyException;
    }
}
