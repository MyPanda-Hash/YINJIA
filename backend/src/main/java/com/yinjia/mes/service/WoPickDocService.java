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
 * 「手机扫码 · 生产领料」配对台账服务(2026-10-30)。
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
 * <h3>为什么这张表必须有(而不是靠单号反查)</h3>
 * <ol>
 *   <li>领料单({@code bd_material_out})与退料单({@code bd_other_in})是两张**不同面板**的单据,
 *       库里没有任何互相指向的列 ⇒ 不记台账就分不清哪张单配哪张;</li>
 *   <li>2026-10-18 起容许多张领料单挂同一工单行 ⇒ 按「加工单号 + 工单行号」反查一次会捞出一堆;</li>
 *   <li>用户要求列表页分「未完成 / 已完成」两组 ⇒ 需要地方记录"这一对领满了没有"。</li>
 * </ol>
 *
 * <h3>唯一约束 = 防连扫两下</h3>
 * {@code UX_wo_pick_doc_wo(工单号,工单行号,领料类型) WHERE 状态 <> '已作废'} ——
 * 同一工单行的**同一种领料**(组装 / 混料)只能有一张有效单;
 * 但组装与混料是两张**不同的**单,各占一行(2026-11-18 起,索引已加「领料类型」)。
 * 作废后允许重新生单(现场"开错了,作废重开"是常规操作),所以过滤条件里排除已作废。
 */
@Service
public class WoPickDocService {

    /** 状态值(库里的中文值 = 业务状态,与旧面板口径一致;**不翻译**,见 ADR-0001) */
    public static final String STATE_OPEN = "未完成";
    public static final String STATE_DONE = "已完成";
    public static final String STATE_VOID = "已作废";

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
     * 同一工单行可以有**两张**有效单,靠它区分(唯一索引也是 工单号+工单行号+领料类型)。
     *
     * <p>{@code deptCode / deptName} = 领料部门(2026-11-30 新增):生成时默认取**创建人账号
     * 所属部门**({@code yj_user.dept_id → bs_dept}),手机端单据页可改;
     * 《生产领料单》纸面抬头「领料部门」与提交生成的生产领料单头都用这一份。
     */
    public record PickDoc(long id, String woNo, int woLine, String productCode, String productName,
                          String outNo, String backNo, String pickKind, String state,
                          int itemCount, int doneCount,
                          int printCount, String creator, Timestamp createAt, String submitter, Timestamp submitAt,
                          String deptCode, String deptName) { }

    /** 台账表在不在(测试库可能还没跑迁移;不在时调用方要给出可读提示而不是 500) */
    public boolean tableReady() {
        Integer n = jdbc.queryForObject(
                "SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_doc','U') IS NULL THEN 0 ELSE 1 END", Integer.class);
        return n != null && n == 1;
    }

    /**
     * 查该工单行**当前有效**的那一对单据。
     *
     * <p>⚠ 2026-11-18 起一个工单行最多有**两张**单(组装 / 混料)⇒ 本方法只返回**组装**那张
     * (旧调用方的语义保持不变);要取混料那张用 {@link #findActive(String, int, String)}。
     *
     * @return 没有则 null(已作废的不算 —— 作废后现场可以重新生单)
     */
    public PickDoc findActive(String woNo, int woLine) {
        return findActive(woNo, woLine, KIND_ASSEMBLY);
    }

    /**
     * 查该工单行 + 该领料类型下**当前有效**的单据。
     *
     * @param kind {@link #KIND_ASSEMBLY} / {@link #KIND_MIX}
     * @return 没有则 null
     */
    public PickDoc findActive(String woNo, int woLine, String kind) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return null;
        List<PickDoc> rows = jdbc.query(
                SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND ISNULL(领料类型,N'"
                        + KIND_ASSEMBLY + "') = ? AND 状态 <> ?",
                ROW_MAPPER,
                woNo.trim(), woLine, kind == null || kind.isBlank() ? KIND_ASSEMBLY : kind.trim(), STATE_VOID);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** 按主键取(单据详情页用) */
    public PickDoc byId(long id) {
        if (!tableReady()) return null;
        List<PickDoc> rows = jdbc.query(SQL_SELECT + " WHERE id = ?", ROW_MAPPER, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 该工单行下**所有**有效单(组装 + 混料),按创建先后。
     *
     * <p>生产领料列表/扫码定位要一次看到两张单 —— 用户口径(2026-11-18):
     * 「一个工单行会同时出现两张单时都能列出、都能点进去」。
     */
    public List<PickDoc> listActive(String woNo, int woLine) {
        if (woNo == null || woNo.isBlank() || !tableReady()) return List.of();
        String sql = SQL_SELECT + " WHERE 工单号 = ? AND 工单行号 = ? AND 状态 <> ?"
                + " ORDER BY CASE ISNULL(领料类型,N'" + KIND_ASSEMBLY + "')"
                + "   WHEN N'" + KIND_ASSEMBLY + "' THEN 0 ELSE 1 END, id";
        return jdbc.query(sql, ROW_MAPPER, woNo.trim(), woLine, STATE_VOID);
    }

    /** 台账行的统一取数(所有按主键/条件查的地方共用,免得加一列要改三处) */
    private static final String SQL_SELECT =
            "SELECT id, 工单号, 工单行号, 产品编号, 产品名称, 领料单号, 退料单号,"
                    + " ISNULL(领料类型,N'" + KIND_ASSEMBLY + "') AS 领料类型, 状态,"
                    + " 物料项数, 已领项数, 打印次数, 创建人, 创建时间, 提交人, 提交时间,"
                    + " ISNULL(领料部门编码,N'') AS 领料部门编码, ISNULL(领料部门名称,N'') AS 领料部门名称"
                    + " FROM dbo.wo_pick_doc";

    private static final org.springframework.jdbc.core.RowMapper<PickDoc> ROW_MAPPER =
            (rs, i) -> new PickDoc(rs.getLong("id"), rs.getString("工单号"), rs.getInt("工单行号"),
                    rs.getString("产品编号"), rs.getString("产品名称"),
                    rs.getString("领料单号"), rs.getString("退料单号"), rs.getString("领料类型"),
                    rs.getString("状态"),
                    rs.getInt("物料项数"), rs.getInt("已领项数"), rs.getInt("打印次数"),
                    rs.getString("创建人"), rs.getTimestamp("创建时间"),
                    rs.getString("提交人"), rs.getTimestamp("提交时间"),
                    rs.getString("领料部门编码"), rs.getString("领料部门名称"));

    /**
     * 新建一对单据的台账行(生单成功后调用)。
     *
     * <p>⚠ 并发:同一工单行在两个手机同时扫时,唯一约束会让后到的那条抛 {@link DuplicateKeyException}。
     * 调用方必须捕获它并给出「该工单行已经开过单了」—— **不要**吞掉当成成功,
     * 否则会出现"库里一对单、台账一对单、界面却说生成了两对"。
     *
     * @param itemCount 按 BOM 表展开的物料项数(只数需要真领料的行,半成品不算)
     * @param pickKind  领料类型({@link #KIND_ASSEMBLY} / {@link #KIND_MIX})
     */
    public long insert(String woNo, int woLine, String productCode, String productName,
                       String outNo, String backNo, int itemCount, String user) {
        return insert(woNo, woLine, productCode, productName, outNo, backNo, itemCount, user, KIND_ASSEMBLY);
    }

    /**
     * 新建台账行(带领料类型;2026-11-18「一张工单行两张领料单」)。
     *
     * <p>⚠ 并发与唯一约束:索引是 (工单号, 工单行号, 领料类型),**同类型**再开一次才会撞;
     * 组装与混料各占一行,互不影响。
     */
    public long insert(String woNo, int woLine, String productCode, String productName,
                       String outNo, String backNo, int itemCount, String user, String pickKind) {
        KeyHolder kh = new GeneratedKeyHolder();
        LocalDateTime now = LocalDateTime.now();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO dbo.wo_pick_doc"
                            + " (工单号, 工单行号, 产品编号, 产品名称, 领料单号, 退料单号, 状态,"
                            + "  物料项数, 已领项数, 打印次数, 创建人, 创建时间, 领料类型,"
                            + "  asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,?,'N')",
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
            ps.setString(12, user);
            ps.setTimestamp(13, Timestamp.valueOf(now));
            ps.setString(14, user);
            ps.setTimestamp(15, Timestamp.valueOf(now));
            return ps;
        }, kh);
        Number k = kh.getKey();
        if (k == null) throw new IllegalStateException("台账写入成功但取不到主键(wo_pick_doc)");
        return k.longValue();
    }

    /**
     * 刷新领料进度(每次扫码核销 / 打开单据时调用)。
     *
     * @param done  已领到数量的物料项数
     * @param total 按 BOM 展开的物料项数
     * @return 更新后的状态(仍由 {@link #STATE_OPEN} 保持 —— **领满不等于完成**,
     *         用户口径是「全部领料完成后才可以提交转成生产领料单」,完成态由提交那一刻置)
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

    /** 提交成功 → 已完成(记提交人/时间)。调用方负责在此之前真正过账。 */
    public void markDone(long id, String user) {
        jdbc.update("UPDATE dbo.wo_pick_doc SET 状态 = ?, 提交人 = ?, 提交时间 = SYSDATETIME(),"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                STATE_DONE, user, user, id);
    }

    /** 作废(空单整单作废:退料没做、领料也放弃时)。作废后该工单行可重新生单。 */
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

    /** 打印留痕:生单时自动打一次、单据里重打,每次 +1(用户口径「生成生产领料单的时候自动打印一次」) */    public void bumpPrint(long id, String user) {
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
     * @param state     未完成 / 已完成
     * @param keyword   工单号 / 领料单号 / 退料单号 / 产品名称 的模糊匹配(空=不过滤)
     * @param pageSize  每组最多取多少行
     */
    public List<Map<String, Object>> list(String state, String keyword, int pageSize) {
        if (!tableReady()) return List.of();
        // 🔴 2026-11-04 用户口径:「生产领料也要更新」——
        //   列表卡片原来只有 产品名称,规格型号与计量单位要回物料档案 bs_inv 取。
        //   用 LEFT JOIN:台账里存的是开单当时的编号快照,物料档案被删/改名也不该让单据消失。
        StringBuilder sql = new StringBuilder(
                "SELECT TOP (?) d.id, d.工单号, d.工单行号, d.产品编号, d.产品名称, d.领料单号, d.退料单号, d.状态,"
                        + " ISNULL(d.领料类型,N'" + KIND_ASSEMBLY + "') AS 领料类型,"
                        + " d.物料项数, d.已领项数, d.打印次数, d.创建人,"
                        + " CONVERT(varchar(19), d.创建时间, 120) AS 创建时间,"
                        + " d.提交人, CONVERT(varchar(19), d.提交时间, 120) AS 提交时间,"
                        + " ISNULL(i.规格型号,N'') AS 产品规格, ISNULL(i.计量单位,N'') AS 产品单位"
                        + " FROM dbo.wo_pick_doc d"
                        + " LEFT JOIN dbo.bs_inv i ON i.存货编码 = d.产品编号"
                        + " WHERE d.状态 = ?");
        List<Object> args = new ArrayList<>();
        args.add(Math.max(1, Math.min(pageSize, 500)));
        args.add(state);
        String kw = keyword == null ? "" : keyword.trim();
        if (!kw.isEmpty()) {
            sql.append(" AND (工单号 LIKE ? OR 领料单号 LIKE ? OR 退料单号 LIKE ?"
                    + "      OR ISNULL(产品名称,'') LIKE ? OR ISNULL(产品编号,'') LIKE ?)");
            String like = "%" + kw + "%";
            for (int i = 0; i < 5; i++) args.add(like);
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

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    /** 给控制器判断"是不是唯一约束撞了"用(Spring 把两种异常拆开抛) */
    public static boolean isDuplicate(RuntimeException e) {
        return e instanceof DuplicateKeyException;
    }
}
