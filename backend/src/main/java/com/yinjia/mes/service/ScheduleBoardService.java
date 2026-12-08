package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/**
 * 排产域服务(2026-09-23 纠偏后服务两个页面;2026-09-27 快速排产切 plang 单轨):
 * <ul>
 *   <li>快速排产(ScheduleBoard.vue,原「排产工作台」):{@link #pending}/{@link #stats}/{@link #assign}/{@link #unassign}/{@link #today}
 *       ——**数据源=参考库工单表 plang**(转工单直落 plang,无需审核即入池):待排产池(产线空·未结案)
 *       → 选产线(档案下拉,带当日负荷)→ 单笔/批量排入(写 plang.scx/st_date/cp_date/lb班组)→ 撤销回池;</li>
 *   <li>工单排产看板(WorkOrderBoard.vue):{@link #linesSummary}/{@link #scheduled}/{@link #reassign}
 *       ——plang 单轨(plang_pc×plang);{@link #trace} 追溯同口径。
 *       「转领料」(按默认 BOM×排产数量生成领料单草稿)已随 BOM 下架移除(2026-10-04)。</li>
 * </ul>
 *
 * <p>池口径(2026-09-27 plang 版):**未指派产线(scx 空)·未作废·未结案**的工单行(转工单时已过
 * 销售订单严格已审核闸门,故不再要求 yj_doc_status)。回执含该线 当日负荷/日产能/超载提示——
 * **只提示不拦截**(排产人工拍板口径)。换线=撤销+重排。
 */
@Service
public class ScheduleBoardService {

    private final JdbcTemplate jdbc;

    /** 工序档案「参与排产」列是否已就绪(迁移未跑 ⇒ 按旧口径:全部工序参与排产) */
    private Boolean opScheduleCol;

    /**
     * 工序档案「参与排产」列是否可用(懒加载一次)。列不存在时返回 false,
     * 所有「排除不排产工序」的 SQL 片段退化为空串 —— 旧库/未跑迁移时行为与改造前一致。
     */
    private boolean hasOpScheduleColumn() {
        if (opScheduleCol == null) {
            Integer n = jdbc.queryForObject(
                    "SELECT ISNULL(COL_LENGTH('dbo.bs_op', N'参与排产'), 0)", Integer.class);
            opScheduleCol = n != null && n > 0;
        }
        return opScheduleCol;
    }

    /**
     * 「不参与排产」工序的 SQL 排除片段(2026-12-08 用户口径)。
     *
     * <p>投料这类工序(工序档案 参与排产=否)仍然留在工艺路线/预排台账里供报工与按量流转,
     * 但**不进工单排产看板**:当前工序/本线排产数量/本线工序任务都跳过它们,
     * 工单直接显示在第一道参与排产的工序(成型)上。生产工单列表/工序进度仍按
     * {@code plang.当前工序} 显示投料,两套口径互不影响。
     *
     * @param opExpr 工序名的 SQL 表达式(如 {@code w.工序} / {@code r0.工序名称} / {@code x.工序})
     */
    private String notUnscheduled(String opExpr) {
        if (!hasOpScheduleColumn()) return "";
        return " AND NOT EXISTS (SELECT 1 FROM dbo.bs_op o"
                + " WHERE ISNULL(o.asp_cancel,'N')<>'Y' AND ISNULL(o.是否停用,0)=0"
                + "   AND ISNULL(o.参与排产,1)=0 AND o.工序名称 = " + opExpr + ")";
    }

    /**
     * 「该工单行**已完成生产**」的判据(plang.完工状态,由 ProcessTaskService 在**全部报工达标**时置位):
     * 生产完工 / 已完工。**与入库无关** —— 入库是仓库的事,不改变"这条线已经没活了"。
     *
     * <p>2026-10-16 用户口径「当前生产工单完工后…需要实现当前完工后组装内没有当前生产工单」:
     * 末道(组装)完工后**没有下一道可转序**,`scx` 会一直停在组装线 ⇒ 旧口径下这条工单永远算在
     * 组装线的未交量/负荷里、且一直挂在「未完工」页签。凡"这条线还有多少活"的口径一律剔除本态。</p>
     *
     * <p>2026-10-20:表达式收口到 {@link PlangDone}(与生产工单列表、首页看板、首件选工单同一份口径)。</p>
     */
    private static final String DONE_ROW = PlangDone.done("p");

    /**
     * **「已结案 / 未结案」的唯一口径**(2026-10-18):{@link PlangClose}。
     *
     * <p>起因:{@code plang.ja} 手机端小程序/参考库也能直写,现场出现过「扫码报工后其余工单全部变成已结案」
     * —— 而 MES 自己的结案一定"入库 ≥ 排产"且写 {@code yj_usage_log}。裸信 ja 会让待排产池、
     * 产线负荷、看板把这类行当成已结案而"消失"。
     * 现统一按 {@link PlangClose#closed(String)} 判定(**只读**):ja=Y 且(入库≥排产 或 参考库时代号段)。
     * 一个字都不写外部程序的数据 ⇒ 不影响小程序自身。
     */
    private static final String CLOSED = PlangClose.closed("p");
    /** 「未结案」= NOT {@link #CLOSED} */
    private static final String NOT_CLOSED = PlangClose.notClosed("p");

    /**
     * **本工单行自己的订单占用合计**(2026-10-30):form_flow_link 按 `工单号#行号` 命中,
     * 兼容 2026-10-14 那批历史 `工单号#行号#批次号` 键(现行写入方 {@code QuickScheduleService.linkLine}
     * 写的是两段键,切单拆账/余量都必须两种都能认)。
     */
    private static final String ROW_USED = "(SELECT SUM(l.linked_quantity) FROM form_flow_link l"
            + " WHERE l.target_panel_code='PLANG' AND l.target_form_no=p.pl_no"
            + " AND (l.target_line_key = p.pl_no + N'#' + CONVERT(nvarchar(20), ISNULL(p.pl_xc,0))"
            + "      OR l.target_line_key LIKE p.pl_no + N'#' + CONVERT(nvarchar(20), ISNULL(p.pl_xc,0)) + N'#%')"
            + " AND l.link_status='ACTIVE')";

    /**
     * **「余量」的唯一口径 = 行级**(2026-10-30):本工单行需求 − **本工单行自己**的占用,不足 0 记 0。
     *
     * <p>🔴 为什么改:原口径是「本行需求 − **整条订单行**占用」。切单把一张工单行拆成父子两行后,
     * 两行仍去减整条订单行的占用(订单行 100)⇒ 父 90−100=−10、子 10−100=−90,「余量」变负数
     * (2026-10-30 用户报障:截图 −10/−90/−200)。切单同时把占用链按行拆账
     * ({@code WorkOrderSplitService.splitLink}),行级口径才连得起来;父子合计 = 订单行剩余,守恒。
     */
    private static final String ROW_YL = "CASE WHEN ISNULL(p.xq_sl,0) <= ISNULL(" + ROW_USED + ",0)"
            + " THEN 0 ELSE ISNULL(p.xq_sl,0) - ISNULL(" + ROW_USED + ",0) END";

    /**
     * **生产状态唯一定义**(2026-10-16 收口):显示列与「未完工 / 已完工」页签筛选**必须同源**。
     * <ol>
     *   <li>{@link #CLOSED} ⇒ 已结案;</li>
     *   <li>{@link #DONE_ROW} ⇒ 完工(全部报工达标即完工,**不等入库**);</li>
     *   <li>有入库 ⇒ 在产;否则 未完工。</li>
     * </ol>
     * ⚠ 原 `st` 子查询用的是「入库 ≥ 排产」口径 ⇒ 报工全完但还没入库的行**列里显示「完工」、
     * 却被筛进「未完工」页签**(「已完工」页签恒 0 行)——就是用户报障的那个现象。
     */
    private static final String ST_EXPR = "CASE WHEN " + CLOSED + " THEN N'已结案'"
            + " WHEN " + DONE_ROW + " THEN N'完工'"
            + " WHEN ISNULL(p.rk_sl,0) > 0 THEN N'在产' ELSE N'未完工' END";

    // ═══════════════════════════════════════════════════════════════════════════════
    // 「当前工序」口径(2026-11-12):明细表 / 左侧产线汇总 / 顶部合计**必须同源**,
    // 否则会出现用户报障的那个现象 —— 「左侧线数量 0,右侧明细却有 5421」。
    // 三处都用下面这 3 个表达式拼 SQL,禁止在别处再写一套等价的子查询(平行实现 = 口径漂移)。
    // ═══════════════════════════════════════════════════════════════════════════════

    /**
     * 台账行的**行级归属**判据(2026-11-12 收口,配合 {@code migrate-wo-ledger-rowid-align-20261112.sql})：
     * 台账唯一权威键 = {@code 工单行id}(2026-10-15 用户口径「工单号+工单行号确定当前唯一工单」);
     * 只有老数据 {@code 工单行id IS NULL} 时才回落按工单号匹配。
     *
     * <p>🔴 为什么必须这么改:存量台账里有 2026-10-10 早于「行级锚定」修好的行 ——
     * {@code 工单行id=123} 指向 GD-2026-09-0049 行5,却存着 {@code 工单号=GD-2026-10-0003}。
     * 旧的 `工单号=? AND (工单行id=? OR 工单行id IS NULL)` 会把它们整个漏掉 ⇒
     * 状态永远停在「已落实」、计划量取不到、看板上把**早已完工**的行当成「等装箱的活」。
     *
     * @param p 本行 plang 的别名
     * @param w 台账 wo_process_line 的别名
     */
    private static String ledgerOfRow(String p, String w) {
        return "(" + w + ".工单行id = " + p + ".id"
                + " OR (" + w + ".工单行id IS NULL AND " + w + ".工单号 = " + p + ".pl_no))";
    }

    /**
     * **当前工序** = 台账里**最前一道「已落实」**(行级归属),缺台账回落本行 {@code p.[当前工序]}。
     * 2026-11-11 按量流转后可能多道同时在制 ⇒ 取工序序最前、尚未做完的那道,与
     * {@code ProcessFlow.currentOp} 同口径。(别名固定 p / 子查询内 w)
     *
     * <p>2026-12-08(投料不排产):台账里**不参与排产的工序**(投料)不参与这里的排序 ——
     * 先取最前一道「已落实」的排产工序;一条都没有(投料报工前)时回落**工艺路线第一道排产工序**
     * (成型),再不行才回落本行 p.当前工序。于是看板里工单直接显示在成型工序,
     * 投料报工/不报工都不会把工单拉回投料线。
     */
    private String curOpExpr() {
        return "ISNULL(NULLIF((SELECT TOP 1 w.工序 FROM dbo.wo_process_line w"
                + " WHERE ISNULL(w.asp_cancel,'N')<>'Y' AND ISNULL(w.状态,N'')=N'已落实'"
                + "   AND " + ledgerOfRow("p", "w") + notUnscheduled("w.工序")
                + " ORDER BY ISNULL(w.工序序,999) ASC, w.id ASC), N''),"
                + " ISNULL(NULLIF((SELECT TOP 1 ISNULL(r0.工序名称,N'') FROM dbo.bs_route r0"
                + "   WHERE r0.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND ISNULL(r0.asp_cancel,'N')<>'Y'"
                + "     AND ISNULL(r0.工序名称,N'')<>''" + notUnscheduled("r0.工序名称")
                + "   ORDER BY ISNULL(r0.加工顺序,999), r0.id), N''), ISNULL(p.[当前工序],N'')))";
    }

    /** 某道工序在本工单行上的**已审报工量**(行锚定:scjl.gd_id → plang_pc.plang_id,老数据按批次兜底) */
    private static String reportedQtyExpr(String opExpr) {
        return "ISNULL((SELECT SUM(ISNULL(s.sl,0)) FROM dbo.scjl s"
                + " WHERE s.gldh = p.pl_no AND s.gxdm = " + opExpr
                + "   AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                + "   AND (EXISTS (SELECT 1 FROM dbo.plang_pc pcx WHERE pcx.id = s.gd_id AND pcx.plang_id = p.id)"
                + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'') = ISNULL(p.[批次号],N'')))), 0)";
    }

    /** 某道工序的**计划量**(工序口径):台账计划数量优先(排产时按行算好),缺失回落 排产数量 × 该道换算率 */
    private static String planQtyExpr(String opExpr) {
        return "ISNULL(NULLIF((SELECT TOP 1 ISNULL(w2.计划数量,0) FROM dbo.wo_process_line w2"
                + " WHERE ISNULL(w2.asp_cancel,'N')<>'Y' AND " + ledgerOfRow("p", "w2")
                + "   AND w2.工序 = " + opExpr
                + " ORDER BY ISNULL(w2.工序序,999), w2.id), 0),"
                + " ISNULL((SELECT TOP 1 ISNULL(p.pl_sl,0) * ISNULL(r.换算率,1)"
                + "  FROM dbo.bs_route r WHERE r.工艺路线编码 = ISNULL(p.[工艺路线],N'')"
                + "    AND r.工序名称 = " + opExpr + " AND ISNULL(r.asp_cancel,'N')<>'Y'), 0))";
    }

    /**
     * 工序检验单:面板 → 头表 + 明细的不合格列 + 追溯里显示的类别。
     * 表**同构**(头/行结构一致,建表见 {@code tools/migrate-qc-process-insp.sql}),
     * 故同一段 SQL 换表名即可全查;出单口径:首件/功能 = 建工单即出
     * ({@code QcInspAutoService.buildForWorkOrder}),表观 = 进入组装/装箱即出({@code AsmInspEntry}):
     * 成型 ⇒ 首件 {@code QC_FIRST_INSP} + 制程 {@code QC_PROC_INSP};组装 ⇒ 组装成品 {@code QC_ASM_INSP}。
     * <p>2026-10-18(用户口径「追溯内没有首件检验单之类的数据」):此前只登记组装成品,
     * 首件/制程两张单在追溯里根本查不到 ⇒ 三张全部登记,按 {@code 工单行号} 逐行收敛。
     * <p>⚠ 明细的「不合格」列**不同名**:首件/组装成品是 {@code 不合格数量},制程是 {@code 不良数量}
     * (2026-10-18 实测 INFORMATION_SCHEMA)⇒ 每张表各带自己的列名,禁止写死。
     */
    private record InspSpec(String headTable, String ngColumn, String label) {}

    /**
     * 工序 → 检验单头表。
     *
     * <p>🔴 2026-10-29 修正(本任务实测,必须记下来):2026-10-21 那版把成型指向
     * {@code qc_mold_insp_head},当时的前提是「首件/制程两张单及其表已下架」——**该前提后来被推翻**:
     * 现库(yj_panel + sys.tables 双证)`QC_FIRST_INSP`(qc_first_insp_head 425 行)、
     * `QC_PROC_INSP`(qc_proc_insp_head 434 行)、`QC_ASM_INSP`(435 行)三张单都在用,
     * 而 `qc_mold_insp_head` / `qc_cut_insp_head` **不存在**(2026-10-16 已下架)。
     * ⇒ 指向 MOLD 会让 `/api/px/scheduleBoard/trace`(生产工单/工单排产页的「工单详情·追溯」)
     * 对**任何工单**报「对象名 dbo.qc_mold_insp_head 无效」HTTP 500 —— 实测 2026-10-29 复现。
     * 现按现役三张单登记(首件+制程都归成型,与 {@code QcInspAutoService} 2026-10-18 版口径一致;
     * 明细「不合格」列不同名:首件/组装成品=不合格数量,制程=不良数量)。
     */
    private static final Map<String, InspSpec> INSP_HEAD = Map.of(
            "QC_FIRST_INSP", new InspSpec("qc_first_insp_head", "不合格数量", "首件检验"),
            "QC_PROC_INSP", new InspSpec("qc_proc_insp_head", "不良数量", "制程检验"),
            // ⚠ 2026-11-11 改名(用户口径「将当前的组装成品检验修改为出货检验表观」):只动**显示串**。
            //   label 会被拼进下面那支 SELECT 的 `检验类型` 下发(见 trace 的 qc 段),所以
            //   L1404 的 typeOrder 排序表**必须与这里同值**,否则追溯里的检验单排序会掉到末尾(99)。
            //   面板代号 QC_ASM_INSP / 表名 qc_asm_insp_* / 单号前缀 ZJ / 历史数据一律不动。
            "QC_ASM_INSP", new InspSpec("qc_asm_insp_head", "不合格数量", "出货检验表观"));

    /** 应检工序:成型、组装 —— 与 {@code WorkOrderInspectionService.OP_TYPES} 同源 */
    private static final List<String> INSP_OPS = List.of("成型", "组装");

    public ScheduleBoardService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 待排产池(plang 单轨):产线空·未作废·未结案 的工单行;转工单时已过严格已审核闸门 */
    public List<Map<String, Object>> pending(String keyword, String customer) {
        return pending(keyword, customer, null);
    }

    /**
     * 登录账号的生产车间({@code yj_user.生产车间};空 = 不受限,如管理员/计划组)。
     * 9.29 批次③「排产界面按车间过滤」的判据来源 —— 车间是**产线**的属性(bs_prod_line.生产车间),
     * 工单本身没有车间字段(五工序共用工单)。
     */
    public String workshopOf(String user) {
        if (user == null || user.isBlank()) return null;
        List<String> w = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(生产车间,N'') FROM yj_user WHERE username=?", String.class, user.trim());
        return w.isEmpty() || w.get(0).isBlank() ? null : w.get(0).trim();
    }

    /**
     * 待排产池(按车间收敛版):产线空的行**没有车间属性**,故车间账号(workshop 非空)看不到待排产池
     * —— 池只给不受限账号(管理员/计划组);车间账号在本车间产线范围内看/操作已排工单。
     * 这是 2026-10-05 与用户确认的口径(另一条路线「按产品默认生产车间过滤」需先补 338 个商品的主数据)。
     */
    /**
     * 待排产池。
     *
     * <p>⚠ 2026-10-15 用户口径:**生产工单页的「排产」一次只排一行**(勾多行前端先提示"请只勾选一张工单"),
     * 所以本方法不需要"限定行集合"的入参 —— 单行用 `keyword = 工单号#行号` 的标识形式表达即可
     * (见 {@link #parseWoLineKey})。曾为支持多选加过的 `限定行id` 列表通道**已按用户口径回退**。
     */
    public List<Map<String, Object>> pending(String keyword, String customer, String workshop) {
        if (workshop != null && !workshop.isBlank()) return List.of();
        String kw = keyword == null ? "" : keyword.trim();
        String like = "%" + kw + "%";
        String cu = customer == null ? "" : customer.trim();
        // 「工单号#行号」标识形式(用户口径 2026-10-15):命中时**只出这一行**,不再把同工单所有行都捞出来
        String[] key = parseWoLineKey(kw);
        String noLike = key == null ? like : "%" + key[0] + "%";
        Integer xcEq = key == null ? null : Integer.valueOf(key[1]);
        return jdbc.queryForList(
                "SELECT p.pl_no AS 加工单号, p.id AS 行id, p.pl_xc AS 工单行号, ISNULL(p.[批次号],N'') AS 批次号,"
                        + " CONVERT(varchar(10), p.pl_date, 120) AS 单据日期,"
                        + " ISNULL(p.od_no, N'') AS 客户订单号,"
                        + " ISNULL(dk.mc, p.khdm) AS 客户,"
                        + " ISNULL(管控.重点管控, N'否') AS 重点管控,"
                        + " p.dm AS 产品编号, ISNULL(p.mc, N'') AS 品名, ISNULL(p.gg, N'') AS 型号,"
                        + " ISNULL(p.jldw, N'') AS 单位,"
                        + " ISNULL(p.xq_sl, 0) AS 需求数量, ISNULL(p.pl_sl, 0) AS 排产数量,"
                        + " CONVERT(varchar(10), p.cp_date, 120) AS 工序交期,"
                        + " CASE WHEN p.cp_date IS NULL THEN NULL"
                        + "      ELSE DATEDIFF(day, CAST(GETDATE() AS date), CAST(p.cp_date AS date)) END AS 交期紧迫度"
                        + " FROM dbo.plang p"
                        + " LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm"
                                                + " LEFT JOIN (SELECT iv.存货编码, MAX(CASE WHEN iv.商品标签 LIKE N'%重点%' THEN N'是' ELSE N'否' END) AS 重点管控"
                        + "            FROM bs_inv iv GROUP BY iv.存货编码) 管控 ON 管控.存货编码 = p.dm"
                        + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND " + NOT_CLOSED + ""
                        + "   AND ISNULL(p.scx, N'') = N''"
                        // 2026-10-18:已完工的行不进待排产池(与 flowSpec/生产工单桶同口径)
                        + "   AND NOT (" + DONE_ROW + ")"
                        // 关键字:单号用 noLike(标识形式时已剥掉 #行号 部分);批次号也参与(它基本等同于一行的身份)
                        + "   AND (? = '' OR p.pl_no LIKE ? OR p.od_no LIKE ? OR p.dm LIKE ? OR p.mc LIKE ? OR p.khdm LIKE ?"
                        + "        OR ISNULL(dk.mc,'') LIKE ? OR ISNULL(p.[批次号],N'') LIKE ?)"
                        // 「工单号#行号」:把结果钉到这一行(与去重键/占用链同一种写法)
                        + "   AND (? IS NULL OR ISNULL(p.pl_xc,0) = ?)"
                        + "   AND (? = '' OR ISNULL(dk.mc, p.khdm) = ?)"
                        // 2026-10-11 用户拍板:待排产按转单时间倒序——新结转的工单置顶(asp_time1=转单留痕,
                        // 与生产工单列表"转单时间"同源;NULL 旧数据沉底,次级 pl_date DESC 对齐工单列表口径)
                        + " ORDER BY p.asp_time1 DESC, p.pl_date DESC, p.pl_no, p.pl_xc",
                kw, noLike, like, like, like, like, like, like, xcEq, xcEq, cu, cu);
    }

    /**
     * 待排产池**只数数**(2026-10-16 性能专项):看板类调用方只要笔数,不需要行数据。
     *
     * <p>为什么单开一个方法而不是复用 {@link #pending}:pending 会把 405 行连同两个 LEFT JOIN
     * (客户档案 + bs_inv「重点管控」派生聚合)全查回来再 {@code size()} —— 实测 969 ms 里
     * 绝大部分耗在这里(索引补上后仍有 20 ms 且白拉 405 行 × 16 列)。
     * 本方法只走**同一条 WHERE**(逐字同源,防口径漂移),不带任何 JOIN 与排序列。
     *
     * <p>车间账号(workshop 非空)看不到待排产池(池内行没有产线 ⇒ 无车间判据),与 pending 同口径返回 0。
     */
    public int poolCount(String workshop) {
        if (workshop != null && !workshop.isBlank()) return 0;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.plang p"
                        // 2026-10-19 收口:与 pending 同源(此前裸读 ja ⇒ 外部误写 Y 让「待排产笔数」比列表少)
                        + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND " + NOT_CLOSED
                        + "   AND ISNULL(p.scx, N'') = N''"
                        // 2026-10-18:与 pending 逐字同源(已完工不计入待排产)
                        + "   AND NOT (" + DONE_ROW + ")", Integer.class);
        return n == null ? 0 : n;
    }

    /**
     * 解析关键字里的「**工单号#行号**」标识形式(用户口径 2026-10-15:「工单号+工单行号确定当前唯一工单」)。
     *
     * <p>支持 {@code MO-2026-10-0004#2}、全角 {@code ＃}、以及 {@code #} 两侧有空格;
     * 行号部分必须是纯数字,否则视为普通关键字(返回 null)⇒ 调用方走原来的模糊匹配。
     * 这是排产页「只查这一行」的入口 —— 原来只能按工单号模糊查,一个单号必然带出该单**所有行**。
     *
     * @return {@code [工单号, 行号]};不是标识形式时 null
     */
    private static String[] parseWoLineKey(String kw) {
        if (kw == null || kw.isBlank()) return null;
        int i = kw.indexOf('#');
        if (i < 0) i = kw.indexOf('＃');
        if (i <= 0 || i == kw.length() - 1) return null;
        String no = kw.substring(0, i).trim();
        String xc = kw.substring(i + 1).trim();
        if (no.isEmpty() || xc.isEmpty()) return null;
        try { Integer.parseInt(xc); } catch (NumberFormatException e) { return null; }
        return new String[]{no, xc};
    }

    /**
     * 统计(plang):待排产笔数 / 今日排产(张数·数量,按排产留痕 asp_time2=今日) / 总未完成量(已排未结案 Σ排产−入库);
     * 产线下拉=档案启用线+当日负荷(plang 在制分摊,替代 bd 版 v_line_load);班组下拉=bs_team。
     * <p>「今日排产张数」按**工单行**计数(2026-10-15):原 {@code COUNT(DISTINCT p.pl_no)} 是整单去重,
     * 同工单当天排 2 行只算 1 张 —— 与「能按行的都按行」口径不符;数量本就是按行 Σ 的,两者现已同粒度。
     */
    public Map<String, Object> stats() {
        return stats(null);
    }

    /**
     * 统计(按车间收敛版):车间账号(workshop 非空)只看本车间产线的 负荷/今日排产/总未完成量,
     * 且看不到待排产池(池内行无产线 ⇒ 无车间判据)。
     */
    public Map<String, Object> stats(String workshop) {
        String ws = (workshop == null || workshop.isBlank()) ? "" : workshop.trim();
        // 2026-10-16 性能专项:这里原本 `List<Map> pool = pending("","",ws)` 只为下面取 `pool.size()`,
        // 却把整池 405 行连同两个 LEFT JOIN(客户档案 + bs_inv「重点管控」派生聚合)全查回来 ——
        // 实测该次调用占 /px/scheduleBoard/stats 的绝大部分(969 ms,补 bs_inv 索引后 20 ms)。
        // 笔数改走 poolCount(同一条 WHERE,无 JOIN 无排序,2 ms),【返回字段一个没变】。
        int poolCount = poolCount(ws);
        Map<String, Object> today = jdbc.queryForMap(
                // 张数 = 今日排产**工单行数**(按行计数,2026-10-15;原 DISTINCT pl_no 是整单口径)
                "SELECT COUNT(*) AS cnt, ISNULL(SUM(p.pl_sl),0) AS qty"
                        + " FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')<>N''"
                        + "   AND CONVERT(varchar(10), p.asp_time2, 120) = CONVERT(varchar(10), GETDATE(), 120)"
                        + "   AND (? = N'' OR EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = p.scx"
                        + "        AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?))",
                ws, ws);
        Double undone = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(p.pl_sl,0) - ISNULL(p.rk_sl,0)),0)"
                        + " FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')<>N''"
                        + "   AND " + NOT_CLOSED + ""
                        // 已完工的行不算"未完成量"(2026-10-16 同上:完工即这条线没活;按行判)
                        + "   AND NOT (" + DONE_ROW + ")"
                        + "   AND (? = N'' OR EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = p.scx"
                        + "        AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?))",
                Double.class, ws, ws);
        List<Map<String, Object>> lines = lineLoads(null, ws);
        // 产能可见(2026-10-31 用户口径「产能只显示、不拦截;不影响实际排产量」):
        //   全部启用线里「今天已排 > 日产能」的条数与合计超额 —— 只提示,不拦任何保存。
        //   与左侧骨架/日期列头读**同一份**实时账(dayPlanLoads),不另算一套。
        List<Map<String, Object>> dayLoad = dayPlanLoads(ws);
        int overLines = 0;
        double overQty = 0;
        for (Map<String, Object> l : dayLoad) {
            if (Boolean.TRUE.equals(l.get("超载"))) {
                overLines++;
                overQty += Num.of(l.get("今日已排")) - Num.of(l.get("日产能"));
            }
        }
        List<String> teams = jdbc.queryForList(
                "SELECT 班组名称 FROM bs_team WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY 班组编码", String.class);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("待排产笔数", poolCount);
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("张数", today.get("cnt"));
        t.put("数量", today.get("qty"));
        out.put("今日排产", t);
        out.put("总未完成量", undone == null ? 0 : Math.round(undone * 10000d) / 10000d);
        // 产能可见(2026-10-31):顶部一行「今日超载 N 条线、合计超 M」——只提示,不影响排产量
        out.put("今日超载线数", overLines);
        out.put("今日超额合计", r4(overQty));
        out.put("产线", lines);
        out.put("班组", teams);
        out.put("车间", ws);                                  // 前端「当前车间」标识
        out.put("待排产池受限", !ws.isEmpty());                // 前端提示:池仅计划组可见
        return out;
    }

    /**
     * 产线当日负荷(plang 在制分摊,口径对齐原 v_line_load:数量按 [开工日(空=转单日)→交期(夹今天..今天+13)]
     * 均摊到每天,今天在区间内才计入;交期早于今天=全额压今天;未来开工=不计)。
     * only 空=全部启用档案线;非空=只查指定线(排产回执用)。
     */
    private List<Map<String, Object>> lineLoads(List<String> only) {
        return lineLoads(only, null);
    }

    /** 产线当日负荷(同上;workshop 非空时只算该车间的线 —— 9.29 批次③ 按车间收敛) */
    private List<Map<String, Object>> lineLoads(List<String> only, String workshop) {
        StringBuilder f = new StringBuilder(
                " WHERE ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.停用,0)=0");
        List<Object> args = new ArrayList<>();
        if (workshop != null && !workshop.isBlank()) {
            f.append(" AND ISNULL(pl.生产车间,N'') = ?");
            args.add(workshop.trim());
        }
        if (only != null && !only.isEmpty()) {
            f.append(" AND pl.生产线 IN (").append(String.join(",", only.stream()
                    .map(l -> "N'" + l.replace("'", "''") + "'").toList())).append(")");
        }
        return jdbc.queryForList(
                "SELECT pl.生产线, ISNULL(pl.生产车间,N'') AS 生产车间, ISNULL(pl.日产能,0) AS 日产能,"
                        + " CAST(ISNULL(ld.今日负荷, 0) AS decimal(18,2)) AS 今日负荷,"
                        + " CASE WHEN ISNULL(pl.日产能,0) > 0 AND ISNULL(ld.今日负荷,0) > pl.日产能 THEN N'超载' ELSE N'' END AS 提示"
                        + " FROM bs_prod_line pl"
                        + " LEFT JOIN (SELECT p.scx AS 生产线, SUM(CASE"
                        + "   WHEN CAST(COALESCE(p.st_date, p.pl_date) AS date) > CAST(GETDATE() AS date) THEN 0.0"
                        + "   WHEN p.cp_date IS NULL THEN ISNULL(p.pl_sl,0) * 1.0"
                        + "   ELSE ISNULL(p.pl_sl,0) * 1.0 / (DATEDIFF(day, CAST(GETDATE() AS date),"
                        + "        CASE WHEN CAST(p.cp_date AS date) < CAST(GETDATE() AS date) THEN CAST(GETDATE() AS date)"
                        + "             WHEN CAST(p.cp_date AS date) > DATEADD(day,13,CAST(GETDATE() AS date)) THEN DATEADD(day,13,CAST(GETDATE() AS date))"
                        + "             ELSE CAST(p.cp_date AS date) END) + 1) END) AS 今日负荷"
                        + "   FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')<>N''"
                        + "     AND " + NOT_CLOSED + " AND ISNULL(p.pl_sl,0) > 0"
                        // 已完工的行不占产线负荷(2026-10-16:完工=这条线没活了;按工单行判)
                        + "     AND NOT (" + DONE_ROW + ")"
                        + " GROUP BY p.scx) ld"
                        + " ON ld.生产线 = pl.生产线" + f + " ORDER BY pl.生产线",
                args.toArray());
    }

    /**
     * 各产线**当日日排产负荷**(2026-10-31,用户口径「产能只显示、不拦截;不影响实际排产量」)。
     *
     * <p>口径(与 {@link #lineLoads} 那套「plang 在制均摊的理论负荷」**不是同一笔账**,别混用):
     * <ul>
     *   <li><b>已排</b> = 该线**当前归属**({@code plang.scx})各行「自动日计划」在**今天**的份额合计
     *       —— 2026-10-31 起日计划是派生值({@link DayPlanSpread}),不再读 {@code wo_day_plan};
     *       与页面上格子里的数字同一把尺,不分页签(产能看的是整条线);</li>
     *   <li><b>产能</b> = {@code bs_prod_line.日产能};0/空 = <b>未配产能</b> ⇒ 不判超载
     *       (沿用列注明「0=不判超载」);</li>
     *   <li><b>余量</b> = 产能 − 已排(可为负 = 超);未配产能时返回 {@code null}(前端显示"未配",
     *       而不是 0/超载 —— 免得一上线满屏红,以后没人看);</li>
     *   <li>只算**启用线**({@code 停用}=0):停用线不排产,不进顶部汇总。</li>
     * </ul>
     *
     * <p>实时算、不落表(用户口径「不需要记录,给提示就行」)。
     */
    private List<Map<String, Object>> dayPlanLoads(String workshop) {
        String ws = (workshop == null || workshop.isBlank()) ? "" : workshop.trim();
        Map<String, Double> done = dayPlanTodayByLine(java.time.LocalDate.now());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> l : jdbc.queryForList(
                "SELECT [生产线] AS 生产线, ISNULL([生产车间],N'') AS 生产车间, ISNULL([日产能],0) AS 日产能"
                        + " FROM bs_prod_line"
                        + " WHERE ISNULL([asp_cancel],'N') <> 'Y' AND ISNULL([停用],0) = 0"
                        + "   AND (? = N'' OR ISNULL([生产车间],N'') = ?)"
                        + " ORDER BY ISNULL([排序],999), [生产线]", ws, ws)) {
            String ln = String.valueOf(l.get("生产线"));
            double cap = Num.of(l.get("日产能"));
            double q = done.getOrDefault(ln, 0d);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("生产线", ln);
            m.put("生产车间", String.valueOf(l.get("生产车间")));
            m.put("日产能", r4(cap));
            m.put("今日已排", r4(q));
            m.put("今日余量", cap > 0 ? r4(cap - q) : null);
            m.put("超载", cap > 0 && q > cap + 0.0001);
            out.add(m);
        }
        return out;
    }

    /** 保留 4 位小数(与 decimal(18,4) 口径一致) */
    private static double r4(double v) { return Math.round(v * 10000d) / 10000d; }

    /**
     * 各产线「**今天已排**」= Σ 该线每一行日计划在**今天**的份额(2026-10-31)。
     *
     * <p>口径 = 「人工指定 ∪ 自动摊剩余」({@link DayPlanSpread#merge}):自动部分按「工序计划量 ÷
     * 开工日→交期」现摊、人工改过的那天以人工值为准(2026-10-31 下午补:不叠加人工指定的话,
     * 改完数量产能数会偏)。与「生产工单/工单排产」页面格子里是**同一把尺**。
     *
     * <p>只算「今天」:产能判超载看的是当天负荷(用户口径「产能只显示、不拦截」)。
     *
     * <p><b>2026-11-04 口径修正(用户报障「未完工量已经为 0,今日已排还有数」)</b>:只算
     * **未完工且未结案**的行 —— 与左侧「未交量」({@link #linesSummary})同一批行。此前只过滤了
     * 作废/空线,已完工/已结案的行照样参与摊分:完工单的「开工日→交期」区间若还盖着今天
     * (典型:交期写在未来、或开工日为空 ⇒ {@link DayPlanSpread} 从今天起摊),它就会一直往
     * 「今日已排」里加数,而「未交量」早已把它剔除 ⇒ 同一块侧栏两个数自相矛盾。
     */
    private Map<String, Double> dayPlanTodayByLine(java.time.LocalDate today) {
        Map<String, Double> out = new LinkedHashMap<>();
        // 人工指定(一次查完;只有"在册、已排线、且未完工未结案"的行才参与产能账)
        Map<Long, Map<java.time.LocalDate, Double>> manual = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT w.工单行id AS rid, w.计划日期 AS d, SUM(w.计划数量) AS q"
                        + " FROM dbo.wo_day_plan w JOIN dbo.plang p ON p.id = w.工单行id"
                        + " WHERE w.asp_cancel='N' AND ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')<>N''"
                        + "   AND " + NOT_CLOSED + " AND NOT (" + DONE_ROW + ")"
                        + " GROUP BY w.工单行id, w.计划日期")) {
            if (!(r.get("rid") instanceof Number rid)) continue;
            java.time.LocalDate d = toDate(r.get("d"));
            if (d == null) continue;
            manual.computeIfAbsent(rid.longValue(), k -> new java.util.LinkedHashMap<>())
                    .merge(d, Num.of(r.get("q")), Double::sum);
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT p.id AS id, ISNULL(p.scx,N'') AS line, ISNULL(p.[当前工序],N'') AS op,"
                        + " ISNULL(p.[工艺路线],N'') AS route, ISNULL(p.pl_sl,0) AS plan_qty,"
                        + " p.st_date AS st, p.cp_date AS cp"
                        + " FROM dbo.plang p"
                        + " WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')<>N''"
                        // 2026-11-04:已完工/已结案的行不算今日负荷(与未交量同口径,见方法头注释)
                        + "   AND " + NOT_CLOSED + " AND NOT (" + DONE_ROW + ")");
        // 当前工序为空的行:回落到台账当前道(换算率要靠它);一次批量查,别 N+1
        List<Long> noOp = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            if (nz(str(r.get("op"))).isEmpty() && r.get("id") instanceof Number n) noOp.add(n.longValue());
        }
        Map<Long, String> fallback = noOp.isEmpty() ? java.util.Map.of()
                : WorkOrderDayPlanService.ledgerCurrentOp(jdbc, noOp);
        // 2026-11-05 重摊:报工抵扣(与页面格子/日期列头同一把尺;见 DayPlanSpread.mergeReported)
        List<Long> ids = new ArrayList<>();
        for (Map<String, Object> r : rows) if (r.get("id") instanceof Number n) ids.add(n.longValue());
        Map<String, Double> reported = ids.isEmpty() ? new LinkedHashMap<>()
                : WorkOrderDayPlanService.reportedTotals(WorkOrderDayPlanService.actualByDate(jdbc, ids));
        Map<String, Double> rateCache = new HashMap<>();          // 路线|工序 → 换算率
        for (Map<String, Object> r : rows) {
            if (!(r.get("id") instanceof Number idn)) continue;
            final String line = nz(str(r.get("line")));
            final String opRaw = nz(str(r.get("op")));
            final String op = opRaw.isEmpty() ? nz(fallback.get(idn.longValue())) : opRaw;
            final String route = nz(str(r.get("route")));
            double rate = rateCache.computeIfAbsent(route + "|" + op,
                    k -> WorkOrderDayPlanService.rateOf(jdbc, route, op));
            double total = r4(Num.of(r.get("plan_qty")) * rate);
            String opKey = idn.longValue() + "|" + op;
            Map<java.time.LocalDate, Double> merged = DayPlanSpread.mergeReported(total,
                    reported.getOrDefault(opKey, 0d), toDate(r.get("st")),
                    toDate(r.get("cp")), today, manual.getOrDefault(idn.longValue(), java.util.Map.of()));
            Double q = merged.get(today);
            if (q != null && q != 0) out.merge(line, q, Double::sum);
        }
        return out;
    }

    /** 本类的 str() 空白返回 null(与 WorkOrderDayPlanService.str() 返回 "" 不同)—— 拼字符串/查缓存前统一成 "" */
    private static String nz(String s) { return s == null ? "" : s; }

    /** 各种日期列(sql date / datetime=Timestamp / 字符串)统一取日期部分;空/非法 → null */
    private static java.time.LocalDate toDate(Object o) {
        if (o instanceof java.sql.Date d) return d.toLocalDate();
        if (o instanceof java.sql.Timestamp t) return t.toLocalDateTime().toLocalDate();
        if (o instanceof java.time.LocalDate ld) return ld;
        String s = str(o);
        if (s == null) return null;
        try { return java.time.LocalDate.parse(s.length() > 10 ? s.substring(0, 10) : s); }
        catch (RuntimeException e) { return null; }
    }

    /**
     * **改排产日期**(2026-10-31,「就地改开工日/预定完成日」的后端):只动日期,不动数量/产线。
     *
     * <p>为什么不复用 {@link #assign}:它要 加工单号+产线+数量,还会重算 排产数量/余量,
     * 对"只想把完成日往后挪两天"这种动作太重,且会把数量一起覆盖。
     *
     * <p>写三处(同事务):
     * <ol>
     *   <li>{@code plang.st_date / cp_date}(唯一真源);</li>
     *   <li>{@code plang_pc} —— 走 {@link WorkOrderScheduleRecord#sync} 镜像(看板读的是它,不镜像两页会不一);</li>
     *   <li>{@code wo_process_line} 各道工序的「计划开工/完工」—— **用户口径「该日期要同步吧」**:
     *       日期列窗口有一部分就来自这些区间,不跟着改的话把交期改到 11-07 也看不到新列。</li>
     * </ol>
     *
     * <p>工序区间的同步规则:**只改当前工序那道**的计划开工/完工(整单 st/cp 就是当前道的区间;
     * 后面几道是预排线给的后续排期,一起压进来会把后续排期毁掉 —— 详见 {@link #syncProcessRanges})。
     */
    @Transactional
    public Map<String, Object> updateRowDates(long rowId, String startText, String dueText, String user) {
        if (rowId <= 0) throw new IllegalArgumentException("缺少工单行id");
        Map<String, Object> row;
        try {
            row = jdbc.queryForMap(
                    "SELECT p.id, p.pl_no, CONVERT(varchar(10), p.st_date, 120) AS st,"
                            + " CONVERT(varchar(10), p.cp_date, 120) AS cp,"
                            + " CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END AS 已结案标志"
                            + " FROM dbo.plang p WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'", rowId);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new IllegalStateException("工单行不存在或已作废");
        }
        if (Integer.valueOf(1).equals(row.get("已结案标志")))
            throw new IllegalStateException("已结案工单不能改排产日期(先取消结案)");
        java.time.LocalDate st = parseDateOrNull(startText, "计划开工日期");
        java.time.LocalDate cp = parseDateOrNull(dueText, "预定完成日期");
        if (st == null) st = toDate(row.get("st"));
        if (cp == null) cp = toDate(row.get("cp"));
        if (st != null && cp != null && cp.isBefore(st))
            throw new IllegalArgumentException("预定完成日期不能早于计划开工日期(" + st + " → " + cp + ")");
        jdbc.update("UPDATE dbo.plang SET st_date=?, cp_date=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                st, cp, user, rowId);
        WorkOrderScheduleRecord.sync(jdbc, rowId, user);          // 镜像 plang_pc(看板读它)
        int ops = syncProcessRanges(rowId, st, cp, user);
        logUsage(user, "改排产日期", String.valueOf(row.get("pl_no")), null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", rowId);
        out.put("计划开工日期", st == null ? "" : st.toString());
        out.put("预定完成日期", cp == null ? "" : cp.toString());
        out.put("同步工序行数", ops);
        return out;
    }

    /** 严格解析 yyyy-MM-dd;空 ⇒ null;非法抛中文错误(前端直接弹) */
    private static java.time.LocalDate parseDateOrNull(String text, String label) {
        String s = text == null ? "" : text.trim();
        if (s.isEmpty()) return null;
        try {
            return java.time.LocalDate.parse(s.length() > 10 ? s.substring(0, 10) : s);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException(label + "格式应为 yyyy-MM-dd:" + s);
        }
    }

    /**
     * 把整单 [开工, 完工] 同步到 {@code wo_process_line} **当前工序**那道工序的计划区间
     * (见 {@link #updateRowDates})。
     *
     * <p>🔴 只同步当前工序:整单的 st_date/cp_date 是**当前这道**的计划开工/完工
     * (实测 GD-2026-10-0226-1:成型 10-31~11-05、切炭 11-05~12-23、组装 12-23~2027-01-22),
     * 后面几道的区间是预排线给的**后续排期**;若把三道一起线性压进 [开工,完工],会把后面的
     * 排期整段毁掉。日期列窗口本来就只取「当前工序」那道区间(buildDates 按工序过滤)⇒ 只改当前道即可。
     *
     * @return 实际更新的工序行数(判不出当前工序 ⇒ 0,不动台账)
     */
    private int syncProcessRanges(long rowId, java.time.LocalDate st, java.time.LocalDate cp, String user) {
        if (st == null && cp == null) return 0;
        List<String> curOp = jdbc.queryForList(
                "SELECT TOP 1 ISNULL([当前工序],N'') FROM dbo.plang WHERE id=?", String.class, rowId);
        String op = curOp.isEmpty() ? "" : nz(curOp.get(0));
        if (op.isEmpty()) {                                       // 当前工序空:回落台账「已落实」最后一道
            String fb = WorkOrderDayPlanService.ledgerCurrentOp(jdbc, List.of(rowId)).get(rowId);
            op = nz(fb);
        }
        if (op.isEmpty()) return 0;
        return jdbc.update("UPDATE dbo.wo_process_line SET 计划开工日期=?, 计划完工日期=?,"
                        + " asp_user2=?, asp_time2=GETDATE()"
                        + " WHERE 工单行id=? AND 工序=? AND ISNULL(asp_cancel,'N')<>'Y'",
                st, cp, user, rowId, op);
    }

    /**
     * **区间外那天填了日排产 ⇒ 把这块行对应的计划区间扩到包含那一天**(2026-11-18 用户口径,同日修第二轮)。
     *
     * <p>背景(用户 2026-11-18,附「工单排产」截图):日期列里落在排产区间之外的格子原来是「/」不可填;
     * 用户要求**这些列也可以填**,填完保存后那块行的「预计完工时间」要改到**填写的那一天**。
     *
     * <p>🔴 <b>2026-11-18 用户复测报障「修改当前的日期后第二行的计划完工日并不会改变」的根因</b>:
     * 工单排产页的「本线工序」行(例:装箱2(新厂) 上的 装箱)显示的是 {@code wo_process_line} 那道工序的
     * 计划区间,而日排产里的工序键是**产线工序**({@code processOfLine},可能是 组装),与台账工序(装箱)
     * 不是同一个名字 ⇒ 原实现只改 {@code plang}(当前工序=成型)和**当前工序台账**,装箱那道的台账纹丝不动,
     * 用户填完刷新看到的还是 11-17。现改为:
     * <ol>
     *   <li>先按 {@code (工单行id, 工序)} 找台账行;找不到(工序名与台账不同)再按**产线**找
     *       ({@code 实际生产线=line} 或 计划生产线=line)—— 这才是看板上那一行真正显示的区间;</li>
     *   <li><b>只扩不缩</b>地改那道台账的 计划开工/计划完工;</li>
     *   <li>只有当这块格子对应的就是**当前工序**(或行上没有台账)时才同步 {@code plang.st_date/cp_date}
     *       + {@code plang_pc} 镜像 —— 否则会给别的工序行凭空改交期
     *       (实测:在 装箱2(新厂) 填 11-23,原实现把 成型(当前工序) 的计划完工从 11-13 推成了 11-23)。</li>
     * </ol>
     *
     * <p><b>已结案跳过</b>:按本类唯一口径 {@link #CLOSED} 判定,已结案直接返回空 Map
     * —— **不抛错**:这是日排产保存的附带动作,不能因为某行已结案就把整笔保存打回滚。
     *
     * @param rowId 工单行id({@code plang.id})
     * @param op    这块格子保存时带的工序(日排产的工序键;可空)
     * @param line  这块格子保存时带的产线(工单排产页 = 当前选中的线;生产工单页可空)
     * @param from  本次填数格子里的**最早**计划日期(可以为 null)
     * @param to    本次填数格子里的**最晚**计划日期(可以为 null)
     * @param user  当前登录账号
     * @return 有变化时 {@code {行id, 工序?, 计划开工日期, 预定完成日期}}(日期为 yyyy-MM-dd 字符串;
     *         前者 = 那块行实际显示的区间);行不存在/已作废/已结案/区间没变化 ⇒ **空 Map**
     */
    @Transactional
    public Map<String, Object> extendRowDates(long rowId, String op, String line,
                                              java.time.LocalDate from, java.time.LocalDate to, String user) {
        if (rowId <= 0 || (from == null && to == null)) return java.util.Map.of();
        Map<String, Object> row;
        try {
            row = jdbc.queryForMap(
                    "SELECT p.id, ISNULL(p.[当前工序],N'') AS 当前工序,"
                            + " CONVERT(varchar(10), p.st_date, 120) AS st,"
                            + " CONVERT(varchar(10), p.cp_date, 120) AS cp,"
                            + " CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END AS 已结案标志"
                            + " FROM dbo.plang p WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'", rowId);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            return java.util.Map.of();                       // 行不存在/已作废:静默跳过
        }
        if (Integer.valueOf(1).equals(row.get("已结案标志"))) return java.util.Map.of();   // 已结案跳过(不抛错)
        String op0 = op == null ? "" : op.trim();
        String ln = line == null ? "" : line.trim();
        // ① 这次填的格子对应哪道台账:先 (工单行id+工序),命中不了再按产线回落(见方法头 ①)
        Map<String, Object> led = null;
        if (!op0.isEmpty()) {
            List<Map<String, Object>> l = jdbc.queryForList(
                    "SELECT TOP 1 id, ISNULL(工序,N'') AS 工序,"
                            + " CONVERT(varchar(10), 计划开工日期, 120) AS st,"
                            + " CONVERT(varchar(10), 计划完工日期, 120) AS cp"
                            + " FROM dbo.wo_process_line WHERE 工单行id=? AND 工序=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " ORDER BY CASE WHEN ISNULL(实际生产线,N'')<>N'' THEN 0 ELSE 1 END, ISNULL(工序序,999), id",
                    rowId, op0);
            led = l.isEmpty() ? null : l.get(0);
        }
        if (led == null && !ln.isEmpty()) {
            List<Map<String, Object>> l = jdbc.queryForList(
                    "SELECT TOP 1 id, ISNULL(工序,N'') AS 工序,"
                            + " CONVERT(varchar(10), 计划开工日期, 120) AS st,"
                            + " CONVERT(varchar(10), 计划完工日期, 120) AS cp"
                            + " FROM dbo.wo_process_line WHERE 工单行id=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + "   AND (ISNULL(实际生产线,N'')=? OR (ISNULL(实际生产线,N'')=N'' AND ISNULL(计划生产线,N'')=?))"
                            + " ORDER BY ISNULL(工序序,999), id", rowId, ln, ln);
            led = l.isEmpty() ? null : l.get(0);
        }
        // ② 只扩不缩地改那道台账(看板「本线工序」行显示的就是它)
        boolean ledChanged = false;
        String ledOp = op0;
        java.time.LocalDate ledSt = null;
        java.time.LocalDate ledCp = null;
        if (led != null) {
            ledOp = str(led.get("工序")) == null ? "" : str(led.get("工序")).trim();
            java.time.LocalDate ws = toDate(led.get("st"));
            java.time.LocalDate we = toDate(led.get("cp"));
            java.time.LocalDate ns = (from != null && (ws == null || from.isBefore(ws))) ? from : ws;
            java.time.LocalDate ne = (to != null && (we == null || to.isAfter(we))) ? to : we;
            ledSt = ns;
            ledCp = ne;
            if (!java.util.Objects.equals(ns, ws) || !java.util.Objects.equals(ne, we)) {
                jdbc.update("UPDATE dbo.wo_process_line SET 计划开工日期=?, 计划完工日期=?,"
                                + " asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                        ns, ne, user, ((Number) led.get("id")).longValue());
                ledChanged = true;
            }
        }
        // ③ 只有「填的就是当前工序」(或行上没有台账)才动 plang 真源 + plang_pc 镜像
        String curOp = str(row.get("当前工序"));
        if (curOp == null || curOp.isBlank()) {
            curOp = WorkOrderDayPlanService.ledgerCurrentOp(jdbc, java.util.List.of(rowId)).getOrDefault(rowId, "");
        }
        boolean isCurrent = ledOp != null && !ledOp.isBlank()
                && ledOp.trim().equals(curOp == null ? "" : curOp.trim());
        java.time.LocalDate pst = toDate(row.get("st"));
        java.time.LocalDate pcp = toDate(row.get("cp"));
        java.time.LocalDate nst = pst;
        java.time.LocalDate ncp = pcp;
        boolean plangChanged = false;
        if (led == null || isCurrent) {
            nst = (from != null && (pst == null || from.isBefore(pst))) ? from : pst;
            ncp = (to != null && (pcp == null || to.isAfter(pcp))) ? to : pcp;
            if (!java.util.Objects.equals(nst, pst) || !java.util.Objects.equals(ncp, pcp)) {
                jdbc.update("UPDATE dbo.plang SET st_date=?, cp_date=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                        nst, ncp, user, rowId);
                WorkOrderScheduleRecord.sync(jdbc, rowId, user);     // 镜像 plang_pc(看板当前线行读它)
                plangChanged = true;
            }
            if (led == null) syncProcessRanges(rowId, nst, ncp, user);  // 没台账:沿用老口径同步当前工序
        }
        if (!ledChanged && !plangChanged) return java.util.Map.of();
        boolean showPlang = led == null || isCurrent;
        java.time.LocalDate outSt = showPlang ? nst : ledSt;
        java.time.LocalDate outCp = showPlang ? ncp : ledCp;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", rowId);
        if (ledOp != null && !ledOp.isBlank()) out.put("工序", ledOp);
        out.put("计划开工日期", outSt == null ? "" : outSt.toString());
        out.put("预定完成日期", outCp == null ? "" : outCp.toString());
        return out;
    }

    /**
     * 批量排入(plang 单轨):每行 {加工单号, 行id?(plang.id 精确到批次行), 排产数量?(空=沿用), 生产线?} + 公共参数
     * {生产线, 排产班组(≤4字写 lb), 预开工日→st_date, 预完工日→cp_date}。
     * 守卫:产线必填/停用线拒绝/未排产(scx 空)/未结案;排产数量≤需求数量;完工不早于开工。
     * 写 plang 与原有 plang_pc 的产线/数量/业务镜像,留痕 yj_usage_log。
     * 批次事务保证主行与排产记录同成同败;业务校验失败行仍返回失败清单。
     */
    @Transactional
    public Map<String, Object> assign(List<Map<String, Object>> rows, String user) {
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("请先勾选要排产的加工单");
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        List<String> lines = new ArrayList<>();
        java.util.Set<String> disabled = new java.util.HashSet<>(jdbc.queryForList(
                "SELECT [生产线] FROM bs_prod_line WHERE ISNULL(asp_cancel,'N') <> 'Y' AND ISNULL(停用,0) = 1", String.class));
        for (Map<String, Object> r : rows) {
            String no = str(r.get("加工单号"));
            if (no == null) throw new IllegalArgumentException("排产行缺少 加工单号");
            String line = firstNonBlank(str(r.get("生产线")), str(r.get("顶部生产线")));
            if (line == null) { failed.add(no + ":请先指定生产线"); continue; }
            if (disabled.contains(line)) { failed.add(no + ":生产线「" + line + "」已停用,不可排入(如需启用请在 基础资料→生产线 打开)"); continue; }
            String start = str(r.get("预开工日"));
            String end = str(r.get("预完工日"));
            if (start != null && end != null && end.compareTo(start) < 0) {
                failed.add(no + ":预完工日不能早于预开工日(" + start + " → " + end + ")"); continue;
            }
            Double qtyOverride = num(r.get("排产数量"));
            String team = str(r.get("排产班组"));
            Long rowIdL = resolvePickRowId(no, r);
            Integer rowId = rowIdL == null ? null : rowIdL.intValue();
            try {
                Map<String, Object> head;
                try {
                    head = rowId != null
                            ? jdbc.queryForMap("SELECT p.id, p.pl_xc, ISNULL(p.[批次号],N'') AS pc_batch, ISNULL(p.scx,N'') AS scx,"
                                    + " CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END AS 已结案标志,"
                                    + " ISNULL(p.xq_sl,0) AS xq_sl, ISNULL(p.pl_sl,0) AS pl_sl FROM dbo.plang p WHERE p.id=?", rowId)
                            : jdbc.queryForMap("SELECT TOP 1 p.id, p.pl_xc, ISNULL(p.[批次号],N'') AS pc_batch, ISNULL(p.scx,N'') AS scx,"
                                    + " CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END AS 已结案标志,"
                                    + " ISNULL(p.xq_sl,0) AS xq_sl, ISNULL(p.pl_sl,0) AS pl_sl FROM dbo.plang p"
                                    + " WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'')=N'' ORDER BY p.id", no);
                } catch (org.springframework.dao.EmptyResultDataAccessException e) {
                    throw new IllegalStateException("工单不存在:" + no);
                }
                // 结案判定走 PlangClose(ja=Y 且 入库≥排产,或参考库号段)—— 外部程序乱写 ja 不再挡住排产
                if (Num.of(head.get("已结案标志")) > 0)
                    throw new IllegalStateException("已结案,不能排产");
                if (!"".equals(String.valueOf(head.get("scx"))))
                    throw new IllegalStateException("已排产(产线=" + head.get("scx") + "),不能重复排入;换线请先撤销");
                double demand = Num.of(head.get("xq_sl"));
                double qty = qtyOverride != null ? qtyOverride
                        : (Num.of(head.get("pl_sl")) > 0 ? Num.of(head.get("pl_sl")) : demand);
                if (!Double.isFinite(qty) || qty <= 0)
                    throw new IllegalStateException("排产数量必须大于 0");
                if (qty > demand + 0.0001)
                    throw new IllegalStateException("排产数量 " + qty + " 超过需求数量 " + demand);
                StringBuilder sql = new StringBuilder("UPDATE dbo.plang SET scx=?, pl_man=?,"
                        + " st_date=COALESCE(?, st_date), cp_date=COALESCE(?, cp_date)");
                List<Object> args = new ArrayList<>();
                args.add(line); args.add(user);
                args.add(start == null ? null : java.time.LocalDate.parse(start));
                args.add(end == null ? null : java.time.LocalDate.parse(end));
                if (team != null && !team.isBlank() && team.length() <= 10) { sql.append(", lb=?"); args.add(team); }
                // 余量口径(2026-09-27 用户拍板):余量=需求数量−排产数量(未排产),排产只改 排产数量,
                // 不再与排产数量相等(旧 yl=qty−rk 在 rk=0 时恒等于排产数量,显示混乱)
                sql.append(", pl_sl=?, yl=ISNULL(xq_sl,0) - ?"); args.add(qty); args.add(qty);
                sql.append(", asp_user2=?, asp_time2=GETDATE() WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'");
                args.add(user); args.add(head.get("id"));
                jdbc.update(sql.toString(), args.toArray());
                // 原有排产结构必须携带数量/产品等业务字段,不能只写产线留下默认零数量。
                // 已有行只更新,保留 scjl.gd_id 引用的排产记录身份。
                Integer existing = jdbc.queryForObject("SELECT COUNT(*) FROM dbo.plang_pc WHERE plang_id=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, head.get("id"));
                if (existing != null && existing > 0) WorkOrderScheduleRecord.sync(jdbc, head.get("id"), user);
                else WorkOrderScheduleRecord.create(jdbc, head.get("id"), user);
                logUsage(user, "排产", no, xcOf(head));
                done.add(no);
                if (!lines.contains(line)) lines.add(line);
            } catch (IllegalStateException e) {
                failed.add(no + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无行可排产:" + String.join("; ", failed));
        List<Map<String, Object>> receipt = lineLoads(lines);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("排产张数", done.size());
        out.put("单号清单", done);
        out.put("失败行", failed);
        out.put("产线回执", receipt);
        return out;
    }

    /**
     * 撤销排产(回池;换线=撤销+重排):仅已排产(scx 非空)·未作废/结案·**无报工进度且无入库**可撤销;
     * 清 scx/pl_man/lb(开工·完工日保留备查),留痕 yj_usage_log。plang 单轨,按 加工单号(全部未结案行)撤销。
     */
    @Transactional
    public Map<String, Object> unassign(List<Map<String, Object>> rows, String user) {
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("请先勾选要撤销的加工单");
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String no = str(r.get("加工单号"));
            if (no == null) throw new IllegalArgumentException("撤销行缺少 加工单号");
            // 唯一键 = **工单号 + 工单行号**(用户口径 2026-10-15「这两个确定当前唯一工单」):
            //   带 行id 或 工单行号 时只撤销那一行;都没有(旧调用)才退回整单撤销
            final Long row = resolvePickRowId(no, r);
            try {
                // 已报工量(判"能不能撤销"):带 行id 时只算**该行**的报工(锚 scjl.gd_id → plang_pc.plang_id,
                //   老数据没有 gd_id 时按(工单号+批次号)兜底);不带行id(旧调用)时算整单。
                //   ⚠ SQL 写成"两个扁平子查询相加":深层嵌套(? IS NULL OR … IN (SELECT …))实测被 T-SQL 判语法错。
                String reportedExpr = row == null
                        ? "ISNULL((SELECT SUM(ISNULL(s.sl,0)) FROM dbo.scjl s WHERE s.gldh=p.pl_no"
                          + " AND ISNULL(s.asp_cancel,'N')<>'Y'),0)"
                        : "ISNULL((SELECT SUM(ISNULL(s.sl,0)) FROM dbo.scjl s"
                          + "   JOIN dbo.plang_pc pc ON pc.id = s.gd_id"
                          + "   WHERE s.gldh=p.pl_no AND pc.plang_id=? AND ISNULL(s.asp_cancel,'N')<>'Y'),0)"
                          + " + ISNULL((SELECT SUM(ISNULL(s.sl,0)) FROM dbo.scjl s"
                          + "   WHERE s.gldh=p.pl_no AND ISNULL(s.gd_id,0)=0 AND ISNULL(s.asp_cancel,'N')<>'Y'"
                          + "     AND ISNULL(s.[批次号],N'')=ISNULL(p.[批次号],N'')),0)";
                String headSql = "SELECT p.id, ISNULL(p.pl_xc,0) AS pl_xc, ISNULL(p.scx,N'') AS scx, ISNULL(p.rk_sl,0) AS rk_sl,"
                        + " CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END AS 已结案标志,"
                        + " (" + reportedExpr + ") AS 已报工"
                        + " FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "   AND (? IS NULL OR p.id=?)";
                List<Map<String, Object>> heads = row == null
                        ? jdbc.queryForList(headSql, no, null, null)
                        : jdbc.queryForList(headSql, row, no, row, row);
                if (heads.isEmpty()) throw new IllegalStateException(row == null ? "工单不存在:" + no : "该工单行不存在");
                boolean any = false;
                String blockReason = null;
                for (Map<String, Object> h : heads) {
                    if (Num.of(h.get("已结案标志")) > 0) {
                        blockReason = "已结案,不能撤销"; break;
                    }
                    if (Num.of(h.get("已报工")) > 0) { blockReason = "已有报工进度,不能撤销排产(追溯链已建立)"; break; }
                    if (Num.of(h.get("rk_sl")) > 0) { blockReason = "已有入库,不能撤销排产"; break; }
                    if (!"".equals(String.valueOf(h.get("scx")))) any = true;
                }
                if (blockReason != null) throw new IllegalStateException(blockReason);
                if (!any) throw new IllegalStateException("该单未排产(已在池中)");
                int n = row == null
                        ? jdbc.update("UPDATE dbo.plang SET scx=NULL, pl_man=NULL, lb=NULL,"
                                + " asp_user2=?, asp_time2=GETDATE() WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'",
                        user, no)
                        : jdbc.update("UPDATE dbo.plang SET scx=NULL, pl_man=NULL, lb=NULL,"
                                + " asp_user2=?, asp_time2=GETDATE() WHERE id=?", user, row);
                if (n == 0) throw new IllegalStateException("撤销未生效");
                if (row == null) jdbc.update("DELETE FROM dbo.plang_pc WHERE pl_no=?", no);
                else jdbc.update("DELETE FROM dbo.plang_pc WHERE plang_id=?", row);
                // **同时作废工序—产线预排台账**(2026-10-07 用户口径:撤销排产必须清台账,
                //   否则出现"没排产却有计划线";软删留痕,不物理删除);按行撤销时只清该行台账
                jdbc.update("UPDATE dbo.wo_process_line SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                        + " WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + "   AND (? IS NULL OR 工单行id=? OR 工单行id IS NULL)", user, no, row, row);
                logUsage(user, "撤销排产", no, row == null ? null : xcOfRowId(row));
                done.add(row == null ? no : no + " 行" + row);
            } catch (IllegalStateException e) {
                failed.add(no + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无行可撤销:" + String.join("; ", failed));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("撤销张数", done.size());
        out.put("单号清单", done);
        out.put("失败行", failed);
        return out;
    }

    /** 今日已排产(mode=today,按排产留痕 asp_time1)/全部已排产(mode=all)——plang 单轨;含 工单行号/批次号 */
    public List<Map<String, Object>> today(String mode, String keyword) {
        return today(mode, keyword, null);
    }

    /** 今日/全部已排产(按车间收敛版:workshop 非空时只出本车间产线的行) */
    public List<Map<String, Object>> today(String mode, String keyword, String workshop) {
        String ws = (workshop == null || workshop.isBlank()) ? "" : workshop.trim();
        String kw = keyword == null ? "" : keyword.trim();
        String like = "%" + kw + "%";
        // 「工单号#行号」标识形式:命中时只出这一行(与待排产同口径,用户口径 2026-10-15)
        String[] key = parseWoLineKey(kw);
        String noLike = key == null ? like : "%" + key[0] + "%";
        Integer xcEq = key == null ? null : Integer.valueOf(key[1]);
        boolean all = "all".equalsIgnoreCase(mode);
        // 「本线排产数量」SQL 片段(2026-11-11,与 {@link #scheduled()} 的 本线排产数量 同口径):
        //   当前工序 = 台账里**最前面的**「已落实」道(2026-11-11 按量流转后可多道同时在制 ⇒ ASC,
        //   与 scheduled() 的 {@link #curOpExpr()} 是**同一个**表达式);本线排产量 = 该道台账计划数量,
        //   取不到回落 成品排产数量 × 该道换算率(见 {@link #planQtyExpr(String)})。
        final String curOpToday = curOpExpr();
        final String lineQtyToday = planQtyExpr(curOpToday);
        return jdbc.queryForList(
                "SELECT ISNULL(p.scx,N'') AS 生产线, p.pl_no AS 加工单号, p.id AS 行id, p.pl_xc AS 工单行号,"
                        + " ISNULL(p.[批次号],N'') AS 批次号, ISNULL(p.lb,N'') AS 排产班组,"
                        // 产品 / 品名 / 型号(2026-10-21 用户口径「快速排产看不到已排单的型号,需要增加对应的产品
                        // 还有规格型号」):已排产列表此前只有单号+数量,看不出排的是哪个产品、什么规格 ——
                        // 与①待排产池(产品编号/品名/型号)逐列同源,同一屏上下两张表口径一致。
                        // 型号 = plang.gg(产品规格;gg2「产品规格2」按银嘉单规格口径全链路不用)
                        + " ISNULL(p.dm,N'') AS 产品编号, ISNULL(p.mc,N'') AS 品名, ISNULL(p.gg,N'') AS 型号,"
                        // 生产状态 = {@link #ST_EXPR}(唯一定义,与工单排产看板/生产工单列表同源)
                        + " " + ST_EXPR + " AS 生产状态,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量,"
                        // 本线排产数量(2026-11-11 用户口径):②已排产同样是「工单行 × 当前产线」粒度,
                        //   这一列显示本线要排/要做的量(= 排产数量 × 该道换算率);
                        //   成品口径的 排产数量(pl_sl) 照旧返回给打印/切单/未交量等使用。
                        + " " + lineQtyToday + " AS 本线排产数量,"
                        + " ISNULL(p.xq_sl,0) AS 需求数量, ISNULL(p.rk_sl,0) AS 入库数量,"
                        // 余量(2026-10-30 改行级,见 {@link #ROW_YL}):本工单行需求 − 本工单行占用
                        + " " + ROW_YL + " AS 余量,"
                        + " CONVERT(varchar(10), p.st_date, 120) AS 预开工日,"
                        + " CONVERT(varchar(10), p.cp_date, 120) AS 预完工日,"
                        // 计划线(各工序)(2026-10-07 预排全程线):排产时人工逐道选定的线;
                        // 2026-12-08:不排产工序(投料)不进计划线文本(用户口径「不会出现在排产路线中」)
                        + " (SELECT STUFF((SELECT N' → ' + x.工序 + N':' + ISNULL(NULLIF(x.计划生产线,N''),N'待定')"
                        + "   FROM dbo.wo_process_line x WHERE ISNULL(x.asp_cancel,'N')<>N'Y' AND " + ledgerOfRow("p", "x")
                        + notUnscheduled("x.工序")
                        + "   ORDER BY ISNULL(x.工序序,999) FOR XML PATH('')),1,3,N'')) AS 计划线"
                        + " FROM dbo.plang p"
                        + " WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,N'') <> N''"
                        + "   AND " + NOT_CLOSED + ""
                        + (all ? "" : " AND CONVERT(varchar(10), p.asp_time2, 120) = CONVERT(varchar(10), GETDATE(), 120)")
                        + "   AND (? = '' OR p.pl_no LIKE ? OR p.scx LIKE ? OR p.dm LIKE ? OR p.mc LIKE ?"
                        // 型号也参与模糊搜索(2026-10-21:列里既然显示出型号,按型号找行才顺)
                        + "        OR p.gg LIKE ? OR ISNULL(p.[批次号],N'') LIKE ?)"
                        + "   AND (? IS NULL OR ISNULL(p.pl_xc,0) = ?)"
                        + "   AND (? = N'' OR EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = p.scx"
                        + "        AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?))"
                        + " ORDER BY p.scx, p.pl_no, p.pl_xc, p.[批次号]",
                kw, noLike, like, like, like, like, like, xcEq, xcEq, ws, ws);
    }

    /**
     * 左侧骨架(2026-09-27 切 plang_pc×plang):生产线档案**全部线**(含停用)的 未交量汇总。
     * 未交量 = 该线已排工单的 Σ(排产−max(入库,已报工))(未结案未作废)——排产行=plang_pc(薄记录),
     * 数量/状态=plang 活数据;已报工=wo_progress 按工单号完成数最大值。
     *
     * <p><b>2026-10-16(用户口径「完工后组装内没有当前生产工单」)</b>:已完工({@link #DONE_ROW})的行
     * **不再计入任何线的未交量** —— 末道(组装)完工后无处转序,scx 会一直停在组装线,旧口径把这条已做完的
     * 工单永久算成组装线的欠量(实测 GD-2026-10-0007#1:完工、入库 0 ⇒ 组装线还挂着 160)。
     * 按**工单号+工单行号**逐行判(同单其它未完工行照常计入)。
     */
    public List<Map<String, Object>> linesSummary(String date) {
        return linesSummary(date, null);
    }

    /** 左侧骨架(同上;workshop 非空时只出本车间的线 —— 9.29 批次③ 按车间收敛) */
    public List<Map<String, Object>> linesSummary(String date, String workshop) {
        String d = (date == null || date.isBlank()) ? java.time.LocalDate.now().toString() : date.trim();
        String ws = (workshop == null || workshop.isBlank()) ? "" : workshop.trim();
        // 未交量 = **成品口径**:排产数量 − 入库数量(不足 0 记 0)。
        //   ⚠ 2026-10-07 修:原来拿"报工合计"(跨工序相加、工序口径)去减排产(成品口径),
        //     首道换算率 >1 时会算出负数(实测 GD-2026-10-0002 成型×7 ⇒ 8000−56000 = -48000)。
        List<Map<String, Object>> backlog = jdbc.queryForList(
                "SELECT ISNULL(pc.scx,N'') AS 生产线,"
                        + " SUM(CASE WHEN ISNULL(p.rk_sl,0) >= ISNULL(p.pl_sl,0) THEN 0"
                        + "          ELSE ISNULL(p.pl_sl,0) - ISNULL(p.rk_sl,0) END) AS 未交量,"
                        + " COUNT(DISTINCT pc.pl_no) AS 单数"
                        + " FROM dbo.plang_pc pc"
                        + " JOIN dbo.plang p ON p.comm = pc.comm AND p.pl_no = pc.pl_no AND p.pl_xc = pc.pl_xc"
                        + "   AND pc.plang_id = p.id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " WHERE ISNULL(pc.asp_cancel,'N')<>'Y' AND ISNULL(pc.scx,N'')<>N''"
                        + "   AND " + NOT_CLOSED + ""
                        // 已完工 ⇒ 这条线没活了(末道组装完工后无处转序,否则永久挂账)
                        + "   AND NOT (" + DONE_ROW + ")"
                        + " GROUP BY pc.scx");
        Map<String, Double> bk = new LinkedHashMap<>();
        for (Map<String, Object> b : backlog) {
            bk.put(String.valueOf(b.get("生产线")), Num.of(b.get("未交量")));
        }
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT [生产线] AS 生产线, ISNULL([生产车间],N'') AS 生产车间,"
                        + " ISNULL([产线分组],N'') AS 产线分组,"   // 第 2 级分类(成型→烧结/X烧结;依《新系统产线命名.xlsx》)
                        + " ISNULL([日产能],0) AS 日产能,"
                        + " CASE WHEN ISNULL([停用],0) = 1 THEN 1 ELSE 0 END AS 停用"
                        + " FROM bs_prod_line"
                        + " WHERE ISNULL([asp_cancel],'N') <> 'Y' AND (? = N'' OR ISNULL([生产车间],N'') = ?)"
                        + " ORDER BY ISNULL([排序],999), [生产线]", ws, ws);
        // 本线任务量(2026-11-12 用户口径「左侧边栏数量和本线排产数量/当前工序报工数量要关联起来」):
        //   每行 = 选中该线后右侧「未完工」明细里那批行的合计,口径与 {@link #scheduled} **逐行同源** ——
        //   前者(A 类)取出就来自 scheduled 主查询,后者(B 类)来自 {@link #lineProcessRows} 的同一批过滤条件;
        //   计划量/已报量表达式复用 {@link #planQtyExpr}/{@link #reportedQtyExpr},不另写一套公式。
        Map<String, Map<String, Object>> taskStats = lineTaskStats(ws);
        // 产能可见(2026-10-31):每条线「今天已排 / 日产能 / 今日余量」——只显示、不拦截;
        //   未配产能(日产能 0/空)时 今日余量 = null ⇒ 前端显示"未配",不显示 0/超载。
        Map<String, Double> doneToday = new LinkedHashMap<>();
        for (Map<String, Object> r : dayPlanLoads(ws)) {
            doneToday.put(String.valueOf(r.get("生产线")), Num.of(r.get("今日已排")));
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> line : lines) {
            String ln = String.valueOf(line.get("生产线"));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("开工日期", d);
            m.put("生产线", ln);
            m.put("生产车间", line.get("生产车间"));
            m.put("停用", Integer.valueOf(1).equals(line.get("停用")));
            double v = bk.getOrDefault(ln, 0d);
            m.put("未交量", Math.round(v * 10000d) / 10000d);
            // 本线任务量(2026-11-12):与右侧「未完工」明细同一批行、同一口径 ——
            //   本线排产数量 = Σ该行当前工序计划量;本线已报完工量 = Σ该行当前工序已审报工;
            //   本线未完工量 = Σmax(计划−已报,0)(逐行截断,不做总量相减)。
            Map<String, Object> ts = taskStats.getOrDefault(ln, Map.of());
            m.put("本线排产数量", r4(Num.of(ts.get("本线排产数量"))));
            m.put("本线已报完工量", r4(Num.of(ts.get("本线已报完工量"))));
            m.put("本线未完工量", r4(Num.of(ts.get("本线未完工量"))));
            m.put("本线行数", (int) Math.round(Num.of(ts.get("行数"))));
            double cap = Num.of(line.get("日产能"));
            double done = doneToday.getOrDefault(ln, 0d);
            m.put("日产能", r4(cap));
            m.put("今日已排", r4(done));
            m.put("今日余量", cap > 0 ? r4(cap - done) : null);
            out.add(m);
        }
        return out;
    }

    /**
     * **左侧产线骨架的「本线任务量」**(2026-11-12 用户口径)。
     *
     * <p>用户报障(原话)：「左侧边栏显示的数量和当前的生产线排产数量(本线排产数量)和当前工序报工数量
     * 没有任何关联」—— 原来左栏只有**成品口径**的未交量(排产−入库),对后道线(装箱/组装)几乎恒为 0,
     * 而右侧明细按「工单行 × 该线工序」算出来是 5421/1100,两处自说自话。
     *
     * <p>现口径 = 选中该线后右侧「未完工」明细那批行的合计,与 {@link #scheduled} 逐行同源:
     * <ul>
     *   <li><b>A 类</b>:工单**当前线**在本线的行({@code plang_pc.scx=本线})—— 与 scheduled 主查询同样的
     *       未结案 + 未完工过滤,当前工序/计划量/已报量复用 {@link #curOpExpr()}/{@link #planQtyExpr}/
     *       {@link #reportedQtyExpr};</li>
     *   <li><b>B 类</b>:台账归到本线、但工单当前线不在本线的「本线工序任务」—— 与 {@link #lineProcessRows}
     *       同一批过滤(状态=已落实、工单行未完工未结案、按 (工单行, 工序) 去重);</li>
     *   <li>{@code 本线未完工量 = Σ max(本线计划 − 本线已报, 0)}(逐行截断,不做总量相减,避免负值抵消)。</li>
     * </ul>
     *
     * <p>两段都是**一次分组查询**(不是逐线 N+1),20~40 条产线也是常数级取数。
     *
     * @param ws 车间(空=不限;与 linesSummary 同一收敛口径)
     * @return 生产线 → {行数, 本线排产数量, 本线已报完工量, 本线未完工量}
     */
    private Map<String, Map<String, Object>> lineTaskStats(String ws) {
        // 车间收敛:A 类按 plang_pc.scx、B 类按「台账归线」判本车间的线
        String wsCondA = ws.isEmpty() ? ""
                : " AND EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = pc.scx"
                + "   AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?)";
        String wsCondB = ws.isEmpty() ? ""
                : " AND EXISTS (SELECT 1 FROM bs_prod_line pl"
                + "   WHERE pl.生产线 = COALESCE(NULLIF(w.实际生产线,N''),NULLIF(w.计划生产线,N''))"
                + "     AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?)";
        List<Object> argsA = new ArrayList<>();
        if (!ws.isEmpty()) argsA.add(ws);
        String curOp = curOpExpr();
        // ── A 类:工单当前线在本线(与 scheduled() 主查询同一批行) ─────────────────────
        String sqlA = "SELECT 生产线, COUNT(*) AS 行数,"
                + " SUM(本线计划) AS 本线排产数量, SUM(本线已报) AS 本线已报完工量,"
                + " SUM(CASE WHEN 本线计划 > 本线已报 THEN 本线计划 - 本线已报 ELSE 0 END) AS 本线未完工量"
                + " FROM (SELECT ISNULL(pc.scx,N'') AS 生产线,"
                + "        " + planQtyExpr(curOp) + " AS 本线计划,"
                + "        " + reportedQtyExpr(curOp) + " AS 本线已报"
                + "   FROM dbo.plang_pc pc"
                + "   JOIN dbo.plang p ON p.comm = pc.comm AND p.pl_no = pc.pl_no AND p.pl_xc = pc.pl_xc"
                + "     AND pc.plang_id = p.id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                + "   WHERE ISNULL(pc.asp_cancel,'N')<>'Y' AND ISNULL(pc.scx,N'')<>N''"
                + "     AND " + NOT_CLOSED + " AND NOT (" + DONE_ROW + ")" + wsCondA
                + " ) t GROUP BY 生产线";
        // ── B 类:台账归本线的「本线工序任务」(与 lineProcessRows 同一批过滤/去重) ────────
        List<Object> argsB = new ArrayList<>();
        if (!ws.isEmpty()) argsB.add(ws);
        String lineExpr = "COALESCE(NULLIF(w.实际生产线,N''),NULLIF(w.计划生产线,N''))";
        String sqlB = "SELECT t.生产线, COUNT(*) AS 行数,"
                + " SUM(t.本线计划) AS 本线排产数量, SUM(t.本线已报) AS 本线已报完工量,"
                + " SUM(CASE WHEN t.本线计划 > t.本线已报 THEN t.本线计划 - t.本线已报 ELSE 0 END) AS 本线未完工量"
                + " FROM (SELECT " + lineExpr + " AS 生产线,"
                + "        ISNULL(w.计划数量,0) AS 本线计划,"
                + "        " + reportedQtyExpr("w.工序") + " AS 本线已报,"
                + "        ROW_NUMBER() OVER (PARTITION BY p.id, w.工序, " + lineExpr
                + "           ORDER BY CASE WHEN ISNULL(w.实际生产线,N'')<>N'' THEN 0 ELSE 1 END, w.id) AS rn"
                + "   FROM dbo.wo_process_line w"
                + "   JOIN dbo.plang p ON p.id = w.工单行id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                + "   JOIN dbo.plang_pc pp ON pp.plang_id = p.id AND ISNULL(pp.asp_cancel,'N')<>'Y'"
                + "   WHERE ISNULL(w.asp_cancel,'N')<>'Y' AND ISNULL(w.状态,N'')=N'已落实'"
                + notUnscheduled("w.工序")
                + "     AND " + NOT_CLOSED + " AND NOT (" + DONE_ROW + ")"
                + "     AND ISNULL(pp.scx,N'') <> " + lineExpr + wsCondB
                + " ) t WHERE t.rn = 1 GROUP BY t.生产线";
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        for (List<Map<String, Object>> part : List.of(
                jdbc.queryForList(sqlA, argsA.toArray()),
                jdbc.queryForList(sqlB, argsB.toArray()))) {
            for (Map<String, Object> r : part) {
                String ln = String.valueOf(r.get("生产线"));
                if (ln.isEmpty() || "null".equals(ln)) continue;
                Map<String, Object> m = out.computeIfAbsent(ln, k -> new LinkedHashMap<>());
                m.merge("行数", Num.of(r.get("行数")), (a, b) -> Num.of(a) + Num.of(b));
                m.merge("本线排产数量", Num.of(r.get("本线排产数量")), (a, b) -> Num.of(a) + Num.of(b));
                m.merge("本线已报完工量", Num.of(r.get("本线已报完工量")), (a, b) -> Num.of(a) + Num.of(b));
                m.merge("本线未完工量", Num.of(r.get("本线未完工量")), (a, b) -> Num.of(a) + Num.of(b));
            }
        }
        return out;
    }

    /**
     * 选中线 的排产明细(scope=未完工/已完工/全部)——2026-09-27 切 plang_pc×plang:
     * 排产字段(scx/lb/st_date/cp_date/pl_man/排产日期)取 plang_pc 薄记录,
     * 数量/结案/打印等活数据取 plang(与生产工单列表页一致);列口径对齐 WorkOrderBoard 表格。
     */
    public List<Map<String, Object>> scheduled(String line, String scope) {
        return scheduled(line, scope, null);
    }

    /** 选中线 的排产明细(按车间收敛版:workshop 非空时只认本车间的产线,跨车间查询返回空) */
    public List<Map<String, Object>> scheduled(String line, String scope, String workshop) {
        String ws = (workshop == null || workshop.isBlank()) ? "" : workshop.trim();
        // 页签筛选 = {@link #ST_EXPR}(与「生产状态」列**同源**,2026-10-16 收口):
        //   完工的行从「未完工」里去掉、并真正出现在「已完工」里(此前两边用的是两套口径)。
        String complete;
        if ("已完工".equals(scope)) complete = " AND st.[生产状态] IN (N'完工', N'已结案')";
        else if ("全部".equals(scope)) complete = "";
        else complete = " AND st.[生产状态] NOT IN (N'完工', N'已结案')";
        // ── 「当前工序」/「上道工序」表达式(2026-10-07 用户口径)──────────────────────────
        //   当前工序 = 预排台账里最后一道「已落实」(转到切炭线后就显示切炭);缺台账回落**本行** p.当前工序
        // 🔴 2026-10-15 修(用户口径「工单号+工单行号确定当前唯一工单,各个工单的进程、流程追溯都这样实现」):
        //   回落值原取 wpp.当前工序 —— 视图 v_wo_process_progress 是**按单号聚合**的整单派生值
        //   ⇒ 同工单所有行显示同一个工序(与行级口径冲突)。现回落 p.[当前工序](本行状态列)。
        //   ⚠ 不跨 CROSS APPLY 引用别名(T-SQL 实测「Invalid column name」)⇒ 拼成局部变量复用
        // 当前工序 = 预排台账里**最前一道「已落实」**。2026-11-11 按量流转后可能**多道同时在制**
        //   (成型在做、切炭也在做已流入的那批)⇒ 取最前面还没做完的那道(工序序 ASC),与
        //   ProcessFlow.currentOp 同口径;已完工道由状态过滤自动跳过,缺台账回落本行 p.[当前工序]。
        //   ⚠ 2026-11-12 起表达式收口到 {@link #curOpExpr()}:左侧产线汇总/顶部合计用**同一个**表达式,
        //     否则「左栏 0、右侧明细 5421」这种自相矛盾还会复发。
        final String curOp = curOpExpr();
        final String prevOp = "(SELECT TOP 1 r4.工序名称 FROM dbo.bs_route r4"
                + " WHERE r4.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND ISNULL(r4.asp_cancel,'N')<>'Y'"
                + "   AND ISNULL(r4.加工顺序,999) < ISNULL(NULLIF((SELECT TOP 1 w4.工序序 FROM dbo.wo_process_line w4"
                + "        WHERE ISNULL(w4.asp_cancel,'N')<>'Y' AND " + ledgerOfRow("p", "w4")
                + "          AND w4.工序 = " + curOp + "), 0),"
                + "      ISNULL((SELECT TOP 1 ISNULL(r5.加工顺序,999) FROM dbo.bs_route r5"
                + "        WHERE r5.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND r5.工序名称 = " + curOp
                + "          AND ISNULL(r5.asp_cancel,'N')<>'Y'), 0))"
                + " ORDER BY ISNULL(r4.加工顺序,999) DESC)";
        // 某道工序的「本行已审报工量」= {@link #reportedQtyExpr(String)}(唯一口径;行锚定)
        List<Map<String, Object>> out = jdbc.queryForList(
                // 行id = **工单行身份**(plang.id),行级键的第一段(2026-10-15「能按行的都按行」):
                //   下游(打印留痕/取消结案/调拨/追溯)一律拿它定位,不再只靠(工单号+批次号)反查 ——
                //   同天多笔转单批次号相同,只有 plang.id 才唯一。
                "SELECT p.id AS 行id, pc.pl_no AS 加工单号, pc.pl_xc AS 工单行号, ISNULL(p.comm,N'') AS 公司代码, ISNULL(dk.mc, p.khdm) AS 客户,"
                        // 排单计划(2026-10-31):纸表要「成型车间」「客户等级」两列,随行一起带出来
                        + " ISNULL(dk.khjb,N'') AS 客户等级, ISNULL(pc.scx,N'') AS 生产线,"
                        // 排产日期=实际排入时间(plang_pc.asp_time1,排入即写);asp_time2 仅调线/改动时才有
                        + " CONVERT(varchar(10), pc.asp_time1, 120) AS 排产日期,"
                        + " ISNULL(p.od_no,N'') AS 客户PO, p.dm AS 物料编码,"
                        + " CONVERT(varchar(10), pc.st_date, 120) AS 开工日期,"
                        + " CONVERT(varchar(10), pc.cp_date, 120) AS 计划完工日期,"
                        + " CONVERT(varchar(10), p.cp_date2, 120) AS 实际完工日期,"
                        + " ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号,"
                        + " ISNULL(p.jldw,N'') AS 单位,"
                        // 生产状态 = {@link #ST_EXPR}(唯一定义;页签筛选用同一个表达式,见上面 complete)
                        + " " + ST_EXPR + " AS 生产状态,"
                        + " ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.xq_sl,0) AS 需求数量,"
                        + " ISNULL(p.rk_sl,0) AS 入库数量, " + ROW_YL + " AS 余量,"
                        // 批号=转单批次号(与生产工单页「批次号」对应;legacy 旧行无批次号回退产品批号 lot_no)
                        + " ISNULL(NULLIF(pc.[批次号],N''), ISNULL(pc.lot_no,N'')) AS 批号, ISNULL(管控.重点管控, N'否') AS 重点管控,"
                        + " ISNULL(pc.pl_man,N'') AS 操作员, CAST(ISNULL(CAST(p.bz AS nvarchar(500)), N'') AS nvarchar(500)) AS 备注,"
                        + " ISNULL(p.ll_no2,N'') AS 领料单号, ISNULL(p.rk_no,N'') AS 入库单号,"
                        // 计划线(各工序)(2026-10-07 预排全程线):排产时人工逐道选定的线,按工序序箭头串联
                        + " (SELECT STUFF((SELECT N' → ' + x.工序 + N':' + ISNULL(NULLIF(x.计划生产线,N''),N'待定')"
                        + "   FROM dbo.wo_process_line x WHERE ISNULL(x.asp_cancel,'N')<>N'Y' AND " + ledgerOfRow("p", "x")
                        + notUnscheduled("x.工序")
                        + "   ORDER BY ISNULL(x.工序序,999) FOR XML PATH('')),1,3,N'')) AS 计划线,"
                        + " " + com.yinjia.mes.service.PlangClose.closedFlag("p") + " AS 结案,"
                        + " N'' AS 结案人, CAST(NULL AS datetime) AS 结案时间,"
                        + " ISNULL(p.[打印人],N'') AS 打印人, CONVERT(varchar(16), p.[打印时间], 120) AS 打印时间,"
                        + " ISNULL(p.asp_print,0) AS 打印次数,"
                        // 口径(2026-10-07 定死,见 docs/plans/2026-10-07-预排全程线与转序-方案评估.md §2.4.2):
                        //   成品口径 = 需求/排产/入库/未交量;工序口径 = 各道计划量/报工/进度。
                        //   明细列:当前工序(本线要做的)/ 当前工序计划量 / 当前工序完工量 / 上道工序 / 上道完工量
                        //           + 上道完工量(折成品) / 未交量(成品口径 = 排产 − 入库)
                        + " " + curOp + " AS 当前工序,"
                        // 当前工序在路线里的顺序(台账工序序优先,取不到用路线加工顺序,都取不到记 0)
                        + " ISNULL(NULLIF((SELECT TOP 1 w3.工序序 FROM dbo.wo_process_line w3"
                        + "    WHERE ISNULL(w3.asp_cancel,'N')<>'Y' AND " + ledgerOfRow("p", "w3")
                        + "      AND w3.工序 = " + curOp + "), 0),"
                        + "   ISNULL((SELECT TOP 1 ISNULL(r3.加工顺序,999) FROM dbo.bs_route r3"
                        + "    WHERE r3.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND r3.工序名称 = " + curOp
                        + "      AND ISNULL(r3.asp_cancel,'N')<>'Y'), 0)) AS 当前工序序,"
                        // 当前工序计划量 = {@link #planQtyExpr}(台账计划数量优先,缺失回落 排产数量 × 该道换算率)
                        + " " + planQtyExpr(curOp) + " AS 当前工序计划量,"
                        // 当前工序完工量(本行该道已审报工量)
                        + " " + reportedQtyExpr(curOp) + " AS 当前工序完工量,"
                        // 上道工序 + 上道完工量(该线要处理的来料量)
                        + " ISNULL(" + prevOp + ", N'') AS 上道工序,"
                        + " " + reportedQtyExpr(prevOp) + " AS 上道完工量,"
                        // 未交量 = 成品口径:排产 − 入库(不足 0 记 0);**不再**减去工序口径的报工量
                        //   ⚠ 未交量是**本行当前**的状态(还没入库=还没交),与上道做了多少无关(2026-10-07 用户确认)
                        + " CASE WHEN ISNULL(p.rk_sl,0) >= ISNULL(p.pl_sl,0) THEN 0"
                        + "      ELSE ISNULL(p.pl_sl,0) - ISNULL(p.rk_sl,0) END AS 未交量,"
                        // 按量流转展示(2026-11-12 方案A,只读):enrichRowFlow 需要本行路线编码
                        + " ISNULL(p.[工艺路线],N'') AS 工艺路线,"
                        + " ISNULL(pc.[批次号],N'') AS 批次号"
                        + " FROM dbo.plang_pc pc"
                        + " JOIN dbo.plang p ON p.comm = pc.comm AND p.pl_no = pc.pl_no AND p.pl_xc = pc.pl_xc"
                        + "   AND pc.plang_id = p.id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm"
                        + " LEFT JOIN (SELECT iv.存货编码, MAX(CASE WHEN iv.商品标签 LIKE N'%重点%' THEN N'是' ELSE N'否' END) AS 重点管控"
                        + "            FROM bs_inv iv GROUP BY iv.存货编码) 管控 ON 管控.存货编码 = p.dm"
                        // ⚠ 2026-10-15 移除 `LEFT JOIN v_wo_process_progress wpp`(整单聚合视图,与行级口径冲突;
                        //   其唯一用处 wpp.当前工序 已改为回落本行 p.[当前工序],见上方 curOp)
                        + " CROSS APPLY (SELECT " + ST_EXPR + " AS [生产状态]) st"
                        + " WHERE ISNULL(pc.asp_cancel,'N')<>'Y' AND (? = N'' OR ISNULL(pc.scx,N'') = ?)"
                        + "   AND (? = N'' OR EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = pc.scx"
                        + "        AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?))" + complete
                        // 行顺序(2026-10-31 用户口径「工单的开工日/完工日/交期只是查询与显示,不参与排产」):
                        //   原 `ORDER BY pc.cp_date, ...` 是按**计划完工日期**排 —— 等于让交期决定"从上到下的优先度",
                        //   与口径冲突。改为稳定的业务键:工单号 + 工单行号(可预期、可复现,不随交期跳)。
                        + " ORDER BY pc.pl_no, pc.pl_xc",
                line == null ? "" : line, line == null ? "" : line, ws, ws);
        // 本线排产数量(2026-11-11 用户口径):本页一行 = 一张工单行在**当前产线**做**当前工序**,
        //   页面「排产数量」列要显示的是**本线要排/要做的量** = 排产数量 × 该道换算率 ——
        //   同一次查询里已经有「当前工序计划量」(台账计划数量优先、缺失回落 pl_sl×换算率),
        //   这里补一个同值别名,让「工单排产 / 快速排产②已排产」两页统一读 `本线排产数量`。
        //   ⚠ 只读别名:不改 pl_sl、不写库;成品口径的 排产数量(pl_sl) 照旧返回,
        //     供打印/切单/未交量/领料/结案等既有判据使用。
        for (Map<String, Object> r : out) {
            r.put("本线排产数量", r.get("当前工序计划量"));
            r.put("行来源", "当前线");
        }
        // 🔴 2026-11-12 用户口径(报障:「怎么没有看到这个单据在装箱线的存在呢?组装里面没有这个单,
        //   我要打工单和排产计划啊」):**本线工序任务** —— 后道车间必须能在自己的线上看到"等我的那批",
        //   并且能打印工单/排产计划。
        //   为什么原来看不到:行来源只有 `plang_pc.scx = 选中线`(工单**当前**线,单值);
        //   而台账里后道工序的「计划生产线」早就排好了(例:GD-2026-11-0012 的装箱 → 装箱2(新厂),
        //   状态已落实、可加工 1000),只是工单当前线还停在 1号车间(成型)。
        //   ⇒ 这里再取一遍「该线有工序台账、但工单当前不在该线」的行:当前工序 = **本线那道工序**,
        //     本线排产数量 = 该道台账计划数量;其余(可加工/待报/待流入)由 enrichRowFlow 按该道算。
        //   ⚠ 只读:不改 pc.scx、不写库、不影响报工/转序(转序仍由 applyNextProcess 按量推进)。
        if (line != null && !line.isBlank()) {
            out.addAll(lineProcessRows(line.trim(), scope, ws));
        }
        // 左侧产线汇总的「本线排产数量 / 本线已报完工量 / 本线未完工量」= 本方法这批行的合计
        //   ({@link #lineTaskStats}):两边共用 curOpExpr / planQtyExpr / reportedQtyExpr 三个表达式 +
        //   同一批 A/B 类行过滤,所以「左栏线数字 = 选中线后顶部合计」是构造上成立的,不靠人肉对账。
        // 按量流转展示(2026-11-12 用户口径「方案A = 只做显示」):补
        //   上道完工(折成品) / 本工序可加工量 / 待报量 / 待流入量 —— **只读**,不写库、不影响报工。
        //   口径与报工页/追溯同源(ProcessFlow);取数 3 条批量查询,不随行数放大。
        ProcessFlow.enrichRowFlow(jdbc, out);
        return out;
    }

    /**
     * **本线工序任务**:该产线在台账里负责、但工单**当前线不在本线**的工序行(2026-11-12)。
     *
     * <p>用途:后道车间(切炭/组装/装箱)在自己的线看板上能看到"等我的那批",并能勾选打印工单/排单计划。
     * 行口径与 {@link #scheduled} 完全一致(同列名),区别只有:
     * <ul>
     *   <li>{@code 当前工序} = **本线那道工序**(不是工单当前工序);</li>
     *   <li>{@code 当前工序计划量}/{@code 本线排产数量} = 该道台账计划数量;</li>
     *   <li>{@code 当前工序完工量} = 该道已审报工量(行级锚定);</li>
     *   <li>{@code 行来源} = {@code 本线工序}(前端据此打标记、打印取该道数量)。</li>
     * </ul>
     * 状态筛选:页签「已完工」→ 该道台账状态=已完工;其它页签 → 该道未完工(含"计划"=还没流入)。
     * 「未完工/全部」另加**整张工单行未完工/未结案**过滤(做完了的行不该再挂"等我的活",2026-11-12)。
     * 去重:同一工单行同一道工序有多条台账时只取一条(优先有实际线的)。只读,不写库。
     */
    private List<Map<String, Object>> lineProcessRows(String line, String scope, String ws) {
        StringBuilder stCond = new StringBuilder();
        // 2026-11-12 用户口径(第二轮):「当前只要流入到下面存在有数据的才要显示,没有流入到工序的不进行显示」
        //   ⇒ 未完工侧只列「已落实」(= 上一道已审报工折成品 > 0,真的有量流下来);
        //     「计划」= 还没流入,一律不显示(不再是"提前打印排产计划"的口径)。
        if ("已完工".equals(scope)) stCond.append(" AND ISNULL(w.状态,N'')=N'已完工'");
        else stCond.append(" AND ISNULL(w.状态,N'')=N'已落实'");
        // 🔴 2026-11-12(用户报障「左侧数量与本线排产/报工数量没有关联」的根因之一):
        //   **整张工单行已完工/已结案的行不该再挂成"等我的活"** —— 与 2026-10-16 用户口径
        //   (「完工后组装内没有当前生产工单」)同一条原则。只在「未完工/全部」页签生效;
        //   「已完工」页签本来就是看做完的历史,不加这道过滤(否则整页恒空)。
        //   实测踩到的:历史台账行(id=16/17/18,工单行id=123 → GD-2026-09-0049 行5)在 2026-10-10
        //   建账时存了错误的工单号,状态被旧代码冻在「已落实」;该行其实 生产完工、入库=排产=996。
        //   于是 装箱2(新厂) 凭空多出「组装 421/已报 996」一行,顶部合计被顶到 5421、左栏却是 0。
        //   台账按工单行id 收口 + 状态重算见 {@code migrate-wo-ledger-rowid-align-20261112.sql};
        //   这里再加一道**看板侧兜底**,即使台账状态又漂了也不会把已完工的单当成待做活。
        final String notDone = "已完工".equals(scope) ? ""
                : " AND NOT (" + CLOSED + ") AND NOT (" + DONE_ROW + ")";
        // 车间过滤:选中线属于哪个车间,只取该车间的线(与既有 workshop 收敛同口径)
        StringBuilder wsCond = new StringBuilder();
        List<Object> args = new ArrayList<>();
        args.add(line);
        args.add(line);
        args.add(line);
        args.add(line);   // 第 4 个:ISNULL(pp.scx,N'') <> ?(工单当前不在本线)
        if (!ws.isEmpty()) {
            wsCond.append(" AND EXISTS (SELECT 1 FROM bs_prod_line pl WHERE pl.生产线 = ?")
                    .append(" AND ISNULL(pl.asp_cancel,'N')<>'Y' AND ISNULL(pl.生产车间,N'') = ?)");
            args.add(line);
            args.add(ws);
        }
        return jdbc.queryForList(
                "SELECT * FROM ("
                        + " SELECT p.id AS 行id, pp.pl_no AS 加工单号, pp.pl_xc AS 工单行号, ISNULL(p.comm,N'') AS 公司代码,"
                        + "        ISNULL(dk.mc, p.khdm) AS 客户, ISNULL(dk.khjb,N'') AS 客户等级,"
                        + "        ? AS 生产线,"
                        + "        CONVERT(varchar(10), w.计划开工日期, 120) AS 开工日期,"
                        + "        CONVERT(varchar(10), COALESCE(w.计划完工日期, pp.cp_date), 120) AS 计划完工日期,"
                        + "        CONVERT(varchar(10), p.cp_date2, 120) AS 实际完工日期,"
                        + "        ISNULL(p.od_no,N'') AS 客户PO, p.dm AS 物料编码,"
                        + "        ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.jldw,N'') AS 单位,"
                        + "        " + ST_EXPR + " AS 生产状态,"   // 与页签筛选同源(未完工/在产);完工/结案的行已被下面 WHERE 剔除
                        + "        ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.xq_sl,0) AS 需求数量, ISNULL(p.rk_sl,0) AS 入库数量,"
                        + "        " + ROW_YL + " AS 余量,"
                        + "        ISNULL(pp.[批次号],N'') AS 批号, ISNULL(管控.重点管控, N'否') AS 重点管控,"
                        + "        ISNULL(pp.pl_man,N'') AS 操作员,"
                        + "        CAST(ISNULL(CAST(p.bz AS nvarchar(500)), N'') AS nvarchar(500)) AS 备注,"
                        + "        ISNULL(p.ll_no2,N'') AS 领料单号, ISNULL(p.rk_no,N'') AS 入库单号,"
                        + "        N'' AS 计划线,"
                        + "        " + PlangClose.closedFlag("p") + " AS 结案, N'' AS 结案人, CAST(NULL AS datetime) AS 结案时间,"
                        + "        ISNULL(p.[打印人],N'') AS 打印人, CONVERT(varchar(16), p.[打印时间], 120) AS 打印时间,"
                        + "        ISNULL(p.asp_print,0) AS 打印次数,"
                        + "        w.工序 AS 当前工序, ISNULL(w.工序序,0) AS 当前工序序,"
                        + "        ISNULL(w.计划数量,0) AS 当前工序计划量,"
                        // 该道已审报工量 = {@link #reportedQtyExpr}(与当前线行/左侧汇总同一表达式)
                        + "        " + reportedQtyExpr("w.工序") + " AS 当前工序完工量,"
                        + "        N'' AS 上道工序, 0 AS 上道完工量,"    // 上道工序/上道完工量由 enrichRowFlow 按 ProcessFlow 补
                        + "        CASE WHEN ISNULL(p.rk_sl,0) >= ISNULL(p.pl_sl,0) THEN 0"
                        + "             ELSE ISNULL(p.pl_sl,0) - ISNULL(p.rk_sl,0) END AS 未交量,"
                        + "        ISNULL(p.[工艺路线],N'') AS 工艺路线,"
                        + "        ISNULL(pp.[批次号],N'') AS 批次号,"
                        + "        ISNULL(w.计划数量,0) AS 本线排产数量,"
                        + "        N'本线工序' AS 行来源,"
                        + "        ROW_NUMBER() OVER (PARTITION BY p.id, w.工序"
                        + "           ORDER BY CASE WHEN ISNULL(w.实际生产线,N'')<>N'' THEN 0 ELSE 1 END, w.id) AS rn"
                        + " FROM dbo.wo_process_line w"
                        + " JOIN dbo.plang p ON p.id = w.工单行id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " JOIN dbo.plang_pc pp ON pp.plang_id = p.id AND ISNULL(pp.asp_cancel,'N')<>'Y'"
                        + " LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm"
                        + " LEFT JOIN (SELECT iv.存货编码, MAX(CASE WHEN iv.商品标签 LIKE N'%重点%' THEN N'是' ELSE N'否' END) AS 重点管控"
                        + "            FROM bs_inv iv GROUP BY iv.存货编码) 管控 ON 管控.存货编码 = p.dm"
                        + " WHERE ISNULL(w.asp_cancel,'N')<>'Y'"
                        + notUnscheduled("w.工序")
                        + "   AND (ISNULL(w.实际生产线,N'') = ? OR (ISNULL(w.实际生产线,N'')=N'' AND ISNULL(w.计划生产线,N'') = ?))"
                        + "   AND ISNULL(pp.scx,N'') <> ?"          // 工单当前**不在**本线(在本线的由上面的查询出)
                        + notDone
                        + wsCond + stCond
                        + ") t WHERE t.rn = 1 ORDER BY t.加工单号, t.工单行号, t.当前工序序",
                args.toArray());
    }

    /**
     * 工单追溯(2026-09-27 切 plang/plang_pc,修复 plang 工单追溯报
     * "Incorrect result size: expected 1, actual 0"——旧版查 bd_manu_order 必空):
     * 头=plang(数量/结案/打印活数据) + 首个排产行的产线/日期;时间线=创建+按钮留痕(yj_usage_log)+
     * 结案;排产数据=plang_pc 各排产行;完工=wo_progress(单据编号=工单号);入库/领料按 加工单号 关联
     * (plang 工单的入库/领料回写链未接通前为空)。
     * <p><b>质检段(2026-10-14 补)</b>:三类工序检验单(成型 CX/切炭 QT/组装成品 ZJ,报工审核自动出单)
     * + 工单维度汇总(应检/已检/缺检/结论),让「工单结束」在界面上能直接对上成品检验单;
     * 明细/汇总键见 {@code 质检数据} / {@code 质检汇总}。
     */
    public Map<String, Object> trace(String no) {
        return trace(no, null);
    }

    /**
     * 工单追溯(重载:可带**工单行id**,让「家族/切单血缘」按行精确聚合 —— 同一 pl_no 可有多行)。
     * 家族=根行 + 全部子孙(递归 CTE);不传行id 时取该单号首行。
     */
    public Map<String, Object> trace(String no, Long rowId) {
        String doc = no == null ? "" : no.trim();
        Map<String, Object> head;
        try {
            head = jdbc.queryForMap(
                    "SELECT TOP 1 p.pl_no AS 加工单号, CONVERT(varchar(10), p.pl_date, 120) AS 工单日期,"
                            + " ISNULL(dk.mc, p.khdm) AS 客户, ISNULL(p.od_no,N'') AS 客户订单号,"
                            // 订单追溯(2026-10-31 用户口径):追溯头带出订单行号 —— 解析口径与生产工单列表
                            // 同一份实现({@link PlangOrderLine}:od_xc 行 id 精确 → 同订单同物料唯一行兜底)。
                            + " " + PlangOrderLine.expr("p") + " AS 订单行号,"
                            + " p.dm AS 产品编码, ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号,"
                            + " ISNULL(p.jldw,N'') AS 单位, ISNULL(p.scx,N'') AS 生产线, ISNULL(p.pl_man,N'') AS 操作员,"
                            + " ISNULL(p.lot_no,N'') AS 批号, ISNULL(管控.重点管控, N'否') AS 重点管控,"
                            + " ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.xq_sl,0) AS 需求数量,"
                            + " ISNULL(p.rk_sl,0) AS 入库数量, " + ROW_YL + " AS 余量,"
                            + " CONVERT(varchar(10), p.st_date, 120) AS 预开工日,"
                            + " CONVERT(varchar(10), p.cp_date, 120) AS 预完工日,"
                            + " CONVERT(varchar(10), p.cp_date2, 120) AS 实际完工日期,"
                            // 计划线(各工序)(2026-10-07 预排全程线):排产时人工逐道选定的线
                            + " (SELECT STUFF((SELECT N' → ' + x.工序 + N':' + ISNULL(NULLIF(x.计划生产线,N''),N'待定')"
                            + "   FROM dbo.wo_process_line x WHERE x.工单号=p.pl_no AND ISNULL(x.asp_cancel,'N')<>N'Y'"
                            + "   ORDER BY ISNULL(x.工序序,999) FOR XML PATH('')),1,3,N'')) AS 计划线,"
                        + " " + com.yinjia.mes.service.PlangClose.closedFlag("p") + " AS 结案,"
                            + " N'' AS 结案人, CONVERT(varchar(16), NULL, 120) AS 结案时间,"
                            + " ISNULL(p.ll_no2,N'') AS 领料单号, ISNULL(p.rk_no,N'') AS 入库单号,"
                            + " ISNULL(p.[打印人],N'') AS 打印人, CONVERT(varchar(16), p.[打印时间], 120) AS 打印时间,"
                            + " ISNULL(p.asp_print,0) AS 打印次数,"
                            // 2026-10-19 收口:单据状态与同页「结案」列必须同源(此前裸读 ja,
                            //   外部误写 Y 时页头显示"已结案"、下面「结案」列却是 N,自相矛盾)
                            + " CASE WHEN " + CLOSED + " THEN N'已结案'"
                            + "      WHEN ISNULL(p.scx,N'') <> N'' THEN N'已排产' ELSE N'未排产' END AS 单据状态,"
                            + " ISNULL(p.asp_user1,N'') AS 创建人, CONVERT(varchar(16), p.asp_time1, 120) AS 创建时间"
                            + " FROM dbo.plang p"
                            + " LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm"
                            // 订单追溯(2026-10-31):od_xc 存销售订单行 id ⇒ 反查 行号(同上 SELECT 注释)。
                            + PlangOrderLine.join("p")
                            + " LEFT JOIN (SELECT iv.存货编码, MAX(CASE WHEN iv.商品标签 LIKE N'%重点%' THEN N'是' ELSE N'否' END) AS 重点管控"
                            + "            FROM bs_inv iv GROUP BY iv.存货编码) 管控 ON 管控.存货编码 = p.dm"
                            + " WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " ORDER BY p.pl_xc, p.id", doc);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new IllegalArgumentException("生产工单不存在:" + doc);
        }
        // 多行工单(同一 pl_no 多订单行/多批次)必须走**汇总口径**(2026-10-05 修):原 queryForMap 在
        // 多行时抛 "Incorrect result size: expected 1, actual N"(实测 MO-2026-09-0136 = 7 行 → 追溯 500,
        // 生产工单页「追溯」按钮对多行工单全废)。现:头取首行做产品/客户/日期锚,数量改合计,产线多值时标注。
        Map<String, Object> agg = jdbc.queryForMap(
                "SELECT COUNT(*) AS 行数, ISNULL(SUM(ISNULL(pl_sl,0)),0) AS 排产数量,"
                        + " ISNULL(SUM(ISNULL(xq_sl,0)),0) AS 需求数量, ISNULL(SUM(ISNULL(rk_sl,0)),0) AS 入库数量,"
                        + " COUNT(DISTINCT NULLIF(ISNULL(scx,N''), N'')) AS 产线数,"
                        + " MAX(NULLIF(ISNULL(scx,N''), N'')) AS 任一产线,"
                        // 2026-10-19 收口:结案行数改走 CLOSED(与列表「结案」列同源),不再裸读 ja
                        + " SUM(CASE WHEN " + CLOSED + " THEN 1 ELSE 0 END) AS 结案行数"
                        + " FROM dbo.plang p WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", doc);
        head.put("行数", agg.get("行数"));
        head.put("排产数量", agg.get("排产数量"));
        head.put("需求数量", agg.get("需求数量"));
        head.put("入库数量", agg.get("入库数量"));
        head.put("余量", Num.of(agg.get("需求数量")) - Num.of(agg.get("排产数量")));
        long lineCnt = (long) Num.of(agg.get("产线数"));
        if ("".equals(String.valueOf(head.get("生产线"))) && lineCnt > 0) {
            head.put("生产线", agg.get("任一产线"));   // 首行未排产但同工单其它行已排产:别显示成"未排产"
        }
        if (lineCnt > 1) {
            head.put("生产线", "多产线(" + lineCnt + ")");
        }
        boolean allClosed = Num.of(agg.get("结案行数")) >= Num.of(agg.get("行数"));
        head.put("单据状态", allClosed ? "已结案"
                : ("".equals(String.valueOf(head.get("生产线"))) ? "未排产" : "已排产"));

        // ══ 当前行(2026-10-15 用户口径「追溯按 工单号 + 工单行号」)══════════════════════════════
        // 【根因】此前各段只按 工单号 过滤,同一工单号的多行(多订单行/多批次)数据**全混在一起**:
        //   实测 GD-2026-10-0002(8 行 / 3 批次 20261006、20261007、20261010)在产的是**行7(20261007)**,
        //   但检验段按工单号取回了 7 张单,其中 6 张属于 20261006 —— 界面上就"显示之前同工单号的数据"。
        //   更深一层:前端 WorkOrderTraceDialog 只发了 {工单号},连 rowId 都没传 ⇒ 后端 trace(no,rowId)
        //   的 rowId 只被"家族 CTE"用到,各段查询从不看它。
        // 【行级键】**scjl.gd_id 指向 plang_pc.id,不是 plang.id**(实测 gd_id=573 = 行7 的排产行);
        //   两者由 plang_pc.plang_id ↔ plang.id 对应。故报工/检验按
        //   「gd_id ∈ 本行的排产行id」**或**「gd_id 空(历史数据) 且 批次号 = 本行批次号」收敛。
        Map<String, Object> curRow = null;
        if (rowId != null) {
            List<Map<String, Object>> rr = jdbc.queryForList(
                    "SELECT TOP 1 p.id AS 行id, p.pl_xc AS 工单行号, ISNULL(p.[批次号],N'') AS 批次号,"
                            + " ISNULL(p.scx,N'') AS 生产线, ISNULL(p.pl_sl,0) AS 排产数量,"
                            + " ISNULL(p.xq_sl,0) AS 需求数量, ISNULL(p.rk_sl,0) AS 入库数量,"
                            + " ISNULL(p.dm,N'') AS 产品编码, ISNULL(p.mc,N'') AS 产品名称,"
                            + " ISNULL(p.gg,N'') AS 规格型号, ISNULL(p.lot_no,N'') AS 批号,"
                            // 订单追溯(2026-10-31):**按行**解析订单行号 —— 追溯头默认取整单首行,
                            // 老「一单多行」工单按行看时必须换成当前行的(QA 复核用例:
                            // GD-2026-09-0009 行id=22 的 工单行号=7 却显示 订单行号=1)。
                            + " " + PlangOrderLine.expr("p") + " AS 订单行号,"
                            + " " + com.yinjia.mes.service.PlangClose.closedFlag("p") + " AS 结案"
                            + " FROM dbo.plang p"
                            + PlangOrderLine.join("p")
                            + " WHERE p.pl_no=? AND p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'",
                    doc, rowId);
            if (!rr.isEmpty()) curRow = rr.get(0);
        }
        boolean byRow = curRow != null;
        String rowBatch = byRow ? String.valueOf(curRow.get("批次号")) : "";
        if (byRow) {
            // 头信息整段换成**本行**的(产品/规格/产线/数量/结案状态),再标注行号与批次 —— 别让界面
            // 拿整单聚合数去对一行的产出。
            for (String k : new String[]{"产品编码", "产品名称", "规格型号", "生产线", "批号", "结案"}) {
                head.put(k, curRow.get(k));
            }
            head.put("排产数量", curRow.get("排产数量"));
            head.put("需求数量", curRow.get("需求数量"));
            head.put("入库数量", curRow.get("入库数量"));
            head.put("余量", Num.of(curRow.get("需求数量")) - Num.of(curRow.get("排产数量")));
            head.put("单据状态", "Y".equals(String.valueOf(curRow.get("结案"))) ? "已结案"
                    : ("".equals(String.valueOf(curRow.get("生产线"))) ? "未排产" : "已排产"));
            head.put("工单行号", curRow.get("工单行号"));
            // 订单行号也按行覆盖(2026-10-31 QA P2):整单口径的头是首行解析值,按行看必须换成本行的
            head.put("订单行号", curRow.get("订单行号"));
            head.put("批次号", rowBatch);
            head.put("追溯口径", "按工单行");
        } else {
            head.put("工单行号", "");
            head.put("批次号", "");
            head.put("追溯口径", "整单");
        }
        // 本行的报工单号集合(检验段按它收敛;该行还没报工 ⇒ 空集 ⇒ 检验段正确返回"无产出")
        // 行定位三级(2026-10-16,与 WoReportService.reportRows 同口径):①gd_id ②scjl.[工单行号] ③批次号。
        //   ② 这一级是给**草稿报工**用的:权威行键 gd_id 只在审核时写,草稿期靠保存时落库的 [工单行号] 归属。
        List<String> rowReps = List.of();
        if (byRow) {
            rowReps = jdbc.queryForList(
                    "SELECT [报工单号] FROM dbo.scjl WHERE gldh=? AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " AND [报工单号] IS NOT NULL"
                            + " AND (gd_id IN (SELECT id FROM dbo.plang_pc WHERE plang_id=? AND ISNULL(asp_cancel,'N')<>'Y')"
                            + "      OR (ISNULL(gd_id,0)=0 AND ISNULL([工单行号],0)>0 AND ISNULL([工单行号],0)=?)"
                            + "      OR (ISNULL(gd_id,0)=0 AND ISNULL([工单行号],0)=0 AND ISNULL([批次号],N'')=?))",
                    String.class, doc, rowId, curRow.get("工单行号"), rowBatch);
        }
        // 报工段的行级谓词(三级锚定,同上);不传行id 时为空串=整单口径
        String repRowCond = byRow
                ? " AND (s.gd_id IN (SELECT id FROM dbo.plang_pc WHERE plang_id=? AND ISNULL(asp_cancel,'N')<>'Y')"
                        + " OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[工单行号],0)>0 AND ISNULL(s.[工单行号],0)=?)"
                        + " OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[工单行号],0)=0 AND ISNULL(s.[批次号],N'')=?))"
                : "";

        // 流转时间线:创建(plang 系统戳) + 按钮留痕(排产/撤销/调线/结案…;面板名含 快速排产/生产工单 两代)
        // 🔴 2026-10-15 按行(用户口径「流转时间线同样要根据工单行号完成」):
        //   原查询 `doc_no = @工单号` 有两个毛病 ——
        //     ① 同工单多行的留痕**全混在一起**(行3 的时间线里出现行1/行2 的排产);
        //     ② 有些写入方把行键拼进 doc_no(如 `GD-2026-10-0002#111`)⇒ 这些留痕**匹配不上、被静默丢弃**
        //        (实测撤销排产 7 条全隐形)。存量已由 migrate-usage-log-wo-line-20261015.sql 拆解回填。
        //   现:行键落在 [工单行号] 列;按行看时**只出本行 + 工单级(NULL/老留痕)**,并给每条标「范围」,
        //   让"这条是这一行的、那条是整单的"在界面上一眼可辨(而不是混着看不出)。
        List<Map<String, Object>> timeline = new ArrayList<>();
        if (!String.valueOf(head.get("创建人")).isBlank()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("步骤", "创建"); m.put("操作人", head.get("创建人")); m.put("时间", head.get("创建时间"));
            m.put("范围", byRow ? "按工单行" : "整单");
            m.put("工单行号", byRow ? curRow.get("工单行号") : null);
            timeline.add(m);
        }
        String tlRowCond = byRow ? " AND (ISNULL([工单行号],0) = ? OR [工单行号] IS NULL)" : "";
        List<Object> tlArgs = new ArrayList<>();
        tlArgs.add(doc);
        tlArgs.add(doc + "#%");   // 兼容万一还有没拆干净的老写法(迁移后应为 0 条)
        if (byRow) tlArgs.add(curRow.get("工单行号") == null ? -1 : ((Number) curRow.get("工单行号")).intValue());
        jdbc.query("SELECT action_name, user_name, CONVERT(varchar(16), created_at, 120) AS at,"
                        + " [工单行号] AS xc"
                        + " FROM yj_usage_log WHERE panel_name IN (N'快速排产', N'生产工单', N'生产加工单')"
                        + " AND (doc_no=? OR doc_no LIKE ?)"
                        + " AND action_name NOT IN (N'审核', N'结案')" + tlRowCond + " ORDER BY created_at",
                rs -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("步骤", rs.getString(1)); m.put("操作人", rs.getString(2)); m.put("时间", rs.getString(3));
                    Object xc = rs.getObject(4);
                    m.put("工单行号", xc);
                    // 范围:有行号 = 这一行的操作;NULL = 工单级(老留痕没有行键,或本就是整单动作)
                    m.put("范围", xc == null ? "整单(无行键)" : "按工单行");
                    timeline.add(m);
                }, tlArgs.toArray());

        // 排产数据:plang_pc 排产行(未排产为空)。
        // 🔴 2026-10-15 按行(用户口径「当前排产数据也不是实现根据工单号+工单行号实现」):
        //   原 `WHERE pc.pl_no=?` 会把该工单**所有行**的排产都列出来 —— 而行3 的追溯里出现行1/行2 的排产,
        //   恰恰就是用户最初报障的"显示之前同工单号的数据"。段口径标签当时已写「按工单行(本行)」,
        //   但数据是整单的 ⇒ **标签在说谎**。现按 plang_id(= 本行的排产行归属)收敛,标签与数据一致。
        //   (JOIN 已含 pc.plang_id = p.id,故此处按 pc.plang_id = 本行 id 精确取。)
        List<Map<String, Object>> sched = jdbc.queryForList(
                "SELECT p.pl_xc AS 工单行号, pc.scx AS 生产线, ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.xq_sl,0) AS 需求数量,"
                        + " ISNULL(p.rk_sl,0) AS 入库数量, " + ROW_YL + " AS 余量,"
                        + " CONVERT(varchar(10), pc.st_date, 120) AS 计划开工日,"
                        + " CONVERT(varchar(10), pc.cp_date, 120) AS 工序交期,"
                        + " CASE WHEN " + CLOSED + " THEN N'已结案'"
                        + "      WHEN ISNULL(p.[完工状态],N'') IN (N'生产完工', N'已完工') THEN N'完工' WHEN ISNULL(p.rk_sl,0) > 0 THEN N'在产' ELSE N'未完工' END AS 生产状态,"
                        + " ISNULL(pc.lb,N'') AS 排产班组, ISNULL(pc.pl_man,N'') AS 操作员,"
                        + " ISNULL(pc.[批次号],N'') AS 批次号"
                        + " FROM dbo.plang_pc pc"
                        + " JOIN dbo.plang p ON p.comm = pc.comm AND p.pl_no = pc.pl_no AND p.pl_xc = pc.pl_xc"
                        + "   AND pc.plang_id = p.id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " WHERE pc.pl_no=? AND ISNULL(pc.asp_cancel,'N')<>'Y'"
                        + (byRow ? "   AND pc.plang_id = ?" : "")
                        + " ORDER BY pc.pl_xc, pc.[批次号]",
                byRow ? new Object[]{doc, curRow.get("行id")} : new Object[]{doc});

        // 完工数据:报工记录(scjl)按 工序 汇总。本段口径(2026-11-15 一次收口):
        //   · **完成数量只算已审**(wgzt='Y'),与工序进度「完工量」同源;草稿不再冒充完工;
        //   · 新增 **待审数量**(草稿/未审),与工序进度「待审量」同源 —— 原来 SUM(sl) 把草稿混进完成数,
        //     而「单据状态」只要有一条已审就写"已审核"(实测 GD-2026-10-0226-1 组装:完成 10/状态已审核,
        //     同弹窗工序进度却是 0/待审 10);拆开后两段同源。
        //   · 单据状态三态:含草稿 / 已审核 / 草稿;
        //   · 报工人+报工时间取**同一条**(最近一张报工单)—— 原来各自 MAX,多张单时会 A 的人名配 B 的时间;
        //   · **计划数量不再取 scjl.pl_sl**(报工单上是**成品口径**,成型率 0.5 的单也写 50),改由
        //     {@link #fillDonePlanQty} 按**工序口径**回填,并下发 换算率。用户口径(2026-11-15):
        //     「工序的数据应该是换算后的数量,因为当前的工单工序存在换算机制」。
        // 2026-10-15:按行追溯时只统计**本行**的报工(gd_id=本行排产行id;历史空 gd_id 用本行批次兜底)。
        // 2026-10-16:锚定补第②级 scjl.[工单行号](草稿报工尚未写 gd_id,靠保存时落库的行号归属),
        //   并一并返回审核状态 —— 与「工序进度」段同源,避免两段一个说"有报工"、一个说"0/未开始"。
        final String repAggSql = "SELECT ISNULL(s.gxdm, N'') AS 工序,"
                + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN ISNULL(s.sl,0) ELSE 0 END) AS 完成数量,"
                + " SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN 0 ELSE ISNULL(s.sl,0) END) AS 待审数量,"
                + " MAX(CASE WHEN s.rn=1 THEN s.asp_user1 END) AS 报工人,"
                + " MAX(CASE WHEN s.rn=1 THEN CONVERT(varchar(16), s.asp_time1, 120) END) AS 报工时间,"
                + " CASE WHEN SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN ISNULL(s.sl,0) ELSE 0 END) > 0"
                + "           AND SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN 0 ELSE ISNULL(s.sl,0) END) > 0 THEN N'含草稿'"
                + "      WHEN SUM(CASE WHEN ISNULL(s.wgzt,'N')='Y' THEN ISNULL(s.sl,0) ELSE 0 END) > 0 THEN N'已审核'"
                + "      ELSE N'草稿' END AS 单据状态"
                + " FROM (SELECT s.*, ROW_NUMBER() OVER (PARTITION BY ISNULL(s.gxdm,N'')"
                + "         ORDER BY s.asp_time1 DESC, s.id DESC) AS rn"
                + "       FROM dbo.scjl s WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y'" + repRowCond + ") s"
                + " GROUP BY s.gxdm ORDER BY s.gxdm";
        List<Map<String, Object>> done = byRow
                ? jdbc.queryForList(repAggSql, doc, rowId, curRow.get("工单行号"), rowBatch)
                : jdbc.queryForList(repAggSql, doc);
        // 计划数量 + 换算率(工序口径;唯一实现见方法注释)
        fillDonePlanQty(done, doc, rowId, byRow);
        // 入库单据(产成品入库单挂 加工单号)
        // 行级收敛(2026-10-15 步5,结构变更已随 migrate-finish-in-wo-line-20261015.sql 落地):
        //   带 rowId 时按「本行」取 —— 优先 [工单行号]=本行 pl_xc,**老单没有行号**(该列 2026-10-15 才加)
        //   时按 [批次号]=本行批次兜底;两者都空=历史未标注,归入整单口径(不猜、不回填)。
        // 2026-11-13(用户口径「工单会存在多个批次号,可以在工单详情追溯中看到不同的批次号进入」):
        //   一张入库单可有多条明细行,每行一个完工日批次(批号+实收数量) ⇒ 这里按**明细行**展开返回,
        //   表头字段重复填写、批次号取明细批号(无明细的老单回退表头批次);界面据此列不同批次号。
        List<Map<String, Object>> fins = byRow
                ? jdbc.queryForList(
                        "SELECT f.[单据编号], CONVERT(varchar(10), f.[单据日期], 120) AS 单据日期,"
                                + " ISNULL(f.[入库类别],N'') AS 入库类别, ISNULL(f.[经手人],N'') AS 经手人, ISNULL(f.[备注],N'') AS 备注,"
                                + " COALESCE(NULLIF(d.[批号],N''), f.[批次号], N'') AS 批次号, f.[工单行号] AS 工单行号,"
                                + " ISNULL(d.[实收数量],0) AS 实收数量, ISNULL(d.[产品编码],N'') AS 产品编码,"
                                + " ISNULL(d.[产品名称],N'') AS 产品名称,"
                                + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                                + "      WHEN s.shr IS NOT NULL THEN N'已审核'"
                                + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' ELSE N'草稿' END AS 单据状态,"
                                + " CASE WHEN f.[工单行号] IS NOT NULL THEN N'按工单行'"
                                + "      WHEN ISNULL(f.[批次号],N'')<>N'' THEN N'按批次' ELSE N'历史未标注' END AS 收敛口径"
                                + " FROM bd_finish_in f"
                                + " LEFT JOIN bl_finish_in d ON d.[单据编号]=f.[单据编号] AND ISNULL(d.asp_cancel,'N')<>'Y'"
                                + " LEFT JOIN yj_doc_status s ON s.panel_code=N'FINISH_IN' AND s.doc_no=f.[单据编号]"
                                + " WHERE f.[加工单号]=? AND ISNULL(f.asp_cancel,'N')<>'Y'"
                                + "   AND (f.[工单行号]=? OR (f.[工单行号] IS NULL AND ISNULL(f.[批次号],N'')=?"
                                + "        AND ISNULL(f.[批次号],N'')<>N''))"
                                + " ORDER BY f.[单据编号], d.[序号]", doc, curRow.get("工单行号"), rowBatch)
                : jdbc.queryForList(
                        "SELECT f.[单据编号], CONVERT(varchar(10), f.[单据日期], 120) AS 单据日期,"
                                + " ISNULL(f.[入库类别],N'') AS 入库类别, ISNULL(f.[经手人],N'') AS 经手人, ISNULL(f.[备注],N'') AS 备注,"
                                + " COALESCE(NULLIF(d.[批号],N''), f.[批次号], N'') AS 批次号, f.[工单行号] AS 工单行号,"
                                + " ISNULL(d.[实收数量],0) AS 实收数量, ISNULL(d.[产品编码],N'') AS 产品编码,"
                                + " ISNULL(d.[产品名称],N'') AS 产品名称,"
                                + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                                + "      WHEN s.shr IS NOT NULL THEN N'已审核'"
                                + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' ELSE N'草稿' END AS 单据状态,"
                                + " CASE WHEN f.[工单行号] IS NOT NULL THEN N'按工单行'"
                                + "      WHEN ISNULL(f.[批次号],N'')<>N'' THEN N'按批次' ELSE N'历史未标注' END AS 收敛口径"
                                + " FROM bd_finish_in f"
                                + " LEFT JOIN bl_finish_in d ON d.[单据编号]=f.[单据编号] AND ISNULL(d.asp_cancel,'N')<>'Y'"
                                + " LEFT JOIN yj_doc_status s ON s.panel_code=N'FINISH_IN' AND s.doc_no=f.[单据编号]"
                                + " WHERE f.[加工单号]=? AND ISNULL(f.asp_cancel,'N')<>'Y'"
                                + " ORDER BY f.[单据编号], d.[序号]", doc);
        // 领料数据:生产领料单(领料单)—— **按 工单号+工单行号 收敛**(2026-10-15,用户口径)。
        // 🔴 原实现 `WHERE m.[加工单号]=?` 查的是**明细行** bl_material_out.[加工单号] —— 该列**实测全为空**
        //   (转领料单只写单头,明细由仓库补填)⇒ 这一段永远返回空,用户看到的就是"领料数据没有"。
        //   行键在**单头**:bd_material_out 有 [加工单号] + [工单行号](转领料单按行写入)。
        //   ⇒ 改为按单头过滤 + LEFT JOIN 明细:
        //      · 领料单已开但材料还没补填时,该单**仍应出现**(材料列空),否则界面像是没领过料;
        //      · 行级:只取本行号的单;工单行号 空/0 的老单是**工单级**单据(占整单),每行都显示 ——
        //        与 WorkOrderPickingService 守卫② 的既有口径一致。
        String pickRowCond = "";
        List<Object> pickArgs = new ArrayList<>();
        pickArgs.add(doc);
        if (byRow) {
            pickRowCond = " AND (ISNULL(h.[工单行号],0) = ? OR ISNULL(h.[工单行号],0) = 0)";
            pickArgs.add(curRow.get("工单行号") == null ? -1 : ((Number) curRow.get("工单行号")).intValue());
        }
        List<Map<String, Object>> picks = jdbc.queryForList(
                "SELECT h.[单据编号] AS 领料单号, CONVERT(varchar(10), h.[单据日期], 120) AS 领料日期,"
                        + " ISNULL(h.[工单行号],0) AS 工单行号,"
                        // 范围:单头有行号 = 属于本行;行号空/0 = 工单级老单(占整单,每行都显示)
                        + " CASE WHEN ISNULL(h.[工单行号],0) = 0 THEN N'整单(老单无行号)' ELSE N'按工单行' END AS 范围,"
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                        + "      WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS 单据状态,"
                        + " ISNULL(m.[材料编码],N'') AS 材料编码, ISNULL(m.[材料名称],N'') AS 材料名称,"
                        + " ISNULL(m.[规格型号],N'') AS 规格型号, ISNULL(m.[计量单位],N'') AS 单位,"
                        + " ISNULL(m.[数量],0) AS 数量, ISNULL(m.[批号],N'') AS 批号, ISNULL(m.[明细备注],N'') AS 备注"
                        + " FROM dbo.bd_material_out h"
                        + " LEFT JOIN dbo.bl_material_out m ON m.[单据编号] = h.[单据编号]"
                        + "   AND ISNULL(m.asp_cancel,'N') <> 'Y'"
                        + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = 'MATERIAL_OUT' AND s.doc_no = h.[单据编号]"
                        + " WHERE h.[加工单号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y'" + pickRowCond
                        // 已作废(界面删除)的领料单不算"领料数据"—— 与 refreshPickList 的存活口径一致
                        + "   AND ISNULL(s.canceled,'N') <> 'Y'"
                        + " ORDER BY h.[单据编号], m.[id]",
                pickArgs.toArray());

        // ══ 质检段(2026-10-14 用户口径「工单结束要能对上成品检验单」)══════════════════════════
        // 三类工序检验单:成型 CX / 切炭 QT / 组装成品 ZJ —— 报工**审核**时按工序自动生成
        // (ButtonService.woInspGenerate;混料/装箱按 9.29 会议口径不出单)。三表同构 ⇒ 换表名同段 SQL 全查。
        //  · 工单号是检验单头上唯一的工单维度键(头表暂无「工单行号」,分批报工会出多张,靠批次号/报工单号区分);
        //  · **单据状态必须走 yj_doc_status 推导**:这三张表的物理「单据状态」列实测全为 NULL(引擎不写),
        //    口径与面板列表 QueryService.docStatus 一致(canceled→stopped→pending→shr→草稿);
        //  · 合格/不合格数量按明细「不合格数量」列汇总;**合格数量是派生值 = 表头检验数量 − Σ不合格**
        //    (2026-10-15 数据一致性修订:只有检过才有合格数,见下方 SELECT 内注释);
        //  · 下游单号 = 该检验单审核后自动生成的下游(产成品入库单 FINISH_IN)。
        List<Map<String, Object>> qc = new ArrayList<>();
        // 行级收敛(2026-10-15 用户口径「按工单号+工单行号」):
        //   ① **首选本行的 工单行号** —— 三张检验单头已补该列(migrate-wo-insp-wo-line-20261015.sql,
        //      报工审核自动生单时按 scjl.[工单行号] 写入)⇒ 直接按行号收敛,不依赖报工单号;
        //   ② 2026-10-15 之前的老检验单**没有行号** ⇒ 退回「本行产生的报工单号集合」(rowReps,
        //      已按 gd_id/批次收敛)过滤。
        //   本行还没报工且老单也没有 ⇒ 不出任何检验单 —— 这是**正确**结果:这行还没有产出。
        String qcRowCond = "";
        List<Object> qcRowArgs = new ArrayList<>();
        if (byRow) {
            Integer curXc = curRow.get("工单行号") == null ? null : ((Number) curRow.get("工单行号")).intValue();
            if (rowReps.isEmpty()) {
                // 没有本行报工单 ⇒ 只能靠行号(老单无行号,故一并排除)
                qcRowCond = curXc == null ? " AND 1=0" : " AND h.[工单行号] = ?";
                if (curXc != null) qcRowArgs.add(curXc);
            } else {
                StringBuilder ph = new StringBuilder();
                for (int i = 0; i < rowReps.size(); i++) ph.append(i == 0 ? "?" : ",?");
                qcRowCond = " AND (h.[工单行号] = ? OR (ISNULL(h.[工单行号],0) = 0 AND h.报工单号 IN (" + ph + ")))";
                qcRowArgs.add(curXc == null ? -1 : curXc);
                qcRowArgs.addAll(rowReps);
            }
        }
        for (Map.Entry<String, InspSpec> e : INSP_HEAD.entrySet()) {
            String panel = e.getKey();
            InspSpec spec = e.getValue();
            String tbl = spec.headTable();                   // 本类常量取值,无注入面
            String ngCol = spec.ngColumn();                  // 同上(制程明细是「不良数量」)
            List<Object> qcArgs = new ArrayList<>();
            qcArgs.add(panel); qcArgs.add(panel); qcArgs.add(doc);
            qcArgs.addAll(qcRowArgs);
            qc.addAll(jdbc.queryForList(
                    "SELECT h.单据编号 AS 检验单号, N'" + spec.label() + "' AS 检验类型,"
                            + " ISNULL(h.工序,N'') AS 工序,"
                            + " CONVERT(varchar(10), h.单据日期, 120) AS 检验日期,"
                            + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                            + "      WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                            + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中'"
                            + "      WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS 单据状态,"
                            + " ISNULL(h.总结论,N'') AS 总结论,"
                            + " ISNULL(h.报工数量,0) AS 送检数量, ISNULL(h.检验数量,0) AS 检验数量,"
                            // 🔴 2026-10-15 用户口径(数据一致性修订):
                            //   「需要完成当前的检验单才会显示对应的合格数量，否则不会显示才是正确的」。
                            //   ⇒ 合格数量 = **检验数量** − Σ明细不合格数量，而不是原来的「报工数量 − 不合格」。
                            //   为什么改：检验单是报工审核自动生成的**空草稿**(明细全空、检验数量=0)，
                            //   旧口径会凭「报工数量」凭空算出 161/161/160 的合格数，并把汇总结论写成
                            //   「全部合格」—— 可什么都没检。
                            //   ⇒ 未检验(检验数量为空或 ≤0)时返回 **NULL**（界面该列留空，即"不显示"），
                            //     这比给 0 更贴用户口径；检验过的单才有数值。负值兜 0
                            //     (不合格填超检验数量时不在追溯页显示负数)。
                            + " CASE WHEN ISNULL(h.检验数量,0) <= 0 THEN NULL"
                            + "      WHEN ISNULL(h.检验数量,0) - ISNULL(d.不合格数量,0) < 0 THEN 0"
                            + "      ELSE ISNULL(h.检验数量,0) - ISNULL(d.不合格数量,0) END AS 合格数量,"
                            + " ISNULL(d.不合格数量,0) AS 不合格数量,"
                            + " ISNULL(h.检验员,N'') AS 检验员, ISNULL(h.批次号,N'') AS 批次号,"
                            + " ISNULL(h.报工单号,N'') AS 报工单号, ISNULL(h.处理方式,N'') AS 处理方式,"
                            + " ISNULL((SELECT TOP 1 l.target_form_no FROM dbo.form_flow_link l"
                            + "          WHERE l.source_panel_code=? AND l.source_form_no=h.单据编号"
                            + "            AND l.link_status='ACTIVE' ORDER BY l.id), N'') AS 下游单号"
                            + " FROM dbo." + tbl + " h"
                            + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code=? AND s.doc_no=h.单据编号"
                            + " LEFT JOIN (SELECT 单据编号,"
                            // 🔴 2026-10-15 改口径(用户:「汇总保持当前表格列的填入合格数量的多少」):
                            //   原来按明细的「判定=合格/不合格」再取「数量」求和 —— 依赖生单时**预铺**的
                            //   合格/不合格两行;现在生单不再预填明细,改为一律 **对明细列 合格数量/不合格数量 求和**。
                            //   品质在明细里按检验项目填几行都行,汇总天然是各行合计。
                            + "      SUM(ISNULL(" + ngCol + ",0)) AS 不合格数量"
                            // ↑ 只汇总「不合格数量」:合格数量改为 表头**检验数量** − 本值
                            //   (2026-10-15 数据一致性修订,详见外层 CASE:未检验不得显示合格数)
                            + "    FROM dbo." + tbl.replace("_head", "_detail")
                            + "   WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据编号) d"
                            + "   ON d.单据编号 = h.单据编号"
                            + " WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND h.工单号=?" + qcRowCond,
                    qcArgs.toArray()));
        }
        // 排序:按 首件 → 制程 → 出货检验表观 的工序顺序,同类型再按单号(2026-10-18 三张单一起进追溯)
        // ⚠ 2026-11-11:第三项跟着 INSP_HEAD 的 label 一起改名(排序键 = 下发的 `检验类型` 原文,
        //   两处必须同值,否则 QC_ASM_INSP 的单在追溯里会排到最后)。
        List<String> typeOrder = List.of("首件检验", "制程检验", "出货检验表观");
        qc.sort((a, b) -> {
            int ia = typeOrder.indexOf(String.valueOf(a.get("检验类型")));
            int ib = typeOrder.indexOf(String.valueOf(b.get("检验类型")));
            if (ia != ib) return Integer.compare(ia < 0 ? 99 : ia, ib < 0 ? 99 : ib);
            return String.valueOf(a.get("检验单号")).compareTo(String.valueOf(b.get("检验单号")));
        });
        // 汇总(「对上」用):应检 = 成型(首件+制程)/组装(组装成品),与 WorkOrderInspectionService.OP_TYPES 同源;
        // 已检 = 存活检验单上出现的工序;缺检 = 应检 − 已检。
        // 合格/不合格取各单派生值求和(未检验的合格数为 NULL，Num.of 按 0 计)。
        LinkedHashSet<String> doneOps = new LinkedHashSet<>();
        double passQty = 0, ngQty = 0, inspQty = 0;
        int auditedCnt = 0;
        for (Map<String, Object> m : qc) {
            String op = String.valueOf(m.get("工序")).trim();
            if (!op.isEmpty()) doneOps.add(op);
            passQty += Num.of(m.get("合格数量"));
            ngQty += Num.of(m.get("不合格数量"));
            inspQty += Num.of(m.get("检验数量"));
            if ("已审核".equals(String.valueOf(m.get("单据状态")))) auditedCnt++;
        }
        List<String> missOps = new ArrayList<>();
        for (String op : INSP_OPS) if (!doneOps.contains(op)) missOps.add(op);
        Map<String, Object> qcSum = new LinkedHashMap<>();
        qcSum.put("应检工序", INSP_OPS);
        qcSum.put("已检工序", new ArrayList<>(doneOps));
        qcSum.put("缺检工序", missOps);
        qcSum.put("检验单数", qc.size());
        qcSum.put("已审核数", auditedCnt);
        qcSum.put("检验数量合计", Math.round(inspQty * 10000d) / 10000d);
        qcSum.put("合格数量合计", Math.round(passQty * 10000d) / 10000d);
        qcSum.put("不合格数量合计", Math.round(ngQty * 10000d) / 10000d);
        // 结论(2026-10-15 数据一致性修订):「全部合格」的判据从 passQty>0 改为 **检验过**
        // (inspQty>0)。旧口径下"报工审核自动生成的空检验单"也能凑出 passQty>0 ⇒ 一条没检
        // 就报「全部合格」。现在:有不合格 → 存在不合格;没检过(inspQty=0) → 未检验;
        // 否则三道都出单且检过 → 全部合格;还有工序没出单 → 缺检。
        qcSum.put("结论", ngQty > 0 ? "存在不合格"
                : (inspQty <= 0 ? "未检验"
                : (!missOps.isEmpty() ? "缺检" : "全部合格")));

        // 父子工单(切单,9.29 批次① 2026-10-05):本单切出的子单 + 本单的来源父单 —— 追溯「同一产品」
        // 行级收敛(2026-10-15 步3):**本行**切出的子单(plang.源工单行id = 本行 id),不是整单切出的全部;
        //   老数据没有 源工单行id 时(只有 源工单号)退回按工单号 —— 不猜行,如实回落到整单口径。
        List<Map<String, Object>> children = byRow
                ? jdbc.queryForList(
                        "SELECT pl_no AS 工单号, pl_xc AS 工单行号, ISNULL([批次号],N'') AS 批次号,"
                                + " ISNULL(pl_sl,0) AS 排产数量, [拆分序号] AS 拆分序号,"
                                + " CASE WHEN " + CLOSED + " THEN N'已结案' ELSE N'在产' END AS 状态"
                                + " FROM dbo.plang p WHERE [源工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'"
                                + "   AND ([源工单行id]=? OR [源工单行id] IS NULL)"
                                + " ORDER BY ISNULL([拆分序号],0), pl_no", doc, rowId)
                : jdbc.queryForList(
                        "SELECT pl_no AS 工单号, pl_xc AS 工单行号, ISNULL([批次号],N'') AS 批次号,"
                                + " ISNULL(pl_sl,0) AS 排产数量, [拆分序号] AS 拆分序号,"
                                + " CASE WHEN " + CLOSED + " THEN N'已结案' ELSE N'在产' END AS 状态"
                                + " FROM dbo.plang p WHERE [源工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'"
                                + " ORDER BY ISNULL([拆分序号],0), pl_no", doc);
        // 父单:按行追溯时**必须**是本行的源工单行(源工单行id = 本行 id);不带行id 才退回"本单首个父单"
        List<Map<String, Object>> parentsOf = byRow
                ? jdbc.queryForList(
                        "SELECT p.pl_no AS 工单号, p.pl_xc AS 工单行号, ISNULL(p.pl_sl,0) AS 排产数量,"
                                + " p.id AS 工单行id, c.[拆分序号] AS 拆分序号"
                                + " FROM dbo.plang c JOIN dbo.plang p ON p.id = c.[源工单行id] AND ISNULL(p.asp_cancel,'N')<>'Y'"
                                + " WHERE c.pl_no=? AND c.id=? AND ISNULL(c.asp_cancel,'N')<>'Y'", doc, rowId)
                : jdbc.queryForList(
                        "SELECT TOP 1 p.pl_no AS 工单号, p.pl_xc AS 工单行号, ISNULL(p.pl_sl,0) AS 排产数量,"
                                + " p.id AS 工单行id, c.[拆分序号] AS 拆分序号"
                                + " FROM dbo.plang c JOIN dbo.plang p ON p.id = c.[源工单行id] AND ISNULL(p.asp_cancel,'N')<>'Y'"
                                + " WHERE c.pl_no=? AND ISNULL(c.asp_cancel,'N')<>'Y' ORDER BY c.id", doc);
        // 调拨轨迹(9.29 批次②):每次调拨一行,撤销的也留痕(状态列区分)
        // 行级收敛(2026-10-15 步1,零改表):带 rowId 时按 wo_transfer_log.plang_id(行级键,**已有**)过滤;
        //   老记录 plang_id 为空(id=2 那条)只能在**整单口径**显示 —— 不猜、不回填(用户口径)。
        List<Map<String, Object>> transfers = byRow
                ? jdbc.queryForList(
                        "SELECT CONVERT(varchar(16), asp_time1, 120) AS 时间, ISNULL(从生产线,N'') AS 从生产线,"
                                + " ISNULL(从车间,N'') AS 从车间, ISNULL(到生产线,N'') AS 到生产线, ISNULL(到车间,N'') AS 到车间,"
                                + " ISNULL(数量,0) AS 数量, ISNULL(原因,N'') AS 原因, ISNULL(asp_user1,N'') AS 操作人,"
                                + " CASE WHEN ISNULL(asp_cancel,'N')='Y' THEN N'已撤销' ELSE N'生效' END AS 状态,"
                                + " CONVERT(varchar(16), asp_time2, 120) AS 撤销时间, ISNULL(asp_user2,N'') AS 撤销人,"
                                + " ISNULL(plang_id,0) AS 工单行id"
                                + " FROM dbo.wo_transfer_log WHERE pl_no=? AND plang_id=? ORDER BY id", doc, rowId)
                : jdbc.queryForList(
                        "SELECT CONVERT(varchar(16), asp_time1, 120) AS 时间, ISNULL(从生产线,N'') AS 从生产线,"
                                + " ISNULL(从车间,N'') AS 从车间, ISNULL(到生产线,N'') AS 到生产线, ISNULL(到车间,N'') AS 到车间,"
                                + " ISNULL(数量,0) AS 数量, ISNULL(原因,N'') AS 原因, ISNULL(asp_user1,N'') AS 操作人,"
                                + " CASE WHEN ISNULL(asp_cancel,'N')='Y' THEN N'已撤销' ELSE N'生效' END AS 状态,"
                                + " CONVERT(varchar(16), asp_time2, 120) AS 撤销时间, ISNULL(asp_user2,N'') AS 撤销人,"
                                + " ISNULL(plang_id,0) AS 工单行id"
                                + " FROM dbo.wo_transfer_log WHERE pl_no=? ORDER BY id", doc);

        // 家族(切单血缘,9.29 批次① 会议口径:多级切分一律按根单聚合)。
        // ⚠ 聚合单元=**工单行**(plang.id):同一 pl_no 可有多行(多订单行/多批次),按单号聚合会把整单
        //   无关行也算进来(实测 MO-2026-09-0136 有 8 行 → Σ计划 虚高)。故按 行id 走精确血缘:
        //   先沿 源工单行id 上溯到根行,再从根行下溯全部子孙(递归 CTE)。
        // 🔴 2026-10-15 步3 修:**原 CTE 只下溯、根本没上溯** —— 传进来的若是子行/孙行(实测
        //   MO-2026-09-0137-1-1 的 id=102,父=101,祖父=91),家族清单就只剩它自己一行,根工单号
        //   也跟着错成它自己。现按注释里的口径真做两段:up 上溯到根 → fam 从根下溯全部子孙。
        Long famRowId = rowId == null ? null : rowId;
        if (famRowId == null) {
            List<Map<String, Object>> first = jdbc.queryForList(
                    "SELECT TOP 1 id FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", doc);
            if (!first.isEmpty()) famRowId = ((Number) first.get(0).get("id")).longValue();
        }
        List<Map<String, Object>> family = famRowId == null ? List.of() : jdbc.queryForList(
                "WITH up AS ("
                        + "  SELECT p.id, p.[源工单行id] FROM dbo.plang p WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "  UNION ALL"
                        + "  SELECT p.id, p.[源工单行id] FROM dbo.plang p JOIN up u ON p.id = u.[源工单行id]"
                        + "    WHERE ISNULL(p.asp_cancel,'N')<>'Y'),"
                        + " root AS (SELECT TOP 1 id FROM up WHERE [源工单行id] IS NULL ORDER BY id),"
                        + " fam AS ("
                        + "  SELECT p.* FROM dbo.plang p WHERE p.id IN (SELECT id FROM root)"
                        + "  UNION ALL"
                        + "  SELECT p.* FROM dbo.plang p JOIN fam f ON p.[源工单行id] = f.id WHERE ISNULL(p.asp_cancel,'N')<>'Y')"
                        + " SELECT pl_no AS 工单号, pl_xc AS 工单行号, ISNULL([批次号],N'') AS 批次号,"
                        + "   ISNULL([是否切单],N'N') AS 是否切单, [拆分序号] AS 拆分序号,"
                        + "   ISNULL([源工单号],N'') AS 源工单号, ISNULL([根工单号],N'') AS 根工单号,"
                        + "   ISNULL(pl_sl,0) AS 计划数量, ISNULL(rk_sl,0) AS 入库数量, ISNULL(scx,N'') AS 生产线,"
                        // fam 是 p.* 的递归 CTE ⇒ 用 fam 当别名照样能走 PlangClose(2026-10-19 收口)
                        + "   CASE WHEN " + com.yinjia.mes.service.PlangClose.closed("fam")
                        + "        THEN N'已结案' ELSE N'在产' END AS 状态"
                        + " FROM fam ORDER BY ISNULL([是否切单],N'N'), pl_no, pl_xc", famRowId);
        String rootNo = family.isEmpty() ? doc : String.valueOf(
                family.stream().filter(x -> "N".equals(String.valueOf(x.get("是否切单")))).findFirst()
                        .map(x -> x.get("工单号")).orElse(doc));
        Map<String, Object> famSum = new LinkedHashMap<>();
        famSum.put("根工单号", rootNo);
        famSum.put("张数", family.size());
        famSum.put("计划数量合计", Math.round(family.stream().mapToDouble(x -> Num.of(x.get("计划数量"))).sum() * 10000d) / 10000d);
        famSum.put("入库数量合计", Math.round(family.stream().mapToDouble(x -> Num.of(x.get("入库数量"))).sum() * 10000d) / 10000d);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("头", head);
        out.put("时间线", timeline);
        out.put("排产数据", sched);
        out.put("完工数据", done);
        out.put("入库单据", fins);
        out.put("质检数据", qc);
        out.put("质检汇总", qcSum);
        out.put("领料数据", picks);
        out.put("子工单", children);
        out.put("父工单", parentsOf);
        out.put("调拨轨迹", transfers);
        out.put("家族汇总", famSum);
        out.put("家族清单", family);
        // 口径说明(2026-10-15):让前端/用户一眼知道**哪几段是按行、哪几段仍是整单**,避免再次误会。
        out.put("口径说明", byRow
                ? "按工单行(行号 " + head.get("工单行号") + " / 批次 " + rowBatch + "):"
                        + "报工段、检验段、工序进度、入库段、**领料段**、调拨轨迹、父子/家族血缘已收敛到本行"
                        + "(报工按 scjl.gd_id → 本行排产行,历史空 gd_id 用本行批次兜底;"
                        + "检验单按 工单行号=本行行号 收敛(2026-10-15 起检验单头已带该列;"
                        + "更早的老单无行号,退回按本行产生的报工单号收敛);"
                        + "**领料按单头 工单行号=本行行号 收敛**(2026-10-15 改;原来错查明细 bl_material_out.加工单号 ——"
                        + "该列实测全空,故这一段一直是空的);"
                        + "入库单按 工单行号=本行行号 收敛,2026-10-15 前的老单无行号则按本行批次兜底、两者都空标「历史未标注」)。"
                        + "工单级单据(领料/入库单头 工单行号 空或 0 的老单)属**整单**,每行都显示(与转领料的占整单守卫同口径)。"
                        + "**流转时间线**已按行(yj_usage_log 2026-10-15 起带「工单行号」列):"
                        + "只出本行留痕 + 工单级留痕(结案等整单动作、以及 2026-10-15 前没有行键的老留痕),"
                        + "每条标了「范围」可辨。"
                        + "**排产数据**也按行(2026-10-15:原来按 pc.pl_no 取该工单**全部**排产行,"
                        + "行3 的追溯里会出现行1/行2 的排产 —— 段口径标签写「按工单行(本行)」而数据是整单的,标签在说谎;"
                        + "现按 pc.plang_id=本行收敛,标签与数据一致)。"
                : "整单口径(未指定工单行):各段按工单号汇总。");
        // 每段口径(前端按段显示「按工单行」/「整单」小胶囊,2026-10-15 步2)
        Map<String, Object> segScope = new LinkedHashMap<>();
        String rowScope = byRow ? "按工单行" : "整单";
        segScope.put("工序进度", rowScope);
        segScope.put("流转时间线", rowScope);
        segScope.put("调拨轨迹", rowScope);
        segScope.put("排产数据", rowScope);
        segScope.put("完工数据", rowScope);
        segScope.put("入库单据", rowScope);
        segScope.put("质检数据", rowScope);
        segScope.put("领料数据", rowScope);
        segScope.put("血缘", rowScope);
        segScope.put("家族清单", rowScope);
        out.put("分段口径", segScope);
        return out;
    }

    /**
     * 追溯「完工数据」段的 **工序口径计划量 + 换算率** 回填(2026-11-15)。
     *
     * <p><b>为什么改</b>:原 SQL 取 {@code MAX(scjl.pl_sl)} —— 那是**报工单上的成品口径计划量**
     * (成型换算率 0.5 的行也写 50),而同一行的「完成数量」是**工序口径**的报工量。
     * 实测 GD-2026-11-0028-1 成型:计划显示 50 / 完成 25 ⇒ 看上去"只做了一半",
     * 与上方工序进度(25/25 已完工)自相矛盾。用户口径(2026-11-15):
     * 「工序的数据应该是换算后的数量,因为当前的工单工序存在换算机制」。
     *
     * <p><b>口径</b>(与工序进度 {@code ProcessTaskService#stepsSummary}、报工封顶
     * {@code WoReportService} 同一个算式):
     * <ol>
     *   <li>该道工序计划量 = **本行排产数量 × 该道自己的换算率**(各道独立折算、❌ 不累乘;率空/≤0 按 1);</li>
     *   <li>**整单口径**(不带工单行id)按**各行分别折算后累加**,❌ 不是「整单合计 × 一次换算率」——
     *       同一工单可有多行(实测 GD-2026-09-0009 = 11 行),各行路线与换算率可以不同;每行用**自己的路线**取率;</li>
     *   <li>路线里查不到该工序(路线改过/老单)→ 按率 1:与 {@code routeLines}「无明细=标准五道、率 1」
     *       同一兜底,保证有报工的工序不会凭空显示 0 计划;</li>
     *   <li>{@code 换算率} 列只为把换算过程摆在明面上(计划量 = 排产数量 × 该道换算率):
     *       各行/各道率一致才回填,不一致留空(不拿其中一个充数)。</li>
     * </ol>
     *
     * <p><b>为什么不用工序台账 {@code wo_process_line.计划数量}</b>(2026-11-15 决策,别再改回去):
     * 台账是排产/切单时按同一算式算好的存量快照,健康数据与算式**逐行相等**;但存量里有
     * **9 行**是历史脏值(如 GD-2026-09-0049 行1 排产 1100、成型台账 56000 = 旧 bug 串行),
     * 若这里优先读台账,会出现「完工数据 计划 56000 / 同一弹窗工序进度 1100」的新自相矛盾。
     * 看板 {@link #planQtyExpr(String)}(当前工序计划量)仍台账优先,那 9 行的台账订正属**另开的存量任务**。
     *
     * @param done  完工数据行(就地写入 {@code 计划数量} / {@code 换算率})
     * @param doc   工单号
     * @param rowId 工单行id(plang.id;null = 整单口径)
     * @param byRow 是否按工单行口径
     */
    private void fillDonePlanQty(List<Map<String, Object>> done, String doc, Long rowId, boolean byRow) {
        if (done == null || done.isEmpty()) return;
        // ① 本行(或整单全部有效行)的排产数量 + 工艺路线(整单时要逐行折算,不能拿合计乘一次率)
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.[工艺路线],N'') AS 工艺路线"
                        + " FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + (byRow ? " AND p.id=?" : "")
                        + " ORDER BY p.pl_xc, p.id", byRow ? new Object[]{doc, rowId} : new Object[]{doc});
        if (rows.isEmpty()) return;
        // ② 路线换算率(路线 → 工序 → 率;同一路线同一道有多条时取最大,与 ProcessTaskService 一致)
        Map<String, Map<String, Double>> rates = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT r.工艺路线编码, r.工序名称, MAX(ISNULL(r.换算率,1)) AS 换算率"
                        + " FROM dbo.bs_route r WHERE ISNULL(r.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(r.工序名称,N'')<>N''"
                        + "   AND r.工艺路线编码 IN (SELECT DISTINCT ISNULL(p.[工艺路线],N'') FROM dbo.plang p"
                        + "        WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y')"
                        + " GROUP BY r.工艺路线编码, r.工序名称", doc)) {
            rates.computeIfAbsent(String.valueOf(r.get("工艺路线编码")).trim(), k -> new HashMap<>())
                    .put(String.valueOf(r.get("工序名称")).trim(), Num.of(r.get("换算率")));
        }
        for (Map<String, Object> d : done) {
            String op = String.valueOf(d.get("工序") == null ? "" : d.get("工序")).trim();
            if (op.isEmpty()) continue;
            double total = 0;
            LinkedHashSet<Double> usedRates = new LinkedHashSet<>();
            for (Map<String, Object> row : rows) {
                double rate = rateOf(rates, String.valueOf(row.get("工艺路线")), op);
                usedRates.add(rate);                             // 换算率列:与"这一道到底折了多少"同源
                total += Num.of(row.get("排产数量")) * rate;      // 工序计划量 = 本行排产数量 × 该道换算率
            }
            d.put("计划数量", r4(total));
            // 换算率:各行一致才显示(空串=各行口径不一,不拿其中一个充数;前端显示 '-')
            d.put("换算率", usedRates.size() == 1 ? r4(usedRates.iterator().next()) : "");
        }
    }

    /** 路线里某道工序的换算率;路线为空 / 路线里没有该工序 ⇒ 1(不折算,见 {@link #fillDonePlanQty}) */
    private static double rateOf(Map<String, Map<String, Double>> rates, String route, String op) {
        Map<String, Double> m = rates.get(route == null ? "" : route.trim());
        if (m == null) return 1;
        Double r = m.get(op);
        return r == null || r <= 0 ? 1 : r;
    }

    /**
     * 打印生产任务单留痕(2026-10-15 改按「工单号 + 工单行号」落 plang):
     * <p>⚠ 原实现 UPDATE {@code bd_manu_order}(bd 系工单表)—— 2026-09-27「plang 单轨」后
     * 生产工单已全部走参考库 {@code plang},该表实测只剩 13 行历史 MO 单 ⇒ **打印次数/打印人/打印时间
     * 从来没落到界面上显示的这些工单上**(留痕静默丢失)。现与生产工单列表页同一落点与同一行键
     * (comm + pl_no + pl_xc + 批次号;见 {@code WorkOrderListController.printStamp})。
     */
    @Transactional
    public Map<String, Object> printStamp(List<Map<String, Object>> rows, String user) {
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("请先勾选要打印的加工单");
        List<String> done = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String no = str(r.get("加工单号"));
            if (no == null) no = str(r.get("工单号"));
            if (no == null) continue;
            Object rid = r.get("行id");
            Long rowId = rid instanceof Number n ? n.longValue() : null;
            if (rowId == null && rid != null && !String.valueOf(rid).isBlank()) {
                try { rowId = Long.valueOf(String.valueOf(rid).trim()); } catch (NumberFormatException ignore) { }
            }
            String comm = str(r.get("公司代码"));
            String batch = str(r.get("批次号"));
            Integer xc = null;
            Object x = r.get("工单行号");
            if (x instanceof Number n) xc = n.intValue();
            else if (x != null && !String.valueOf(x).isBlank()) {
                try { xc = Integer.valueOf(String.valueOf(x).trim()); } catch (NumberFormatException ignore) { }
            }
            // 行键优先级:行id(plang.id,唯一) > comm+单号+行号+批次号(列表页同口径)
            int n = rowId != null
                    ? jdbc.update("UPDATE dbo.plang SET asp_print = ISNULL(asp_print,0) + 1,"
                            + " [打印人]=?, [打印时间]=SYSDATETIME()"
                            + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", user, rowId)
                    : jdbc.update("UPDATE dbo.plang SET asp_print = ISNULL(asp_print,0) + 1,"
                            + " [打印人]=?, [打印时间]=SYSDATETIME()"
                            + " WHERE pl_no=? AND (? IS NULL OR pl_xc=?)"
                            + " AND ((? = N'' AND [批次号] IS NULL) OR [批次号] = ?)"
                            + " AND (? = N'' OR comm=?) AND ISNULL(asp_cancel,'N')<>'Y'",
                    user, no, xc, xc, batch == null ? "" : batch, batch == null ? "" : batch,
                    comm == null ? "" : comm, comm);
            if (n > 0) done.add(no + (xc == null ? "" : " 行" + xc));
        }
        if (done.isEmpty()) throw new IllegalStateException("无可打印的工单(plang 中未找到)");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("打印张数", done.size());
        out.put("单号清单", done);
        return out;
    }

    /**
     * 批量调线(2026-09-27 切 plang_pc×plang;2026-10-15 改按**工单行**):
     *  勾选已排工单 → 调到目标生产线;同步改 plang_pc.scx(排产表)与 plang.scx(工单主表);
     *  作废/结案拒绝,停用线拒绝;留痕。
     * <p>⚠ 原实现按 {@code pc.pl_no=?} **整单**改线 —— 同工单号多行会被一起搬走(与
     *  「能按行的都按行;同工单号不同行除同源销售订单外无任何关联」的用户口径冲突)。
     *  现:带 {@code 行id} 只动那一行;不带(旧调用)退回整单,保持兼容。
     */
    @Transactional
    public Map<String, Object> reassign(List<Map<String, Object>> rows, String toLine, String user) {
        if (toLine == null || toLine.isBlank()) throw new IllegalArgumentException("请选择目标生产线");
        Integer dis;
        try {
            dis = jdbc.queryForObject(
                    "SELECT CASE WHEN ISNULL(停用,0) = 1 THEN 1 ELSE 0 END FROM bs_prod_line"
                            + " WHERE [生产线] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, toLine);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            dis = null;
        }
        if (dis != null && dis == 1) {
            throw new IllegalArgumentException("目标生产线「" + toLine + "」已停用,不可调入(如需启用请在 基础资料→生产线 打开)");
        }
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String no = str(r.get("加工单号"));
            if (no == null) no = str(r.get("工单号"));
            if (no == null) continue;
            Object rid = r.get("行id");
            Long rowId = rid instanceof Number n ? n.longValue() : null;
            if (rowId == null && rid != null && !String.valueOf(rid).isBlank()) {
                try { rowId = Long.valueOf(String.valueOf(rid).trim()); } catch (NumberFormatException ignore) { }
            }
            final Long row = rowId;
            try {
                // 结案守卫也按行:带行id 时只看该行(同工单另一行已结案不该挡住这一行)
                Integer closed = row == null
                        ? jdbc.queryForObject(
                                "SELECT COUNT(*) FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                                        + " AND " + CLOSED + "", Integer.class, no)
                        : jdbc.queryForObject(
                                "SELECT COUNT(*) FROM dbo.plang p WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                                        + " AND " + CLOSED + "", Integer.class, row);
                if (closed != null && closed > 0) throw new IllegalStateException("已结案,不能调线");
                int n = row == null
                        ? jdbc.update("UPDATE pc SET pc.scx=?, pc.asp_user2=?, pc.asp_time2=GETDATE()"
                                        + " FROM dbo.plang_pc pc WHERE pc.pl_no=? AND ISNULL(pc.asp_cancel,'N')<>'Y'",
                                toLine, user, no)
                        : jdbc.update("UPDATE pc SET pc.scx=?, pc.asp_user2=?, pc.asp_time2=GETDATE()"
                                        + " FROM dbo.plang_pc pc WHERE pc.plang_id=? AND ISNULL(pc.asp_cancel,'N')<>'Y'",
                                toLine, user, row);
                if (n == 0) throw new IllegalStateException("该单未排产(排产表无记录)");
                if (row == null) {
                    jdbc.update("UPDATE dbo.plang SET scx=?, asp_user2=?, asp_time2=GETDATE()"
                                    + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(scx,N'')<>N''", toLine, user, no);
                } else {
                    jdbc.update("UPDATE dbo.plang SET scx=?, asp_user2=?, asp_time2=GETDATE()"
                                    + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", toLine, user, row);
                }
                // 预排台账同步:把**当前已落实**那道的实际线改成新线(否则台账与实际分叉;计划线不动);
                // 按行调线时只动该行台账(工单行id IS NULL 的老台账属整单,一并跟随,与撤销排产同口径)
                jdbc.update("UPDATE dbo.wo_process_line SET 实际生产线=?, asp_user2=?, asp_time2=GETDATE()"
                        + " WHERE 工单号=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(状态,N'')=N'已落实'"
                        + "   AND (? IS NULL OR 工单行id=? OR 工单行id IS NULL)", toLine, user, no, row, row);
                logUsage(user, "批量调线", no, row == null ? null : xcOfRowId(row));
                done.add(row == null ? no : no + " 行" + row);
            } catch (IllegalStateException e) {
                failed.add(no + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无行可调线:" + String.join("; ", failed));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("调线张数", done.size());
        out.put("单号清单", done);
        out.put("失败行", failed);
        out.put("目标", toLine);
        return out;
    }

    /** 结果集里的工单行号(plang.pl_xc);取不到返回 null(= 工单级留痕) */
    private static Integer xcOf(Map<String, Object> row) {
        if (row == null) return null;
        Object v = row.get("pl_xc");
        return v instanceof Number n ? n.intValue() : null;
    }

    /** 由 plang 行id 反查工单行号(留痕用);查不到返回 null */
    private Integer xcOfRowId(long rowId) {
        List<Integer> r = jdbc.queryForList(
                "SELECT ISNULL(pl_xc,0) FROM dbo.plang WHERE id=?", Integer.class, rowId);
        return r.isEmpty() ? null : r.get(0);
    }

    /** 按钮留痕(yj_usage_log,real_name 非空:取 yj_user 回落登录名;失败不阻断业务) */
    private void logUsage(String user, String action, String docNo) {
        logUsage(user, action, docNo, null);
    }

    /**
     * 按钮留痕(带**工单行号**)。用户口径 2026-10-15:「流转时间线…要根据工单行号完成」
     * —— 行键落 [工单行号] 列,**不再**往 doc_no 里拼 `#行id`(那样查询 `doc_no=@工单号` 匹配不上,
     * 留痕会**静默丢失**;实测撤销排产的 7 条就是这样消失的,存量已由
     * tools/migrate-usage-log-wo-line-20261015.sql 拆解回填)。
     *
     * @param xc 工单行号(plang.pl_xc);null = 工单级留痕(如整单撤销)
     */
    private void logUsage(String user, String action, String docNo, Integer xc) {
        try {
            jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no,"
                            + " [工单行号], created_at)"
                            + " VALUES (?, ISNULL((SELECT real_name FROM yj_user WHERE username = ?), ?),"
                            + " N'排产', N'快速排产', ?, ?, ?, GETDATE())",
                    user, user, user, action, docNo, xc);
        } catch (Exception ignore) { }
    }

    private static String str(Object o) {
        return o == null || String.valueOf(o).isBlank() ? null : String.valueOf(o).trim();
    }

    /**
     * 勾选行 → **工单行id**:优先取 行id;没有时按 **(加工单号 + 工单行号)** 反查
     * (用户口径 2026-10-15「工单号+工单行号确定当前唯一工单,各个工单的进程、流程追溯
     * 都这样实现,都需要这两个进行确定」)。
     *
     * <p>⚠ 按行号反查**恰命中 1 行才认**(plang 里同一 (工单号,行号) 可能有多个物理行);
     * 命中多行返回 null ⇒ 调用方退回旧口径(整单/首行),不猜行。
     *
     * @return 工单行id;两把键都没有(或行号不唯一/查不到)时 null
     */
    private Long resolvePickRowId(String no, Map<String, Object> r) {
        Object rid = r.get("行id");
        if (rid instanceof Number nn) return nn.longValue();
        if (rid != null && !String.valueOf(rid).isBlank() && !"null".equals(String.valueOf(rid))) {
            try { return Long.valueOf(String.valueOf(rid).trim()); } catch (NumberFormatException ignore) { /* 落下面按行号 */ }
        }
        Object xcObj = r.get("工单行号");
        if (xcObj == null || String.valueOf(xcObj).isBlank() || "null".equals(String.valueOf(xcObj))) return null;
        int xc;
        try { xc = (int) Double.parseDouble(String.valueOf(xcObj).trim()); } catch (NumberFormatException e) { return null; }
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL(pl_xc,0)=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " ORDER BY id", Long.class, no, xc);
        return ids.size() == 1 ? ids.get(0) : null;
    }

    private static Double num(Object o) {
        if (o == null || String.valueOf(o).isBlank()) return null;
        if (o instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(o).trim()); } catch (NumberFormatException e) { return null; }
    }

    private static String firstNonBlank(String... vs) {
        for (String v : vs) if (v != null && !v.isBlank()) return v;
        return null;
    }

    private static final class Num {
        static double of(Object o) {
            Double d = num(o);
            return d == null ? 0 : d;
        }
    }
}
