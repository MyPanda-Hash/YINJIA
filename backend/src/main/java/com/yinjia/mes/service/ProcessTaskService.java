package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 路线驱动的**工序任务**(9.29 生产管理批次 A 项,2026-10-05)。
 *
 * <p>用户选定方案 A:「工单按**工艺路线**生成工序任务,每道工序一份待加工列表、可排序、可派工到线/机台,
 * 报工回写任务」。工序/工艺口径依《新系统产线命名.xlsx》= **成型 / 切炭 / 组装**(装箱归组装)。
 *
 * <p><b>载体复用</b>:工序任务落在既有表 {@code wo_progress}(工单工序进度,实测 0 行;其面板
 * WO_PROGRESS 可直接查看)—— 不另造表。列口径:
 * <ul>
 *   <li>{@code 单据编号}=工单号、{@code 工单行id}=plang.id、{@code 批次号}、{@code 工序}/{@code 工序序};</li>
 *   <li>{@code 计划数量}={@code 完成数量}、{@code 状态}(待加工→在加工→已完工);</li>
 *   <li>{@code 生产车间}=该工序的功能(成型/切炭/组装)、{@code 生产线}=派工到的产线;</li>
 *   <li>{@code 优先级}(普通/急单)、{@code 排序号}(人工排序,空则自动顺序)、{@code 计划完工日期}。</li>
 * </ul>
 *
 * <p><b>路线来源</b>:产品档案 {@code bs_inv.工艺路线}(→{@code bs_route});产品没绑 → 默认路线
 * {@code GY-CB-STD}「炭棒标准路线」(成型→切炭→组装)。工单行多行(多批次/多订单行)各自生成一套任务。
 *
 * <p><b>排序口径</b>(每道工序的待加工列表):急单优先 → 计划完工日期 → 排序号 → 工单号。
 */
@Service
public class ProcessTaskService {

    private static final Logger log = LoggerFactory.getLogger(ProcessTaskService.class);

    /** 默认工艺路线(产品未绑定时兜底) */
    public static final String DEFAULT_ROUTE = "GY-CB-STD";
    private static final String LOG_PANEL = "工序任务";

    private final JdbcTemplate jdbc;
    /** 工单级排产(工序—产线预排:首道线要写 plang.scx + plang_pc,复用现有排产口径) */
    private final ScheduleBoardService scheduleBoard;
    /** 工序档案「参与排产」列是否已就绪(迁移未跑时按旧口径:全部工序参与排产) */
    private Boolean opScheduleCol;

    public ProcessTaskService(JdbcTemplate jdbc, ScheduleBoardService scheduleBoard) {
        this.jdbc = jdbc;
        this.scheduleBoard = scheduleBoard;
    }

    // ──────────────── 工序 ↔ 产线 的**软判据**(2026-10-28 用户口径) ────────────────
    // 用户口径:「之后任意一个不是当前三个工序名称的工序,也要能选到生产线 —— 如果这个工序
    //   没有对应的产线类型,就把全部产线显示出来让他选。」
    // 落到代码只有一句:**只有"认得 + 车间真的有线"才拦,其余一律不拦。**
    //   ① 工序没登记固定车间(工序档案里以后的封箱/喷码/包装…、遗留路线的下料/车削/检验)
    //      ⇒ 不设限 ⇒ 排线弹窗列全部启用线、保存/派工/转序都放行;
    //   ② 登记了固定车间,但该车间在产线档案里**一条启用线都没有**(还没建线 / 路线写着历史车间名)
    //      ⇒ 同样不设限 —— 否则弹窗一条线都列不出来、保存必被拒,新工序直接被卡死;
    //   ③ 只有 ① 与 ② 都不成立(成型/切炭/组装/装箱 且车间真的有线)才要求线的车间一致
    //      —— 2026-10-21「装箱归组装」的口径照旧生效。
    // 返回 null = 不设限;返回车间名 = 必须进该车间。调用点不要再各写一套 if。
    //
    // 2026-12-08 追加(用户报障原话「这个工序填写车间在哪里?没有办法处理这个默认车间,
    //   导致当前的投料无法维护」):工序档案的「默认车间」此前是**死字段** —— 排产/派工/转序
    //   全都不读它,判据只认本类硬编码的 成型/切炭/组装/装箱 + 路线上的自由文本。于是
    //   「投料」这类工序永远只能"全部产线",在工序档案里填车间对排产毫无作用(现场 2026-12-08
    //   新建了「投料1/投料2」产线、车间=投料,却怎么填都不生效)。
    //   现在改成三层:**① 固定映射优先 → ② 工序档案默认车间(该车间确有启用线)→ ③ 不设限**。
    //   没填默认车间的工序行为与 2026-10-28 完全一致(不猜、不拦)。

    /**
     * 这道工序**必须**进哪个车间(2026-10-28 / 2026-12-08);{@code null} = 不设限(全部启用产线都可选)。
     *
     * @param op        工序名(路线/任务上的原始值)
     * @param routeShop 路线上登记的车间(自由文本,可为空)
     */
    private String requiredShop(String op, String routeShop) {
        String p = op == null ? "" : op.trim();
        // ① 硬归属(成型/切炭/组装/装箱)—— 压过路线上的自由文本
        if (ProcessShop.hasFixedShop(p)) {
            String want = ProcessShop.resolve(p, routeShop);
            if (!want.isEmpty() && hasEnabledLine(want)) return want;
        }
        // ② 工序档案的「默认车间」(2026-12-08 —— 让这个字段真正可维护)
        String opShop = usableOpShop(p);
        return opShop.isEmpty() ? null : opShop;
    }

    /**
     * 工序档案「默认车间」是否可当排产判据(2026-12-08)。
     *
     * <p>只认**产线档案里确有启用线**的车间名 —— 和下拉候选(产线档案真实车间)同一口径;
     * 填了「熔铸车间」这种产线档案里没有的车间、或该车间没有启用线,一律返回空串(不设限),
     * 不会把工序锁死。
     *
     * @param op 工序名
     * @return 可用的车间名;不可用返回空串
     */
    private String usableOpShop(String op) {
        String raw = opShopOf(op);
        if (raw.isEmpty() || !hasEnabledLine(raw)) return "";
        return raw;
    }

    /** 工序档案登记的「默认车间」(按工序名称取启用行;没有该工序/没填返回空串) */
    private String opShopOf(String op) {
        if (op == null || op.isBlank()) return "";
        List<String> v = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(默认车间,N'') FROM dbo.bs_op"
                        + " WHERE 工序名称=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(是否停用,0)=0"
                        + " ORDER BY id DESC", String.class, op.trim());
        return v.isEmpty() || v.get(0) == null ? "" : v.get(0).trim();
    }

    // ──────────────── 工序「参与排产」标识(2026-12-08 用户口径) ────────────────
    // 「这个工序不需要排产,只需要实现报工和选择初始的排产线,不会实际出现在工单排产的排产路线中」
    // (投料)。标识落在 bs_op.参与排产(迁移 migrate-op-schedule-flag-20261208.sql);
    // 迁移未跑时按旧口径(全部参与排产)走,不报错 —— 与 ScheduleBoardService.notUnscheduled 同口径。
    // 本类里的含义:
    //   · routeSteps 给每道工序带「不排产」,前端排产弹窗据此把该道从路线表里拿掉;
    //   · preplanManual 对不排产工序:仍写台账(计划线=初始排产线、状态=已落实、不排计划日期),
    //     但首道线 / 排产产线 / 预排道数只认**第一道参与排产的工序**(投料不进工单排产线);
    //   · applyNextProcess 转序时不把 scx 改到不排产工序的线上(投料报工后工单仍显示在成型线)。

    /** bs_op.参与排产 列是否已就绪(懒加载一次;列不存在 = 迁移未跑 ⇒ 全部参与排产) */
    private boolean hasOpScheduleColumn() {
        if (opScheduleCol == null) {
            Integer n = jdbc.queryForObject(
                    "SELECT ISNULL(COL_LENGTH('dbo.bs_op', N'参与排产'), 0)", Integer.class);
            opScheduleCol = n != null && n > 0;
        }
        return opScheduleCol;
    }

    /**
     * 这道工序是否**不参与排产**(= 工序档案「参与排产」= 否)。
     *
     * <p>只认工序名称、启用且未作废的档案行;查不到该工序 / 没填 ⇒ false(继续按普通工序排产),
     * 不会因为档案缺一行就把工序误判成"不排产"。
     *
     * @param op 工序名(路线上的原始值)
     */
    public boolean isUnscheduled(String op) {
        if (op == null || op.isBlank() || !hasOpScheduleColumn()) return false;
        List<Integer> v = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(参与排产,1) FROM dbo.bs_op"
                        + " WHERE 工序名称=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(是否停用,0)=0"
                        + " ORDER BY id DESC", Integer.class, op.trim());
        return !v.isEmpty() && v.get(0) != null && v.get(0) == 0;
    }

    /**
     * 这道工序的**归口车间**(展示 / 候选线 / 派工校验共用同一处):
     * 固定映射(成型/切炭/组装/装箱)> 工序档案默认车间 > 路线车间。
     *
     * <p>判不出来返回空串 —— 调用方据此列全部启用线(2026-10-28 口径不变)。
     * 2026-12-08 起 ProcCardService 也走这里,避免"工序卡片上的车间"与排产弹窗各写一套。
     *
     * @param op        工序名
     * @param routeShop 路线车间(可空)
     */
    public String shopOf(String op, String routeShop) {
        String need = requiredShop(op, routeShop);
        return need != null ? need : ProcessShop.resolve(op, routeShop);
    }

    /** 该车间在产线档案里有没有**启用**线(停用/作废不算) */
    private boolean hasEnabledLine(String shop) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND ISNULL(停用,0)=0 AND ISNULL(生产车间,N'')=?", Integer.class, shop);
        return n != null && n > 0;
    }

    /** 全部启用产线(不设限时的候选线;字段与产线档案下拉同口径) */
    private List<Map<String, Object>> allEnabledLines() {
        return jdbc.queryForList(
                "SELECT 生产线, ISNULL(生产车间,N'') AS 生产车间, ISNULL(日产能,0) AS 日产能"
                        + " FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0"
                        + " ORDER BY ISNULL(排序,999), 生产线");
    }

    // ────────────────────────── 生成 ──────────────────────────

    /**
     * 按工艺路线给某工单生成工序任务(转工单/切单/调拨后调用)。幂等:同(工单行, 工序)已有任务则跳过。
     *
     * @return 新生成的任务行数
     */
    @Transactional
    public int generateForWorkOrder(String plNo, String user) {
        if (plNo == null || plNo.isBlank()) return 0;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(dm,N'') AS 产品编码,"
                        + " ISNULL(mc,N'') AS 产品名称, ISNULL(gg,N'') AS 规格型号, ISNULL(pl_sl,0) AS 计划数量,"
                        + " ISNULL(工艺路线,N'') AS 工艺路线, CONVERT(varchar(10), cp_date, 120) AS 计划完工日期"
                        + " FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", plNo);
        int created = 0;
        for (Map<String, Object> r : rows) {
            String route = routeOfRow(r);
            List<Map<String, Object>> ops = jdbc.queryForList(
                    "SELECT 加工顺序, ISNULL(工序名称,N'') AS 工序, ISNULL(生产车间,N'') AS 生产车间, ISNULL(换算率,1) AS 换算率"
                            + " FROM dbo.bs_route WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " ORDER BY 加工顺序", route);
            for (Map<String, Object> op : ops) {
                // 归口车间(2026-10-21):装箱归组装,路线上的车间空着/写成工序名也照样能判(见 ProcessShop);
                // 2026-12-08 起还会认工序档案的「默认车间」(投料→投料车间),与排产弹窗同一口径(shopOf)
                String opShop = shopOf(str(op.get("工序")), str(op.get("生产车间")));
                Integer dup = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM dbo.wo_progress WHERE 单据编号=? AND 工单行id=? AND 工序=?"
                                + " AND ISNULL(asp_cancel,'N')<>'Y'",
                        Integer.class, plNo, r.get("id"), op.get("工序"));
                if (dup != null && dup > 0) continue;
                double plan = num(r.get("计划数量"));
                double rate = num(op.get("换算率"));
                if ("成型".equals(op.get("工序")) && rate > 0) plan = FormingPlan.qty("成型", plan, rate);
                created += jdbc.update(
                        "INSERT INTO dbo.wo_progress (单据编号, 工序, 计划数量, 完成数量, 备注,"
                                + " 工单行id, [批次号], 工序序, 生产车间, 状态, 优先级, 计划完工日期,"
                                + " 产品编码, 产品名称, 规格型号, asp_cancel, asp_user1, asp_time1)"
                                + " VALUES (?,?,?,0,?,?,?,?,?,N'待加工',N'普通',?,?,?,?,N'N',?,GETDATE())",
                        plNo, op.get("工序"), plan, "路线 " + route,
                        r.get("id"), r.get("批次号"), op.get("加工顺序"), opShop,
                        blankToNull(r.get("计划完工日期")), r.get("产品编码"), r.get("产品名称"), r.get("规格型号"),
                        user);
            }
        }
        return created;
    }

    /**
     * 工艺路线(2026-10-21 修正):**工单行上结转时选的路线优先** → 产品档案 → 默认路线。
     *
     * <p>用户口径:「工艺路线是在工单结转的时候选择的,选择完后工单跟着走」。
     * 原实现只查 {@code bs_inv.工艺路线} ⇒「结转时选了 GY-001、产品档案没绑」的工单
     * 会退回 GY-CB-STD 生成台账,报工页面看到的就是错的三道。
     */
    /**
     * 按工单行的**工艺路线**建「工序台账」(wo_process_line) —— 幂等:该行已有有效台账就跳过。
     *
     * <p>为什么要这一步(2026-10-21 用户口径:「工艺路线是在工单结转的时候选择的,选择完后工单跟着走」):
     * 台账原本只由「快速排产 → 预排全程线」写入,于是「结转过、但还没预排产」的工单在报工页面
     * 看不到任何工序 ⇒ 现场报不了工。现在订单结转转单后立刻按所选路线建台账(**计划生产线留空**,
     * 后续预排产再派线,预排产时会把旧台账作废重建,不冲突)。
     *
     * @param plNo  工单号
     * @param route 工艺路线编码(为空则按工单行的路线/产品档案/默认)
     * @return 新建的台账行数
     */
    @Transactional
    public int ensureLedgerForWorkOrder(String plNo, String route, String user) {
        if (plNo == null || plNo.isBlank()) return 0;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, pl_no, pl_xc, ISNULL(dm,N'') AS 产品编码, ISNULL([工艺路线],N'') AS 工艺路线,"
                        + " ISNULL(pl_sl,0) AS 排产数量"
                        + " FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", plNo);
        int created = 0;
        for (Map<String, Object> r : rows) {
            Object rowId = r.get("id");
            Integer has = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dbo.wo_process_line WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'",
                    Integer.class, rowId);
            if (has != null && has > 0) continue;              // 已有台账(已预排产)⇒ 不动
            String rt = route != null && !route.isBlank() ? route.trim() : routeOfRow(r);
            // 同一路线在 bs_route 里可能有“一工序多行”的明细(实测 GY-001 的「下料」有 4 行、
            // 只是规格/参数不同)⇒ 按工序名称去重,保留最小加工顺序那一行,否则台账会建出 4 条下料。
            List<Map<String, Object>> ops = jdbc.queryForList(
                    "SELECT 工序, MIN(加工顺序) AS 加工顺序, MAX(换算率) AS 换算率 FROM ("
                            + "   SELECT ISNULL(工序名称,N'') AS 工序, ISNULL(加工顺序,999) AS 加工顺序, ISNULL(换算率,1) AS 换算率"
                            + "     FROM dbo.bs_route WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + "      AND ISNULL(工序名称,N'')<>N''"
                            + " ) t GROUP BY 工序 ORDER BY MIN(加工顺序)", rt);
            double plan = num(r.get("排产数量"));
            int seq = 0;
            for (Map<String, Object> op : ops) {
                seq++;
                double rate = num(op.get("换算率"));
                if (rate <= 0) rate = 1;
                // 首道 = 已落实(现场第一道就开始做),其余 = 计划;计划生产线留空等排产派线
                String state = seq == 1 ? "已落实" : "计划";
                // 🔴 2026-10-30 用户报障(工序路线排线截图:「未进行排产就已经有实际开工日期」):
                //   **落实时间 = 实际开工,只能是真实发生的时刻**(报工/转序),不能在这里"建台账顺手写一个"。
                //   原实现写 `new java.util.Date()`(JVM 本地时间)⇒ 结转那一刻就成了首道的「实际开工」,
                //   工单还没排产、车间还没动工,弹窗里却已显示实际开工;而且它与 GETDATE()(库为 UTC)
                //   相差 8 小时,同一行两个时间口径打架(实测 GD-2026-10-0229:pl_date 03:22 / 落实时间 11:22)。
                //   ⇒ 这里一律留空,由 {@link #applyNextProcess} 在**真的达标转序**时写真实时间。
                created += jdbc.update(
                        "INSERT INTO dbo.wo_process_line (工单号, 工单行id, 工序, 工序序, 计划生产线, 实际生产线,"
                                + " 计划数量, 状态, 落实时间, asp_cancel, asp_user1, asp_time1)"
                                + " VALUES (?,?,?,?,NULL,NULL,?,?,NULL,N'N',?,GETDATE())",
                        plNo, rowId, op.get("工序"), seq,
                        round(FormingPlan.qty(str(op.get("工序")), plan, rate)), state, user);
            }
        }
        return created;
    }

    /**
     * 按**新的排产数量**重算某工单行各道工序台账的「计划数量」(2026-10-30 切单用)。
     *
     * <p>口径与 {@link #preplanManual}(预排全程线)**完全一致**:计划数量 = 排产数量 × 该道自己的换算率
     * (各道分开算、不累乘);只改数量,不动状态/生产线/日期 —— 切单不是重新排线。
     *
     * <p>不重算的后果(2026-10-30 用户报障,服务器 GD-2026-10-0234):切单只改了 plang.pl_sl,
     * 台账还是切单前的旧量(排产 776、当前工序计划量仍 976);报工封顶按 pl_sl×换算率(776),
     * 而转序判据按台账(976)⇒ 该道永远达不到 976、也报不过 776,父单永久卡在切炭工序。
     */
    @Transactional
    public void rescaleRowLedger(Object rowId, String route, double newQty, String user) {
        if (rowId == null || !(newQty > 0)) return;
        String rt = route == null ? "" : route.trim();
        if (rt.isEmpty()) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT id, ISNULL([工艺路线],N'') AS 工艺路线, ISNULL(dm,N'') AS 产品编码 FROM dbo.plang WHERE id=?",
                    rowId);
            if (rows.isEmpty()) return;
            rt = routeOfRow(rows.get(0));
        }
        jdbc.update("UPDATE w SET w.计划数量 = " + FormingPlan.qtySql("w.工序", "x.qty", "x.rate")
                        + ", w.asp_user2=?, w.asp_time2=GETDATE()"
                        + " FROM dbo.wo_process_line w"
                        + " CROSS APPLY (SELECT CAST(? AS decimal(18,4)) AS qty,"
                        + " ISNULL((SELECT MAX(ISNULL(r.换算率,1)) FROM dbo.bs_route r"
                        + " WHERE r.工艺路线编码=? AND r.工序名称=w.工序 AND ISNULL(r.asp_cancel,'N')<>'Y'),1) AS rate) x"
                        + " WHERE w.工单行id=? AND ISNULL(w.asp_cancel,'N')<>'Y'",
                user, newQty, rt, rowId);
    }

    /**
     * **切单专用:把父行的预排台账复制成子单台账**(2026-10-30)。
     *
     * <p>🔴 为什么不能再用 {@link #ensureLedgerForWorkOrder}:它按路线**新建**一套台账,`计划生产线` 一律留空
     * (那是「结转过但还没排产」的形态)。切单的子单是**继承父单排产**的,如果照它建,子单台账计划线为空 ⇒
     * 第一道报完该转序时 {@link #applyNextProcess} 直接返回「下一道未预排线,请人工派线」,子单卡死在首道
     * (2026-10-30 实测本机切单对 GD-2026-10-0226:父子两行台账的计划线都是空)。
     *
     * <p>口径:工序 / 工序序 / **计划生产线** / 计划开工完工日期 全部照抄父行;计划数量 = 切出量 × 该道换算率
     * (各道分开算,不累乘);状态按「首道已落实、其余计划」重来(子单是自己的一份未生产量),
     * 落实时间留空 —— 实际开工只由真转序/报工写。
     *
     * @return 复制的台账行数;父行没有台账时退回 {@link #ensureLedgerForWorkOrder}(计划线为空,由人工派线)
     */
    @Transactional
    public int cloneRowLedger(Object parentRowId, Object childRowId, String childNo, double childQty,
                              String route, String user) {
        if (parentRowId == null || childRowId == null || !(childQty > 0)) return 0;
        List<Map<String, Object>> src = jdbc.queryForList(
                "SELECT 工序, ISNULL(工序序,999) AS 工序序, ISNULL(计划生产线,N'') AS 计划生产线,"
                        + " 计划开工日期, 计划完工日期 FROM dbo.wo_process_line"
                        + " WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " ORDER BY ISNULL(工序序,999), id", parentRowId);
        if (src.isEmpty()) {
            // 父行没有预排台账(结转过但没排过线):只能按路线新建,计划线留空等人工派线
            return ensureLedgerForWorkOrder(childNo, route, user);
        }
        String rt = route == null ? "" : route.trim();
        int seq = 0;
        for (Map<String, Object> r : src) {
            seq++;
            String op = str(r.get("工序"));
            double rate = 1;
            if (!rt.isEmpty()) {
                Double v = jdbc.queryForObject(
                        "SELECT MAX(ISNULL(换算率,1)) FROM dbo.bs_route WHERE 工艺路线编码=? AND 工序名称=?"
                                + " AND ISNULL(asp_cancel,'N')<>'Y'", Double.class, rt, op);
                if (v != null && v > 0) rate = v;
            }
            String line = str(r.get("计划生产线"));
            jdbc.update("INSERT INTO dbo.wo_process_line (工单号, 工单行id, 工序, 工序序, 计划生产线, 实际生产线,"
                            + " 计划数量, 计划开工日期, 计划完工日期, 状态, 落实时间, asp_cancel, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,?,NULL,?,?,?,?,NULL,N'N',?,GETDATE())",
                    childNo, childRowId, op, r.get("工序序"), line == null || line.isBlank() ? null : line,
                    round(FormingPlan.qty(op, childQty, rate)),
                    r.get("计划开工日期"), r.get("计划完工日期"),
                    seq == 1 ? "已落实" : "计划", user);
        }
        return seq;
    }

    private String routeOfRow(Map<String, Object> row) {
        String fromRow = row == null ? "" : str(row.get("工艺路线"));
        if (fromRow != null && !fromRow.isBlank()) return fromRow.trim();
        return routeOf(row == null ? null : str(row.get("产品编码")));
    }

    /** 产品档案绑定的工艺路线;没绑/查不到 → 默认路线 */
    private String routeOf(String dm) {
        if (dm == null || dm.isBlank()) return DEFAULT_ROUTE;
        List<String> r = jdbc.queryForList(
                "SELECT TOP 1 ISNULL([工艺路线],N'') FROM dbo.bs_inv WHERE 存货编码=? AND ISNULL(asp_cancel,'N')<>'Y'",
                String.class, dm);
        return r.isEmpty() || r.get(0).isBlank() ? DEFAULT_ROUTE : r.get(0).trim();
    }

    // ────────────────────────── 队列 / 派工 ──────────────────────────

    /**
     * 工序任务队列(一道工序一份列表):筛选 工序 / 生产车间 / 生产线 / 状态 / 关键字;
     * 排序 = 急单优先 → 计划完工日期 → 排序号 → 工单号(现场排队口径)。
     */
    public List<Map<String, Object>> queue(String op, String shop, String line, String status, String keyword) {
        List<Object> args = new ArrayList<>();
        StringBuilder w = new StringBuilder(" WHERE ISNULL(p.asp_cancel,'N')<>'Y'");
        if (notBlank(op)) { w.append(" AND p.工序 = ?"); args.add(op.trim()); }
        if (notBlank(shop)) { w.append(" AND ISNULL(p.生产车间,N'') = ?"); args.add(shop.trim()); }
        if (notBlank(line)) { w.append(" AND ISNULL(p.生产线,N'') = ?"); args.add(line.trim()); }
        if (notBlank(status)) { w.append(" AND ISNULL(p.状态,N'') = ?"); args.add(status.trim()); }
        if (notBlank(keyword)) {
            String like = "%" + keyword.trim() + "%";
            w.append(" AND (p.单据编号 LIKE ? OR p.产品编码 LIKE ? OR p.产品名称 LIKE ? OR ISNULL(g.khdm,'') LIKE ?)");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        return jdbc.queryForList(
                "SELECT p.id AS 任务id, p.单据编号 AS 工单号, g.pl_xc AS 工单行号, ISNULL(p.[批次号],N'') AS 批次号,"
                        + " p.工序, ISNULL(p.工序序,0) AS 工序序, ISNULL(p.生产车间,N'') AS 生产车间,"
                        + " ISNULL(p.生产线,N'') AS 生产线, ISNULL(p.状态,N'') AS 状态, ISNULL(p.优先级,N'普通') AS 优先级,"
                        + " ISNULL(p.排序号,0) AS 排序号, ISNULL(p.计划数量,0) AS 计划数量,"
                        + " ISNULL(p.完成数量,0) AS 完成数量,"
                        + " ISNULL(p.计划数量,0) - ISNULL(p.完成数量,0) AS 未完成量,"
                        + " CONVERT(varchar(10), p.计划完工日期, 120) AS 计划完工日期,"
                        + " ISNULL(p.产品编码,N'') AS 产品编码, ISNULL(p.产品名称,N'') AS 产品名称,"
                        + " ISNULL(p.规格型号,N'') AS 规格型号, ISNULL(g.khdm,N'') AS 客户代码,"
                        + " CONVERT(varchar(10), g.cp_date, 120) AS 工单交期"
                        + " FROM dbo.wo_progress p LEFT JOIN dbo.plang g ON g.id = p.工单行id"
                        + w
                        + " ORDER BY CASE WHEN ISNULL(p.优先级,N'普通') = N'急单' THEN 0 ELSE 1 END,"
                        + " ISNULL(p.计划完工日期,'2100-01-01'), ISNULL(p.排序号,0), p.单据编号, ISNULL(p.工序序,0)",
                args.toArray());
    }

    /** 队列筛选选项(工序 / 状态 / 生产车间 / 产线),供前端下拉 */
    public Map<String, Object> meta() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工序", jdbc.queryForList("SELECT DISTINCT 工序 FROM dbo.wo_progress"
                + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(工序,N'')<>N'' ORDER BY 工序", String.class));
        out.put("状态", List.of("待加工", "在加工", "已完工"));
        out.put("生产车间", jdbc.queryForList("SELECT DISTINCT ISNULL(生产车间,N'') AS v FROM dbo.wo_progress"
                + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(生产车间,N'')<>N'' ORDER BY v", String.class));
        out.put("产线", jdbc.queryForList("SELECT 生产线 FROM dbo.bs_prod_line"
                + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0 ORDER BY ISNULL(排序,999), 生产线", String.class));
        out.put("路线", jdbc.queryForList("SELECT DISTINCT 工艺路线编码 AS v FROM dbo.bs_route"
                + " WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY v", String.class));
        return out;
    }

    /** 派工:任务 → 生产线(状态 待加工→在加工)+ 留痕;可批量 */
    @Transactional
    public Map<String, Object> assign(List<Object> ids, String line, String user) {
        if (ids == null || ids.isEmpty()) throw new IllegalArgumentException("请先勾选要派工的工序任务");
        if (!notBlank(line)) throw new IllegalArgumentException("请选择生产线");
        Integer dis = jdbc.queryForObject("SELECT CASE WHEN ISNULL(停用,0)=1 THEN 1 ELSE 0 END FROM dbo.bs_prod_line"
                + " WHERE 生产线=? AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, line.trim());
        if (dis != null && dis == 1) throw new IllegalArgumentException("生产线「" + line + "」已停用,不可派工");
        // 工序↔产线挂钩的**服务端硬约束**(2026-10-05):产线的「生产车间」= 工序/工艺(成型/切炭/组装),
        // 必须与任务的工序一致 —— 前端下拉只是便利,接口层不能靠它兜底。
        // 台账口径(2026-10-21 ProcessShop):装箱归组装 —— 装箱任务可派到组装车间下的任一条线
        // (组装线 / 装箱线),但进不了成型、切炭线。
        String lineShop = jdbc.queryForObject("SELECT ISNULL(生产车间,N'') FROM dbo.bs_prod_line"
                + " WHERE 生产线=? AND ISNULL(asp_cancel,'N')<>'Y'", String.class, line.trim());
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        for (Object idObj : ids) {
            long id = ((Number) idObj).longValue();
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT 单据编号, 工序, ISNULL(生产车间,N'') AS 生产车间, ISNULL(状态,N'') AS 状态"
                                + " FROM dbo.wo_progress WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", id);
                if (rows.isEmpty()) throw new IllegalStateException("任务不存在或已作废");
                String st = String.valueOf(rows.get(0).get("状态"));
                if ("已完工".equals(st)) throw new IllegalStateException("已完工,无需派工");
                String op = String.valueOf(rows.get(0).get("工序"));
                // 工序↔产线软判据(2026-10-28):requiredShop 返回 null = 这道工序没固定车间/该车间没线
                // ⇒ 不拦(新工序也能派工);只有 成型/切炭/组装/装箱 且车间有线时才要求一致。
                String needShop = requiredShop(op, String.valueOf(rows.get(0).get("生产车间")));
                String taskShop = shopOf(op, String.valueOf(rows.get(0).get("生产车间")));
                if (needShop != null && !needShop.equals(lineShop == null ? "" : lineShop.trim())) {
                    throw new IllegalStateException("生产线「" + line.trim() + "」属于「" + lineShop + "」,"
                            + "与任务的工序「" + op + "」(应进「" + taskShop + "」车间)不一致");
                }
                jdbc.update("UPDATE dbo.wo_progress SET 生产线=?, 状态=N'在加工', asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                        line.trim(), user, id);
                done.add(String.valueOf(rows.get(0).get("单据编号")) + "/" + rows.get(0).get("工序"));
            } catch (IllegalStateException e) {
                failed.add(id + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无任务可派工:" + String.join("; ", failed));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("派工行数", done.size());
        out.put("任务清单", done);
        out.put("失败行", failed);
        out.put("生产线", line.trim());
        return out;
    }

    /** 设置优先级(急单/普通)+ 排序号 */
    @Transactional
    public Map<String, Object> prioritize(List<Object> ids, String priority, Integer sortNo, String user) {
        if (ids == null || ids.isEmpty()) throw new IllegalArgumentException("请先勾选工序任务");
        String p = notBlank(priority) ? priority.trim() : null;
        int n = 0;
        for (Object idObj : ids) {
            long id = ((Number) idObj).longValue();
            if (p != null && sortNo != null) {
                n += jdbc.update("UPDATE dbo.wo_progress SET 优先级=?, 排序号=?, asp_user2=?, asp_time2=GETDATE() WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", p, sortNo, user, id);
            } else if (p != null) {
                n += jdbc.update("UPDATE dbo.wo_progress SET 优先级=?, asp_user2=?, asp_time2=GETDATE() WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", p, user, id);
            } else if (sortNo != null) {
                n += jdbc.update("UPDATE dbo.wo_progress SET 排序号=?, asp_user2=?, asp_time2=GETDATE() WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", sortNo, user, id);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("更新行数", n);
        return out;
    }

    // ────────────────────────── 报工回写 ──────────────────────────

    /**
     * 报工审核 → 对应工序任务的完成数量累计 + 状态推进(完成量 ≥ 计划量 → 已完工)。
     * 同一(工单号, 工序)可能有多条任务(多行/多批次):按 工序序 → id 顺序**逐条填满**(先进先出口径)。
     */
    @Transactional
    public void onReport(String panelCode, String repNo, String user) {
        applyReport(panelCode, repNo, user, 1);
    }

    /** 报工弃审 → 完成数量对称回退(状态回 在加工/待加工) */
    @Transactional
    public void onUnreport(String panelCode, String repNo, String user) {
        applyReport(panelCode, repNo, user, -1);
    }

    private void applyReport(String panelCode, String repNo, String user, int sign) {
        if (!"WO_REPORT".equals(panelCode)) return;
        // 行级(2026-10-15):报工行带 gd_id(=plang_pc.id → plang.id)与批次号,用来定位**唯一工单行**
        List<Map<String, Object>> reps = jdbc.queryForList(
                "SELECT ISNULL(gldh,N'') AS 工单号, ISNULL(gxdm,N'') AS 工序, ISNULL(sl,0) AS 报工数量,"
                        + " ISNULL(gd_id,0) AS gd_id, ISNULL([批次号],N'') AS 批次号"
                        + " FROM dbo.scjl WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + (sign > 0 ? " AND ISNULL(wgzt,'N')='Y'" : ""), repNo);
        for (Map<String, Object> r : reps) {
            String wo = String.valueOf(r.get("工单号")).trim();
            String op = String.valueOf(r.get("工序")).trim();
            double qty = num(r.get("报工数量")) * sign;
            if (wo.isEmpty() || op.isEmpty() || qty == 0) continue;
            // 本行唯一身份只经 gd_id→plang_pc.plang_id；无锚报告不再按批次猜测
            Long rowId = rowIdOfReport(wo, num(r.get("gd_id")), null);
             if (rowId == null) throw new IllegalStateException("报工缺少工单行锚点,不能回写工序任务");
            // 🔴 2026-11-11 按量流转:**弃审/作废先把"负在制"挡住**,再做按量重算(可回退)。
            //   为什么必须挡:前道弃审会把可加工量收回去;下游若已把那些量做掉,账就变成
            //   「做出来的比流下来的多」。整笔操作在一个事务里(@Transactional callButton),
            //   这里抛出会连同 woReport.unpost 一起回滚,单据状态原样保留。
            if (sign < 0) {
                double plSl = plslOfRow(rowId);
                List<ProcessFlow.Step> flow = ProcessFlow.steps(jdbc, wo, rowId, plSl, routeOfRow(rowId));
                ProcessFlow.assertNoNegativeWip(flow, plSl, wo);
            }
            // 报工审核/弃审 → **按量重算该行状态**(2026-10-05 用户口径「报工需要能影响当前的工单情况」),
            //   同时推进/回退工序台账与当前工序(2026-11-11 按量流转:一个写入点)
            applyNextProcess(wo, rowId, user);
            List<Map<String, Object>> tasks = jdbc.queryForList(
                    "SELECT id, ISNULL(计划数量,0) AS 计划数量, ISNULL(完成数量,0) AS 完成数量, ISNULL(状态,N'') AS 状态"
                            + " FROM dbo.wo_progress WHERE 单据编号=? AND 工序=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " ORDER BY ISNULL(工序序,0), id", wo, op);
            double left = qty;
            for (Map<String, Object> t : tasks) {
                if (left == 0) break;
                long id = ((Number) t.get("id")).longValue();
                double plan = num(t.get("计划数量"));
                double cur = num(t.get("完成数量"));
                double add = sign > 0 ? Math.min(left, Math.max(plan - cur, 0)) : Math.max(left, -cur);
                if (add == 0) continue;
                double now = round(cur + add);
                String st = now >= plan - 0.0001 ? "已完工" : (now <= 0 ? "待加工" : "在加工");
                jdbc.update("UPDATE dbo.wo_progress SET 完成数量=?, 状态=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                        now, st, user, id);
                left = round(left - add);
            }
        }
    }

    /** 手工重算某工单的任务完成量(按已审核报工重算;数据修复/对账用) */
    @Transactional
    public Map<String, Object> rebuild(String plNo, String user) {
        List<Map<String,Object>> targets = jdbc.queryForList(
                "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", plNo);
        int n = 0;
        for (Map<String,Object> target : targets) {
            long rowId = ((Number) target.get("id")).longValue();
            Map<String,Object> state = jdbc.queryForMap("SELECT pl_sl,rk_sl,[批次号],[工艺路线] FROM dbo.plang WHERE id=?", rowId);
            syncWorkOrderState(plNo, rowId, user);
            n += jdbc.update("UPDATE dbo.wo_progress SET asp_user2=?, asp_time2=GETDATE() WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'", user, rowId);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("重算工序数", n);
        out.put("更新行数", n);
        return out;
    }

    /** 工单总览:按 工序/工艺(成型/切炭/组装) 汇总(只读视图 v_wo_process_board) */
    public List<Map<String, Object>> board() {
        return jdbc.queryForList("SELECT 工序, 任务数, 待加工数, 在加工数, 已加工数, 计划量, 完成量, 未完成量,"
                + " 急单数, 涉及产线, ISNULL(最早计划完工,N'') AS 最早计划完工"
                + " FROM dbo.v_wo_process_board ORDER BY 工序");
    }

    /**
     * 可选工艺路线列表(**含工序序列**,供弹窗选择;2026-10-05 用户口径:路线多时下拉不现实 → 改弹窗)。
     *
     * <p>2026-10-16 用户口径「工艺路线需要被审核完成后才能被使用」:每条路线带上
     * 「审核状态」(已审核/未审核)，弹窗把未审核的置灰并说明原因;
     * 只读展示，选单的硬拦在后端 {@code QuickScheduleService.requireRouteAudited}。</p>
     *
     * <p>口径与 {@code bs_route.审核状态} 字段(触发器派生)一致：shr 非空 且
     * 未作废/未中止/非删除申请/非修改中 = 已审核；审批中(pending='Y')算未审核。</p>
     */
    public List<Map<String, Object>> routes() {
        return jdbc.queryForList(
                "SELECT r.工艺路线编码 AS 编码, MAX(ISNULL(r.工艺路线名称, N'')) AS 名称, COUNT(*) AS 工序数,"
                        // 审核状态:左连 ROUTE 的状态行(无状态行 = 从未走过审核流 = 未审核)
                        + " CASE WHEN MAX(CASE WHEN s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y'"
                        + "           AND ISNULL(s.stopped,'N')<>'Y' AND ISNULL(s.deleting,'N')<>'Y'"
                        + "           AND ISNULL(s.modify_state,'N')<>'Y' THEN 1 ELSE 0 END) = 1"
                        + "      THEN N'已审核' ELSE N'未审核' END AS 审核状态,"
                        + " STUFF((SELECT N'→' + x.工序名称 FROM dbo.bs_route x WHERE x.工艺路线编码 = r.工艺路线编码"
                        + "         AND ISNULL(x.asp_cancel,'N')<>'Y' AND ISNULL(x.工序名称,N'')<>N''"
                        + "         ORDER BY ISNULL(x.加工顺序,999) FOR XML PATH('')),1,1,N'') AS 工序序列"
                        + " FROM dbo.bs_route r"
                        + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = 'ROUTE' AND s.doc_no = r.工艺路线编码"
                        + " WHERE ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(r.工序名称,N'')<>N''"
                        + " GROUP BY r.工艺路线编码 ORDER BY r.工艺路线编码");
    }

    /**
     * **下一道工序 + 候选产线**(2026-10-05,方案第 2 步的统一口径):
     * 读视图 {@code v_wo_next_process}(= 该工单路线里第一个尚无已审核报工的工序),再取该工序功能下的启用产线。
     * 排产/调拨/工单详情共用这一处,避免再次出现"产线口径各写一套"。
     */
    public List<Map<String, Object>> nextProcess(List<String> plNos) {
        if (plNos == null || plNos.isEmpty()) return List.of();
        List<String> nos = plNos.stream().filter(x -> x != null && !x.isBlank()).map(String::trim).distinct().limit(200).toList();
        if (nos.isEmpty()) return List.of();
        String in = String.join(",", java.util.Collections.nCopies(nos.size(), "?"));
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT 单号, 工艺路线, ISNULL(下一道工序,N'') AS 下一道工序, ISNULL(生产车间,N'') AS 生产车间"
                        + " FROM dbo.v_wo_next_process WHERE 单号 IN (" + in + ")", nos.toArray());
        for (Map<String, Object> r : rows) {
            // 归口车间(2026-10-21 ProcessShop):装箱归组装 ⇒ 装箱的候选线是组装车间下的线,不是"装箱车间"
            // 2026-10-28:requiredShop 为 null(工序没登记固定车间 / 该车间没建线)⇒ 候选线 = 全部启用线,
            //   不再返回空列表(原先空列表 ⇒ 前端下拉一条都看不到,新工序无法调拨/排线)。
            String op = str(r.get("下一道工序"));
            String needShop = requiredShop(op, str(r.get("生产车间")));
            String shop = shopOf(op, str(r.get("生产车间")));
            String rt = String.valueOf(r.get("工艺路线"));
            r.put("生产车间", shop);
            r.put("候选产线", needShop == null ? allEnabledLines().stream()
                    .map(m -> String.valueOf(m.get("生产线"))).toList()
                    : jdbc.queryForList(
                    "SELECT 生产线 FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0"
                            + " AND ISNULL(生产车间,N'')=? ORDER BY ISNULL(排序,999), 生产线", String.class, shop));
            // 该路线的完整工序序列(按加工顺序):前端「工序/工艺」下拉直接按它出选项与顺序
            r.put("路线工序", rt.isBlank() || "null".equals(rt) ? List.of() : jdbc.queryForList(
                    "SELECT 工序名称 FROM dbo.bs_route WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " AND ISNULL(工序名称,N'')<>N'' ORDER BY ISNULL(加工顺序,999)", String.class, rt));
        }
        return rows;
    }

    /**
     * 该**工单行**的「当前工序」—— 与工单排产看板「当前工序」列 / 生产工单列表**同一口径**。
     *
     * <p>口径(2026-10-07 定、2026-10-15 收口到行级):预排台账 {@code wo_process_line} 里
     * **最后一道「已落实」**(工序序倒序)优先;台账缺失回落**本行** {@code plang.[当前工序]}。
     *
     * <p>2026-10-29 用户口径「调拨只能调拨到当前工序的产线中」:调拨守卫({@code WorkOrderTransferService})
     * 与调拨候选线都读这一处 —— 若各写一套 SQL,会出现「看板显示切炭、调拨却按成型判」的两套口径
     * (与 2026-10-05 的产线口径分叉同类事故)。
     *
     * @param plNo  工单号
     * @param rowId 工单行id(= {@code plang.id};唯一键 = 工单号 + 工单行)
     * @return 工序名;判不出(无台账且本行状态为空)返回 {@code null} = 不设限
     */
    public String currentProcess(String plNo, Long rowId) {
        if (!notBlank(plNo) || rowId == null) return null;
        List<String> ops = jdbc.queryForList(
                "SELECT TOP 1 工序 FROM dbo.wo_process_line"
                        + " WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + "   AND (工单行id=? OR 工单行id IS NULL) AND ISNULL(状态,N'')=N'已落实'"
                        + " ORDER BY ISNULL(工序序,999) DESC, id DESC", String.class, plNo.trim(), rowId);
        if (!ops.isEmpty() && notBlank(ops.get(0))) return ops.get(0).trim();
        List<String> fallback = jdbc.queryForList(
                "SELECT TOP 1 ISNULL([当前工序],N'') FROM dbo.plang WHERE id=?", String.class, rowId);
        return fallback.isEmpty() || !notBlank(fallback.get(0)) ? null : fallback.get(0).trim();
    }

    /**
     * 某道工序**可去的产线**(调拨候选线的唯一出处):与 {@link #nextProcess} 同一套软判据 ——
     * 认得的工序(成型/切炭/组装/装箱)且该车间真有启用线 ⇒ 只出该车间的线;
     * 其余(新工序、该车间没建线、工序为空)⇒ 全部启用线(不猜也不拦,见 {@link #requiredShop})。
     *
     * @param op        工序名;{@code null}/空 = 不设限
     * @param routeShop 路线登记的车间(自由文本,可空;只对"不认识的新工序"有意义)
     * @return {@code {工序, 限定车间, 产线:[{生产线,生产车间,日产能}]}};限定车间 = null 表示不设限
     */
    public Map<String, Object> lineScope(String op, String routeShop) {
        String needShop = requiredShop(op, routeShop);
        List<Map<String, Object>> lines = needShop == null ? allEnabledLines() : jdbc.queryForList(
                "SELECT 生产线, ISNULL(生产车间,N'') AS 生产车间, ISNULL(日产能,0) AS 日产能"
                        + " FROM dbo.bs_prod_line WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0"
                        + " AND ISNULL(生产车间,N'')=? ORDER BY ISNULL(排序,999), 生产线", needShop);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工序", op == null ? "" : op.trim());
        out.put("限定车间", needShop);
        out.put("产线", lines);
        return out;
    }

    /**
     * 工单详情(2026-10-05 **第三版**,用户口径修正):点开一张单**只看它走到哪一步**。
     *   · 表头 = 工单级(计划数量 = Σ 计划量 pl_sl;用户确认口径);
     *   · **工序步骤** = 按**报工**(scjl 已审核)统计标准五道工序(混料/成型/切炭/组装/装箱)的完工量,
     *     标出当前走到哪一步 —— 不再依赖工序任务(用户口径「把工序任务删除掉」);
     *   · 产出 = 最后一道有完工量的工序的完工量;进度 = 产出 / 计划数量。
     * 只读,不改任何数据。
     */
    public Map<String, Object> detail(String plNo) { return detail(plNo, null); }

    /**
     * 工单详情 —— **行级口径**(2026-10-10 用户口径:「同工单号的不同行除同源销售订单外无任何关联,
     * 追溯的每一段都必须按 (工单号, 工单行号) 唯一确定」)：
     * <p>传 rowId(=plang.id) 时,表头计划数量/批次号/报工量/工序步骤计划量 **全部换成该行**：
     * 计划数量 = 该行 pl_sl(**不再 Σ 全工单** —— 此前 GD-2026-10-0002 把 8 行加起来 16945);
     * 报工完成量锚 `scjl.gd_id → plang_pc.plang_id = 该行 id`(老数据无 gd_id 时按该行批次号兜底,
     * 与 {@link #reportedQty} 同一口径);逐道计划量 = 该行计划 × 该道换算率(与整单口径同一套换算,不另立)。
     * <p>不传 rowId = 整单聚合(**旧行为**,兼容工序任务页/生产排产等既有调用方)。
     */
    public Map<String, Object> detail(String plNo, Long rowId) {
        if (!notBlank(plNo)) throw new IllegalArgumentException("请提供工单号");
        String no = plNo.trim();
        List<Map<String, Object>> heads;
        if (rowId != null) {
            heads = jdbc.queryForList(
                    "SELECT TOP 1 p.pl_no AS 工单号, ISNULL(p.dm,N'') AS 产品编码, ISNULL(p.mc,N'') AS 产品名称,"
                            + " ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.khdm,N'') AS 客户,"
                            + " ISNULL(p.pl_sl,0) AS 计划数量,"
                            + " CONVERT(varchar(10), p.cp_date, 120) AS 交期,"
                            + " 1 AS 工单行数, 0 AS 异常计划量,"
                            + " ISNULL(p.[批次号],N'') AS 批次号, p.pl_xc AS 工单行号,"
                            + " ISNULL(p.[工艺路线],N'') AS 工艺路线, ISNULL(p.[完工状态],N'') AS 完工状态,"
                            + " ISNULL(p.[当前工序],N'') AS 表头当前工序, ISNULL(p.scx,N'') AS 排产产线"
                            + " FROM dbo.plang p WHERE p.id=? AND p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'", rowId, no);
            if (heads.isEmpty())
                throw new IllegalArgumentException("工单行不存在或已作废(工单号=" + no + ", 行id=" + rowId + ")");
        } else {
            heads = jdbc.queryForList(
                "SELECT TOP 1 p.pl_no AS 工单号, ISNULL(p.dm,N'') AS 产品编码, ISNULL(p.mc,N'') AS 产品名称,"
                        + " ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.khdm,N'') AS 客户,"
                        + " (SELECT ISNULL(SUM(g.pl_sl),0) FROM dbo.plang g WHERE g.pl_no=p.pl_no AND ISNULL(g.asp_cancel,'N')<>'Y') AS 计划数量,"
                        + " (SELECT CONVERT(varchar(10), MAX(g.cp_date), 120) FROM dbo.plang g WHERE g.pl_no=p.pl_no AND ISNULL(g.asp_cancel,'N')<>'Y') AS 交期,"
                        + " (SELECT COUNT(*) FROM dbo.plang g WHERE g.pl_no=p.pl_no AND ISNULL(g.asp_cancel,'N')<>'Y') AS 工单行数,"
                        + " (SELECT ISNULL(SUM(g.pl_sl),0) FROM dbo.plang g WHERE g.pl_no=p.pl_no AND ISNULL(g.asp_cancel,'N')<>'Y' AND ISNULL(g.pl_sl,0)>100000) AS 异常计划量,"
                        + " (SELECT TOP 1 ISNULL(g.[批次号],N'') FROM dbo.plang g WHERE g.pl_no=p.pl_no AND ISNULL(g.asp_cancel,'N')<>'Y' ORDER BY g.id) AS 批次号,"
                        + " ISNULL(p.[工艺路线],N'') AS 工艺路线, ISNULL(p.[完工状态],N'') AS 完工状态, ISNULL(p.[当前工序],N'') AS 表头当前工序,"
                        + " ISNULL(p.scx,N'') AS 排产产线"
                        + " FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y' ORDER BY p.id", no);
        }
        // 报工口径:每道工序的**完工量(只算已审核)**+ **待审量(草稿/未审核)**。
        // ⚠ 行级(2026-10-10):传 rowId 时锚 scjl.gd_id → plang_pc.plang_id = 该行(老数据无 gd_id 时按该行批次兜底),
        //   否则会把同工单其它行的报工算进来(实测:行6 的界面显示出行7 的 56000)。
        // 🔴 2026-10-16(用户报障「存在生产报工但工序进度不变蓝」):**待审量必须一起取出来**。
        //   此前本查询直接 `AND wgzt='Y'` 把草稿报工整个滤掉 ⇒ 同一弹窗里「完工数据」段(不过滤 wgzt)
        //   明明列出了这道工序的报工数量,工序步骤却按 0 着色 = 灰(未开始),两段自相矛盾。
        //   现:完工量仍只算已审(**完工/转序/结案口径不变,绝不让草稿冒充产量**),
        //   待审量单独出一列,只用来把该步判成「进行中」(蓝)并在描述里标注「待审」。
        //   `gd_id IS NULL` 一并改为 `ISNULL(gd_id,0)=0`:scjl.gd_id 默认约束是 ((0)) 且可空
        //   ⇒ 「未锚定」有 NULL 和 0 两种写法,只判 NULL 会漏(与 ScheduleBoardService 完工段/转序判据不一致)。
        //   行定位补**第③级 scjl.[工单行号]**:草稿报工还没审核 ⇒ gd_id 仍是 0(权威行键只在审核时写),
        //   但保存时 stampRowNo 已把 [工单行号] 落库 ⇒ 不加这一级,草稿就归属不到行、步骤条看不到它。
        //   三级优先级与 {@link WoReportService#reportRows} 一致:①gd_id ②[工单行号] ③批次号。
        List<Map<String, Object>> reps;
        if (rowId != null) {
            reps = jdbc.queryForList(
                    "SELECT ISNULL(s.gxdm,N'') AS 工序,"
                            + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN ISNULL(s.sl,0) ELSE 0 END) AS 完工量,"
                            + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN 0 ELSE ISNULL(s.sl,0) END) AS 待审量,"
                            + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN 1 ELSE 0 END) AS 报工单数,"
                            + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN 0 ELSE 1 END) AS 待审单数"
                            + " FROM dbo.scjl s LEFT JOIN dbo.plang_pc pc ON pc.id = s.gd_id"
                            + " WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                            + "   AND (pc.plang_id=?"
                            + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[工单行号],0)>0"
                            + "            AND ISNULL(s.[工单行号],0) = ISNULL((SELECT TOP 1 ISNULL(p.pl_xc,0) FROM dbo.plang p WHERE p.id=?),0))"
                            + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[工单行号],0)=0 AND ISNULL(s.[批次号],N'')="
                            + "            ISNULL((SELECT TOP 1 ISNULL(p.[批次号],N'') FROM dbo.plang p WHERE p.id=?), N'')))"
                            + " GROUP BY s.gxdm", no, rowId, rowId, rowId);
        } else {
            reps = jdbc.queryForList(
                    "SELECT ISNULL(gxdm,N'') AS 工序,"
                            + " SUM(CASE WHEN ISNULL(wgzt,'N')='Y' THEN ISNULL(sl,0) ELSE 0 END) AS 完工量,"
                            + " SUM(CASE WHEN ISNULL(wgzt,'N')='Y' THEN 0 ELSE ISNULL(sl,0) END) AS 待审量,"
                            + " SUM(CASE WHEN ISNULL(wgzt,'N')='Y' THEN 1 ELSE 0 END) AS 报工单数,"
                            + " SUM(CASE WHEN ISNULL(wgzt,'N')='Y' THEN 0 ELSE 1 END) AS 待审单数"
                            + " FROM dbo.scjl WHERE gldh=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " GROUP BY gxdm", no);
        }
        Map<String, Double> qty = new LinkedHashMap<>();
        Map<String, Double> pendQty = new LinkedHashMap<>();
        Map<String, Integer> cnt = new LinkedHashMap<>();
        for (Map<String, Object> r : reps) {
            String op = String.valueOf(r.get("工序")).trim();
            if (op.isEmpty()) continue;
            qty.put(op, num(r.get("完工量")));
            pendQty.put(op, num(r.get("待审量")));
            cnt.put(op, (int) num(r.get("报工单数")));
        }
        // 工序步骤口径(2026-11-08 抽出为 {@link #stepsSummary}):工单详情·追溯与
        //   生产工序进度看板(WorkOrderProgressService)共用同一份实现 —— 判定漂移过两次
        //   (各工序独立折算不累乘 / 四态含超产与待审 / 当前工序只认已审产出),两处必须同源。
        String route = String.valueOf(headObject(heads).getOrDefault("工艺路线", ""));
        double planQty = num(headObject(heads).get("计划数量"));
        // 整单详情仅在多行时另汇总成型计划。两个奇数行各有一根尾料，不能合在一起进整。
        Double moldTotal = rowId == null && num(headObject(heads).get("工单行数")) > 1
                ? processPlanQty(no, "成型") : null;
        Map<String, Object> summary = stepsSummary(routeLines(route), planQty, qty, pendQty, cnt, moldTotal);

        Map<String, Object> head = new LinkedHashMap<>();
        if (!heads.isEmpty()) head.putAll(heads.get(0));
        head.put("当前工序", summary.get("当前工序"));
        head.put("产出", summary.get("产出"));
        head.put("进度", summary.get("进度"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("表头", head);
        out.put("工序步骤", summary.get("工序步骤"));
        out.put("当前工序", summary.get("当前工序"));
        out.put("当前工序序", summary.get("当前工序序"));
        out.put("已完成步骤数", summary.get("已完成步骤数"));
        out.put("计划合计", summary.get("计划合计"));
        out.put("产出", summary.get("产出"));
        out.put("未完成合计", summary.get("未完成合计"));
        // 行级标识(2026-10-10):让界面能明说"看的是哪一行/是不是整单口径",不再让人误读
        out.put("追溯口径", rowId != null ? "按工单行" : "整单");
        if (rowId != null) {
            out.put("工单行号", head.get("工单行号"));
            out.put("批次号", head.get("批次号"));
            out.put("工单行id", rowId);
        }
        return out;
    }

    /**
     * 工艺路线工序行(工序名称 / 换算率)—— 工单详情·追溯与生产工序进度看板共用。
     *
     * <p>路线为空 / 无明细 → 回退标准五道 {@link #PROCESS_ORDER}(全部换算率=1),
     * 与原 detail() 内联实现一致。批量场景(看板)可按路线编码缓存本方法结果,避免逐行查库。
     */
    public List<Map<String, Object>> routeLines(String route) {
        List<Map<String, Object>> lines = new ArrayList<>();
        if (route != null && !route.isBlank() && !"null".equals(route)) {
            lines.addAll(jdbc.queryForList("SELECT 工序名称, ISNULL(换算率,1) AS 换算率 FROM dbo.bs_route"
                    + " WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(工序名称,N'')<>N''"
                    + " ORDER BY ISNULL(加工顺序,999)", route.trim()));
        }
        if (lines.isEmpty()) {
            for (String op : PROCESS_ORDER) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("工序名称", op);
                m.put("换算率", 1);
                lines.add(m);
            }
        }
        return lines;
    }

    /**
     * **工序步骤口径的唯一实现**(2026-11-08 从 {@link #detail} 抽出):工单详情·追溯
     * ({@link #detail})与生产工序进度看板({@link WorkOrderProgressService})共用,
     * 两处不可能再各写一套判定。
     *
     * <ul>
     *   <li>工序计划量(**该道**) = 本行排产数量 × **该工序自己的换算率**;
     *       ❌ **不逐道累乘** —— 旧实现逐道累乘让同一路线在两个页面显示不同数
     *       (用户 2026-10-07 口径「各个工序的换算率分开算」);</li>
     *   <li>换算率留空 / =1 = 沿用(不乘);路线无明细回退标准五道(率=1);</li>
     *   <li>状态四态:已完工(=) / 超产(>) / 进行中(已审 0&lt;完工&lt;计划,或只有待审)/ 未开始;</li>
     *   <li>待审量**不参与**达标判定(计划量封顶/转序/结案只看已审),只影响"是否已开始"的着色;</li>
     *   <li>当前工序 = **最后一道有已审产出**的工序(草稿不算,与 plang.当前工序 同口径);</li>
     *   <li>**不做成品收口**:产出取路线最后一道有完工量工序的完工量(允许超产),但
     *       **折成品**(÷ 该道换算率)后才与 {@code 计划合计}(成品口径)比 —— 2026-11-15 修口径混用,
     *       见方法内注释;</li>
     * </ul>
     *
     * @param basePlan 本工单行排产数量(各工序计划量的共同基数,成品口径)
     * @param qty      各工序**已审**完工量(键=工序名)
     * @param pendQty  各工序待审量(草稿,只作着色);可为 null
     * @param cnt      各工序已审报工单数;可为 null
     * @return 键:工序步骤 / 当前工序 / 当前工序序 / 已完成步骤数 / 计划合计 / 产出(成品口径) /
     *         产出工序口径 / 未完成合计 / 进度
     */
    public Map<String, Object> stepsSummary(String route, double basePlan,
            Map<String, Double> qty, Map<String, Double> pendQty, Map<String, Integer> cnt) {
        return stepsSummary(routeLines(route), basePlan, qty, pendQty, cnt);
    }

    /**
     * {@link #stepsSummary(String, double, Map, Map, Map)} 的重载:路线行已批量取好时用
     * (看板按路线缓存,避免逐行查 bs_route)。
     */
    public Map<String, Object> stepsSummary(List<Map<String, Object>> lines, double basePlan,
            Map<String, Double> qty, Map<String, Double> pendQty, Map<String, Integer> cnt) {
        return stepsSummary(lines, basePlan, qty, pendQty, cnt, null);
    }

    private Map<String, Object> stepsSummary(List<Map<String, Object>> lines, double basePlan,
            Map<String, Double> qty, Map<String, Double> pendQty, Map<String, Integer> cnt, Double moldTotal) {
        Map<String, Double> q = qty == null ? Map.of() : qty;
        Map<String, Double> pend0 = pendQty == null ? Map.of() : pendQty;
        Map<String, Integer> c = cnt == null ? Map.of() : cnt;
        List<Map<String, Object>> steps = new ArrayList<>();
        String cur = "";
        for (Map<String, Object> l : lines) {
            String op = String.valueOf(l.get("工序名称")).trim();
            // 当前工序 = 最后一道**有已审产出**的工序。
            //   ⚠ 只认已审量:plang.[当前工序](由 syncOneRowState 维护)同样只按已审报工推进
            //   ⇒ 这里若把草稿报工也算进去,弹窗的「当前工序」会与生产工单列表/工单状态打架。
            if (q.getOrDefault(op, 0d) > 0) cur = op;
        }
        int doneSteps = 0;
        for (int i = 0; i < lines.size(); i++) {
            String op = String.valueOf(lines.get(i).get("工序名称")).trim();
            double rate = num(lines.get(i).get("换算率"));
            if (rate <= 0) rate = 1;
            double stepPlan = moldTotal != null && "成型".equals(op)
                    ? moldTotal : round(FormingPlan.qty(op, basePlan, rate));
            double qv = q.getOrDefault(op, 0d);
            double pend = pend0.getOrDefault(op, 0d);
            String st = (stepPlan > 0 && qv > stepPlan) ? "超产"
                    : (stepPlan > 0 && qv >= stepPlan) ? "已完工"
                    : (qv > 0 || pend > 0) ? "进行中" : "未开始";
            boolean finished = "已完工".equals(st) || "超产".equals(st);
            if (finished) doneSteps++;
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("序", i + 1);
            s.put("工序", op);
            s.put("换算率", round(rate));
            s.put("完工量", round(qv));
            s.put("待审量", round(pend));               // 草稿/未审报工量(只作着色与提示,不计入产出/进度)
            s.put("计划量", stepPlan);                 // 该道**自己**的工序计划量(基数 = 本行排产数量)
            s.put("报工单数", c.getOrDefault(op, 0));
            s.put("当前", op.equals(cur));
            s.put("状态", st);
            // 完成标记(2026-10-16):前端**不要**再自己按状态字面量猜颜色 —— 超产=完成这件事
            //   只在后端一处判定,避免"报工 161/160 却不显绿"再次出现。
            s.put("已完成", finished);
            steps.add(s);
        }
        // 产出 = 路线里**最后一道有已审完工量**的工序的完工量(允许超产,不做成品收口)。
        // 🔴 2026-11-15 修口径混用:完工量是**工序口径**,而「计划合计」是**成品口径**(basePlan = pl_sl);
        //   原来直接 `outQty / basePlan` ⇒ 与上面步骤条(该道完工量/该道计划量)差 1/换算率 倍,
        //   实测 GD-2026-11-0028 行3209(成型率0.5、成型已审1):表头 产出1/计划50=**2%**,
        //   而步骤条 成型 1/25=**4%**,同一弹窗自相矛盾;换算率>1 的道(切炭 3.0)还会算出 >100%。
        //   现按 {@link ProcessFlow} 的「折成品」同一算法先把实绩折回成品(工序量 ÷ 该道换算率)再比,
        //   「产出」与「计划合计」同为单位(成品),进度 = 折成品产出 / 排产数量。
        //   工序口径的原始产出另给 产出工序口径(界面不显示,供探针/排障核对)。
        double outQty = 0;
        double outRate = 1;
        for (int i = lines.size() - 1; i >= 0; i--) {
            String op = String.valueOf(lines.get(i).get("工序名称")).trim();
            double qv = q.getOrDefault(op, 0d);
            if (qv > 0) {
                outQty = qv;
                double r = num(lines.get(i).get("换算率"));
                outRate = r > 0 ? r : 1;
                break;
            }
        }
        double outBase = FormingPlan.finished(cur, outQty, outRate, basePlan);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工序步骤", steps);
        out.put("当前工序", cur);
        out.put("当前工序序", indexOfProcess(cur));
        out.put("已完成步骤数", doneSteps);
        out.put("计划合计", round(basePlan));
        out.put("产出", round(outBase));                 // 成品口径(与计划合计可比)
        out.put("产出工序口径", round(outQty));            // 末道原始完工量(工序口径)
        out.put("未完成合计", round(Math.max(basePlan - outBase, 0)));
        out.put("进度", basePlan <= 0 ? 0 : Math.round(outBase / basePlan * 10000d) / 100d);
        return out;
    }

    /** 标准工序顺序(与《新系统产线命名.xlsx》的功能口径一致);工单未绑工艺路线时回退用它 */
    private static final String[] PROCESS_ORDER = {"混料", "成型", "切炭", "组装", "装箱"};

    /**
     * 某道工序的**换算后计划量**(报工封顶用) —— 口径与工单详情的工序步骤、快速排产 routeSteps 一致:
     *   **该道自己的计划量 = 基数 × 该道换算率**,❌ 不逐道累乘(见 detail() 里的口径说明)。
     * 未绑路线 / 路线无明细 → 返回基数(等价于全部率=1)。
     *
     * <p>⚠ 本方法只有 {@code plNo}(没有行键)⇒ 基数是 **Σ整单排产**,属**老数据兜底**:
     * 正常路径已按「工单号+工单行号」取该行排产 × 该行路线换算率(见 WoReportService.complete 的 rowPl/rowRate)。
     * 2026-10-15:顺带把这里的**逐道累乘**改成独立折算 —— 否则同一行不同页面/不同入口报出来的封顶值不一样。
     */
    public double processPlanQty(String plNo, String op) {
        if (!notBlank(plNo) || !notBlank(op)) return 0;
        if ("成型".equals(op.trim())) {
            double roots = 0;
            for (var line : jdbc.queryForList("""
                    SELECT p.pl_sl, MAX(r.换算率) AS rate FROM dbo.plang p
                    LEFT JOIN dbo.bs_route r ON r.工艺路线编码=p.工艺路线 AND r.工序名称=N'成型'
                      AND ISNULL(r.asp_cancel,'N')<>'Y'
                    WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y' GROUP BY p.id,p.pl_sl
                    """, plNo.trim())) {
                double rate = num(line.get("rate"));
                roots += FormingPlan.qty("成型", num(line.get("pl_sl")), rate > 0 ? rate : 1);
            }
            return round(roots);
        }
        Double total = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(pl_sl,0)),0) FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Double.class, plNo.trim());
        double base = total == null ? 0 : total;
        List<String> route = jdbc.queryForList(
                "SELECT TOP 1 ISNULL([工艺路线],N'') FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id",
                String.class, plNo.trim());
        String r = route.isEmpty() ? "" : route.get(0).trim();
        if (r.isEmpty()) return base;
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT 工序名称, ISNULL(换算率,1) AS 换算率 FROM dbo.bs_route WHERE 工艺路线编码=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(工序名称,N'')<>N'' ORDER BY ISNULL(加工顺序,999)", r);
        if (lines.isEmpty()) return base;
        for (Map<String, Object> l : lines) {
            if (!op.trim().equals(String.valueOf(l.get("工序名称")).trim())) continue;
            double rate = num(l.get("换算率"));
            if (rate <= 0) rate = 1;
            return round(base * rate);
        }
        return base;
    }

    /** 取表头行(工单级查询结果的第一行);查不到时给空 Map,避免 NPE */
    private static Map<String, Object> headObject(List<Map<String, Object>> heads) {
        return heads == null || heads.isEmpty() ? Map.of() : heads.get(0);
    }

    // ────────────────────── 工序—产线预排(2026-10-07:排产时**人工**一次选好全程线) ──────────────────────

    /**
     * **工序路线排线弹窗的数据**:该工单行要走的每一道工序 + 该道的换算后计划量 + 默认计划完工日期,
     * 外加**已有台账**(改线时回填)。
     *
     * <p>口径(2026-10-07 用户口径:唯一键 = **工单号 + 工单行号**):
     *   先定位到**具体工单行**(入参行id → 台账里的工单行id → 该工单首行),表头/路线/当前线/基数都取这一行;
     *   计划量 = 该行排产数量 × **该工序自己的换算率**(各道分开算,不累乘)。
     */
    public Map<String, Object> routeSteps(String plNo, Long lineId) {
        if (!notBlank(plNo)) throw new IllegalArgumentException("请提供工单号");
        String no = plNo.trim();
        // ① 定位工单行:行id → 台账已登记的工单行id → 该工单首行(唯一键 = 工单号 + 工单行)
        Long rowId = lineId;
        if (rowId == null) {
            List<Long> fromLedger = jdbc.queryForList("SELECT TOP 1 工单行id FROM dbo.wo_process_line"
                    + " WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y' AND 工单行id IS NOT NULL"
                    + " ORDER BY ISNULL(工序序,999), id", Long.class, no);
            if (!fromLedger.isEmpty()) rowId = fromLedger.get(0);
        }
        Map<String, Object> head = rowId != null
                ? (jdbc.queryForList("SELECT id, pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(dm,N'') AS 产品编码,"
                        + " ISNULL(mc,N'') AS 产品名称, ISNULL(gg,N'') AS 规格型号, ISNULL(jldw,N'') AS 生产单位,"
                        + " ISNULL(pl_sl,0) AS 排产数量, ISNULL(xq_sl,0) AS 需求数量, CONVERT(varchar(10), cp_date, 120) AS 交期,"
                        + " ISNULL([工艺路线],N'') AS 工艺路线, ISNULL(scx,N'') AS 当前线"
                        + " FROM dbo.plang WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", rowId)
                        .stream().findFirst().orElse(Map.of()))
                : Map.of();
        if (head.isEmpty()) {
            head = jdbc.queryForMap("SELECT TOP 1 id, pl_no, pl_xc, ISNULL([批次号],N'') AS 批次号, ISNULL(dm,N'') AS 产品编码,"
                    + " ISNULL(mc,N'') AS 产品名称, ISNULL(gg,N'') AS 规格型号, ISNULL(jldw,N'') AS 生产单位,"
                    + " ISNULL(pl_sl,0) AS 排产数量, ISNULL(xq_sl,0) AS 需求数量, CONVERT(varchar(10), cp_date, 120) AS 交期,"
                    + " ISNULL([工艺路线],N'') AS 工艺路线, ISNULL(scx,N'') AS 当前线"
                    + " FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", no);
            rowId = ((Number) head.get("id")).longValue();
        }
        String route = String.valueOf(head.get("工艺路线")).trim();
        // 计划数量的基数 = **所排工单行自己的排产数量**
        //   ⚠ 不能用整单合计:一个工单可能多行、且**各行的工艺路线可能不同**(实测 GD-2026-10-0002:
        //     行1/5/6/7 = GY-CB-STD、行2/3/4 = GY-2026-10-0003)⇒ 整单合计会把别的路线的量算进来。
        double baseQty = num(head.get("排产数量"));
        Map<String, Object> headOut = new LinkedHashMap<>(head);
        headOut.put("基数行", rowId);
        headOut.put("基数数量", baseQty);
        headOut.put("整单行数", jdbc.queryForObject("SELECT COUNT(*) FROM dbo.plang"
                + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, no));
        // 路线工序(加工顺序)+ 候选产线(该工序车间的启用线,带 今日负荷/日产能)
        List<Map<String, Object>> steps = new ArrayList<>();
        if (!route.isEmpty()) {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT ISNULL(工序名称,N'') AS 工序, ISNULL(生产车间,N'') AS 生产车间,"
                            + " ISNULL(换算率,1) AS 换算率, ISNULL(加工顺序,999) AS 工序序, ISNULL(工序编码,N'') AS 工序编码"
                            + " FROM dbo.bs_route WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " AND ISNULL(工序名称,N'')<>N'' ORDER BY ISNULL(加工顺序,999), id", route)) {
                double rate = num(r.get("换算率"));
                if (rate <= 0) rate = 1;
                // **各工序独立按自己的换算率折算**(2026-10-07 用户口径「各个工序的换算率分开算」):
                //   计划数量(工序 i) = 本行排产数量 × 该工序换算率;
                //   ❌ 不逐道累乘(否则 成型7×切炭2 会把切炭算成 14 倍,转序门槛也跟着虚高,完成报工也不转序)。
                Map<String, Object> s = new LinkedHashMap<>(r);
                // 归口车间(2026-10-21 ProcessShop):弹窗每道的候选线按它过滤 —— 装箱→组装,
                //   路线上的车间空着也照样只出组装车间下的线(此前空值 ⇒ 弹窗把全部产线都摆出来,
                //   装箱能被排到成型线)。
                // 2026-10-28 用户口径:「之后任意一个不是当前三个工序名称的工序也要能选产线」——
                //   只有 requiredShop 非 null(工序登记过固定车间 **且** 该车间真有启用线)才限定;
                //   否则 弹窗列**全部启用产线**(前端按「限定车间」这个开关决定,别在前端再猜)。
                String needShop = requiredShop(str(r.get("工序")), str(r.get("生产车间")));
                // 展示的车间与筛选口径同一处:硬归属 > 工序档案默认车间 > 路线 (2026-12-08)
                s.put("生产车间", shopOf(str(r.get("工序")), str(r.get("生产车间"))));
                s.put("限定车间", needShop != null);
                s.put("计划数量", round(FormingPlan.qty(str(r.get("工序")), baseQty, rate)));
                s.put("计划完工日期", head.get("交期"));
                // 参与排产标识(2026-12-08):false 的工序(投料)不进工单排产路线表,只报工 + 选初始排产线
                s.put("不排产", isUnscheduled(str(r.get("工序"))));
                steps.add(s);
            }
        }
        // 计划链(2026-10-29 用户口径):上一道「计划完工日期」= 下一道「计划开工日期」;
        //   首道默认今天(排产当天开工)。实际开工/实际完工另给:
        //   **实际开工 = 该道已审核报工的最早时间**(2026-10-30 用户口径「只有真报工才显示」;
        //   原口径取台账 落实时间,而 落实时间 曾被「建台账/排产」顺手写成当时时刻 ⇒ 没开工也显示开工),
        //   实际完工 = 该道已审报工的最大完工时间 —— 计划与实际本来就不一致,分开展示。
        String todayText = java.time.LocalDate.now().toString();
        String prevDue = null;
        for (Map<String, Object> s : steps) {
            s.put("实际完工", doneTimeText(no, rowId, str(s.get("工序"))));
            // 2026-11-18 第二轮:每道也带「实际开工」(首次报工时间),前端据此推导下一道的预计开工
            s.put("实际开工", startTimeText(no, rowId, str(s.get("工序"))));
            // 不排产工序(投料,2026-12-08):不排计划日期、不参与下一道的日期链
            //   —— 前端弹窗只显示参与排产的工序,投料的值只用于"初始排产线"区块。
            if (Boolean.TRUE.equals(s.get("不排产"))) {
                s.put("计划开工日期", null);
                s.put("计划完工日期", null);
                continue;
            }
            String start = prevDue == null ? todayText : prevDue;
            String due = str(s.get("计划完工日期"));
            // 逾期工单(交期已过)不能给「开工今天、完工昨天」这种自相矛盾的默认值 ⇒ 完工日拉到开工日
            if (due != null && java.time.LocalDate.parse(due).isBefore(java.time.LocalDate.parse(start))) due = start;
            s.put("计划开工日期", start);
            if (due != null) s.put("计划完工日期", due);
            prevDue = due == null ? start : due;
        }
        // 已有台账(未作废):改线时回填
        // 「实际开工」= **该道已审核报工的最早时间**(2026-10-30 用户口径「只有真报工才显示」),
        //   不再直接读 落实时间 —— 落实时间历史上被「建台账/排产」顺手写成当时时刻(见 ensureLedgerForWorkOrder
        //   与 preplanManual 的注释),那些是**假的实际开工**:实测 GD-2026-10-0229 工单 10-30 才建、
        //   却显示 11:22 实际开工,而该工单一条报工都没有。改成按报工事实取最早时刻,
        //   既修好新数据,也把存量脏时间一并"盖掉"(不需要改库)。
        List<Map<String, Object>> planned = jdbc.queryForList(
                "SELECT id, 工序, ISNULL(工序序,0) AS 工序序, ISNULL(计划生产线,N'') AS 计划生产线,"
                        + " ISNULL(实际生产线,N'') AS 实际生产线, ISNULL(计划数量,0) AS 计划数量,"
                        + " CONVERT(varchar(10), 计划开工日期, 120) AS 计划开工日期,"
                        + " CONVERT(varchar(10), 计划完工日期, 120) AS 计划完工日期,"
                        + " CONVERT(varchar(16), (SELECT MIN(COALESCE(s.kssj, s.wgsj, s.sc_date)) FROM dbo.scjl s"
                        + "    WHERE s.gldh = w.工单号 AND ISNULL(s.gxdm,N'') = ISNULL(w.工序,N'')"
                        + "      AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "      AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id = s.gd_id AND pc.plang_id = w.工单行id)"
                        + "           OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'')="
                        + "               (SELECT ISNULL([批次号],N'') FROM dbo.plang WHERE id = w.工单行id)))), 120) AS 实际开工,"
                        + " ISNULL(状态,N'') AS 状态"
                        + " FROM dbo.wo_process_line w WHERE w.工单号=? AND (? IS NULL OR w.工单行id=?)"
                        + " AND ISNULL(w.asp_cancel,'N')<>'Y' ORDER BY ISNULL(w.工序序,999), w.id", no, lineId, lineId);
        // ── 条7「排产带上次产线」(2026-10-25 定稿方案 v2)────────────────────────────────────
        // lastBasis(键=物料编码,用户拍板):
        //   · 【上次首道】键=plang_pc.dm(=本工单行 plang.dm);源=plang_pc 排产台账,
        //     过滤 未作废 且 scx 非空;排序=pl_date DESC,同分 plang_pc.id DESC;取=scx(上次首道线)。
        //   · 【上次各道】键=(plang.dm, wo_process_line.工序);源=wo_process_line 预排台账,
        //     过滤 台账未作废 且 工单行id 非空 JOIN plang.id 且 **plang 未作废**(作废工单的历史线不作数,
        //     2026-10-25 实测:不带该过滤 12 个组合、带 5 物料/14 组合为正式口径,_v4.sql H)
        //     且 COALESCE(NULLIF(实际生产线,N''),计划生产线,N'') 非空;
        //     排序=父工单 plang.pl_date DESC,同分 wo_process_line.id DESC;
        //     取=COALESCE(NULLIF(实际生产线,N''),计划生产线)(实际跑过的线优先,未落实取预排线)。
        //   ⚠ 排序键取舍留痕(冷读#5,类比【上线前改写】纪律,防后人当 bug 改回 asp_time1):
        //     plang_pc.pl_date 是 WorkOrderScheduleRecord.create 经 INSERT…SELECT 从 plang 复制的
        //     **转单日期**,不是排产动作时间 —— asp_time1 才是排入时间,但实测 430 行中 418 行 =
        //     2026-10-18 07:46 同分钟批量回填(tools/archive/_plan-verify-lastdefaults/_v4.sql I),不可用;
        //     pl_date 实测 468 行 0 空、2026-09-02~10-20 ⇒ 唯一可信排序键。
        //     ⇒ 口径实为「该物料最近一次**转出**的工单当前排的线」,老工单昨天刚重排不会因此变「最近」。
        //   预填判断(∈归口车间启用线、仅填空行)由前端 applyLineDefaults(frontend/src/business/routeDefaults.js)
        //   做;本服务 preplanManual 的 requiredShop/停用校验等守卫不受影响(2026-10-28 已收口成软判据)。
        String dm = String.valueOf(head.get("产品编码")).trim();
        List<Map<String, Object>> lastFirst = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(pc.scx,N'') AS 上次首道线, ISNULL(p.pl_no,N'') AS 工单号,"
                        + " CONVERT(varchar(10), pc.pl_date, 120) AS 日期"
                        + " FROM dbo.plang_pc pc LEFT JOIN dbo.plang p ON p.id = pc.plang_id"
                        + " WHERE ISNULL(pc.asp_cancel,'N') <> 'Y' AND ISNULL(pc.scx,N'') <> N''"
                        + "   AND ISNULL(pc.dm,N'') = ?"
                        + " ORDER BY pc.pl_date DESC, pc.id DESC", dm);
        List<Map<String, Object>> lastLines = jdbc.queryForList(
                "SELECT t.工序, t.上次生产线, t.工单号, t.日期 FROM ("
                        + " SELECT ISNULL(wl.工序,N'') AS 工序,"
                        + "        COALESCE(NULLIF(wl.实际生产线,N''), ISNULL(wl.计划生产线,N'')) AS 上次生产线,"
                        + "        ISNULL(p.pl_no,N'') AS 工单号, CONVERT(varchar(10), p.pl_date, 120) AS 日期,"
                        + "        ROW_NUMBER() OVER (PARTITION BY p.dm, wl.工序"
                        + "                          ORDER BY p.pl_date DESC, wl.id DESC) AS rn"
                        + " FROM dbo.wo_process_line wl"
                        + " JOIN dbo.plang p ON p.id = wl.工单行id AND ISNULL(p.asp_cancel,'N') <> 'Y'"
                        + " WHERE ISNULL(wl.asp_cancel,'N') <> 'Y'"
                        + "   AND COALESCE(NULLIF(wl.实际生产线,N''), ISNULL(wl.计划生产线,N''), N'') <> N''"
                        + "   AND ISNULL(p.dm,N'') = ?) t"
                        + " WHERE t.rn = 1 ORDER BY t.工序", dm);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("表头", headOut);
        out.put("工序步骤", steps);
        out.put("已排台账", planned);
        out.put("上次首道", lastFirst.isEmpty() ? Map.of() : lastFirst.get(0));
        out.put("上次产线", lastLines);
        return out;
    }

    /**
     * **排产 + 预排全程线**(2026-10-07 用户口径):排产时把整条工艺路线的每道工序**人工选好线**一次提交 ——
     *   · 首道线 = 工单级排产线(写 plang.scx + plang_pc 薄记录,复用 {@code ScheduleBoardService.assign});
     *   · 全路线写台账 {@code wo_process_line}:首道置「已落实」,其余「计划」,等前道报工完工后自动转序;
     *   · 幂等:先作废该工单旧台账再重写(改线 = 重新提交)。
     *
     * <p>守卫:每道都必须选线 · 线存在且未停用 · **线的生产车间必须等于该工序的归口车间**
     * ({@link ProcessShop}:装箱与组装同属组装车间;与选线口径一致)·
     * 工单未结案 · 未排产(scx 空;已排产的换线请先撤销排产)。
     *
     * @param steps [{工序, 生产线, 计划完工日期?(yyyy-MM-dd), 计划数量?(忽略,一律按换算率算)}]
     * @param team  排产班组(可空;写 plang.lb / plang_pc.lb)
     * @param planQty **排产数量**(2026-10-16 用户口径「实现排产数」;可空)。参考库口径
     *   (《参考库生产管理盘点》§3.1 数量链):`xq_sl 需求数量 → pl_sl 排产数量(人工给定、可改) → rk_sl 入库数量`。
     *   空 = 沿用该行现有排产数量、现值为 0(新结转刚放行)时取需求数量(旧口径「空=全排」);
     *   给了就按它写 plang.pl_sl(+ plang_pc 镜像)并**重算各道计划数量**。
     */
    @Transactional
    public Map<String, Object> preplanManual(String plNo, Long lineId, List<Map<String, Object>> steps, String team,
                                             Double planQty, String user) {
        if (!notBlank(plNo)) throw new IllegalArgumentException("请提供工单号");
        String no = plNo.trim();
        Map<String, Object> steps0 = routeSteps(no, lineId);
        Map<String, Object> head = steps0.get("表头") instanceof Map<?, ?> m ? castMap(m) : Map.of();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> route = (List<Map<String, Object>>) steps0.get("工序步骤");
        if (route.isEmpty()) throw new IllegalStateException("该工单未绑定工艺路线(或路线无工序明细),不能排线");
        if (steps == null || steps.size() != route.size())
            throw new IllegalArgumentException("必须为路线的每一道工序选好生产线(共 " + route.size() + " 道)");
        // ── 排产数量(2026-10-16 用户口径「实现排产数」;2026-10-07 改成工序路线排线时这个参数被移除了) ──
        //   参考库口径:pl_sl 是**排产确认量**,默认=需求数量、由排产员人工给定、可改(可小于需求=部分排产);
        //   本系统 pl_sl 落工单行 plang,并由 WorkOrderScheduleRecord 镜像进排产记录 plang_pc(追溯「排产数据」段)。
        double demandQty = num(head.get("需求数量"));
        double curQty = num(head.get("排产数量"));
        double qty = planQty != null ? round(planQty) : (curQty > 0 ? curQty : demandQty);
        if (!Double.isFinite(qty) || qty <= 0)
            throw new IllegalStateException("排产数量必须大于 0(本行需求数量 " + trimQty(demandQty) + ")");
        if (demandQty > 0 && qty > demandQty + 0.0001)
            throw new IllegalStateException("排产数量 " + trimQty(qty) + " 超过需求数量 " + trimQty(demandQty));
        // 逐道校验(按工序序对齐)
        List<Map<String, Object>> plan = new ArrayList<>();
        for (int i = 0; i < route.size(); i++) {
            Map<String, Object> rt = route.get(i);
            String op = String.valueOf(rt.get("工序")).trim();
            String shop = String.valueOf(rt.get("生产车间")).trim();
            Map<String, Object> given = null;
            for (Map<String, Object> s : steps) {
                if (op.equals(String.valueOf(s.get("工序")).trim())) { given = s; break; }
            }
            if (given == null) throw new IllegalArgumentException("工序「" + op + "」没有选生产线");
            String line = str(given.get("生产线"));
            if (line == null) throw new IllegalArgumentException("工序「" + op + "」没有选生产线");
            List<Map<String, Object>> ls = jdbc.queryForList(
                    "SELECT ISNULL(生产车间,N'') AS 生产车间, ISNULL(停用,0) AS 停用 FROM dbo.bs_prod_line"
                            + " WHERE 生产线=? AND ISNULL(asp_cancel,'N')<>'Y'", line);
            if (ls.isEmpty()) throw new IllegalArgumentException("生产线「" + line + "」不存在");
            if (num(ls.get(0).get("停用")) == 1) throw new IllegalArgumentException("生产线「" + line + "」已停用");
            String lineShop = String.valueOf(ls.get(0).get("生产车间"));
            // 工序↔产线的服务端校验(2026-10-05 起;2026-10-28 收口成**软判据**):
            //   归口车间的唯一口径在 ProcessShop(2026-10-21 用户口径「组装和装箱工序都是同样进入组装
            //   生产线才对」):装箱→组装,所以装箱能选组装车间下的组装线/装箱线,但选不了成型/切炭线。
            //   ⚠ 2026-10-28 用户口径「之后任意一个不是当前三个工序名称的工序,也要能选到生产线」⇒
            //   只有 requiredShop 非 null(工序登记过固定车间 **且** 该车间真有启用线)才校验;
            //   工序不在 ProcessShop 表里 / 它的车间一条线都没有 ⇒ **不拦**,任一条启用线都能保存
            //   (否则弹窗列不出线、这里又必拒 ⇒ 新工序永远排不进去)。
            String needShop = requiredShop(op, shop);
            if (needShop != null && !needShop.equals(lineShop == null ? "" : lineShop.trim()))
                throw new IllegalArgumentException("生产线「" + line + "」属于「" + lineShop + "」,与工序「" + op
                        + "」应进的「" + needShop + "」车间不一致(装箱与组装同属组装车间)");
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("工序", op);
            p.put("工序序", rt.get("工序序"));
            p.put("生产线", line);
            boolean unsched = isUnscheduled(op);
            p.put("不排产", unsched);
            // 计划数量 = **本次排产数量** × 该工序自己的换算率(各道分开算,不累乘)
            //   ⚠ 2026-10-16:基数改用本次排产数量(排产员在弹窗里给的那个),不再是 routeSteps 里按**旧** pl_sl
            //     算出来的值 —— 否则「排产数量 100 + 计划数量还是按 160 算」两边自相矛盾。
            double stepRate = num(rt.get("换算率"));
            if (stepRate <= 0) stepRate = 1;
            p.put("计划数量", round(FormingPlan.qty(op, qty, stepRate)));
            // 不排产工序(投料,2026-12-08 用户口径):只报工 + 选初始排产线,不排计划日期,
            //   也不占下一道的日期链(下一道参与排产的工序从今天/上一道排产工序的完工日算)。
            if (unsched) {
                p.put("计划开工日期", null);
                p.put("计划完工日期", null);
                plan.add(p);
                continue;
            }
            // 计划开工/完工(2026-11-18 第二轮用户口径;口径定义见 frontend/src/business/planChain.js 文件头):
            //   ① 计划开工 = **客户端给的开工日**(前端已按「本道实际开工 > 上一道实际开工 > 上一道计划完工」推导);
            //      没给才回落到上一道计划完工(老调用方兼容),再没有就是今天;
            //   ② 计划完工 = 客户端给的完工日(排产时**原来选择的日期**),不按上道完工/本道时长顺延;
            //   ③ 跨道不再要求「后道开工 ≥ 上道计划完工」—— 前道提前开工、量已流入时,后道开工本来就可以更早
            //      (2026-11-11 那条「下方的工序不能比上方的工序小」已由本轮事实推导取代);
            //      只保留「本道开工 ≤ 本道完工」这一条硬约束。
            String givenStart = str(given.get("计划开工日期"));
            String givenDue = str(given.get("计划完工日期"));
            // 🔴 2026-11-09 用户口径「计划开工日期不得大于计划完工日期」:客户端**明确给了**两个日期却倒挂 ⇒
            //   直接拒,不再静默纠正(前端两个排线弹窗已自动调平,这里只兜绕过前端的调用方)。
            if (givenStart != null && givenDue != null) {
                java.time.LocalDate gs;
                java.time.LocalDate gd;
                try {
                    gs = java.time.LocalDate.parse(givenStart);
                    gd = java.time.LocalDate.parse(givenDue);
                } catch (RuntimeException e) {
                    throw new IllegalArgumentException("工序「" + op + "」计划开工/完工日期格式应为 yyyy-MM-dd("
                            + givenStart + " / " + givenDue + ")");
                }
                if (gd.isBefore(gs))
                    throw new IllegalArgumentException("工序「" + op + "」计划开工日期不能晚于计划完工日期("
                            + givenStart + " → " + givenDue + ")");
            }
            // 上一道**参与排产**工序的计划完工(不排产工序不在日期链上,2026-12-08)
            String prevDue = null;
            for (int k = plan.size() - 1; k >= 0; k--) {
                if (!Boolean.TRUE.equals(plan.get(k).get("不排产"))) {
                    prevDue = str(plan.get(k).get("计划完工日期"));
                    break;
                }
            }
            String start = givenStart != null ? givenStart : prevDue;
            if (start == null) start = java.time.LocalDate.now().toString();
            String due = givenDue != null ? givenDue : str(rt.get("计划完工日期"));
            if (due == null) due = start;
            // 派生的完工早于开工(逾期单 / 老调用方没给完工)⇒ 拉到开工日;不再按原时长顺延(2026-11-18)
            if (java.time.LocalDate.parse(due).isBefore(java.time.LocalDate.parse(start))) due = start;
            p.put("计划开工日期", start);
            p.put("计划完工日期", due);
            plan.add(p);
        }
        // ① 工单级排产:首道线(复用现有排产口径;该行未排产才可排;该行已排产=改线,首道线必须仍是该行当前线)
        //   ⚠ 唯一键 = **工单号 + 工单行号**(2026-10-07 用户口径):排产/改线/转序都只作用这一行,
        //     同一工单其它行不受影响(实测踩过:用 DISTINCT scx 判整单 ⇒ 部分行已排产时误拦)。
        //   2026-12-08:首道线 = **第一道参与排产的工序**(投料不排产 ⇒ 首道线是成型线),
        //     投料自己的线只写投料台账行(供投料报工),不写 plang.scx / plang_pc。
        Object rowId = head.get("id");
        String curLine = head.get("当前线") == null ? "" : String.valueOf(head.get("当前线")).trim();
        Map<String, Object> firstSched = plan.stream()
                .filter(x -> !Boolean.TRUE.equals(x.get("不排产")))
                .findFirst().orElse(plan.get(0));
        String firstPlan = String.valueOf(firstSched.get("生产线"));
        // 不排产工序的初始排产线:已有报工后不允许改(报工记录按原线落,改线会对不上)
        if (!curLine.isEmpty() && rowId != null) {
            long rid = ((Number) rowId).longValue();
            for (Map<String, Object> p : plan) {
                if (!Boolean.TRUE.equals(p.get("不排产"))) continue;
                String op = String.valueOf(p.get("工序"));
                List<String> curLedger = jdbc.queryForList(
                        "SELECT TOP 1 ISNULL(计划生产线,N'') FROM dbo.wo_process_line"
                                + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND 工单行id=? AND 工序=?"
                                + " ORDER BY id DESC", String.class, rid, op);
                String oldLine = curLedger.isEmpty() || curLedger.get(0) == null ? "" : curLedger.get(0).trim();
                double reported = WoInspGate.reportedQty(jdbc, no, rid, op);
                if (reported > 0.0001 && !oldLine.isEmpty() && !oldLine.equals(str(p.get("生产线"))))
                    throw new IllegalStateException("工序「" + op + "」已有报工 " + trimQty(reported)
                            + ",不能改它的初始排产线(原线「" + oldLine + "」);请先处理报工单");
            }
        }
        if (curLine.isEmpty()) {
            Map<String, Object> assignRow = new LinkedHashMap<>();
            assignRow.put("加工单号", no);
            if (rowId != null) assignRow.put("行id", rowId);
            assignRow.put("生产线", firstPlan);
            assignRow.put("排产数量", qty);        // 2026-10-16:人工给定的排产数量(assign 写 plang.pl_sl + plang_pc 镜像)
            if (str(team) != null) assignRow.put("排产班组", str(team));
            // 计划开工/完工(2026-10-29):首道(第一道参与排产的工序)的计划开工日写 plang.st_date / plang_pc.st_date
            if (firstSched.get("计划开工日期") != null) assignRow.put("预开工日", firstSched.get("计划开工日期"));
            if (firstSched.get("计划完工日期") != null) assignRow.put("预完工日", firstSched.get("计划完工日期"));
            Map<String, Object> assigned = scheduleBoard.assign(List.of(assignRow), user);
            List<String> headFailed = castList(assigned.get("失败行"));
            if (!headFailed.isEmpty()) throw new IllegalStateException("工单排产失败:" + String.join("; ", headFailed));
        } else if (!curLine.equals(firstPlan)) {
            throw new IllegalStateException("首道线 = 该工单行当前排产线「" + curLine + "」;换线请先撤销该行排产再重排");
        } else {
            // 已排产行**只改排产数量**(2026-10-16:预排线弹窗里数量也可改;换线仍要求先撤销 —— 上面那句守卫)
            applyRowPlanQty(rowId, no, qty, user);
        }
        // ② 写台账(先作废**本工单行**的旧行;唯一键 = 工单号 + 工单行,不动同工单其它行)
        jdbc.update("UPDATE dbo.wo_process_line SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                + " WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y'"
                + "   AND ((? IS NULL AND 工单行id IS NULL) OR 工单行id=?)",
                user, no, rowId == null ? null : ((Number) rowId).longValue(),
                rowId == null ? null : ((Number) rowId).longValue());
        for (int i = 0; i < plan.size(); i++) {
            Map<String, Object> p = plan.get(i);
            boolean first = i == 0;
            jdbc.update("INSERT INTO dbo.wo_process_line (工单号, 工单行id, 工序, 工序序, 计划生产线, 实际生产线,"
                            + " 计划数量, 计划开工日期, 计划完工日期, 状态, 落实时间, asp_cancel, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,N'N',?,GETDATE())",
                    no, rowId == null ? null : ((Number) rowId).longValue(), p.get("工序"),
                    p.get("工序序") == null ? null : ((Number) p.get("工序序")).intValue(),
                    p.get("生产线"), first ? p.get("生产线") : null,
                    p.get("计划数量"),
                    p.get("计划开工日期") == null ? null : java.time.LocalDate.parse(String.valueOf(p.get("计划开工日期"))),
                    p.get("计划完工日期") == null ? null : java.time.LocalDate.parse(String.valueOf(p.get("计划完工日期"))),
                    // 落实时间(实际开工)= 留空(2026-10-30):排产只是"计划",不是"实际开工"。
                    //   原实现写 new java.util.Date() ⇒ 排产那一刻就成了实际开工,而它还是 JVM 本地时间,
                    //   与库 GETDATE()(UTC)差 8 小时。实际开工一律由 {@link #applyNextProcess} 在真转序时写。
                    first ? "已落实" : "计划", null, user);
            // ⚠ 2026-10-30 用户口径「把当前这个按日期均摊的功能删除,没啥用」:
            //   这里原有一句 autoFillDayPlan(按「计划开工~计划完工」把计划数量均摊进 wo_day_plan)。
            //   已删除 —— 日计划只由排产员在「生产工单 / 工单排产」两页的日期列里手工填、手工保存。
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工单号", no);
        out.put("排产产线", firstSched.get("生产线"));
        out.put("排产数量", qty);
        // 预排道数 / 计划线只算参与排产的工序(投料不排产,2026-12-08)
        out.put("预排道数", plan.stream().filter(x -> !Boolean.TRUE.equals(x.get("不排产"))).count());
        out.put("计划线", plan.stream().filter(x -> !Boolean.TRUE.equals(x.get("不排产")))
                .map(x -> x.get("工序") + ":" + x.get("生产线")).toList());
        return out;
    }

    /**
     * 已排产行**改排产数量**(2026-10-16 用户口径「实现排产数」;参考库口径 pl_sl = 人工给定、**可改**)。
     *
     * <p>写 {@code plang.pl_sl}(排产数量)+ {@code yl}(余量 = 需求 − 排产),再经
     * {@link WorkOrderScheduleRecord#sync} 同步进排产记录 {@code plang_pc}(追溯「排产数据」段 / 看板未交量的来源),
     * 最后留痕 {@code yj_usage_log}。数量没变则什么都不做(幂等)。
     *
     * <p><b>守卫</b>(改小不能把已经发生的事实盖掉):
     * <ul>
     *   <li>不得小于该行**已入库数量**(入库量不能超过排产量);</li>
     *   <li>不得小于该行**已审核报工量**(报工计划量按旧排产量算,改小会让台账/进度自相矛盾)。</li>
     * </ul>
     * 要改小到这些值以下,先处理报工/入库(弃审、作废)再改。
     */
    private void applyRowPlanQty(Object rowId, String no, double qty, String user) {
        if (rowId == null) return;
        Map<String, Object> cur = jdbc.queryForMap(
                "SELECT ISNULL(pl_sl,0) AS pl_sl, ISNULL(rk_sl,0) AS rk_sl FROM dbo.plang WHERE id=?", rowId);
        if (Math.abs(num(cur.get("pl_sl")) - qty) < 0.0001) return;          // 数量未变:不写库不留痕
        double rk = num(cur.get("rk_sl"));
        if (rk > qty + 0.0001)
            throw new IllegalStateException("排产数量 " + trimQty(qty) + " 小于该行已入库数量 " + trimQty(rk)
                    + ",不能改小(请先处理入库单)");
        // 已审报工量(锚 scjl.gd_id → plang_pc.plang_id;老数据 gd_id 为空时按本行批次号兜底)
        double done = num(jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(s.sl,0)),0) FROM dbo.scjl s"
                        + " WHERE ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "   AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id=s.gd_id AND pc.plang_id=?)"
                        + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'')="
                        + "            (SELECT ISNULL([批次号],N'') FROM dbo.plang WHERE id=?)))",
                Double.class, rowId, rowId));
        if (done > qty + 0.0001)
            throw new IllegalStateException("排产数量 " + trimQty(qty) + " 小于该行已完成报工量 " + trimQty(done)
                    + ",不能改小(请先处理报工单)");
        int n = jdbc.update("UPDATE dbo.plang SET pl_sl=?, yl=ISNULL(xq_sl,0)-?, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                qty, qty, user, rowId);
        if (n == 0) throw new IllegalStateException("工单行不存在:" + no);
        WorkOrderScheduleRecord.sync(jdbc, rowId, user);                     // 排产记录镜像(数量/余量同源)
        jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no)"
                        + " VALUES (?, ISNULL((SELECT real_name FROM yj_user WHERE username=?), ?),"
                        + " N'工单', N'快速排产', N'改排产数量', ?)",
                user, user, user, no);
    }

    /**
     * **按量流转(工序间按上一道已审完工量往下流)** —— 2026-11-11 用户拍板。
     *
     * <p>🔴 用户口径(原话):「是我当前第一个工序有500个计划完成量,那么当前我就应该有200个报工完成的
     * 数量后,第二个工序就能报工对应的200来源于上一道工序完成的报工数」。
     * 方案:`docs/plans/2026-11-03-工单部分量转序-按量流转-方案评估.md` 方案 A(P1)。
     *
     * <p>改造前后(判据从"全量"改"按量",仍然只看**数据**,不依赖"报工单审核"这个动作 —— 2026-10-17 口径保持):
     * <pre>
     *   前:该道已审报工量 ≥ 该道计划量 才置「已落实」、才切下一道线  ⇒ 部分完工卡死在后道外
     *   后:该道有流入量(上一道已审折成品 &gt; 0)就置「已落实」、补实际线;
     *       折成品做满(≥ 排产数量)置「已完工」;上游量被收回(弃审/作废)⇒ 回退「计划」
     * </pre>
     * 量的算式全部来自 {@link ProcessFlow}(唯一口径:两把尺子,先折成品再比,见该类注释)。
     *
     * <p>逐道处理(对**这一工单行**的预排台账 {@code wo_process_line}):
     * <ol>
     *   <li>无流入 ⇒ 「计划」;有流入未做满 ⇒ 「已落实」;折成品做满 ⇒ 「已完工」;</li>
     *   <li>补「实际生产线」:首次流入时取计划线;<b>计划线为空</b>或<b>车间配不上该工序</b>
     *       ({@link ProcessShop})⇒ 只提示"请人工派线",**不瞎派**;</li>
     *   <li>「落实时间」= 上一道实际完工时间(2026-10-29 口径);</li>
     *   <li>工单行兼容列(当前工序/当前工序完工量/完工状态/完工时间/scx)由本方法**唯一**写入:
     *       当前工序 = **最前未完工道**({@link ProcessFlow#currentOp});</li>
     *   <li>真的换线才写轨迹 {@code wo_transfer_log}:整道做满 = 「转序自动派线」,部分流入 = 「部分转序」。</li>
     * </ol>
     * 幂等:状态按数据 **set**(不是累加),重复/并发调用不会重复计数;无变化不写库。
     *
     * <p>调用方(判据同一个方法,区别只在"什么时候来看一眼"):
     * <ul>
     *   <li>① 报工单审核/审批/弃审/作废钩子 —— {@code ButtonService.runWoAuditHooks}、{@link #applyReport};</li>
     *   <li>② **看板/列表加载**({@link #advanceSatisfied}) —— 有报工量的行当场按量推进;</li>
     *   <li>③ 手机端/外部报工吸收({@code ExternalReportAbsorbService})及其定时任务。</li>
     * </ul>
     *
     * <p>⚠ 唯一键 = **工单号 + 工单行号**(2026-10-07 用户口径):只切**被报工的那一行**,
     * 同工单其它行原样不动;报工量也按该行统计(锚 {@code scjl.gd_id → plang_pc.plang_id})。
     */
    @Transactional
    public Map<String, Object> applyNextProcess(String plNo, Long lineId, String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工序", "");
        if (!notBlank(plNo)) return out;
        String no = plNo.trim();
        Long rowId = lineId;
        if (rowId == null) {   // 兜底:只给工单号时取该工单**已排产**的行(旧调用方兼容)
            List<Long> rs = jdbc.queryForList("SELECT TOP 1 id FROM dbo.plang WHERE pl_no=?"
                    + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(scx,N'')<>N'' ORDER BY id", Long.class, no);
            if (rs.isEmpty()) { out.put("提示", "该工单没有已排产的行"); return out; }
            rowId = rs.get(0);
        }
        final Long row = rowId;
        // 🔴 台账权威键 = **工单行id**(2026-10-15 用户口径「工单号+工单行号确定当前唯一工单」);
        //   {@code 工单号} 只是兼容/展示列 —— 存量里有 2026-10-10 早于「行级锚定」修好的行
        //   (实测 wo_process_line id=16/17/18:工单行id=123 指向 GD-2026-09-0049 行5,却存着
        //   工单号=GD-2026-10-0003),按 工单号=? 查会整行漏掉 ⇒ 这些行状态永远停在「已落实」,
        //   看板上被当成「待装箱」的活。故按 工单行id 查,只有老数据(工单行id IS NULL)才回落按工单号。
        //   存量订正见 tools/migrate-wo-ledger-rowid-align-20261112.sql;看板侧同口径见
        //   {@code ScheduleBoardService.ledgerOfRow}。
        List<Map<String, Object>> ledgers = jdbc.queryForList(
                "SELECT id, 工序, ISNULL(工序序,0) AS 工序序, ISNULL(计划生产线,N'') AS 计划生产线,"
                        + " ISNULL(实际生产线,N'') AS 实际生产线, ISNULL(计划数量,0) AS 计划数量,"
                        + " ISNULL(状态,N'计划') AS 状态"
                        + " FROM dbo.wo_process_line WHERE ISNULL(asp_cancel,'N')<>'Y'"
                        + "   AND (工单行id=? OR (工单行id IS NULL AND 工单号=?))"
                        + " ORDER BY ISNULL(工序序,999), id", row, no);
        // ⚠ 没有预排台账 ≠ 什么都不做:历史上大量工单行没排过线(正式库 400+ 行),它们**仍要**
        //   重算工单行的「当前工序 / 当前工序完工量 / 完工状态」(2026-11-11 前的 syncOneRowState 就是这样),
        //   只是台账那一段跳过。若在这里直接 return,这些工单报满后永远不会变成「生产完工」。
        Map<String, Map<String, Object>> ledgerOfOp = new LinkedHashMap<>();
        boolean hasLedger = !ledgers.isEmpty();
        if (!hasLedger) out.put("提示", "该工单行没有预排线(请在快速排产里排线)");
        for (Map<String, Object> lg : ledgers) {
            String op = nz(lg.get("工序"));
            if (!op.isEmpty()) ledgerOfOp.putIfAbsent(op, lg);
        }
        List<String> cs = jdbc.queryForList("SELECT TOP 1 ISNULL(scx,N'') FROM dbo.plang WHERE id=?", String.class, row);
        final String curLine = cs.isEmpty() || cs.get(0) == null ? "" : cs.get(0).trim();
        double plSl = plslOfRow(row);
        List<ProcessFlow.Step> flow = ProcessFlow.steps(jdbc, no, row, plSl, routeOfRow(row));
        int changed = 0;
        String prevOp = null;
        for (ProcessFlow.Step s : flow) {
            String prevOpForThis = prevOp;
            prevOp = s.op();
            Map<String, Object> lg = ledgerOfOp.get(s.op());
            if (lg == null) { out.put("提示", "工序(" + s.op() + ")没有预排线,请人工派线"); continue; }
            String want = s.state(plSl);
            String old = nz(lg.get("状态"));
            String planLine = nz(lg.get("计划生产线"));
            String actLine = nz(lg.get("实际生产线"));
            // 落实时间 = **上一道实际完工时间**(2026-10-29 口径);取不到用当前时间
            java.sql.Timestamp startedAt = prevOpForThis == null ? null : reportedDoneTime(no, row, prevOpForThis);
            if ("计划".equals(want)) {
                // 弃审/作废后量被收回 ⇒ 台账回退(按量流转必须能回退,否则账只会越漂越多)
                if (!"计划".equals(old) || !actLine.isEmpty()) {
                    jdbc.update("UPDATE dbo.wo_process_line SET 状态=N'计划', 实际生产线=NULL,"
                                    + " 落实时间=NULL, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                            user, lg.get("id"));
                    changed++;
                }
                continue;
            }
            // 有流入:补实际生产线。计划线为空 / 车间配不上 ⇒ 只提示,**不瞎派**(2026-10-21/10-28 口径)
            if (actLine.isEmpty()) {
                if (planLine.isEmpty()) {
                    out.put("提示", "工序(" + s.op() + ")未预排线,请人工派线");
                } else {
                    String needShop = requiredShop(s.op(), null);
                    if (needShop != null && !needShop.equals(shopOfLine(planLine))) {
                        out.put("提示", "工序(" + s.op() + ")的计划线「" + planLine + "」属于「" + shopOfLine(planLine)
                                + "」车间,与工序应进的「" + needShop + "」车间不一致;请撤销该行排产后重新排线");
                    } else {
                        actLine = planLine;
                    }
                }
            }
            if (!want.equals(old) || !actLine.equals(nz(lg.get("实际生产线")))) {
                // 落实时间兜底用**应用本地墙钟**,不用 GETDATE():库在 Docker(容器 TZ=UTC)时
                // GETDATE() 比北京时间慢 8 小时,首道的「实际开工」会显示成 8 小时前(2026-10-16 同款教训)。
                jdbc.update("UPDATE dbo.wo_process_line SET 状态=?, 实际生产线=NULLIF(?,''),"
                                + " 落实时间=COALESCE(落实时间, ?, ?), asp_user2=?, asp_time2=GETDATE()"
                                + " WHERE id=?",
                        want, actLine, startedAt,
                        java.sql.Timestamp.valueOf(java.time.LocalDateTime.now()), user, lg.get("id"));
                changed++;
            }
            out.put("工序", s.op());
            out.put("工单行id", row);
            out.put("完工量", s.done());
            out.put("计划量", s.planQty());
            out.put("可加工量", s.avail());
        }
        // ── ② 工单行兼容列(唯一写入点):当前工序 = **最前未完工道**,与看板/列表同口径 ──
        String curOp = ProcessFlow.currentOp(flow, plSl);
        if (curOp != null) {
            ProcessFlow.Step curStep = ProcessFlow.stepOf(flow, curOp);
            Map<String, Object> lg = ledgerOfOp.get(curOp);
            String toLine = lg == null ? "" : (nz(lg.get("实际生产线")).isEmpty()
                    ? nz(lg.get("计划生产线")) : nz(lg.get("实际生产线")));
            // 当前线跟随当前工序(调拨/日计划/打印/负荷仍按单值 scx)
            // ⚠ 2026-12-08:不排产工序(投料)的线**不写** scx —— 投料自己的线只用于报工记录;
            //   工单排产线/看板归集仍按第一道参与排产的工序(成型)。否则投料报工一推进,
            //   看板上的工单会被 scx 拽回投料线,与用户口径「看板里直接就是成型」冲突。
            if (!toLine.isEmpty() && !toLine.equals(curLine) && !isUnscheduled(curOp)) {
                jdbc.update("UPDATE dbo.plang SET scx=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?", toLine, user, row);
                jdbc.update("UPDATE dbo.plang_pc SET scx=?, asp_user2=?, asp_time2=GETDATE() WHERE plang_id=?", toLine, user, row);
                try {
                    jdbc.update("INSERT INTO dbo.wo_transfer_log (pl_no, plang_id, 从生产线, 从车间, 到生产线, 到车间, 数量, 原因,"
                                    + " asp_cancel, asp_user1, asp_time1, asp_time2)"
                                    + " VALUES (?,?,?,?,?,?,?,?,N'N',?,GETDATE(),GETDATE())",
                            no, row, curLine, shopOfLine(curLine), toLine, shopOfLine(toLine),
                            curStep == null ? 0 : curStep.avail(),
                            curStep != null && curStep.full(plSl) ? "转序自动派线" : "部分转序", user);
                } catch (Exception ignore) { /* 轨迹写入失败不阻断转序 */ }
                out.put("从生产线", curLine);
                out.put("到生产线", toLine);
            }
            ProcessFlow.Step last = flow.isEmpty() ? null : flow.get(flow.size() - 1);
            boolean prodDone = last != null && last.full(plSl);
            boolean started = flow.stream().anyMatch(x -> x.done() > 0);
            String prevState = nz(jdbc.queryForObject(
                    "SELECT ISNULL(完工状态,N'') FROM dbo.plang WHERE id=?", String.class, row));
            writeRowState(row, curOp, curStep == null ? 0 : curStep.done(), prodDone, started, user);
            if (prodDone) assignProductionBatch(row, no, user, prevState);
            out.put("完工状态", prodDone ? "生产完工" : (started ? "在制" : "未开工"));
        }
        out.put("当前工序", curOp == null ? "" : curOp);
        out.put("推进道数", changed);
        return out;
    }

    /** 工单行排产数量(pl_sl,成品口径) */
    private double plslOfRow(long rowId) {
        Double v = jdbc.queryForObject("SELECT ISNULL(pl_sl,0) FROM dbo.plang WHERE id=?", Double.class, rowId);
        return v == null ? 0 : v;
    }

    /** 工单行工艺路线编码(空串 = 用标准兜底路线) */
    private String routeOfRow(long rowId) {
        List<String> r = jdbc.queryForList(
                "SELECT ISNULL([工艺路线],N'') FROM dbo.plang WHERE id=?", String.class, rowId);
        return r.isEmpty() || r.get(0) == null ? "" : r.get(0).trim();
    }

    /** 写工单行状态列(当前工序/当前工序完工量/完工状态/完工时间) —— 全库**唯一**写入点 */
    private void writeRowState(long rowId, String curOp, double curQty, boolean prodDone, boolean started, String user) {
        // 🔴 2026-10-15 用户口径:「全部报工完成后**不应**变为已结案,员工看到的应是**完工**」⇒ 这里不动 ja
        // 🔴 完工时刻取应用本地墙钟(2026-10-16;GETDATE() 在 Docker(UTC) 下慢 8 小时)
        java.time.LocalDateTime doneAt = java.time.LocalDateTime.now();
        String state = prodDone ? "生产完工" : (started ? "在制" : "未开工");
        jdbc.update("UPDATE dbo.plang SET 当前工序=?, 当前工序完工量=?, 完工状态=?,"
                        + " 完工时间 = CASE WHEN ? = N'生产完工' THEN ISNULL(完工时间, ?) ELSE NULL END,"
                        + " asp_user2=?, asp_time2=? WHERE id=?",
                curOp, round(curQty), state, state, doneAt, user, doneAt, rowId);
    }

    /**
     * **看板/列表的「达标即转序」入口**(2026-10-17 用户口径「数据满足就进入下一个工序」)。
     *
     * <p>入参是**已经查出来的**明细行(看板 {@code /px/scheduleBoard/scheduled} 的返回行),
     * 其中「当前工序完工量 ≥ 当前工序计划量」的行 = 这一道已经做够了 ⇒ 当场按数据推进到下一道
     * (判据与报工审核钩子**同一个** {@link #applyNextProcess})。
     * 这样即使报工来自手机端(没有报工单、没人点审核),**只要有人看一眼看板,工单就进入下一个预排**。
     *
     * @return 是否发生了推进 —— 调用方据此**重新取一次明细**,让界面直接显示推进后的当前工序/产线
     */
    @Transactional
    public boolean advanceSatisfied(List<Map<String, Object>> rows, String user) {
        if (rows == null || rows.isEmpty()) return false;
        boolean changed = false;
        for (Map<String, Object> r : rows) {
            String state = r.get("生产状态") == null ? "" : String.valueOf(r.get("生产状态")).trim();
            if ("完工".equals(state) || "已结案".equals(state)) continue;   // 已完工/结案的行不再动
            // 2026-11-11 按量流转:触发条件由「这一道做够了(≥计划量)」改为「这一行已经有已审报工量」——
            //   部分完工(成型 200/500)也要当场把后道「已落实」并补可加工量,不能等做满。
            double done = num(r.get("当前工序完工量"));
            if (done <= 0) continue;
            Object rid = r.get("行id");
            String wo = str(r.get("加工单号"));
            if (wo == null || !(rid instanceof Number n)) continue;
            try {
                // applyNextProcess 自己会写工单行状态列(当前工序/完工量/完工状态)—— 无需再算一遍
                Map<String, Object> adv = applyNextProcess(wo, n.longValue(), user);
                if (adv != null && num(adv.get("推进道数")) > 0) changed = true;
            } catch (Exception e) {
                // 单行推进失败不影响看板加载(下一轮/下次刷新会再试)
                log.warn("[按量流转] 工单={} 行id={} 推进失败:{}", wo, rid, e.getMessage());
            }
        }
        return changed;
    }

    /**
     * 该**工单行**该道工序的已审核报工量(转序判据) —— **取数已下沉到 {@link WoInspGate#reportedQty}**
     * (2026-10-16 判据统一)。原来这里只有两级锚定(`pc.plang_id` + 「`gd_id=0` 时按批次」),
     * 在**悬空** `plang_pc` 上两个分支都落空:实测 `GD-2026-10-0007#1` 有 161 件成型报工,
     * 这里算出来是 0,而检验单门禁算出 161 ⇒ 「工序进度」与「门禁」对同一事实给出相反答案。
     * 统一后三处(工序进度 / 转序 / 检验单门禁)**永远同源**。
     * <p>⚠ 保留的小口径:{@code scjl.gd_id} 的默认约束是 {@code ((0))} 且可空,故「未锚定」要判
     * {@code ISNULL(gd_id,0)=0}(只判 NULL 会漏掉写 0 的那批)——这一条已在 WoInspGate 里实现。
     */
    private double reportedQty(String plNo, Long rowId, String op) {
        return WoInspGate.reportedQty(jdbc, plNo, rowId, op);
    }

    /**
     * 该道工序**已审报工的最大完工时间**(= 实际完工;没有则 null)。
     * 2026-10-29 用户口径「实际的开工日期要在当前实际的完工日期时间处进行」——
     * 转序时下一道的落实时间(实际开工)取上一道的这个方法,而不是"看板打开那一刻"。
     */
    private java.sql.Timestamp reportedDoneTime(String plNo, Long rowId, String op) {
        if (!notBlank(plNo) || !notBlank(op) || rowId == null) return null;
        List<java.sql.Timestamp> ts = jdbc.queryForList(
                "SELECT MAX(s.wgsj) AS t FROM dbo.scjl s"
                        + " WHERE s.gldh=? AND ISNULL(s.gxdm,N'')=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(s.wgzt,'N')='Y'"
                        + "   AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id=s.gd_id AND pc.plang_id=?)"
                        + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'')="
                        + "            (SELECT ISNULL([批次号],N'') FROM dbo.plang WHERE id=?)))",
                java.sql.Timestamp.class, plNo.trim(), op.trim(), rowId, rowId);
        return ts.isEmpty() ? null : ts.get(0);
    }

    /** 实际完工时间(展示文本 yyyy-MM-dd HH:mm;没有则 null) */
    private String doneTimeText(String plNo, Long rowId, String op) {
        java.sql.Timestamp t = reportedDoneTime(plNo, rowId, op);
        return t == null ? null
                : t.toLocalDateTime().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
    }

    /**
     * 该道工序**已审报工的最早时间**(= 实际开工;没有报工 ⇒ null)。
     *
     * <p>2026-11-18 第二轮用户口径「按照前一个的实际开工后存在的报工数给到这一个流程里的
     * 预计开工日期」——下一道的预计开工取**上一道首次报工**的日期,所以这里取 MIN
     * (报工的开始时间,老数据退到完工时间/单据日期),锚定规则与 {@link #reportedDoneTime} 完全一致。
     */
    private java.sql.Timestamp reportedStartTime(String plNo, Long rowId, String op) {
        if (!notBlank(plNo) || !notBlank(op) || rowId == null) return null;
        List<java.sql.Timestamp> ts = jdbc.queryForList(
                "SELECT MIN(COALESCE(s.kssj, s.wgsj, s.sc_date)) AS t FROM dbo.scjl s"
                        + " WHERE s.gldh=? AND ISNULL(s.gxdm,N'')=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(s.wgzt,'N')='Y'"
                        + "   AND (EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id=s.gd_id AND pc.plang_id=?)"
                        + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'')="
                        + "            (SELECT ISNULL([批次号],N'') FROM dbo.plang WHERE id=?)))",
                java.sql.Timestamp.class, plNo.trim(), op.trim(), rowId, rowId);
        return ts.isEmpty() ? null : ts.get(0);
    }

    /** 实际开工时间(展示文本 yyyy-MM-dd HH:mm;没有报工则 null) */
    private String startTimeText(String plNo, Long rowId, String op) {
        java.sql.Timestamp t = reportedStartTime(plNo, rowId, op);
        return t == null ? null
                : t.toLocalDateTime().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
    }

    // ⚠ 2026-10-30 已删除 autoFillDayPlan(按「计划开工~计划完工」把计划数量均摊成每日计划)。
    //   用户口径:「把当前这个按日期均摊的功能删除,没啥用」。日计划(wo_day_plan)现在只由
    //   「生产工单 / 工单排产」两页的日期列**手工填写 + 保存日排产**产生(见 WorkOrderDayPlanService.save)。

    /** 产线所属车间(取不到返回 null) */
    private String shopOfLine(String line) {
        if (!notBlank(line)) return null;
        List<String> s = jdbc.queryForList("SELECT TOP 1 ISNULL(生产车间,N'') FROM dbo.bs_prod_line"
                + " WHERE 生产线=? AND ISNULL(asp_cancel,'N')<>'Y'", String.class, line);
        return s.isEmpty() || s.get(0).isBlank() ? null : s.get(0);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> m) { return (Map<String, Object>) m; }

    @SuppressWarnings("unchecked")
    private static List<String> castList(Object o) {
        if (!(o instanceof List<?> l)) return List.of();
        List<String> out = new ArrayList<>();
        for (Object x : l) if (x != null) out.add(String.valueOf(x));
        return out;
    }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isBlank() || "null".equals(s) ? null : s;
    }

    /** 非空字符串(空/NULL → "")—— 按量流转里大量"是否为空"判断,避免 NPE(2026-11-11) */
    private static String nz(Object o) {
        if (o == null) return "";
        String s = String.valueOf(o).trim();
        return "null".equals(s) ? "" : s;
    }

    private static int indexOfProcess(String op) {
        for (int i = 0; i < PROCESS_ORDER.length; i++) if (PROCESS_ORDER[i].equals(op)) return i + 1;
        return 0;
    }

    /**
     * **撤回派工**(用户口径「要求实现可撤回」):任务退回「待加工」并清空生产线。
     * 已完工的任务不可撤回(需先弃审对应报工);可批量。
     */
    @Transactional
    public Map<String, Object> unassign(List<Object> ids, String user) {
        if (ids == null || ids.isEmpty()) throw new IllegalArgumentException("请先勾选要撤回派工的工序任务");
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        for (Object idObj : ids) {
            long id = ((Number) idObj).longValue();
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT 单据编号, 工序, ISNULL(状态,N'') AS 状态, ISNULL(生产线,N'') AS 生产线"
                                + " FROM dbo.wo_progress WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", id);
                if (rows.isEmpty()) throw new IllegalStateException("任务不存在或已作废");
                Map<String, Object> r0 = rows.get(0);
                if ("已完工".equals(String.valueOf(r0.get("状态")))) {
                    throw new IllegalStateException("已完工,撤回需先弃审对应报工");
                }
                if (String.valueOf(r0.get("生产线")).isBlank()) {
                    throw new IllegalStateException("尚未派工,无需撤回");
                }
                jdbc.update("UPDATE dbo.wo_progress SET 生产线=NULL, 状态=N'待加工', asp_user2=?, asp_time2=GETDATE()"
                        + " WHERE id=?", user, id);
                done.add(String.valueOf(r0.get("单据编号")) + "/" + r0.get("工序"));
            } catch (IllegalStateException e) {
                failed.add(id + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无任务可撤回:" + String.join("; ", failed));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("撤回行数", done.size());
        out.put("任务清单", done);
        out.put("失败行", failed);
        return out;
    }

    /**
     * 报工审核/弃审 → **回写工单状态**(2026-10-05 用户口径「报工需要能影响当前的工单情况」)。
     * 按该工单**工艺路线** + 已审核报工重算,落 plang 四列:
     * 当前工序 / 当前工序完工量 / 完工状态(未开工·在制·**生产完工**) / 完工时间。
     * 生产完工口径:路线**末道**工序完工量 ≥ Σ计划量(pl_sl);弃审后重算会自动退回并清完工时间。
     *
     * <p>🔴 2026-10-15 改**按行**(用户口径「工单号+工单行号确定当前唯一工单,各个工单的进程、
     * 流程追溯都这样实现,都需要这两个进行确定」):原实现整段按 {@code pl_no} 聚合,后果实测——
     * 给行7 报工 56000 后,该工单**8 行全部**被写成「在制/切炭」(连没报过工的行1~行6、行8 也一样),
     * 且路线取的是**整单首条**非空路线(行2/3/4 的路线与行1/5/6/7/8 不同 ⇒ 状态按错的路线算)。
     * 现:每行按**自己的**路线 + **自己的**已审报工量重算,只写该行。
     *
     * @param plNo  工单号
     * @param rowId 工单行id(plang.id);传 null 时退回整单口径(旧调用方兼容)
     */
    @Transactional
    public void syncWorkOrderState(String plNo, Long rowId, String user) {
        if (!notBlank(plNo)) return;
        String no = plNo.trim();
        // 目标行:给了 rowId 就只算这一行;没给则**逐行**各算各的(不再整单一把刷)
        List<Map<String, Object>> targets;
        if (rowId != null) {
            targets = jdbc.queryForList(
                    "SELECT id, ISNULL(pl_sl,0) AS pl_sl, ISNULL(rk_sl,0) AS rk_sl,"
                            + " ISNULL([批次号],N'') AS 批次号, ISNULL([工艺路线],N'') AS 工艺路线,"
                            + " ISNULL(完工状态,N'') AS 原完工状态, ISNULL(ja,'N') AS 原结案"
                            + " FROM dbo.plang WHERE id=? AND pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", rowId, no);
        } else {
            targets = jdbc.queryForList(
                    "SELECT id, ISNULL(pl_sl,0) AS pl_sl, ISNULL(rk_sl,0) AS rk_sl,"
                            + " ISNULL([批次号],N'') AS 批次号, ISNULL([工艺路线],N'') AS 工艺路线,"
                            + " ISNULL(完工状态,N'') AS 原完工状态, ISNULL(ja,'N') AS 原结案"
                            + " FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", no);
        }
        for (Map<String, Object> t : targets) {
            syncOneRowState(((Number) t.get("id")).longValue(), t, no, user);
        }
    }

    /**
     * 单行状态重算(工序进度/完工状态) —— **2026-11-11 按量流转后由 {@link #applyNextProcess} 统一承载**:
     * 台账状态 + 工单行兼容列只有一个写入点,这里不再重复算一遍(此前两处各写一套,
     * 且成品/工序口径错配会把"没做满"误判成"做满",见 2026-11-03 评估 §1.2)。
     */
    private void syncOneRowState(long id, Map<String, Object> t, String no, String user) {
        applyNextProcess(no, id, user);
    }

    /** 首次进入生产完工时生成当天生产批次；工单行 id 是唯一身份，重算/重审复用已有批次。 */
    private void assignProductionBatch(long rowId, String workOrder, String user, String prevState) {
        String today = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        int changed = jdbc.update("UPDATE dbo.plang SET [批次号]=COALESCE(NULLIF([批次号],N''),?),"
                        + " asp_user2=?, asp_time2=GETDATE() WHERE id=? AND pl_no=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(完工状态,N'')=N'生产完工'",
                today, user, rowId, workOrder);
        if (changed != 1) return;
        jdbc.update("UPDATE pc SET pc.[批次号]=p.[批次号],pc.asp_user2=?,pc.asp_time2=GETDATE()"
                        + " FROM dbo.plang_pc pc JOIN dbo.plang p ON p.id=pc.plang_id"
                        + " WHERE p.id=? AND ISNULL(pc.asp_cancel,'N')<>'Y'", user, rowId);
        jdbc.update("UPDATE dbo.wo_progress SET [批次号]=p.[批次号],asp_user2=?,asp_time2=GETDATE()"
                        + " FROM dbo.wo_progress w JOIN dbo.plang p ON p.id=w.工单行id"
                        + " WHERE w.工单行id=? AND ISNULL(w.asp_cancel,'N')<>'Y'", user, rowId);
        jdbc.update("UPDATE dbo.scjl SET [批次号]=p.[批次号],asp_user2=?,asp_time2=GETDATE()"
                        + " FROM dbo.scjl s JOIN dbo.plang_pc pc ON pc.id=s.gd_id"
                        + " JOIN dbo.plang p ON p.id=pc.plang_id"
                        + " WHERE p.id=? AND ISNULL(s.asp_cancel,'N')<>'Y'", user, rowId);
        // ★ 本行**第一次**进入生产完工(原状态不是完工)⇒ 回填首件检验单(2026-10-16 第二轮用户口径:
        //   「让生产日期根据当前的生产工单完成首批次后进行回填…检验单是绑定工单号的…批次号是完工时
        //     自动生产的」)。回填内容 = 该行完工当日(生产日期)+ 该行批次号,只填检验单上的空格。
        if ("生产完工".equals(prevState)) return;      // 重算/重审/再次报工:已在完工态,不重复回填
        int n = FirstInspBackfill.backfillOnFirstBatch(jdbc, rowId, workOrder, user);
        if (n > 0) {
            log.info("[首件检验] 工单 {} 行 {} 第一批完工(批号 {}) ⇒ 回填生产日期/批号 {} 张首件检验单",
                    workOrder, rowId, today, n);
        }
    }

    /**
     * 结案重算(**按工单行**:工单号 + 工单行号) —— 用户口径 2026-10-15:
     * 「当最后**组装成品检验完成入库后**才显示结案」。
     *
     * <p>判据(两个都满足才 ja='Y',任一不满足回 'N'):
     * <ol><li>该行的**组装成品检验单已审核通过**(qc_asm_insp_head 存活 + yj_doc_status.shr 非空且未作废/中止);
     *     行级取 工单行号=本行,老检验单没有行号列时退回该行产生的报工单号;</li>
     * <li>**入库数量达标**:rk_sl ≥ pl_sl(排产数量,>0)。</li></ol>
     *
     * <p>⚠ 只在**入库单 / 组装成品检验单**的审核与弃审时调用(见 ManuWritebackService / ButtonService),
     * 不做全库批量重算 —— 这样存量里人工结案的单不会因为本次改动被莫名打开,行为只在该两事件上改变。
     *
     * @return 该行重算后的 ja 值
     */
    @Transactional
    public String syncCloseState(long rowId, String user) {
        List<Map<String, Object>> rs = jdbc.queryForList(
                // 2026-12-09 补工单:补产计划量也算进结案闭环(见 PlangClose.replenishedQty)——
                //   欠产行(入库 900 / 排产 919)建了补工单后,原单才允许自动结案。
                "SELECT p.id, p.pl_no, ISNULL(p.pl_xc,0) AS xc, ISNULL(p.pl_sl,0) AS pl_sl, ISNULL(p.rk_sl,0) AS rk_sl,"
                        + " ISNULL(p.[批次号],N'') AS 批次号,"
                        + " (SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc"
                        + "   WHERE ISNULL(rc.[是否补工单],N'N')=N'Y' AND rc.[补工单来源行id]=p.id"
                        + "     AND ISNULL(rc.asp_cancel,'N')<>'Y') AS 补产数量"
                        + " FROM dbo.plang p WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'",
                rowId);
        if (rs.isEmpty()) return null;
        Map<String, Object> r = rs.get(0);
        String no = String.valueOf(r.get("pl_no"));
        int xc = ((Number) r.get("xc")).intValue();
        double plan = num(r.get("pl_sl"));
        double inQty = num(r.get("rk_sl"));
        double replenishQty = num(r.get("补产数量"));
        String batch = String.valueOf(r.get("批次号"));
        boolean inOk = plan > 0 && inQty + replenishQty >= plan - 0.0001;
        // 组装成品检验:存活 + 已审核(shr 非空)+ 未作废/中止
        Integer asm = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.qc_asm_insp_head h"
                        + " JOIN dbo.yj_doc_status s ON s.panel_code='QC_ASM_INSP' AND s.doc_no=h.[单据编号]"
                        + " WHERE h.[工单号]=? AND ISNULL(h.asp_cancel,'N')<>'Y'"
                        + "   AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'"
                        // 行级:检验单带本行行号;2026-10-15 前的老单无行号,退回按本行批次
                        // ⚠ 批次兜底**必须要求批次非空** —— 否则两边批次都是空串时 `'' = ''` 恒真,
                        //   会误命中任意一张"无行号且无批次"的旧检验单 ⇒ 把没检验的工单错误结案(2026-10-15 自查发现)
                        + "   AND (ISNULL(h.[工单行号],0) = ?"
                        + "        OR (ISNULL(h.[工单行号],0) = 0 AND ISNULL(h.[批次号],N'') <> N''"
                        + "            AND ISNULL(h.[批次号],N'') = ?))",
                Integer.class, no, xc, batch);
        boolean asmOk = asm != null && asm > 0;
        String ja = (asmOk && inOk) ? "Y" : "N";
        jdbc.update("UPDATE dbo.plang SET ja=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?", ja, user, rowId);
        WorkOrderScheduleRecord.sync(jdbc, rowId, user);
        return ja;
    }

    /**
     * 结案重算(整单入口:该工单**每一个未作废行**各算各的)。供只拿到工单号的调用方使用。
     */
    @Transactional
    public void syncCloseStateByOrder(String plNo, String user) {
        if (!notBlank(plNo)) return;
        for (Long id : jdbc.queryForList(
                "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY pl_xc, id",
                Long.class, plNo.trim())) {
            syncCloseState(id, user);
        }
    }

    /**
     * 报工审核/弃审 → 工单状态重算(整单口径入口;内部已改为逐行各算各的)。
     * 保留此重载供旧调用方使用。
     */
    @Transactional
    public void syncWorkOrderState(String plNo, String user) {
        syncWorkOrderState(plNo, null, user);
    }

    /** 报工行 → 工单行id(plang.id):经 gd_id(=plang_pc.id)锚定;老数据按(工单号+批次号)恰命中 1 行兜底 */
    private Long rowIdOfReport(String wo, double gdId, String batch) {
        if (gdId > 0) {
            List<Long> r = jdbc.queryForList(
                    "SELECT TOP 1 pc.plang_id FROM dbo.plang_pc pc"
                            + " JOIN dbo.plang p ON p.id = pc.plang_id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " WHERE pc.id=?", Long.class, (long) gdId);
            if (!r.isEmpty() && r.get(0) != null) return r.get(0);
        }
        if (batch != null && !batch.isBlank()) {
            List<Long> r = jdbc.queryForList(
                    "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL([批次号],N'')=?"
                            + " AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", Long.class, wo, batch);
            if (r.size() == 1) return r.get(0);
        }
        return null;
    }

    private static boolean notBlank(String s) { return s != null && !s.isBlank(); }
    private static Object blankToNull(Object o) { return (o == null || String.valueOf(o).isBlank()) ? null : o; }
    private static double num(Object o) {
        if (o == null || String.valueOf(o).isBlank()) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o)); } catch (NumberFormatException e) { return 0; }
    }
    private static double round(double v) { return Math.round(v * 10000.0) / 10000.0; }
    /** 数量按人看的写法(去尾零:160.0 → 160,160.5 → 160.5)——用于报错/回执文案 */
    private static String trimQty(double v) {
        return java.math.BigDecimal.valueOf(round(v)).stripTrailingZeros().toPlainString();
    }
}
