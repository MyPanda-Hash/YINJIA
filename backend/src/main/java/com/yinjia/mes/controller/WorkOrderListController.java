package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.FormingPlan;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.WorkOrderBomService;
import com.yinjia.mes.service.WorkOrderCreateService;
import com.yinjia.mes.service.WorkOrderDeleteService;
import com.yinjia.mes.service.WorkOrderDraftService;
import com.yinjia.mes.service.WorkOrderPickingService;
import com.yinjia.mes.service.WorkOrderRecipeService;
import com.yinjia.mes.service.WorkOrderReplenishService;
import com.yinjia.mes.service.WorkOrderSplitService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工单排产·列表(2026-09-24,参考旧系统 ProSchedulingController 工单排产列表页):
 * ①/workOrderList 生产工单按**参考库 plang 表**展开(2026-09-24 用户拍板切源:外部系统直接写 plang,
 *   键=公司代码 comm + 工单号 pl_no + 工单行号 pl_xc;一单一行=一行,多行工单按 pl_xc 多行);
 *   条件:日期从/到(pl_date) + 单框模糊搜索(keyword,工单号/物料编码/产品名称/客户代码/客户名称 多列 OR);
 * ②/printStamp 打印生产任务单留痕(plang.asp_print+1、打印人/打印时间;修复原版从 scheduled('') 取数
 *   永远匹配不到已排产工单的缺陷——现直接打印列表勾选行,不再回查排产明细);
 * ③/close 结案/取消结案(plang.ja,参考库 T/Y 归一为 Y/N);
 * ④/toPicking 转领料单(2026-10-07:原「打印领料单」改为转单)——**先排产后领料**(2026-10-18):
 *   该工单行必须已排入产线(scx 非空)且排产数量 &gt; 0 才放行;按工单行生成「生产领料单(领料单)」草稿,
 *   同一工单行**可开多张**(再次点击 = 再开一张),业务规则见 {@link WorkOrderPickingService}。
 * 定位(2026-09-26 用户拍板):生产工单=**纯查询+打印**,不作为快速排产任务——/reassign 批量调线已移除。
 *
 * <p>权限(2026-10-16 补):本页此前是四页里**唯一连读都没拦**的 —— 菜单无 panelCode(任何登录账号可见)、
 * 列表接口零校验(登录即可读全部工单/客户/数量)。现挂**页面面板**
 * {@link PagePanelRegistry#WORK_ORDER_LIST}(可见/查询/打印/结案/切单/转领料单/导出/排产),
 * 写操作按各自动作词判定;与工单排产看板共用的端点(close/printStamp)按「任一命中」放行。
 */
@RestController
@RequestMapping("/api/px")
public class WorkOrderListController {

    /** 结案族与打印的两个入口:生产工单列表 + 工单排产看板(看板只有「取消结案」⇒ unclose 词) */
    private static final String[] CLOSE_ENTRIES = {
            PagePanelRegistry.WORK_ORDER_LIST, PagePanelRegistry.WORK_ORDER_BOARD};
    private static final String[] PRINT_ENTRIES = CLOSE_ENTRIES;

    /**
     * **余量 = 行级**(2026-11-08 口径收口到 {@link com.yinjia.mes.service.PlangRowOccupancy}):
     * 本工单行需求 − **本工单行自己**的占用(form_flow_link,仅 ACTIVE),不足 0 记 0 ——
     * 与「生产工序进度看板」共用同一份 SQL,不再一个 Controller 一个 Service 各写一遍。
     * 背景:原口径是「本行需求 − 整条订单行占用」,切单拆成父子两行后双双变负数(用户报障 −10/−90);
     * 切单已把占用链按行拆账(WorkOrderSplitService.splitLink),父子合计 = 订单行剩余。
     */
    private static final String ROW_YL = com.yinjia.mes.service.PlangRowOccupancy.yieldOf("p");

    private final JdbcTemplate jdbc;
    private final PanelPermissionService perm;
    private final WorkOrderSplitService splitService;
    /** 转领料单(业务规则在 service,Controller 只做参数校验与转发 —— 代码规范 A2) */
    private final WorkOrderPickingService pickingService;
    /** 成型配方绑定与混料快照(按工单行) */
    private final WorkOrderRecipeService recipeService;
    /** 结案守卫:反查/回正「外部程序误写成已结案」的行(判据与 ProcessTaskService.syncCloseState 同源) */
    private final com.yinjia.mes.service.WorkOrderCloseGuard closeGuard;
    /** 新增生产工单(2026-11-13 用户口径:生产工单页要能新建,含临时工单) */
    private final WorkOrderCreateService createService;
    /** 工单 BOM 取数(临时工单用料优先 → 产品标准组装 BOM 兜底) */
    private final WorkOrderBomService bomService;
    /** 生产工单编制草稿(2026-11-13 方案 A:保存草稿/草稿箱/提交生成正式工单) */
    private final WorkOrderDraftService draftService;
    /** 工单删除(2026-11-13 用户口径第二条:可删除;订单结转来的释放占用回订单结转;已排产/有报工不能删) */
    private final WorkOrderDeleteService deleteService;
    /** 补工单(2026-12-09):欠产缺口另建独立新工单,原单数量不动、结案口径纳入补产(见 WorkOrderReplenishService) */
    private final WorkOrderReplenishService replenishService;

    public WorkOrderListController(JdbcTemplate jdbc, PanelPermissionService perm, WorkOrderSplitService splitService,
                                   WorkOrderPickingService pickingService, WorkOrderRecipeService recipeService,
                                   com.yinjia.mes.service.WorkOrderCloseGuard closeGuard,
                                   WorkOrderCreateService createService, WorkOrderBomService bomService,
                                   WorkOrderDraftService draftService, WorkOrderDeleteService deleteService,
                                   WorkOrderReplenishService replenishService) {
        this.jdbc = jdbc;
        this.perm = perm;
        this.splitService = splitService;
        this.pickingService = pickingService;
        this.recipeService = recipeService;
        this.closeGuard = closeGuard;
        this.createService = createService;
        this.bomService = bomService;
        this.draftService = draftService;
        this.deleteService = deleteService;
        this.replenishService = replenishService;
    }

    /** 工单行键:公司代码+工单号+工单行号+批次号(plang 行键;批次号=转单日期 yyyyMMdd,同日同批累加) */
    private record Key(String comm, String no, Integer xc, String batch) {
        static Key of(Map<String, Object> r) {
            String comm = str(r.get("公司代码"));
            String no = str(r.get("工单号"));
            Integer xc = null;
            Object x = r.get("工单行号");
            if (x instanceof Number n) xc = n.intValue();
            else if (x != null && !String.valueOf(x).isBlank()) {
                try { xc = Integer.valueOf(String.valueOf(x).trim()); } catch (NumberFormatException ignore) { }
            }
            String batch = str(r.get("批次号"));
            return new Key(comm == null ? "" : comm, no, xc, batch == null ? "" : batch);
        }

        boolean valid() { return no != null && !no.isBlank(); }

        String label() { return no + (xc == null ? "" : "#" + xc) + (batch == null || batch.isBlank() ? "" : "/" + batch); }
    }

    /**
     * 生产工单列表。
     *
     * <p>🔴 2026-10-18 加 {@code READ_UNCOMMITTED}(= 这条查询里的表都按 NOLOCK 读):
     * 手机端小程序/参考库是**直连同一个库**写 plang/scjl 的,那边事务没提交时行锁一直在;
     * 本查询是全表扫 + 每行相关子查询,**只要任意一行被锁就整页停住**(实测卡 42.7 秒,
     * 连接串加了 lockTimeout=8000 之后是 8 秒报错,但仍然是"点不开")。
     * 列表是**纯只读展示页**,读到别人未提交的中间值(最多一秒)远比"整页转圈"可接受;
     * 写操作(排产/结案/转领料)仍走默认隔离级别,不受影响。
     * ⚠ 这是隔离级别的**局部**设置(Spring 在事务结束后会把连接还原),
     * 不会影响小程序自己的连接,也不需要改库开关。
     */
    @PostMapping("/workOrderList")
    @org.springframework.transaction.annotation.Transactional(
            readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.READ_UNCOMMITTED)
    public ApiResult<List<Map<String, Object>>> list(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        List<Object> args = new ArrayList<>();
        StringBuilder w = new StringBuilder(" WHERE ISNULL(p.asp_cancel,'N') <> 'Y'");
        // 2026-11-24 用户口径「使用这个查询条件的时候不需要管日期范围」:
        //   填了关键字(工单号/物料/客户/产品/订单号)就在**全历史**里找,日期范围不生效;
        //   关键字为空时仍按日期范围收口(默认最近 15 天,防单据累积后卡)。
        String kw = b.get("keyword") == null ? "" : String.valueOf(b.get("keyword")).trim();
        boolean dateScoped = kw.isEmpty();
        if (dateScoped && b.get("日期从") != null && !String.valueOf(b.get("日期从")).isBlank()) {
            w.append(" AND p.pl_date >= ?");
            args.add(String.valueOf(b.get("日期从")));
        }
        if (dateScoped && b.get("日期到") != null && !String.valueOf(b.get("日期到")).isBlank()) {
            // pl_date 是 datetime,「到」含当日全天(< 次日零点),对齐旧 date 型列的 <= 语义
            w.append(" AND p.pl_date < DATEADD(day, 1, ?)");
            args.add(String.valueOf(b.get("日期到")));
        }
        // 生产线筛选(2026-09-27 用户拍板:下拉此前无效——后端没接过滤条件)
        if (b.get("生产线") != null && !String.valueOf(b.get("生产线")).isBlank()) {
            w.append(" AND ISNULL(p.scx, N'') = ?");
            args.add(String.valueOf(b.get("生产线")).trim());
        }
        // 单框模糊搜索(2026-09-26 用户拍板):关键字在 工单号/物料编码/产品名称/客户代码/客户名称 多列 OR
        // 2026-10-31 补「订单号」:工单带订单追溯后,按销售订单号反查生产工单是现场常见用法
        if (!kw.isEmpty()) {
            String like = "%" + kw + "%";
            w.append(" AND (p.pl_no LIKE ? OR p.dm LIKE ? OR p.mc LIKE ? OR p.khdm LIKE ? OR ISNULL(dk.mc,N'') LIKE ?"
                    + " OR ISNULL(p.od_no,N'') LIKE ?)");
            for (int i = 0; i < 6; i++) args.add(like);
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT p.comm AS 公司代码, p.pl_no AS 工单号, p.pl_xc AS 工单行号,"
                        + " ISNULL(p.[批次号], N'') AS 批次号,"
                        + " p.pl_no AS 加工单号, p.id AS 行id, p.pl_xc AS 行号,"
                        + " CONVERT(varchar(10), p.pl_date, 120) AS 单据日期,"
                        // 转单时间(2026-11-13 用户报障「15:07 的单显示成 07:07」):
                        //   asp_time1 由 SYSDATETIME()/GETDATE() 写入,而本机 SQL Server 跑在 Docker 里
                        //   **TZ=UTC** ⇒ 库里存的是 UTC 墙钟;列表要按北京时间显示 ⇒ +8 小时
                        //   (中国无夏令时,固定偏移安全)。⚠ 只改**显示**,不改库里的值、不影响排序。
                        + " CONVERT(varchar(16), DATEADD(hour, 8, p.asp_time1), 120) AS 转单时间,"
                        + " ISNULL(dk.mc, p.khdm) AS 客户, ISNULL(p.khdm, N'') AS 客户代码,"
                        // 订单追溯(2026-10-31 用户口径「工单里要有订单ID或订单号,订单行号,能够保持订单的追溯」):
                        //   · 订单号 = plang.od_no(转单时从销售订单带入);
                        //   · 订单行号 = {@link com.yinjia.mes.service.PlangOrderLine}(按 od_xc 行 id 精确解析,
                        //     过期时按「同订单同物料唯一行」兜底;解析不出的显示空,不硬凑)。
                        //   工单行号 pl_xc 本身也等于订单行号(每次转单一张新工单、单行),这里显式给出便于核对。
                        + " ISNULL(p.od_no, N'') AS 订单号,"
                        + " " + com.yinjia.mes.service.PlangOrderLine.expr("p") + " AS 订单行号,"
                        + " ISNULL(p.scx, N'') AS 生产线,"
                        + " ISNULL(p.[打印人], N'') AS 打印人, CONVERT(varchar(16), p.[打印时间], 120) AS 打印时间,"
                        // 切单父子关联(9.29 批次①,2026-10-05):子单带 源工单号/拆分序号,列表直接可见「由谁切出」
                        + " ISNULL(p.[源工单号], N'') AS 源工单号, p.[拆分序号] AS 拆分序号,"
                        + " ISNULL(p.[源工单行id], 0) AS 源工单行id,"
                        // 血缘(会议口径第二版):根工单号(多级按根聚合)+ 是否切单(一眼区分原单/子单)
                        + " ISNULL(p.[根工单号], N'') AS 根工单号, ISNULL(p.[是否切单], N'N') AS 是否切单,"
                        // 补工单(2026-12-09):Y=该行是欠产另建的补产工单;来源=被补的原工单号(展示用;
                        //   精确锚点是 补工单来源行id,结案口径按它统计补产数量,见 PlangClose.replenishedQty)
                        + " ISNULL(p.[是否补工单], N'N') AS 是否补工单,"
                        + " ISNULL(p.[补工单来源工单号], N'') AS 补工单来源,"
                        // 结案(2026-10-18 改判据):plang.ja 手机端/参考库也能直写 ⇒ 不再裸信 ja,
                        + " " + com.yinjia.mes.service.PlangClose.closedFlag("p") + " AS 结案,"
                        + " " + com.yinjia.mes.service.PlangClose.anomalyFlag("p") + " AS 结案异常,"
                        // 完工状态(2026-10-15):生产状态的「完工」用它判,不再只看入库 ——
                        //   全部报工达标即 完工状态='生产完工' ⇒ 员工看到「完工」;结案另看 ja(需组装成品检验+入库)
                        + " ISNULL(p.[完工状态], N'') AS 完工状态,"
                        + " p.dm AS 物料编码, ISNULL(p.mc, N'') AS 产品名称, ISNULL(p.gg, N'') AS 规格型号,"
                        + " ISNULL(p.jldw, N'') AS 生产单位,"
                        + " ISNULL(p.pl_sl, 0) AS 排产数量, ISNULL(p.xq_sl, 0) AS 需求数量, ISNULL(p.rk_sl, 0) AS 入库数量,"
                        + " ISNULL(管控.重点管控, N'否') AS 重点管控,"
                        // 当前工序/工序进度(9.29 批次① B 项,2026-10-05):工单贯穿制下 plang 无工序列,
                        // 「这单走到哪道工序」由报工派生(视图 v_wo_process_progress) —— 现场问的
                        // 「这是组装单还是成型单」= 当前工序指针,前端直接显示
                        // 「当前工序」= 该工单行**现在该做的工序**(2026-10-07 用户口径修正):
                        //   预排台账里最后一道「已落实」优先(在切炭线就该显示切炭),台账缺失时回落**本行**状态。
                        // 🔴 2026-10-15 修(用户口径「工单号+工单行号确定当前唯一工单,各个工单的进程、
                        //   流程追溯都这样实现,都需要这两个进行确定」):回落值原取视图 prg.当前工序 ——
                        //   那是**按单号聚合**的整单派生值 ⇒ 同工单所有行显示同一个工序(实测行2 路线是
                        //   GY-2026-10-0003 首道应为混料,却因视图显示成整单的成型)。
                        //   现改为回落 **p.当前工序**(本行自己的状态列,由 ProcessTaskService 按行维护)。
                        // 当前工序 = 预排台账里**最前一道「已落实」**。2026-11-11 按量流转后可能多道同时在制
                        //   (成型在做、切炭也在做已流入的那批)⇒ 取最前面还没做完的那道(工序序 ASC),
                        //   与 ProcessFlow.currentOp 同口径;已完工道由状态过滤自动跳过。
                        + " ISNULL(NULLIF((SELECT TOP 1 w.工序 FROM dbo.wo_process_line w"
                        + "   WHERE w.工单号 = p.pl_no AND ISNULL(w.asp_cancel,'N')<>'Y'"
                        + "     AND (w.工单行id = p.id OR w.工单行id IS NULL) AND ISNULL(w.状态,N'')=N'已落实'"
                        + "   ORDER BY ISNULL(w.工序序,999) ASC, w.id ASC), N''), ISNULL(p.[当前工序], N'')) AS 当前工序,"
                        // 当前工序完工量 = **该工单行**该道的已审报工量(2026-10-07:视图按单号聚合=整单口径,
                        //   与单行计划量配对会出现作用域错配「整单 56000 / 单行 75」⇒ 按行锚定)
                        + " ISNULL((SELECT SUM(ISNULL(s.sl,0)) FROM dbo.scjl s"
                        + "   WHERE s.gldh = p.pl_no AND s.gxdm = cop.当前工序"
                        + "     AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "     AND (EXISTS (SELECT 1 FROM dbo.plang_pc pcx WHERE pcx.id = s.gd_id AND pcx.plang_id = p.id)"
                        + "          OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'') = ISNULL(p.[批次号],N'')))), 0) AS 当前工序完工量,"
                        // 当前工序计划量按工单行和本工序折算，成型一切多按整根计。
                        //   前端原来显示「当前工序完工量 / 排产数量」是跨口径(成型 56000 / 成品 8000)⇒ 改与它配对
                        + " ISNULL((SELECT TOP 1 " + FormingPlan.routeQtySql() + " FROM dbo.bs_route r"
                        + "   WHERE r.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND r.工序名称 = cop.当前工序"
                        + "     AND ISNULL(r.asp_cancel,'N')<>'Y'), 0) AS 当前工序计划量,"
                        // 余量(2026-10-30 改行级,见 {@link #ROW_YL}):本工单行需求 − 本工单行占用,不足 0 记 0
                        + " " + ROW_YL + " AS 余量,"
                        // 按量流转展示(2026-11-12 方案A,只读):enrichRowFlow 需要本行路线编码
                        + " ISNULL(p.[工艺路线], N'') AS 工艺路线,"
                        + " ISNULL(p.ll_no2, N'') AS 领料单号, ISNULL(p.lot_no, N'') AS 批号,"
                        + " ISNULL(p.[成型配方单号],N'') AS 成型配方单号, ISNULL(p.[成型配方版本],N'') AS 成型配方版本,"
                        + " CONVERT(varchar(10), p.st_date, 120) AS 计划开工日期,"
                        + " CONVERT(varchar(10), p.cp_date, 120) AS 计划完工日期,"
                        + " CAST(ISNULL(CAST(p.bz AS nvarchar(500)), N'') AS nvarchar(500)) AS 备注,"
                        // 工单类型(2026-11-13,用户口径「新增生产工单→临时工单」):有按本工单定制的
                        //   临时用料(wo_bom)即为「临时」,否则「常规」。常规工单只填主物料、用料走
                        //   产品标准组装物料清单 bs_asm_bom(见 WorkOrderBomService 的口径说明)。
                        + " CASE WHEN ISNULL(wb.n, 0) > 0 THEN N'临时' ELSE N'常规' END AS 工单类型,"
                        + " ISNULL(wb.n, 0) AS 临时物料项数"
                        + ", CONVERT(varchar(20),fc.id) AS 强制结案记录id,fc.结案原因 AS 强制结案原因,"
                        + " fc.asp_user1 AS 强制结案人,CONVERT(varchar(19),fc.asp_time1,120) AS 强制结案时间"
                        + " FROM dbo.plang p LEFT JOIN dbo.wo_force_close fc ON fc.工单行id=p.id AND fc.asp_time2 IS NULL"
                        // 临时用料行数(一次分组聚合,不逐行子查询 —— 本页一次返回 400+ 行)
                        + " LEFT JOIN (SELECT b.工单行id, COUNT(*) AS n FROM dbo.wo_bom b"
                        + "            WHERE ISNULL(b.asp_cancel,'N') <> 'Y' GROUP BY b.工单行id) wb ON wb.工单行id = p.id"
                        + " LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm"
                        // 订单追溯(2026-10-31):od_xc 存销售订单行 id ⇒ 反查行号(见 SELECT 段注释)。
                        + com.yinjia.mes.service.PlangOrderLine.join("p")
                        + " LEFT JOIN (SELECT iv.存货编码, MAX(CASE WHEN iv.商品标签 LIKE N'%重点%' THEN N'是' ELSE N'否' END) AS 重点管控"
                        + "            FROM bs_inv iv GROUP BY iv.存货编码) 管控 ON 管控.存货编码 = p.dm"
                        // ⚠ 2026-10-15 移除 `LEFT JOIN v_wo_process_progress prg ON prg.单号 = p.pl_no`:
                        //   该视图是**按单号聚合**的整单派生值(当前工序/进度/完工合计),与「工单号+工单行号
                        //   才是唯一工单」的口径冲突;且它是**一对多**风险源(视图按单号一行,join 尚安全,
                        //   但语义已是整单)。本查询已全部改用行级来源:当前工序取台账→本行 p.[当前工序]、
                        //   当前工序完工量按 p.id 锚定、当前工序计划量按本行路线换算 ⇒ 不再需要该视图。
                        // 当前工序 = 预排台账**最前一道「已落实」**(按量流转后可能多道在制),缺台账回落**本行** p.当前工序
                        + " CROSS APPLY (SELECT ISNULL(NULLIF((SELECT TOP 1 w.工序 FROM dbo.wo_process_line w"
                        + "   WHERE w.工单号 = p.pl_no AND ISNULL(w.asp_cancel,'N')<>'Y'"
                        + "     AND (w.工单行id = p.id OR w.工单行id IS NULL) AND ISNULL(w.状态,N'')=N'已落实'"
                        + "   ORDER BY ISNULL(w.工序序,999) ASC, w.id ASC), N''), ISNULL(p.[当前工序], N'')) AS 当前工序) cop"
                        // 默认排序(2026-11-13 用户口径「新工单应排在旧工单上方」):
                        //   ① 先按**工单日期**倒序(业务口径不变:日期越近越靠前);
                        //   ② 同一天内按 **id DESC**(自增主键 = 建单先后)⇒ 后建的单排最上面。
                        //   此前是 `pl_date DESC, pl_no, pl_xc`:同一天按工单号**升序**,号越大(越新)
                        //   反而越靠下 —— 用户看到「刚建的两张单沉在今天这组末尾」正是这个原因。
                        //   ⚠ pl_no 是 nvarchar,不要用 pl_no 做时间先后判据(跨月/跨年前缀会翻车)。
                        + w + " ORDER BY p.pl_date DESC, p.id DESC, p.pl_xc",
                args.toArray());
        // 生产状态(2026-10-15 用户口径拆分「完工」与「结案」):
        //   · 已结案 = **plang.ja**(唯一结案标志;由「组装成品检验已审核 + 入库≥排产」重算,或手工结案);
        //   · 完工  = 完工状态 IN (生产完工, 已完工) —— 全部报工达标即成立,**不需要**(也不该等)入库/检验;
        //   · 在产  = 有入库但未达标;未完工 = 无入库;未排产 = 无产线。
        //   ⚠ 原口径「完工 = 入库≥排产」把"生产做完了"(完工)和"货入完库了"混在一个词里,
        //     用户报障「全部报工完成后不会变为完工,会变为已结案」即由此而来。
        //   2026-10-20:判定收口到 {@link com.yinjia.mes.service.PlangStatus} —— 首件检验单「选生产工单」
        //     显示同一列(用户报障:库里 完工状态 为 NULL 时那边兜底显示「未开工」,与本页「未排产」对不上)
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>(r);
            m.put("生产状态", com.yinjia.mes.service.PlangStatus.of(m));
            // 工单类型(2026-11-13):SQL 已按 wo_bom 有无给出;老数据/空值兜底「常规」,前端列/图标不出空白
            Object wbType = m.get("工单类型");
            if (wbType == null || String.valueOf(wbType).isBlank()) m.put("工单类型", WorkOrderCreateService.KIND_NORMAL);
            out.add(m);
        }
        // 按量流转展示(2026-11-12 用户口径「方案A = 只做显示」):
        //   补 上道完工(折成品) / 本工序可加工量 / 待报量 / 待流入量 —— **只读**,不写库、不影响报工校验。
        //   取数是 3 条批量查询(与行数无关),别改成逐行子查询(本页一次返回 400+ 行)。
        com.yinjia.mes.service.ProcessFlow.enrichRowFlow(jdbc, out);
        com.yinjia.mes.service.WoPickRequestService.enrich(jdbc, out);
        return ApiResult.ok(out);
    }

    /** 打印生产任务单留痕:plang.asp_print+1、打印人/打印时间(权限=MANU_ORDER 打印) */
    @PostMapping("/workOrderList/printStamp")
    public ApiResult<Map<String, Object>> printStamp(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(PRINT_ENTRIES);
        perm.requireButtonAny(PRINT_ENTRIES, "打印");
        List<Map<String, Object>> rows = castRows(body.get("rows"));
        if (rows.isEmpty()) throw new IllegalArgumentException("请先勾选要打印的工单");
        String user = currentUser();
        List<String> done = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Key k = Key.of(r);
            if (!k.valid()) continue;
            int n = jdbc.update("UPDATE dbo.plang SET asp_print = ISNULL(asp_print,0) + 1,"
                            + " [打印人]=?, [打印时间]=SYSDATETIME()"
                            + " WHERE comm=? AND pl_no=? AND pl_xc=?"
                            + " AND ((? = N'' AND [批次号] IS NULL) OR [批次号] = ?)"
                            + " AND ISNULL(asp_cancel,'N')<>'Y'",
                    user, k.comm(), k.no(), k.xc(), k.batch(), k.batch());
            if (n > 0) done.add(k.label());
        }
        if (done.isEmpty()) throw new IllegalStateException("无可打印的工单(plang 中未找到)");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("打印张数", done.size());
        out.put("单号清单", done);
        return ApiResult.ok(out);
    }

    /** 独立授权，普通取消结案不能撤销人工确认。 */
    @PostMapping("/workOrderList/forceClose")
    @org.springframework.transaction.annotation.Transactional
    public ApiResult<Map<String,Object>> forceClose(@RequestBody Map<String,Object> body) {
        perm.requirePanelViewAny(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST,"强制结案");
        Long id = longOf(body.get("行id"));
        if (id == null || id <= 0) throw new IllegalArgumentException("缺少工单行id");
        boolean cancel = Boolean.TRUE.equals(body.get("取消"));
        String user = currentUser();
        var result = com.yinjia.mes.service.WorkOrderForceClose.change(jdbc,id,str(body.get("工单号")),
                str(body.get("原因")),cancel,user,longOf(str(body.get("强制结案记录id"))));
        logUsage(user,cancel ? "取消强制结案" : "强制结案",String.valueOf(result.get("工单号")),
                ((Number)result.get("工单行号")).intValue());
        return ApiResult.ok(result);
    }

    /** 常规结案与取消。 */
    @PostMapping("/workOrderList/close")
    @org.springframework.transaction.annotation.Transactional
    public ApiResult<Map<String, Object>> close(@RequestBody Map<String, Object> body) {
        perm.requirePanelViewAny(CLOSE_ENTRIES);
        boolean close = !"false".equals(String.valueOf(body.get("结案")));
        // 列表按「结案/取消结案」两词同挂 close;看板上的「取消结案」挂 unclose ⇒ 逐面板找词、任一命中
        perm.requireButtonAny(CLOSE_ENTRIES, close ? "结案" : "取消结案");
        List<Map<String, Object>> rows = castRows(body.get("rows"));
        if (rows.isEmpty()) throw new IllegalArgumentException(close ? "请先勾选要结案的工单" : "请先勾选要取消结案的工单");
        String user = currentUser();
        List<String> done = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Key k = Key.of(r);
            if (!k.valid()) continue;
            try {
                if (close) {
                    // 结案口径(2026-10-05 用户口径「入库了才是结案,没入库只是完工」):
                    // 结案必须**入库完成**(入库量 ≥ 排产量);未入库点结案直接被拦并说明差额。
                    // 2026-12-09 补工单:欠产行由**补工单**承接后,「入库 + 补产计划量 ≥ 排产」也算闭环
                    //   (与 PlangClose.closed / syncCloseState 同一口径,三处不许各写一份)。
                    Map<String, Object> q = jdbc.queryForMap("SELECT p.id,ISNULL(p.pl_sl,0) AS pl_sl, ISNULL(p.rk_sl,0) AS rk_sl,"
                                    + " (SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc"
                                    + "   WHERE ISNULL(rc.[是否补工单],N'N')=N'Y' AND rc.[补工单来源行id]=p.id"
                                    + "     AND ISNULL(rc.asp_cancel,'N')<>'Y') AS rep_qty"
                                    + " FROM dbo.plang p WITH (UPDLOCK, ROWLOCK) WHERE p.comm=? AND p.pl_no=? AND p.pl_xc=?"
                                    + " AND ((? = N'' AND p.[批次号] IS NULL) OR p.[批次号] = ?)"
                                    + " AND ISNULL(p.asp_cancel,'N')<>'Y'",
                            k.comm(), k.no(), k.xc(), k.batch(), k.batch());
                    double plQty = ((Number) q.get("pl_sl")).doubleValue();
                    double rkQty = ((Number) q.get("rk_sl")).doubleValue();
                    double repQty = ((Number) q.get("rep_qty")).doubleValue();
                    if (rkQty + repQty + 0.0001 < plQty) {
                        throw new IllegalStateException("未入库完成,不能结案(入库 " + rkQty
                                + (repQty > 0.0001 ? " + 补产 " + repQty : "")
                                + " / 排产 " + plQty + ";入库完成后系统自动/手工结案,欠产请先建补工单)");
                    }
                    com.yinjia.mes.service.ProductionClosure.requireReady(jdbc, ((Number) q.get("id")).longValue());
                }
                // 2026-10-19:结案/取消结案**同时盖 asp_user2/asp_time2** ‑‑ 此前只写 yj_usage_log,
                //   导致"这行到底谁结的"在 plang 上看不出来(巡检/体检只能靠 yj_usage_log 反查)。
                //   不改任何判定,只是把留痕补全。
                int n = jdbc.update("UPDATE dbo.plang SET ja = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                                + " WHERE NOT EXISTS (SELECT 1 FROM dbo.wo_force_close fc WHERE fc.工单行id=plang.id AND fc.asp_time2 IS NULL)"
                                + " AND comm=? AND pl_no=? AND pl_xc=?"
                                + " AND ((? = N'' AND [批次号] IS NULL) OR [批次号] = ?)"
                                + " AND ISNULL(asp_cancel,'N')<>'Y'",
                        close ? "Y" : "N", user, k.comm(), k.no(), k.xc(), k.batch(), k.batch());
                if (n == 0) throw new IllegalStateException("工单已强制结案或不存在，请刷新并单独操作");
                logUsage(user, close ? "结案" : "取消结案", k.no(), k.xc());
                done.add(k.label());
            } catch (IllegalStateException e) {
                failed.add(k.no() + ":" + e.getMessage());
            }
        }
        if (done.isEmpty()) throw new IllegalStateException("无行可操作:" + String.join("; ", failed));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put(close ? "结案张数" : "取消结案张数", done.size());
        out.put("单号清单", done);
        out.put("失败行", failed);
        return ApiResult.ok(out);
    }

    /** 批量调线端点已移除(2026-09-26 用户拍板:生产工单=纯查询+打印,不作为快速排产任务) */

    /**
     * **结案体检(只读)** —— 2026-10-18,用户报障「扫码报工后其余工单全部变成已结案」。
     *
     * <p>为什么需要它:生产工单页的「已结案」只认 {@code plang.ja},而这张表是
     * **手机端小程序/参考库直连写入**的 —— 也就是说 ja 可以被 MES 以外的程序改掉,
     * MES 既没有留痕也无从区分。查证时只能看到"全变已结案",没有任何线索指向是谁写的。
     *
     * <p>本端点按 MES 自己的结案口径反查异常行:
     * 「ja ∈ (T,Y) 但 (入库 &lt; 排产 或 没有已审核的组装成品检验单)」。
     * 这些行不可能是 MES 正常结出来的(见 {@code ProcessTaskService.syncCloseState}),
     * 只能是外部写入/历史遗留 ⇒ 列出来给现场核对,再由
     * {@code tools/migrate-plang-ja-foreign-close-repair-20261018.sql} 决定是否回正。
     *
     * <p>只读,不写任何数据;权限 = 生产工单页可见。
     */
    @PostMapping("/workOrderList/closeAudit")
    public ApiResult<List<Map<String, Object>>> closeAudit() {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(closeGuard.findAnomalies(0));
    }

    /**
     * **结案回正**(手动,2026-10-18):把「外部程序误写成已结案」的行改回未结案。
     *
     * <p>与体检端点同一份判据({@link com.yinjia.mes.service.WorkOrderCloseGuard}),区别只是**真写库**:
     * {@code ja='N'} + {@code asp_user2=操作人} 留痕,并把每条回正写进后端日志
     * ({@code [结案自愈]} 前缀)。用于现场核对完清单后一键处理,不必再手工跑 SQL。
     *
     * <p>权限 = 生产工单页「结案」动作词(能结案的人才能回正)。参数 {@code {"rows":[{"工单号":..,"工单行号":..}]}}
     * 可只回正指定行;不传 = 回正全部异常行(单次上限 200)。
     */
    @PostMapping("/workOrderList/closeHeal")
    public ApiResult<Map<String, Object>> closeHeal(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButtonAny(CLOSE_ENTRIES, "结案");
        String user = currentUser();
        List<String> healed = closeGuard.heal(user, 0);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("回正行数", healed.size());
        out.put("回正清单", healed);
        out.put("提示", healed.isEmpty() ? "没有需要回正的结案行" : "已回正为未结案（原 ja 由外部程序写入,已留痕 asp_user2）");
        return ApiResult.ok(out);
    }

    // ══════════ 工单切单(9.29 生产管理批次 ①,2026-10-05):切出子工单 / 撤回切单 ══════════
    // 入口=生产工单列表(生产线界面)勾选在产工单;口径与守卫见 WorkOrderSplitService。
    // 权限:查看+保存词表(与 结案/打印留痕 同级,不新增权限词条)。

    /** 切单预览:返回 可切上限 / 已入库 / 已完工报工 / 已切出,供弹窗限制输入范围 */
    @PostMapping("/workOrderList/splitPreview")
    public ApiResult<Map<String, Object>> splitPreview(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(splitService.preview(body == null ? Map.of() : body));
    }

    /** 切单:父单核减 + 子单新建(+ 继承排产)+ 占用链拆账 + 双向留痕 */
    @PostMapping("/workOrderList/split")
    public ApiResult<Map<String, Object>> split(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST, "切单");
        return ApiResult.ok(splitService.split(body == null ? Map.of() : body, currentUser()));
    }

    /** 撤回切单:子单无下游(无报工/无入库/无领料/未结案/未再切分)才可撤回 */
    @PostMapping("/workOrderList/unsplit")
    public ApiResult<Map<String, Object>> unsplit(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST, "撤回切单");
        return ApiResult.ok(splitService.unsplit(body == null ? Map.of() : body, currentUser()));
    }

    // ══════════ 补工单(2026-12-09):欠产缺口另建独立新工单 ══════════
    // 用户口径:最后一道工序完成、产成品入库与工单需求量不对应(入库 < 需求)时,新建一张工单补这个量。
    // 口径:缺口 = 需求数量 − 已审核入库数量;补工单 = 新 GD 号 + 来源三列,不改原单、不占订单;
    //   原单结案把「补产计划量」算进闭环(PlangClose / syncCloseState / close 三处同源)。
    // 权限 = 页面动作词 replenish(「补工单」)。

    /** 补工单预览:缺口/已补/待补 + 门槛(已审入库、无未审入库单) + 原单信息,供弹窗确认 */
    @PostMapping("/workOrderList/replenishPreview")
    public ApiResult<Map<String, Object>> replenishPreview(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(replenishService.preview(body == null ? Map.of() : body));
    }

    /** 补工单:建一张独立新工单承接欠产数量(可同时结案原单) */
    @PostMapping("/workOrderList/replenish")
    public ApiResult<Map<String, Object>> replenish(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST, "补工单");
        return ApiResult.ok(replenishService.create(body == null ? Map.of() : body, currentUser()));
    }

    // ══════════ 转领料单(2026-10-07:列表按钮由「打印领料单」改来)══════════
    // 勾选工单 → 生成「生产领料单(领料单)」草稿(加工单号=工单号,明细留空由仓库补);
    // 前置:**该行已排入产线且排产数量>0**(2026-10-18「先排产后领料」);
    // 一张工单行可开多张(每次点击新建一张,不再拦"已有未审核草稿")。
    // 审核出库后 ManuWritebackService 把该行全部领料单号回写工单「领料单号」。守卫见 WorkOrderPickingService。

    /** 转领料单:按「工单号+工单行号」逐行生成草稿(同一行可反复生成多张);回执含 单号清单/失败行 */
    @PostMapping("/workOrderList/toPicking")
    public ApiResult<Map<String, Object>> toPicking(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST, "转领料单");
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(pickingService.toPicking(castRows(b.get("rows")), currentUser()));
    }

    /** 当前工单行读取已发布的成型配方。 */
    @PostMapping("/workOrderList/recipe")
    public ApiResult<Map<String, Object>> recipe(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(recipeService.get(str(body.get("工单号")), longOf(body.get("行id")), doubleOf(body.get("混料数量"))));
    }

    /** 获取混料配方：保存工单行级配方快照、混料数量、配料比与计划用量。 */
    @PostMapping("/workOrderList/mixing")
    public ApiResult<Map<String, Object>> bindMixing(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireButton(PagePanelRegistry.WORK_ORDER_LIST, "获取混料配方");
        return ApiResult.ok(recipeService.bind(str(body.get("工单号")), longOf(body.get("行id")),
                doubleOf(body.get("混料数量")), currentUser()));
    }

    // ══════════ 新增生产工单(2026-11-13 用户口径)══════════
    // 用户原话:「让当前的生产工单可以新建生产工单」+「在当前新建生产工单中增加一个页签按钮,
    //   为增加临时工单,临时工单需要实现上方为主物料下方为所需的物料」。
    // 两种形态共用一个弹窗:常规工单(只填主物料,用料按产品标准组装 BOM 查)/
    //   临时工单(主物料 + 本工单定制的子件明细,落 wo_bom;取料优先用它,见 WorkOrderBomService)。
    // 权限:查看权 + 页面动作词 create(「新增」;PagePanelRegistry.WORK_ORDER_LIST_ACTIONS)。
    // 业务规则全部在 WorkOrderCreateService(Controller 零业务,规范 A2)。

    /** 弹窗选项:客户列表 + 默认工艺路线 */
    @PostMapping("/workOrderList/options")
    public ApiResult<Map<String, Object>> createOptions() {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        return ApiResult.ok(createService.options());
    }

    /** 选中产品编码 → 回填名称/规格/单位/档案绑定路线 */
    @PostMapping("/workOrderList/productInfo")
    public ApiResult<Map<String, Object>> productInfo(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(createService.productInfo(strOf(b.get("存货编码"))));
    }

    /** 标准组装物料清单(stdBom 带出用):来源=标准BOM;产品没维护时 行=[] */
    @PostMapping("/workOrderList/stdBom")
    public ApiResult<Map<String, Object>> stdBom(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(bomService.viewOf(bomService.standardOf(strOf(b.get("产品编码")))));
    }

    /**
     * 工单行 BOM(生产工单页「物料清单」按钮):临时工单用料优先,否则产品标准组装 BOM。
     *
     * <p>用户提问「只填写主物料、没写子物料会不会导致当前 bom 没法被查询到?」——
     * 本端点就是答案的取证入口:常规工单返回 来源=标准BOM(按产品编码查 bs_asm_bom),
     * 临时工单返回 来源=临时工单(按工单行查 wo_bom);两者都没有时 行=[] 且页面提示去维护。
     */
    @PostMapping("/workOrderList/bom")
    public ApiResult<Map<String, Object>> bom(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        Long rowId = longOf(b.get("行id"));
        String productCode = strOf(b.get("物料编码"));
        if (productCode.isEmpty() && rowId != null) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT ISNULL(dm,N'') AS 物料编码 FROM dbo.plang WHERE id = ?", rowId);
            if (!rows.isEmpty()) productCode = strOf(rows.get(0).get("物料编码"));
        }
        return ApiResult.ok(bomService.viewOf(bomService.ofRow(rowId, productCode)));
    }

    /** 新建生产工单(常规/临时两页签共用;临时工单必须带物料清单) */
    @PostMapping("/workOrderList/create")
    public ApiResult<Map<String, Object>> create(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireAnyPerm(PagePanelRegistry.WORK_ORDER_LIST, "新增", "create");
        String user = currentUser();
        Map<String, Object> out = createService.create(body == null ? Map.of() : body, user);
        logUsage(user, "新增生产工单", String.valueOf(out.get("工单号")), null);
        return ApiResult.ok(out);
    }

    // ══════════ 生产工单编制草稿(2026-11-13 方案 A:保存草稿 + 整页编制 + 草稿箱)══════════
    // 用户口径:「新建的生产工单如何实现保存草稿的情况呢?是否当前不能使用弹窗形式而是使用页面形式会更好呢?」
    // ⇒ 草稿存 wo_draft_head/_line(**不写 plang**,避免草稿进入待排产/报工/领料),提交时复用
    //   WorkOrderCreateService.create 生成正式工单。业务规则全部在 WorkOrderDraftService(Controller 零业务)。
    // 权限:查看权 + 页面动作词 create(「新增」)—— 草稿保存/删除/提交与建单同词,不新增权限词。

    /** 保存草稿(草稿id=0/空=新建;否则覆盖) */
    @PostMapping("/workOrderList/draft/save")
    public ApiResult<Map<String, Object>> draftSave(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireAnyPerm(PagePanelRegistry.WORK_ORDER_LIST, "新增", "create");
        return ApiResult.ok(draftService.save(body == null ? Map.of() : body, currentUser()));
    }

    /** 草稿箱列表(只列草稿态;keyword 模糊 草稿号/产品编码/产品名称) */
    @PostMapping("/workOrderList/draft/list")
    public ApiResult<List<Map<String, Object>>> draftList(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(draftService.list(strOf(b.get("keyword"))));
    }

    /** 草稿详情(继续编辑/提交前读取:表头 + 物料清单) */
    @PostMapping("/workOrderList/draft/get")
    public ApiResult<Map<String, Object>> draftGet(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(draftService.get(requireDraftId(b)));
    }

    /** 删除草稿(软删;只允许草稿态) */
    @PostMapping("/workOrderList/draft/delete")
    public ApiResult<Map<String, Object>> draftDelete(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireAnyPerm(PagePanelRegistry.WORK_ORDER_LIST, "新增", "create");
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(draftService.delete(requireDraftId(b), currentUser()));
    }

    /** 提交草稿 → 生成正式生产工单(成功才把草稿置「已提交」并回填正式工单号) */
    @PostMapping("/workOrderList/draft/submit")
    public ApiResult<Map<String, Object>> draftSubmit(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireAnyPerm(PagePanelRegistry.WORK_ORDER_LIST, "新增", "create");
        Map<String, Object> b = body == null ? Map.of() : body;
        String user = currentUser();
        Map<String, Object> out = draftService.submit(requireDraftId(b), user);
        logUsage(user, "提交工单草稿", String.valueOf(out.get("工单号")), null);
        return ApiResult.ok(out);
    }

    /** 草稿箱角标数量(生产工单页工具栏) */
    @PostMapping("/workOrderList/draft/count")
    public ApiResult<Map<String, Object>> draftCount() {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("数量", draftService.count());
        return ApiResult.ok(out);
    }

    // ══════════ 删除工单(2026-11-13 用户口径第二条)══════════
    // 用户原话:「当前工单应该可以删除,从订单结转处转来的工单删除应该回到订单结转中,
    //   而已经排产的不能删除。其他存在报工的自然也不能删除了。」
    // 规则见 WorkOrderDeleteService:软删 plang;订单结转来源的释放 SO→PLANG 占用链(订单行回订单结转);
    //   已排产/有报工/已入库/已领料/已结案/切单子单/已有下游单据一律拒绝并点名原因。
    // 权限:查看权 + 页面动作词 del(「删除」;PagePanelRegistry.WORK_ORDER_LIST_ACTIONS)。

    /** 删除工单行(单行) */
    @PostMapping("/workOrderList/delete")
    public ApiResult<Map<String, Object>> delete(@RequestBody(required = false) Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.WORK_ORDER_LIST);
        perm.requireAnyPerm(PagePanelRegistry.WORK_ORDER_LIST, "删除工单", "del");
        Map<String, Object> b = body == null ? Map.of() : body;
        Long rowId = longOf(b.get("行id"));
        if (rowId == null || rowId <= 0) throw new IllegalArgumentException("缺少工单行id");
        String user = currentUser();
        Map<String, Object> out = deleteService.delete(rowId, user);
        logUsage(user, "删除工单", String.valueOf(out.get("工单号")),
                out.get("工单行号") instanceof Number n ? n.intValue() : null);
        return ApiResult.ok(out);
    }

    /** body.草稿id → long;缺/非数字直接给业务错误(前端能原样提示) */
    private static long requireDraftId(Map<String, Object> body) {
        Long id = longOf(body.get("草稿id"));
        if (id == null || id <= 0) throw new IllegalArgumentException("缺少草稿id");
        return id;
    }

    /** 取字符串并 trim;空 → 空串(不返回 null,前端少判一种情况) */
    private static String strOf(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static Long longOf(Object o) {
        if (o instanceof Number n) return n.longValue();
        if (o == null || String.valueOf(o).isBlank()) return null;
        try { return Long.valueOf(String.valueOf(o).trim()); } catch (NumberFormatException ignore) { return null; }
    }

    private static Double doubleOf(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        if (o == null || String.valueOf(o).isBlank()) return null;
        try { return Double.valueOf(String.valueOf(o).trim()); }
        catch (NumberFormatException e) { throw new IllegalArgumentException("混料数量必须为数字"); }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> castRows(Object o) {
        if (o instanceof List<?> l) return (List<Map<String, Object>>) l;
        return List.of();
    }

    /**
     * 按钮留痕(yj_usage_log)。real_name 非空:从 yj_user 取,查不到回落登录名;
     * 留痕失败不阻断业务(口径同 ScheduleBoardService,但显式补齐 real_name 根因)。
     *
     * <p>2026-10-15:补 [工单行号] —— 用户口径「流转时间线…要根据工单行号完成」。
     * 行键落专列,**不再**往 doc_no 里拼(拼了会让 `doc_no=@工单号` 的查询匹配不上、留痕静默丢失)。
     */
    private void logUsage(String user, String action, String docNo, Integer xc) {
        try {
            jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no,"
                            + " [工单行号], created_at)"
                            + " VALUES (?, ISNULL((SELECT real_name FROM yj_user WHERE username = ?), ?),"
                            + " N'工单', N'生产工单', ?, ?, ?, GETDATE())",
                    user, user, user, action, docNo, xc);
        } catch (Exception ignore) { /* 留痕不阻断业务 */ }
    }

    private static String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isBlank() ? null : s;
    }
}
