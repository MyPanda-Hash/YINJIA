package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.panel.GiftSplit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 按钮服务:对齐 light-mes PxService.callButton 的中文按钮分发与状态机。
 * - 保存/提交(空编号=新建单据,与 light-mes directAdd 语义一致)
 * - 审核/弃审(yj_doc_status 记录,不动旧表)
 * - 删除:单据=yj_doc_status.canceled='Y';档案行=旧行 asp_cancel='Y'(对齐旧系统软删)
 * 留痕约定:asp_user1/asp_time1=创建,asp_user2/asp_time2=最后修改(与旧数据一致)
 */
@Service
public class ButtonService {

    /**
     * 「单表式:表头值优先」白名单(2026-10-05;2026-11-04 扩到组装物料清单):这些面板保存时,
     * **头字段最后覆盖行内同名值**。
     * 背景:单表式面板的明细行会携带头字段列(如工艺路线的 工艺路线名称/生效日期/失效日期,
     *   组装物料清单的 产品编码/产品名称/规格型号/工序/版本号/默认BOM/工艺路线名称/备注),
     *   前端提交的行内旧值会把表头刚改的新值盖回去 ⇒ 表现为"表头改了保存不下来"。
     * 2026-11-04 用户报障「组装物料清单的表头无法填写」:同一病根 —— 表头改可填后(元数据 editable=1),
     *   明细行是保存前从库里查出来的、带着旧表头值,保存时行内旧值又把新值盖回去。
     * 只放行用户明确要求的面板(当前 ROUTE、ASM_BOM),其余单表式面板行为保持不变。
     */
    private static final java.util.Set<String> SINGLE_HEAD_WINS_PANELS =
            java.util.Set.of("ROUTE", "ASM_BOM", "MIX_BOM");

    /**
     * 「空明细拒绝保存」护栏(2026-11-18 立,2026-12-05 **撤销面板名单、推广到全部单据面板**)。
     *
     * <p>语义:库里**已有有效明细行**、而本次保存载荷里**一行明细都没有** ⇒ 拒绝保存。
     * 因为 {@code upsertLineRows → softDeleteMissing} 的口径是「缺席行 = 已删除」,
     * 空载荷会把剩下的行**全部软删**({@code asp_cancel='Y'}),单据当场变成"空单"。</p>
     *
     * <p>来历两道坎:
     * <ul>
     *   <li>2026-11-18 15:56 组装物料清单点「提交」时界面没加载出明细 ⇒ 6 行子件整批软删、
     *       整张清单从列表消失。当时只给 {@code ASM_BOM}/{@code MIX_BOM} 加了名单式护栏;</li>
     *   <li>2026-12-05 现场又冒出两张**来料检验单空单**({@code IJ-2026-11-0005} /
     *       {@code IJ-2026-12-0002}):操作人在列表页用「删除」的勾选删除把最后一行删空,
     *       前端照样发了一次"只带表头"的保存 ⇒ 唯一明细行被软删(取证脚本与复现见
     *       {@code tools/archive/_qcinsp-empty-20261205/})。</li>
     * </ul>
     * 所以这次**不再按面板列名单**:凡走 {@link #saveDoc} 的单据面板一律生效
     * (档案面板走 {@link #saveArchive},自有"改动行提交"的误删护栏,不在此列)。
     * 确实要作废整张单据请用「删除单据」(= {@link #voidDoc}),不要靠"删空明细"来表达。</p>
     */
    private static final int DOWNSTREAM_GUARD_MAX_DEPTH = 8;

    /** 作废前「查下游」遍历的节点上限(防御:链路数据异常时不死循环、不拖慢作废) */
    private static final int DOWNSTREAM_GUARD_MAX_NODES = 200;

    private static final Logger log = LoggerFactory.getLogger(ButtonService.class);

    private final PanelRegistry registry;
    private final QueryService queryService;
    private final FormNoService formNoService;
    private final DraftNumberService draftNumbers;
    private final JdbcTemplate jdbc;
    private final DevTaskService devTaskService;
    private final MessageService messageService;
    private final LotSeqService lotSeqService;
    private final StockLedgerService stockLedger;
    private final WoReportService woReport;
    /** 工序任务(路线驱动,A 项):报工审核/弃审回写任务完成量与状态 */
    private final ProcessTaskService processTask;
    private final KingdeePushService kingdeePush;
    private final BatchService batchService;
    private final InvCostService invCost;
    /** 检验目录联动(生单建行/完成/修改/守卫);本服务只单向依赖它,避免循环依赖 */
    private final QcCatalogService qcCatalog;
    /** 生产加工单执行回填(2026-09-24 随生产域下拉;参考库 plang_pc 完工入库/领料回写口径) */
    private final ManuWritebackService manuWriteback;
    /** 明细派生列重算引擎(与前端下发的 detail.tabs[].calc 同一份规则) */
    private final CalcRuleService calcRuleService;
    /** 库存月结引擎(库存明细面板三按钮:上月月结/取消上月月结/重新月结) */
    private final StockMonthCloseService monthCloseService;
    /** 工序检验单自动生成，报工审核与手机端吸收共用同一份判定。 */
    private final QcInspAutoService qcInspAuto;
    /**
     * 工艺清单归档 → 基础数据清单的同步(2026-11-18):组装工艺清单 → 组装物料清单、
     * 烧结/X烧结工艺清单 → 混料物料清单。见 {@link ProcBomArchiveSyncService} 头注。
     */
    private final ProcBomArchiveSyncService procBomSync;

    /**
     * 数量按计量单位精度规整(2026-11-09 用户口径:WMS 单据/库存/供应链单据统一按单位精度)。
     * 保存前把「*数量*」字段按该行单位向下取整(个/卷=整数,kg/米=3 位),金额/单价不动。
     */
    private final UnitQtyNormalizer unitQty;

    /**
     * 面板权限(2026-11-19):「新增保存」(add)词的二道闸 —— 档案面板保存时若含**无 id 的新行**,
     * 必须持有该面板 add 词。前端「+ 新增数据」按钮的显隐读的是同一份 yj_role_panel.perms
     * (前端 core/auth/panelAccess.canPanelDo),这里补上服务端权威判定,防止绕过界面直调接口。
     * 该类只依赖 JdbcTemplate + PanelRegistry,与 ButtonService 无循环依赖。
     */
    private final PanelPermissionService panelPermissionService;

    /**
     * 扫码领料轮次台账、删除回退与弃审前置校验(2026-12-11,方案 §2.4.2 / §3.6 两处连带风险)。
     *
     * <p>为什么要在 ButtonService 里挂它:生产领料单(MATERIAL_OUT)的作废/弃审是本文件处理的,
     * 而"这一轮领料还算不算"只有领料台账知道 ——
     * <ul>
     *   <li><b>作废</b>(草稿删除/整单作废)⇒ 该轮作废 + 数量回退 + 台账可重开;</li>
     *   <li><b>弃审</b>(已审核 → 草稿)⇒ 台账状态、轮次与已提交数量**保留**
     *       (那张单还在、仍是"已提交待审核",仍占额度;否则现场能再领一遍同一批量,
     *        而草稿被仓管再审核时会第二次扣库存);</li>
     *   <li><b>作废/弃审前置</b>⇒ 该单已有**有效退料**就 409 拒绝(退料单不在 form_flow_link 上,
     *       {@link #ensureNoLiveDownstream} 抓不到)。</li>
     * </ul>
     */
    private final WoPickRoundService pickRounds;
    /** 领料台账(重开/按单号反查);只依赖 JdbcTemplate,与 ButtonService 无循环依赖 */
    private final WoPickDocService pickDocs;
    private final WoPickDraftGuard pickDraftGuard;
    private final QcAbnormalOrders abnormalOrders;
    private final MaterialSubstituteService substitutes;
    private final ProductBomApprovalService productBomApprovals;
    @org.springframework.beans.factory.annotation.Autowired
    private ProductDraftRecovery productRecovery;
    /** 生单现存量(2026-12-15 方案 A):采购入库单自动生单时按 kucun.yl 汇总回填「现存量」 */
    private final StockOnHandService stockOnHand;

    public ButtonService(PanelRegistry registry, QueryService queryService,
                         FormNoService formNoService, DraftNumberService draftNumbers, JdbcTemplate jdbc,
                         DevTaskService devTaskService, MessageService messageService,
                         LotSeqService lotSeqService, StockLedgerService stockLedger,
                         WoReportService woReport,
                         KingdeePushService kingdeePush, BatchService batchService,
                         InvCostService invCost, QcCatalogService qcCatalog,
                         ManuWritebackService manuWriteback, CalcRuleService calcRuleService,
                         ProcessTaskService processTask, StockMonthCloseService monthCloseService,
                         QcInspAutoService qcInspAuto, UnitQtyNormalizer unitQty,
                         ProcBomArchiveSyncService procBomSync,
                         PanelPermissionService panelPermissionService,
                         WoPickRoundService pickRounds,
                         WoPickDocService pickDocs, WoPickDraftGuard pickDraftGuard,
                         QcAbnormalOrders abnormalOrders, MaterialSubstituteService substitutes,
                         ProductBomApprovalService productBomApprovals,
                         StockOnHandService stockOnHand) {
        this.registry = registry;
        this.queryService = queryService;
        this.formNoService = formNoService;
        this.draftNumbers = draftNumbers;
        this.jdbc = jdbc;
        this.devTaskService = devTaskService;
        this.messageService = messageService;
        this.lotSeqService = lotSeqService;
        this.stockLedger = stockLedger;
        this.woReport = woReport;
        this.kingdeePush = kingdeePush;
        this.batchService = batchService;
        this.invCost = invCost;
        this.qcCatalog = qcCatalog;
        this.manuWriteback = manuWriteback;
        this.calcRuleService = calcRuleService;
        this.processTask = processTask;
        this.monthCloseService = monthCloseService;
        this.qcInspAuto = qcInspAuto;
        this.unitQty = unitQty;
        this.procBomSync = procBomSync;
        this.panelPermissionService = panelPermissionService;
        this.pickRounds = pickRounds;
        this.pickDocs = pickDocs;
        this.pickDraftGuard = pickDraftGuard;
        this.abnormalOrders = abnormalOrders;
        this.substitutes = substitutes;
        this.productBomApprovals = productBomApprovals;
        this.stockOnHand = stockOnHand;
    }

    /** 发送业务事件消息(失败不影响业务操作) */
    private void notify(java.util.function.Supplier<Integer> action) {
        try {
            action.get();
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("business message send failed: {}", e.getMessage());
        }
    }

    /**
     * 审批结果消息(2026-11-11 用户口径「审批通过和驳回也要有消息提示对应的检验人」)。
     *
     * <p>收件人两端各一条:
     * <ul>
     *   <li><b>制单人</b>(头表 asp_user1)→ APPROVAL_APPROVED / APPROVAL_REJECTED(原口径不变);</li>
     *   <li><b>单据上的检验人/检验员</b> → APPROVAL_APPROVED_INSPECTOR / APPROVAL_REJECTED_INSPECTOR
     *       (文案「您检验的…」)。整条链路是「检验人 → 提交审批 → 审核人 → 审批通过/驳回」,
     *       所以审批结果必须回到**做检验的那个人**手上,而不只是"谁建的单"。</li>
     * </ul>
     * 同一个人不重复发(检验人 = 制单人时只收制单人那条),操作者本人不收自己的动作消息。
     *
     * @param approved true=审批通过,false=审批驳回
     * @return 实际发送条数
     */
    private int notifyApprovalResult(PanelRegistry.PanelDef def, String no, boolean approved,
                                     Map<String, Object> params, String actor) {
        String head = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String author = messageService.authorOf(head, no).trim();
        // 检验人格里写的是**账号或姓名**(历史两种都有)⇒ 由 MessageService 解析成账号再发
        List<String> inspectors = messageService.inspectorAccounts(head, no);
        String code = approved ? MessageService.APPROVAL_APPROVED : MessageService.APPROVAL_REJECTED;
        String inspCode = approved ? MessageService.APPROVAL_APPROVED_INSPECTOR : MessageService.APPROVAL_REJECTED_INSPECTOR;
        int sent = 0;
        if (!author.isBlank() && !author.equals(actor)) {
            sent += messageService.send(java.util.List.of(author), code, def.code(), no, params, actor);
        }
        List<String> toInsp = inspectors.stream()
                .filter((u) -> u != null && !u.isBlank())
                .filter((u) -> !u.equals(actor) && !u.equals(author))
                .distinct().toList();
        if (!toInsp.isEmpty()) {
            sent += messageService.send(toInsp, inspCode, def.code(), no, params, actor);
        }
        return sent;
    }

    @Transactional
    public Map<String, Object> callButton(String panelCode, String buttonName,
                                          Map<String, Object> formData, Map<String, Object> buttonParam) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if ("FINISH_BIN".equals(def.code()) && !"刷新".equals(buttonName))
            throw new IllegalArgumentException("成品作业记录只读");
        // 旧页面打开菜单时会自动发一次空表单提交。拒绝它，防止占用单号或误送审。
        if (DocEditService.applies(def.code()) && ("提交".equals(buttonName) || "保存".equals(buttonName))
                && (formData == null || formData.isEmpty()))
            throw new IllegalArgumentException("请刷新页面后再填写单据");
        var transition = DocEditService.beforeTransition(jdbc, def.code(), buttonName, formData, currentUserName());
        Map<String,Object> output = switch (buttonName == null ? "" : buttonName) {
            case "刷新" -> new HashMap<>();
            // buttonParam 透传:档案面板保存需客户端声明「本次提交是否覆盖整档」——
            // 见 saveArchive 的误删护栏(2026-10-03:商品面板带筛选保存一次软删 3873 行)。
            case "保存", "提交", "保存新增" -> save(def, formData == null ? new HashMap<>() : formData, true, buttonParam);
            case "保存为草稿" -> {
                var input = formData == null ? new HashMap<String, Object>() : formData;
                if ("RD_PROD_INFO".equals(def.code()) && productRecovery != null) {
                    var recovered = productRecovery.recover(def, currentUserName(), input,
                            data -> save(def, data, false, buttonParam));
                    if (recovered != null) yield recovered;
                }
                yield save(def, input, false, buttonParam);
            }
            case "新增流程", "新增" -> save(def, formData == null ? new HashMap<>() : formData, false, buttonParam);
            // 复制单据(2026-11-23 用户口径):把**当前选中的那张单**整单复制成一张**新草稿**,
            //   单号按新单规则重新取(绝不照搬源单号)。动作名用「复制单据」而不是列表页通用的
            //   「复制」,避免和 PANDA 工具栏那颗整单复制混淆;只有 4 张单据被下发这颗按钮
            //   (见 COPY_DOC_PANELS 与 PanelConfigService 的注入)。
            case "复制单据" -> copyDocToDraft(def, formData);
            case "审核" -> audit(def, formData);
            // 跳检审核(2026-12-09 用户口径,只服务来料检验单):**不填合格数量**也能把整单审掉,
            //   全部按「送检数量」进采购入库单、不生成暂收退回单 —— 生产加急绕开检验等待;
            //   之后的检验数据记录照常补,补完不再影响下游(入库单已出)。见 skipInspectionAudit。
            case "跳检审核" -> skipInspectionAudit(def, formData);
            case "弃审" -> unaudit(def, formData);
            // 审批流(照搬 light-mes:草稿→提交审批→审批中→通过/驳回;弃审全留痕)
            case "提交审批" -> {
                if (!"WO_REPORT".equals(def.code())) yield submitApproval(def, formData);
                panelPermissionService.requireButton("WO_REPORT", "提交审批");
                yield postWorkReport(requireNo(formData));
            }
            case "审批通过" -> approveApproval(def, formData);
            case "审批驳回" -> rejectApproval(def, formData);
            case "撤回审批" -> withdrawApproval(def, formData);
            case "审批情况" -> approvalHistory(def, formData);
            // 整单中止/中止执行(前端 engine.callButton 已归一为「中止」)、草稿(归一为「取消中止」)
            case "中止" -> stop(def, formData);
            case "取消中止" -> unstop(def, formData);
            case "删除", "删除单据" -> DOC_ARCHIVE_PANELS.contains(def.code()) ? deleteDocFile(def, formData) : delete(def, formData);
            // 文件类面板:归档单据删除申请的管理员审批
            case "删除审批通过" -> approveDelete(def, formData);
            case "删除审批驳回" -> rejectDelete(def, formData);
            // 文件类面板:归档后申请修改(管理员审批进入修改态,再审批归档+修改记录全量留痕)
            case "申请修改" -> modifyRequest(def, formData);
            // 2026-11-06 用户口径:「一级审批人和管理员都能看到一个修改单据按钮，点击就可以进行修改，
            //   修改完成点击保存回到归档状态，但是有一个修改记录记录谁修改的什么时候」——
            //   归档后**免申请、免再审批**的直接修改:进入修改态(留痕开始) → 保存修改(落库+再归档+diff收尾)。
            case "修改单据" -> openDirectModify(def, formData);
            case "保存修改" -> saveDirectModify(def, formData);
            // 内部开发样品申请单「整单归档」(2026-11-17 Excel #4 用户口径):
            //   「每月进行点击归档按钮对该单据进行归档，归档后所有人不得修改（除管理员撤销归档）」
            //   归档 = markArchived（archived='Y'）⇒ 状态变「已归档」⇒ draftEditable 为假，
            //   行级编辑（applySampleIntRowRules 只在草稿路径生效）随之全部关闭。
            //   撤销 = 管理员专属，archived='N' 回到草稿，全月的人都能继续在自己行上补录。
            case "归档" -> archiveSampleMonth(def, formData);
            case "撤销归档" -> unarchiveSampleMonth(def, formData);
            // 产品变更申请单:会签子流程(发起人勾「需会签」+选会签人 → 全部通过才进审核,2026-09-21)
            case "提交会签" -> submitSignoff(def, formData);
            case "会签通过" -> signoffApprove(def, formData);
            case "会签驳回" -> signoffReject(def, formData);
            case "撤回会签" -> signoffWithdraw(def, formData);
            // 立项申请:审核通过(已审核/已归档)后由审核人给项目定级(2026-09-21 用户口径)——
            // 等级是后续立项(实施计划)与进度流程的属性,按参照自动带给下游 项目定级
            case "项目定级" -> gradeProject(def, formData);
            // 2026-10-19 用户口径「把定级和分发对接人合在一起,改为一个按钮,名字叫定级分发,
            // 可以在定级的同时分发责任人」—— 一个动作写 项目等级 + 对接人(备用1)。
            // 旧的「项目定级」「分发对接人」两个按钮保留(老单补步骤仍可用),侧栏不再露出。
            case "定级分发" -> gradeAndDispatch(def, formData);
            // 立项申请:定级后由审核人指定「对接人」(选一个账号,2026-10-08 研发流程图③);
            // 对接人签核时确认「项目责任人」(再选一个账号,流程图④)——责任人按参照带给实施计划
            case "分发对接人" -> dispatchLiaison(def, formData);
            case "确认责任人" -> confirmProjectOwner(def, formData);
            // 立项申请流程第 4 步(2026-10-19 用户口径「责任人只需要确认收到就可以开始填写项目实施计划了」):
            // 由被确认的项目责任人本人点「责任人确认收到」,确认后才能填 RD_PLAN
            case "责任人确认收到" -> confirmOwnerReceipt(def, formData);
            // 产品信息表:归档后由二级审核人把四个下游文件的**责任人**分发下去(2026-09-20;
            // 原名「产品开发」= 只写任务行不带分工,保留兼容)
            case "产品开发", "分发责任人" -> dispatchDev(def, formData);
            // 产品信息表:总负责人把规格书按种类分发责任人并建草稿单(2026-09-12 两级分发)
            case "规格书分发" -> specAssign(def, formData);
            case "修改审批通过" -> modifyApprove(def, formData);
            case "修改审批驳回" -> modifyReject(def, formData);
            // 修改记录:文书面板=归档后申请修改/审批/再归档的闭环留痕;档案式面板(如 QC_INSP_REQ
            // 来料检验要求)没有该闭环,取存档留痕表(每次保存一条:行增删改摘要 + 字段级变化)
            case "修改记录" -> def.isDoc() ? modifyHistory(def, formData) : archiveChangeHistory(def);
            // 卡死单据出口(2026-09-11):删除/修改申请提交后无人审批,发起人或审批人可撤回
            case "撤回删除申请" -> withdrawDeleteRequest(def, formData);
            case "撤回修改申请" -> withdrawModifyRequest(def, formData);
            // 库存状况:新增库存(存货/仓库按编码校验基础档案,期初现存量+预警数量)
            case "新增库存" -> addStock(def, formData);
            // 库存状况:修改预警数量(行内编辑,空值回退全局阈值100)
            case "更新预警数量" -> updateStockWarn(def, formData);
            // 转ERP:已审核+未转过的采购入库/销售出库 → 推送金蝶星辰(账套由 kingdee.push.* 凭证决定),回写ERP单号
            case "转ERP" -> pushToErp(def, formData);
            // 批量转ERP:查询所有已审核+未转的单据列表(前端弹窗勾选后逐张调 转ERP)
            case "查询可转ERP" -> listPushableErp(def);
            // 报表弹窗联动选项(台账/库存状况):仓库/存货互相约束(选项=对应视图真实组合)
            case "台账联动选项" -> ledgerRefOptions(def, formData);
            // 库存报表「重算成本」:全量重算移动加权成本物化表(审核钩子之外的兜底,如同步/导入旁路写入)
            case "重算成本" -> recalcInvCost(def);
            // 库存明细「库存月结」(2026-10-15):上月月结 / 取消月结 —— 两个按钮**并排放在工具栏上**
            //   (不在「更多」里,见 PanelConfigService.flatButtonGroups);「重新月结」按用户口径已撤掉按钮,
            //   引擎里仍保留 reclose(运维补做走 /api/stock/monthClose/run)。
            //   口径与边界见 StockMonthCloseService 类注释(结转行写进 inh 但**不进**累计视图;kucun 幂等重算)
            case "上月月结" -> monthClose(def, "close", buttonParam);
            case "取消月结", "取消上月月结" -> monthClose(def, "cancel", buttonParam);
            // 生产工单:成型后生成产品批号(打印产品二维码的数据源,一次生成终身复用)
            case "生成产品批号" -> genProductLot(def, formData);
            // 项目实施计划:阶段完成按钮(填写实际完成时间)
            case "阶段完成" -> completeStage(def, formData);
            // 项目实施计划:申请终止(阶段处)二级审批——立项人 → 管理员 → 落实终止(2026-09-11)
            case "申请终止" -> termRequest(def, formData);
            case "终止审批通过" -> termApprove(def, formData);
            case "终止审批驳回" -> termReject(def, formData);
            case "撤回终止申请" -> termWithdraw(def, formData);
            // 项目进度查询:把全部实施计划实时导入唯一那张进度单(幂等,手动触发用)
            case "同步进度" -> syncAllPlansToProgress();
            // ── 检验目录(QC_CATALOG,2026-09-22 用户口径)─────────────────────────────
            // 完成:校验关联的检验单与检验数据记录都已审批 → 置「已完成检验」并给出是否合格
            case "完成" -> completeCatalogRow(def, formData, buttonParam);
            // 「修改」按面板分流,两个语义不能混:
            //   · 检验目录(QC_CATALOG):把「已完成检验」回弹为「正在检验中」并写修改记录
            //     (之后才可反审核挂靠单据);
            //   · 自助维护型面板(WLBOM 物料清单):**已归档 → 退回草稿**改一改再存
            //     (2026-10-29 用户口径「加上一个修改按钮,点击之后就退回草稿状态,
            //       然后就可以继续修改了,修改完再保存就行了」)。
            case "修改" -> SELF_MAINTAINED_PANELS.contains(def.code())
                    ? selfModify(def, formData)
                    : reopenCatalogRow(def, formData);
            // 删除记录(行级):挂靠的检验单/检验数据记录还在时拒绝,提示先删除它们
            case "删除记录" -> deleteCatalogRow(def, formData);
            default -> throw new IllegalStateException("未定义按钮规则：" + buttonName + "（可在 ButtonService 扩展）");
        };
        if (transition != null) transition.finishTransition(jdbc, currentUserName());
        return output;
    }

    // ============ 检验目录联动(QC_CATALOG,2026-09-22 用户口径) ============

    /** 目录行 id:纸面行按钮放在 formData.id,也兼容 buttonParam.id */
    private Long catalogRowId(Map<String, Object> formData, Map<String, Object> buttonParam) {
        Object v = formData == null ? null : formData.get("id");
        if (v == null && buttonParam != null) v = buttonParam.get("id");
        if (v == null) throw new IllegalArgumentException("缺少检验目录行 id(待检验目录/明细表的行 id)");
        return v instanceof Number n ? n.longValue() : Long.valueOf(String.valueOf(v));
    }

    private String docNoOf(Map<String, Object> formData) {
        if (formData == null) return "";
        Object v = formData.get("编号") != null ? formData.get("编号") : formData.get("单据编号");
        return v == null ? "" : String.valueOf(v);
    }

    /**
     * 目录行「完成」:校验关联检验单已审核 + 检验数据记录已归档/已审核 → 置「已完成检验」并给出是否合格。
     * 挂靠单据状态用与生单/审核同一状态机推导(docStatusOf),服务层不另立口径。
     */
    private Map<String, Object> completeCatalogRow(PanelRegistry.PanelDef def, Map<String, Object> formData,
                                                   Map<String, Object> buttonParam) {
        if (!QcCatalogService.CATALOG_PANEL.equals(def.code())) throw new IllegalStateException("该按钮仅待检验目录可用");
        Long id = catalogRowId(formData, buttonParam);
        Map<String, Object> row = jdbc.queryForMap("SELECT 检验单号, 检验数据记录单号 FROM qc_catalog_detail WHERE id=?", id);
        String inspNo = row.get("检验单号") == null ? "" : String.valueOf(row.get("检验单号"));
        String recNo = row.get("检验数据记录单号") == null ? "" : String.valueOf(row.get("检验数据记录单号"));
        String inspStatus = inspNo.isBlank() ? "无关联检验单" : String.valueOf(docStatusOf(QcCatalogService.INSP_PANEL, inspNo).get("status"));
        String recStatus = recNo.isBlank() ? "无关联检验数据记录" : String.valueOf(docStatusOf(QcCatalogService.REC_PANEL, recNo).get("status"));
        String qualified = formData == null || formData.get("是否合格") == null ? "" : String.valueOf(formData.get("是否合格"));
        return qcCatalog.completeRow(id, inspStatus, recStatus, qualified, currentUserName());
    }

    /** 目录行「修改」:已完成 → 正在检验中(回弹)+ 写修改记录 */
    private Map<String, Object> reopenCatalogRow(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!QcCatalogService.CATALOG_PANEL.equals(def.code())) throw new IllegalStateException("该按钮仅待检验目录可用");
        return qcCatalog.reopenRow(docNoOf(formData), catalogRowId(formData, null), currentUserName());
    }

    /** 目录行「删除记录」:挂靠单据还在时拒绝(提示先删除),否则软删该行 */
    private Map<String, Object> deleteCatalogRow(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!QcCatalogService.CATALOG_PANEL.equals(def.code())) throw new IllegalStateException("该按钮仅待检验目录可用");
        Long id = catalogRowId(formData, null);
        int n = qcCatalog.deleteRow(id, currentUserName());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("删除行数", n);
        return out;
    }

    // ============ 保存 ============

    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> save(PanelRegistry.PanelDef def, Map<String, Object> formData, boolean markSaved) {
        return save(def, formData, markSaved, null);
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> save(PanelRegistry.PanelDef def, Map<String, Object> formData, boolean markSaved,
                                    Map<String, Object> buttonParam) {
        String user = currentUserName();
        if ("FINISH_BIN".equals(def.code())) throw new IllegalArgumentException("成品作业记录只读");
        Map<String, Object> body = new LinkedHashMap<>(formData == null ? Map.of() : formData);
        Object detailObj = body.remove("detail");
        Object noObj = body.remove("编号");
        body.remove("单据状态");
        body.remove("创建时间");
        body.remove("更新时间");
        body.remove("审核人");
        body.remove("审核时间");
        // 组装工艺管控清单：表单管理人**固定柴善银**（2026-11-17 用户口径
        //   「这个表单管理员应该是柴善银，是固定的」）—— 覆盖 2026-10-28「=当前编辑人」那条，
        //   服务端强制写死：前端无论是旧缓存、默认值还是绕过保存，落库都只可能是柴善银。
        if ("RD_ASM_PROC".equals(def.code())) body.put("表单管理人", "柴善银");
        // 产品信息表两级审批人(2026-11-20 用户口径「审批之后才有对应审批人的名字」):
        //   两格只由**审批动作**写(writeBackL1Approver / writeBackL2Approver 的 raw SQL),
        //   保存入参一律剥离 —— 否则旧页面/旧缓存里残留的「陈秀丽」会在下一次保存时被回写,
        //   表现就是「库里清了、重存又回来了」。字段本身 yj_field.editable=0 + 纸面 ro:true,
        //   这里再剥一次是第三道防线(接口直连也收不到)。
        if ("RD_PROD_INFO".equals(def.code())) {
            body.remove("审核人（一级审批人）");
            body.remove("审核人（二级审批人）");
        }
        // 立项申请(2026-10-08 研发流程图③④):「对接人/项目责任人」是流程动作写下的只读格
        // (字段在 yj_field 已 editable=0,这里再剥一次 —— 前端题面能改的键,服务端一律不收),
        // 否则绕过按钮直接保存就能"自封责任人"。
        if ("RD_APPROVAL".equals(def.code())) {
            body.remove("对接人");
            body.remove("项目责任人");
            // 2026-10-19:责任人确认收到由按钮写,保存不收
            body.remove("责任人确认");
            body.remove("确认收到时间");
        }
        // 项目实施计划(2026-10-19 用户口径):立项上的项目责任人**确认收到之后**才允许填单。
        // 门禁按单据头「文档编号」所指的立项申请判定;自由新建(不引用立项)的老路不拦。
        if ("RD_PLAN".equals(def.code())) {
            ensurePlanOwnerAcked(blankSafe(noObj), formData);
        }
        // 质量单据(2026-10-04,特采单 + 质量单据一族;2026-11-04 起含出厂检验报告;
        //   2026-11-06 起含首件检验单/制程检验单): // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
        // 纸面「编制/审核/批准」三格由审批流自动落值
        // (提交审批写编制、一级通过写审核、超级管理员批准写批准),保存不接收前端改值 ——
        // 否则"手改编制人"就能绕过"编制=提交人"的口径。字段在 yj_field 里已 editable=0(前端只读)。
        // 出厂检验报告的编制格列名是「检验员」(受控表单 YJ-QR-05/A1 第一格就这么印),由 QC_DOC_PREPARER 登记;
        // 首件/制程检验单的编制格同样是「检验员」(纸面表尾第一格=检验人),但「检验员」本身是**检验人业务值**
        // (默认当前电脑端登录人,defaultQcInspector 保存时只填空值)⇒ 归 PREPARER_EDITABLE_PANELS 例外类:
        // 该键照常收下(下面的 remove(prepCol) 对它不生效),提交审批只在为空时兜底写提交人。
        // ⚠ 例外:QC_BHC/QC_BHCP/QC_BHZ 的落款格是**预填型**(用户口径「预填,让他自己修改」)
        //   —— 该键照常收下,不然用户改的值存不进去。
        //   2026-12-02:QC_BHC/QC_BHCP 的落款格已从表头「责任人」拆成独立列「落款责任人」
        //   (用户口径「表头的责任人不自动带当前用户,底部的责任人是当前账号但可以改」),
        //   所以这两张单的「责任人」不再是编制格,上面这条 remove 不再碰它、也不会再预填它。
        //   2026-12-01:QC_JJF/QC_SCP 的编制格已拆成独立「编制人」列(纯落款),
        //   它们的「责任人」不再是编制格 —— 由下面的 remove(编制人) 之外自然收下(见 RESP_OWNER_PREFILL)。
        // 检验报告(来料/自制)的「检验人」:(2026-12-15 用户口径「谁提交审核谁是检验人,默认留空」)
        //   建单/保存不预填,保存入参一律剥离(字段 yj_field.editable=0,服务端也不收),
        //   唯一写入点 = 提交审批时按提交人回填(见 doSubmitApproval → writeInspectorOnSubmit)。
        if (INSPECTOR_BY_SUBMITTER_PANELS.contains(def.code())) body.remove("检验人");
        String prepCol = preparerColOf(def.code());
        if (!prepCol.isBlank() && preparerEditableColOf(def.code()).isBlank()) {
            body.remove(prepCol);
        }
        if (!prepCol.isBlank()) {
            body.remove("审批人");
            body.remove("审批时间");
        }
        Map<String, Object> detail = detailObj instanceof Map<?, ?> m ? new LinkedHashMap<>((Map<String, Object>) m) : new HashMap<>();
        // 明细键 = 面板 detail.tabs[].key(基础档案为业务键,单据为 items);兜底取首个数组值
        List<Map<String, Object>> items = detail.get(def.tabKey()) instanceof List<?> tabRows
                ? new ArrayList<>((List<Map<String, Object>>) tabRows)
                : detail.get("items") instanceof List<?> l
                ? new ArrayList<>((List<Map<String, Object>>) l) : new ArrayList<>();
        if (items.isEmpty() && detail.values().stream().findFirst().map(v -> v instanceof List).orElse(false)) {
            items = new ArrayList<>((List<Map<String, Object>>) detail.values().iterator().next());
        }

        // 计划层:生产工单无工序行时预填全部启用工序(bs_op 顺序),计划数量=订单数量
        // (五道工序共用一张工单;成型计划数量可在头上按"1切几"折算另填)
        if ("WO_ORDER".equals(def.code()) && !items.isEmpty()) {
            boolean hasOp = items.stream().anyMatch(it -> it.get("工序") != null && !String.valueOf(it.get("工序")).isBlank());
            if (!hasOp) {
                Object orderQty = body.get("订单数量");
                double plan = orderQty == null ? 0 : Double.parseDouble(String.valueOf(orderQty));
                List<String> ops = jdbc.queryForList(
                        "SELECT 工序名称 FROM bs_op WHERE ISNULL([状态], N'启用') = N'启用' AND ISNULL(是否停用, 0) = 0 ORDER BY id", String.class);
                items.clear();
                for (String op : ops) {
                    Map<String, Object> row = new java.util.LinkedHashMap<>();
                    row.put("工序", op);
                    row.put("计划数量", plan);
                    row.put("完成数量", 0);
                    items.add(row);
                }
            }
        }

        String no = noObj == null || String.valueOf(noObj).isBlank() ? null : String.valueOf(noObj);
        // 制程检验单「检验方案」**默认值**「出货控制计划执行」(2026-11-06 用户口径「抽检方案固定写(出货控制计划执行)」;
        //   同日第二轮口径:「这个检验方案需要能够默认为这个的情况下也能进行修改」⇒ 字段**可编辑**,
        //   这里只做"空值兜底默认",**绝不覆盖用户已填/已改的值**)。
        // 自动出单(QcInspAutoService.procInspHeadForRow,建工单即出)同样写这个默认值 ——
        //   两处各一处字面量(本类不能反向引用那边),改口径两处一起改;默认值只影响新建/空值,
        //   历史单与人工改过的值一律保留。
        if ("QC_PROC_INSP".equals(def.code())) {
            Object plan = body.get("检验方案");
            if (plan == null || String.valueOf(plan).isBlank()) body.put("检验方案", "出货控制计划执行");
        }
        // 检验数据记录（自制）(2026-12-04,契约见 _scratch/selfmade-insp-20261204/SPEC.md §3.4):
        //   ① 数量口径前端已拦一次,这里**硬校验**一次 —— 接口直连/旧页面也拦得住;
        //   ② 「入库单号 / 不合格品处理单号 / 来源单号」三个键只由**后端链路**写
        //      (出单服务 SelfmadeInspService 建记录、审批钩子回填下游单号),保存入参一律剥离 ——
        //      否则前端旧缓存/直连接口就能改掉链路锚点,改完再也找不到下游单(与 RD_PROD_INFO 两级签核同理)。
        if ("QC_SELF_INSP_REC".equals(def.code())) {
            body.remove("入库单号");
            body.remove("不合格品处理单号");
            body.remove("来源单号");
            ensureSelfmadeInspQtyOk(body);
        }
        if (def.isDoc()) {
            // 工艺路线(2026-12-04 用户口径「已经在使用的工序不能修改」):在用的路线只许改标题/备注,
            //   工序一增删/改序/改换算率就拦 —— 否则存量工单按旧路线生成的台账立刻对不上
            //   (2026-12-02 给全部路线加首道「投料」= 463 张在制单成型可加工量归零)。
            if ("ROUTE".equals(def.code())) ensureRouteProcessesMutable(no, body, items, def);
            return saveDoc(def, body, items, no, user, markSaved);
        }
        // 档案面板:按客户端声明分流(改动行提交 / 整档提交 / 都不声明=保守只 upsert),
        // 详见 saveArchive 方法头的误删护栏(2026-10-03 商品面板带筛选保存误删 3873 行)
        return saveArchive(def, items, user, buttonParam, body);
    }

    /**
     * 「检验数据记录（自制）」数量校验(2026-12-04;空值跳过 —— 草稿允许先存半张)。
     *
     * <p>规则(与前端 {@code core/qc/qcSelfInspQty.js} 同口径,前后端各校验一次):
     * {@code 合格数量 ≥ 0}、{@code 不合格数量 ≥ 0}、{@code 送检数量} 非空时
     * {@code 合格 ≤ 送检} 且 {@code 合格 + 不合格 ≤ 送检}。
     * 不满足抛 {@link IllegalStateException}(中文可读,前端直接弹这条)。
     *
     * <p>为什么必须在后端再拦一次:审批通过时「合格数量」直接决定产成品入库单的实收数量,
     * 前端算错/绕过界面填大数会让那张入库单凭空多出库存。
     */
    private static void ensureSelfmadeInspQtyOk(Map<String, Object> body) {
        BigDecimal pass = decimalOf(body.get("合格数量"));
        BigDecimal fail = decimalOf(body.get("不合格数量"));
        BigDecimal send = decimalOf(body.get("送检数量"));
        if (pass != null && pass.signum() < 0) {
            throw new IllegalStateException("合格数量不能小于 0（当前：" + trimZero(pass.doubleValue()) + "）");
        }
        if (fail != null && fail.signum() < 0) {
            throw new IllegalStateException("不合格数量不能小于 0（当前：" + trimZero(fail.doubleValue()) + "）");
        }
        if (send == null) return;
        if (pass != null && pass.compareTo(send) > 0) {
            throw new IllegalStateException("合格数量不能大于送检数量（合格 " + trimZero(pass.doubleValue())
                    + " > 送检 " + trimZero(send.doubleValue()) + "）");
        }
        if (pass != null && fail != null && pass.add(fail).compareTo(send) > 0) {
            throw new IllegalStateException("合格+不合格不能大于送检数量（合格 " + trimZero(pass.doubleValue())
                    + " + 不合格 " + trimZero(fail.doubleValue()) + " > 送检 " + trimZero(send.doubleValue()) + "）");
        }
    }

    /** 宽松布尔:true/"true"/"Y"/1 都算真(前端 boolean 与字符串两种来源都要认) */
    private static boolean truthy(Object v) {
        if (v == null) return false;
        if (v instanceof Boolean b) return b;
        String s = String.valueOf(v).trim();
        return "true".equalsIgnoreCase(s) || "Y".equalsIgnoreCase(s) || "1".equals(s);
    }

    /**
     * 新建单据的「版本」默认值(2026-10-16 用户口径「版本自动生成」;**2026-10-29 改格式**)。
     *
     * <p>2026-10-29 用户口径(产品规格书新版设计图):版本那格写的是「**V+年月日**」
     * ⇒ 由固定 `V1.0` 改为 `V<yyyy-MM-dd>`(如 `V2026-10-29`)。
     *
     * <p>⚠ 与 {@link #nextVersionNo}(「版本号」列,四文件面板的 `V<当天日期>-NN`)仍是**两套列**:
     * 「版本」= 规格书自己的版本标识(设计口径 V+日期);
     * 「版本号」= 四文件面板当天流水号。两者互不覆盖。
     * 只在**新建且该格为空**时写入 —— 已有单、以及产品变更单「建下一版草稿」(整单复制,
     * 走 insertRow 不经这里)一律不覆盖,免得把别人推进的版本号抹回去。
     */
    private static final java.util.Set<String> NEW_DOC_VERSION_DATE_PANELS = java.util.Set.of("RD_SPEC_DOC");

    /** 新建单据的「版本」默认值;不在表里 ⇒ null(不写)。见 {@link #NEW_DOC_VERSION_DATE_PANELS} */
    private static String newDocVersion(String panelCode) {
        if (panelCode == null || !NEW_DOC_VERSION_DATE_PANELS.contains(panelCode)) return null;
        return "V" + LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd"));
    }

    /**
     * 「版本号」建单自动带出:`V<当天日期>-<当日流水两位>`(如 V2026-10-15-01)。
     *
     * 用户口径(2026-10-16):「成型工艺清单的版本号应该要不一样,现在是按日期自动生成,但是同一日期是一样的,
     * 应该加上序列数,例如:V2026-10-15-01」。
     *
     * 口径与边界:
     *   · 只在**表里真有「版本号」列**时给值(实测仅 rd_mold_proc_head / rd_mold_formula_head /
     *     rd_asm_proc_head / rd_insp_plan_head 四张头表有该列)→ 其它面板零影响,不写面板名单;
     *   · 流水 = 该表**当日**(有「单据日期」列则按它=今天;没有就恒 1)未作废行数 + 1,两位补零;
     *   · 调用方只在**新建**且该格为空时写入 ⇒ 已有单/用户自己填的值一律不覆盖;
     *   · 任何异常(缺列/类型怪)一律返回 null 放弃带出,绝不因为一个默认值把保存整个搞挂。
     */
    private String nextVersionNo(String table) {
        try {
            if (table == null || table.isBlank()) return null;
            java.util.Set<String> cols = tableCols(table);
            if (!cols.contains("版本号")) return null;
            LocalDate today = LocalDate.now();
            int n = 1;
            if (cols.contains("单据日期")) {
                Integer c = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM " + table + " WHERE CAST([" + "单据日期" + "] AS date) = ?"
                                + " AND ISNULL(asp_cancel, 'N') <> 'Y'",
                        Integer.class, java.sql.Date.valueOf(today));
                n = (c == null ? 0 : c) + 1;
            }
            return "V" + today + "-" + String.format("%02d", Math.max(1, n));
        } catch (Exception e) {
            log.warn("版本号自动带出失败({}):{}", table, e.getMessage());
            return null;
        }
    }

    // ────────────────────────────── 工序检验单「检验人员」默认值 ──────────────────────────────

    /** 需要「检验人员默认=当前电脑端登录人」的三张工序检验单(用户口径 2026-10-21) */
    private static final java.util.Set<String> QC_INSPECTOR_DEFAULT_PANELS =
            java.util.Set.of("QC_FIRST_INSP", "QC_PROC_INSP", "QC_ASM_INSP");

    /**
     * 工序检验三单(首件 / 制程 / 组装成品)的「检验人员」兜底 = **当前电脑端登录人的姓名**。
     *
     * <p>用户口径(2026-10-21):「将当前首件检验单,制程检验单,组装成品检验单的检验人员都填写
     * 默认当前电脑端的用户而不是 system(手机端报工吸收)」。
     *
     * <p>为什么放在保存这一层(而不是出单那里):这三张单会由**手机端报工吸收的定时任务**在后台
     * 自动出单,那条线程没有登录人 —— 出单时能拿到的只有审计用的
     * {@code system(手机端报工吸收)},写进"纸面签名格"没有意义。检验员只能是**保存这张单的人**
     * (他就是在电脑前端做检验的人),所以:
     * <ul>
     *   <li>出单(手机端吸收 / 报工审核)不再写检验员({@link QcInspAutoService});</li>
     *   <li>保存时:空值或历史遗留的 {@code system…} 占位 → 填当前登录人**姓名**;</li>
     *   <li>已有真人姓名一律不动(签名是事实,换个人打开也不冒名)。</li>
     * </ul>
     *
     * <p>⚠ 后台线程(定时吸收出单)调用保存时没有认证上下文,{@code user="system"}
     * ⇒ 这里**留空**不写;等品质在电脑端打开草稿时由前端带出、再保存落库。
     */
    private void defaultQcInspector(PanelRegistry.PanelDef def, Map<String, Object> head, String user) {
        if (head == null || !QC_INSPECTOR_DEFAULT_PANELS.contains(def.code())) return;
        String now = blankSafe(head.get("检验员"));
        boolean placeholder = now.isEmpty() || now.toLowerCase(java.util.Locale.ROOT).startsWith("system");
        if (!placeholder) return;
        if (user == null || user.isBlank() || "system".equals(user)) return;
        head.put("检验员", realNameOf(user));
    }

    /** 单据保存(外部入口):systemDraft=false —— 用户操作,门禁全过 */
    private Map<String, Object> saveDoc(PanelRegistry.PanelDef def, Map<String, Object> head,
                                        List<Map<String, Object>> items, String no, String user, boolean markSaved) {
        // 不同单号也可能在同一时刻填写同一个产品编号/客户，先串行分配编号，再锁具体单据。
        if (DocEditService.applies(def.code())) lockRdNumbers(def.code());
        var prior = DocEditService.beforeSave(jdbc, def.code(), no, user);
        var saved = saveDoc(def, head, items, no, user, markSaved, false);
        DocEditService.afterSave(jdbc, def.code(), prior, user, saved);
        return saved;
    }

    /**
     * 领料部门 / 退料部门默认 = **当前账号所属部门**(2026-11-24)。
     *
     * <p>用户口径:「扫码填表关联领料部门,领料部门根据账号所属部门来填入。」
     *
     * <p>取值链 {@code yj_user.dept_id → bs_dept.id} ⇒ 面板那格的**部门编码**({@code BM000xx},
     * 「领料部门 / 退料部门」这两个标签的物理列都是 {@code 部门编码},参照 DEPT)。
     * 转ERP 时 {@code KingdeePushService} 直接读这一列当金蝶的部门编码。
     *
     * <p>三条保守边界:
     * <ol>
     *   <li>**只填空值** —— 现场手工改过的部门一律不动(与 putHeadDefaults 同口径);</li>
     *   <li>账号没配部门 / 部门已作废 ⇒ 什么都不写(部门不是必填,不要拦单);</li>
     *   <li>后台无登录态({@code system})⇒ 不写,免得给所有单盖一个假部门。</li>
     * </ol>
     */
    private void fillDeptByAccount(PanelRegistry.PanelDef def, Map<String, Object> head, String user) {
        if (head == null || def == null) return;
        if (user == null || user.isBlank() || "system".equalsIgnoreCase(user.trim())) return;
        String panel = def.code() == null ? "" : def.code();
        // 2026-12-01:补齐「其他领料 / 其他退料」两页(用户口径「其他领料和退料的部门都是蒋小刚,
        //   应该是默认登陆人部门,并且可选」)。两张单的部门列不同:
        //     MATERIAL_OUT(生产领料单) = `领料部门`(物理列 部门编码,参照 DEPT)
        //     MATERIAL_RET(生产退料单) = `退料部门`(物理列 部门编码,参照 DEPT)
        //     OTHER_OUT(其他出库单)    = `部门` + 另有 `部门编码`(库里金蝶行存的是名称)
        //   取值:能按**同名**在金蝶部门档案(bs_dept)找到编码就写编码(转ERP 对得上),
        //   否则写**组织架构的部门名称**(现场/纸面至少看得见「仓管部」,不再空白);
        //   `部门id` 一并写组织架构的部门 id。
        String label = "MATERIAL_OUT".equals(panel) ? "领料部门"
                : "MATERIAL_RET".equals(panel) ? "退料部门"
                : "OTHER_OUT".equals(panel) ? "部门" : "";
        boolean needDept = !label.isEmpty() && def.byLabel(label) != null && blankSafe(head.get(label)).isEmpty();
        boolean needCode = "OTHER_OUT".equals(panel) && def.byLabel("部门编码") != null
                && blankSafe(head.get("部门编码")).isEmpty();
        // 仓库可代其他部门发料。显式领料部门只按该部门查金蝶编码，不能回填经手人的部门。
        if (needCode && !needDept) {
            String selected = bsDeptCodeOfName(blankSafe(head.get("部门")));
            if (!selected.isEmpty()) head.put("部门编码", selected);
            needCode = false;
        }
        // 人:2026-12-01 用户口径「这个名字要对齐,生产退料和其他退料来的不一样」——
        //   同一列里既有账号(jxg)又有姓名(蒋小刚)。统一写**姓名**;「经手人编码」写员工档案编码。
        boolean needPickPerson = def.byLabel("领用人") != null && blankSafe(head.get("领用人")).isEmpty();
        boolean needHandler = def.byLabel("经手人") != null && blankSafe(head.get("经手人")).isEmpty();
        boolean needEmpCode = def.byLabel("经手人编码") != null && blankSafe(head.get("经手人编码")).isEmpty();
        if (!needDept && !needCode && !needPickPerson && !needHandler && !needEmpCode) return;
        try {
            // 🔴 组织架构(系统功能→组织架构)是 `yj_dept`,账号绑 `yj_user.dept_id → yj_dept.id`;
            //   金蝶部门档案是 `bs_dept`(BM000xx),两张表 id 语义不同 —— 之前这里 JOIN 的是 bs_dept,
            //   于是这几张单的部门一栏从来没被自动填上过。
            java.util.List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(d.dept_name,N'') AS name, d.id AS id, ISNULL(u.real_name,N'') AS userName"
                            + " FROM dbo.yj_user u"
                            + " LEFT JOIN dbo.yj_dept d ON d.id = u.dept_id"
                            + " WHERE u.username = ? AND ISNULL(u.asp_cancel,'N') <> 'Y'", user);
            if (rows.isEmpty()) return;
            Map<String, Object> row = rows.get(0);
            // ① 人(姓名 / 员工编码)—— 不依赖账号有没有配部门
            String personName = blankSafe(row.get("userName"));
            if (!personName.isEmpty()) {
                if (needPickPerson) head.put("领用人", personName);
                if (needHandler) head.put("经手人", personName);
                if (needEmpCode) {
                    String emp = bsEmpCodeOfName(personName);
                    if (!emp.isEmpty()) head.put("经手人编码", emp);
                }
            }
            // ② 部门(组织架构名称 / 同名金蝶编码)
            String name = blankSafe(row.get("name"));
            if (name.isEmpty()) return;
            String deptCode = bsDeptCodeOfName(name);
            String value = deptCode.isEmpty() ? name : deptCode;
            if (needDept) head.put(label, value);
            if (needCode) head.put("部门编码", value);
            if (def.byLabel("部门id") != null && blankSafe(head.get("部门id")).isEmpty()) {
                Object id = row.get("id");
                if (id != null) head.put("部门id", String.valueOf(id));
            }
        } catch (RuntimeException e) {
            // 部门/人取不到不该挡住开单(都不是必填);留痕便于排查账号/档案问题
            log.debug("按账号补 {} / 人 失败:{}", label, e.getMessage());
        }
    }

    /** 员工姓名 → 员工编码(bs_emp;查不到回空串) */
    private String bsEmpCodeOfName(String empName) {
        String n = empName == null ? "" : empName.trim();
        if (n.isEmpty()) return "";
        try {
            java.util.List<String> codes = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(员工编码,N'') FROM dbo.bs_emp WHERE LTRIM(RTRIM(ISNULL(员工名称,N''))) = ?",
                    String.class, n);
            return codes.isEmpty() ? "" : codes.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    /** 组织架构部门名称 → 金蝶部门档案编码(bs_dept;只认同名,查不到回空串) */
    private String bsDeptCodeOfName(String deptName) {
        String n = deptName == null ? "" : deptName.trim();
        if (n.isEmpty()) return "";
        try {
            java.util.List<String> codes = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(部门编码,N'') FROM dbo.bs_dept"
                            + " WHERE LTRIM(RTRIM(ISNULL(部门名称,N''))) = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY CASE WHEN ISNULL(停用,0) = 1 THEN 1 ELSE 0 END, id", String.class, n);
            return codes.isEmpty() ? "" : codes.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    /**
     * 单据保存本体。{@code systemDraft=true} = **引擎内部代建的草稿单**
     * (2026-10-16 起唯一用途:产品信息表「分发责任人」后自动建规格书草稿)。
     *
     * <p>差别只有一处:跳过四文件面板的「未分发禁编 / 只放该文件责任人」门禁
     * ({@link #ensureDevFileEditable})。理由:那条门禁防的是"**人**替别人开单"——
     * 内部建单的操作人是分发人(二级审核人/管理员),而该文件的责任人另有其人,
     * 按人判必然被拒;而这张草稿正是分发动作的产物,不是谁绕过界面开单。
     * 其余校验(编号唯一/产品编号唯一/字段映射/状态行)一律照旧。
     */
    /** 批号按「日期+3位流水」自动补号的面板(用户 2026-10-18 口径:新加的真实数据按日期+流水) */
    private static final java.util.Set<String> BATCH_NO_PANELS =
            java.util.Set.of("PURCHASE_IN", "FINISH_IN");

    /**
     * 该面板里「批号」这个数据键叫什么 label —— **按物理列解析,不写死标签**。
     *
     * <p>踩坑记录(2026-10-18):正式库 PURCHASE_IN 的标签是「批号」,而测试库(旧快照)同面板是
     * 「批次号」(物理列都是 {@code 批号})⇒ 写死 "批号" 时测试库 byLabel 取不到,补号静默失效。
     * 故按「候选标签 → 物理列 = 批号」动态取,两账套/多面板都成立。
     */
    private static String batchLabelOf(PanelRegistry.PanelDef def) {
        for (String cand : new String[]{"批号", "批次号"}) {
            PanelRegistry.FieldDef f = def.byLabel(cand);
            if (f != null && "批号".equals(f.col())) return cand;
        }
        return null;
    }

    /**
     * 入库明细批号补号(2026-10-18 用户口径:新加的真实数据按日期+3位流水)。
     *
     * <p>只做三件事:①只在采购入库单/产成品入库单;②只补空值与金蝶默认占位 {@code PC0000};
     * ③基准日 = 表头「单据日期」(补录历史单也拿单据日,不是"今天")。
     * 已有真实批号(如报工/工单带下来的 20261014)一律跳过,绝不覆盖。
     */
    private void ensureBatchNoByDate(PanelRegistry.PanelDef def, Map<String, Object> head,
                                     List<Map<String, Object>> items) {
        if (!BATCH_NO_PANELS.contains(def.code()) || items == null || items.isEmpty()) return;
        String label = batchLabelOf(def);
        if (label == null) return;
        java.time.LocalDate day = docDayOf(head);
        for (Map<String, Object> it : items) {
            if (it == null) continue;
            String cur = it.get(label) == null ? "" : String.valueOf(it.get(label)).trim();
            if (!cur.isEmpty() && !"PC0000".equalsIgnoreCase(cur)) continue;
            it.put(label, lotSeqService.next(day));
        }
    }

    /**
     * 内部开发样品申请单的行级归属规则(2026-11-06)。
     *
     * <p>口径(用户原话):「谁填写的申请人就是谁,每个人只能改自己作为申请人的行数据,点击保存之后申请人就
     * 不能改了,只能由有更改权限的人来改,这个权限写进组织架构对应面板里面;每一行数据就像一张独立的单据一样,
     * 保存修改状态是不互通的。」</p>
     *
     * <p>为什么在落库前**改写 items** 而不是拒绝整单:一张单里有多人各自的行,一个人保存时如果用整单校验,
     * 别人的行会把整单打回;这里改成"只动自己的行,别人的行原样回写",既保住内容也保住行不被缺席软删。</p>
     */
    /**
     * 内部开发样品申请单「整单归档」（2026-11-17 用户口径，Excel #4）。
     *
     * <p>用户原话：「每月进行点击归档按钮对该单据进行归档，归档后所有人不得修改
     * （除管理员撤销归档）」。</p>
     *
     * <p>为什么放在按钮层而不是保存时自动流转：这张单是**月内共享**的 ——
     * 一个月一张总单，各人在下面加自己的行。若保存即归档，第一个保存的人就把全月锁死了。
     * 故归档必须是**显式动作**，由文档管理员在月末点。</p>
     *
     * @return { 编号, 状态, 归档:true }
     */
    private Map<String, Object> archiveSampleMonth(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_SAMPLE_INT".equals(def.code()))
            throw new IllegalArgumentException("该面板不支持归档操作：" + def.code());
        String no = docNoOf(formData, def);
        if (no == null || no.isBlank()) throw new IllegalArgumentException("缺少单据编号");
        ensureSampleMonthDoc(def, no);
        // 已归档再点 = 幂等返回，不报错（用户连点两次不该看到红字）
        String cur = sampleArchivedFlag(def, no);
        if (!"Y".equals(cur)) markArchived(def.code(), no, currentUserName());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", no);
        out.put("状态", "已归档");
        out.put("归档", true);
        return out;
    }

    /**
     * 撤销归档（管理员专属）。
     *
     * <p>用户口径：「归档后所有人不得修改（**除管理员撤销归档**）」。
     * 撤销后 archived='N'，状态回到「草稿」，全月的人又能各自补录自己的行。</p>
     */
    private Map<String, Object> unarchiveSampleMonth(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_SAMPLE_INT".equals(def.code()))
            throw new IllegalArgumentException("该面板不支持撤销归档：" + def.code());
        if (!isAdminUser(currentUserName()))
            throw new org.springframework.security.access.AccessDeniedException("撤销归档仅管理员可操作");
        String no = docNoOf(formData, def);
        if (no == null || no.isBlank()) throw new IllegalArgumentException("缺少单据编号");
        ensureSampleMonthDoc(def, no);
        // ⚠ 必须**连 shr/shsj 一起清**：markArchived 归档时会写 shr（文控口径：归档即视为审核），
        //   若只清 archived，状态会退到「已审核」—— 而"已审核"同样是锁定态（draftEditable=false），
        //   用户撤销归档后仍然加不了行，等于没撤销（2026-11-17 实测踩到）。
        //   本单的语义是「月内共享草稿 → 月末归档」，没有独立审核环节 ⇒ 撤销即回草稿。
        jdbc.update("UPDATE yj_doc_status SET archived = 'N', archived_at = NULL, "
                + "shr = NULL, shsj = NULL, update_at = GETDATE() "
                + "WHERE panel_code = ? AND doc_no = ?", def.code(), no);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", no);
        out.put("状态", "草稿");
        out.put("归档", false);
        return out;
    }

    /** 从 formData 取单号（兼容 head / 顶层 / 编号 三种拿法） */
    private String docNoOf(Map<String, Object> formData, PanelRegistry.PanelDef def) {
        if (formData == null) return null;
        Object v = formData.get(def.groupCol());
        if (v == null || String.valueOf(v).isBlank()) v = formData.get("单据编号");
        if (v == null || String.valueOf(v).isBlank()) v = formData.get("编号");
        return v == null ? null : String.valueOf(v).trim();
    }

    /** 单据状态标签（复用归档位即可：已归档 / 已审核 / 草稿）——仅用于「新增」复用时的回显 */
    private String sampleStatusLabelOf(PanelRegistry.PanelDef def, String no) {
        try {
            java.util.List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT ISNULL(archived,'N') AS a, shr FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                    def.code(), no);
            if (rows.isEmpty()) return "草稿";
            Map<String, Object> r = rows.get(0);
            if ("Y".equals(blankSafe(r.get("a")))) return "已归档";
            if (r.get("shr") != null && !blankSafe(r.get("shr")).isEmpty()) return "已审核";
            return "草稿";
        } catch (Exception e) {
            return "草稿";
        }
    }

    /** 该单是否已归档（yj_doc_status.archived） */
    private String sampleArchivedFlag(PanelRegistry.PanelDef def, String no) {
        java.util.List<String> rows = jdbc.queryForList(
                "SELECT ISNULL(archived,'N') FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                String.class, def.code(), no);
        return rows.isEmpty() ? "N" : rows.get(0);
    }

    /** 单号必须真实存在于头表，否则拒绝（防跨面板/伪造单号调用） */
    private void ensureSampleMonthDoc(PanelRegistry.PanelDef def, String no) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM " + def.headTable()
                + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, no);
        if (n == null || n == 0) throw new IllegalArgumentException("单据不存在：" + no);
    }

    /**
     * A1「每月一张单」：找当月那张内部样品单，找到就复用，不新建。
     *
     * <p>用户口径（2026-11-17 Excel #4）：「按每月1张申请单，每个人在下面进行新增」。</p>
     *
     * <p>判据用**单号里的年月**（`SPN-YYYY-MM-NNNN`）而不是「单据日期」：
     * 实测头表 单据日期 常为 null（SPN-2026-11-0004/0005 都是空），拿它筛会漏。
     * 单号由 formNoService 按 prefix+年月生成，所以它才是可靠的月份键。</p>
     *
     * <p>已归档的当月单也会被复用 —— 复用是为了让用户继续看到那张单，
     * 而不是给他建第二张；归档态下他改不了内容，只能请管理员撤销归档。
     * 这比"归档后又悄悄建一张"更符合"每月一张"的口径。</p>
     *
     * @return 当月单号；没有则 null
     */
    private String findSampleMonthDoc(PanelRegistry.PanelDef def) {
        String ym = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM"));
        String prefix = def.prefix() == null ? "" : def.prefix();
        java.util.List<String> rows = jdbc.queryForList(
                "SELECT TOP 1 " + def.groupCol() + " FROM " + def.headTable()
                        + " WHERE " + def.groupCol() + " LIKE ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id DESC",
                String.class, prefix + "-" + ym + "-%");
        return rows.isEmpty() ? null : rows.get(0);
    }

    private java.util.Set<String> applySampleIntRowRules(PanelRegistry.PanelDef def, List<Map<String, Object>> items,
                                                    String no, String actor) {
        java.util.Set<String> none = java.util.Set.of();
        if (!"RD_SAMPLE_INT".equals(def.code()) || items == null || items.isEmpty()) return none;
        boolean canOthers = canEditOtherRows(def.code(), actor);
        String me = realNameOf(actor);
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT * FROM " + def.lineTable() + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no)) {
            byId.put(String.valueOf(r.get("id")), r);
        }
        // 列名 → 字段标签(用库里原值覆盖 items 时按标签回填)
        Map<String, String> colToLabel = new LinkedHashMap<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) {
            if (f.col() != null) colToLabel.put(f.col(), f.label());
        }
        for (Map<String, Object> it : items) {
            Object idRaw = it.get("id");
            Map<String, Object> stored = idRaw == null || String.valueOf(idRaw).isBlank()
                    ? null : byId.get(String.valueOf(idRaw));
            if (stored == null) {
                if (!canOthers) it.put("申请人", me);
                continue;
            }
            Object ownerRaw = stored.get("申请人");
            String owner = ownerRaw == null ? "" : String.valueOf(ownerRaw).trim();
            if (owner.isEmpty()) {
                if (!canOthers) it.put("申请人", me);
                continue;
            }
            if (!canOthers && !owner.equals(me)) {
                for (Map.Entry<String, String> e : colToLabel.entrySet()) {
                    if (stored.containsKey(e.getKey())) it.put(e.getValue(), stored.get(e.getKey()));
                }
                continue;
            }
            if (!canOthers) it.put("申请人", owner);
        }
        // 缺席=删除的兜底:别人的行不在本次载荷里也必须保留(行级保存状态不互通)。
        // 做法是给 softDeleteMissing 一个"额外保留 id 集合",**不能**把别人的行补进 items ——
        // 那样会撞必填校验(实测:补进来的行缺 炭棒尺寸,整单被 400 打回)。
        java.util.Set<String> protect = new java.util.LinkedHashSet<>();
        java.util.Set<String> submitted = new java.util.HashSet<>();
        for (Map<String, Object> it : items) {
            Object id = it.get("id");
            if (id != null && !String.valueOf(id).isBlank()) submitted.add(String.valueOf(id));
        }
        for (Map.Entry<String, Map<String, Object>> e : byId.entrySet()) {
            if (submitted.contains(e.getKey())) continue;
            Object ownerRaw = e.getValue().get("申请人");
            String owner = ownerRaw == null ? "" : String.valueOf(ownerRaw).trim();
            if (!owner.isEmpty() && !owner.equals(me) && !canOthers) protect.add(e.getKey());
        }
        return protect;
    }

    /**
     * 更新样品单「进度描述」(2026-11-11 用户口径)。
     *
     * <p>原话:「那个只是像图片的一样加一个进度描述的字段列，由提交人实时去更新状态，
     * <b>这个字段不受归档约束</b>，但是也是<b>只能谁提交的谁来修改</b>」；
     * 追问「归档后连 edit_others 也不能改？」→ 答「<b>只锁申请人</b>」。</p>
     *
     * <p>为什么单开一条窄接口、不塞进 saveDoc:saveDoc 的闸门是 draftEditable（草稿/修改中才可写），
     * 而进度描述明确"不受归档约束" —— 归进常规保存会让它在归档后一起被锁死。
     * 这条路径只做三件事:① 认出这是哪张单/哪一行;② 校验当前登录人就是该行(该单)的申请人;
     * ③ 只 UPDATE 进度描述这一列。**不碰**归档态、不碰其它字段、不触发审批流。</p>
     *
     * <p>外部单(RD_SAMPLE_EXT):一张单 = 一个样品 ⇒ 归属看头表 asp_user1(创建人)，
     * 也接受纸面「申请」署名里的姓名(申请人可能是代录)。</p>
     * <p>内部单(RD_SAMPLE_INT):一单多行、行各归其主 ⇒ 归属看**该明细行的「申请人」**。</p>
     *
     * @return 更新后的进度描述
     */
    public String updateSampleProgress(String panelCode, String docNo, Object rowId, String text) {
        String actor = currentUserName();
        if (panelCode == null || docNo == null || docNo.isBlank())
            throw new IllegalArgumentException("缺少单据编号");
        String val = text == null ? "" : text.trim();
        if (val.length() > 500) val = val.substring(0, 500);
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) throw new IllegalArgumentException("未知面板：" + panelCode);
        String me = actor;
        String myName = realNameOf(actor);

        if ("RD_SAMPLE_INT".equals(panelCode)) {
            // 行级归属:必须是这一行的申请人本人
            if (rowId == null || String.valueOf(rowId).isBlank())
                throw new IllegalArgumentException("内部样品单需要指定行(id)");
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT id, 申请人 FROM " + def.lineTable()
                            + " WHERE id = ? AND " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    rowId, docNo);
            if (rows.isEmpty()) throw new IllegalArgumentException("明细行不存在或已删除：" + rowId);
            String owner = blankSafe(rows.get(0).get("申请人"));
            // 申请人格存的是「姓名/日期」这种署名串，取斜杠前的姓名比对
            String ownerName = owner.contains("/") ? owner.substring(0, owner.indexOf('/')).trim() : owner;
            if (!owner.isEmpty() && !ownerName.equals(myName) && !ownerName.equals(me))
                throw new org.springframework.security.access.AccessDeniedException(
                        "只能修改自己提交的样品进度（该行申请人是 " + ownerName + "）");
            jdbc.update("UPDATE " + def.lineTable() + " SET 进度描述 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                    + " WHERE id = ? AND " + def.groupCol() + " = ?", val, actor, rowId, docNo);
            return val;
        }

        if ("RD_SAMPLE_EXT".equals(panelCode)) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT asp_user1, 申请 FROM " + def.headTable()
                            + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
            if (rows.isEmpty()) throw new IllegalArgumentException("单据不存在：" + docNo);
            String ownerAcct = blankSafe(rows.get(0).get("asp_user1"));
            String sign = blankSafe(rows.get(0).get("申请"));
            String signName = sign.contains("/") ? sign.substring(0, sign.indexOf('/')).trim() : sign;
            boolean mine = ownerAcct.equals(me) || signName.equals(myName);
            if (!mine)
                throw new org.springframework.security.access.AccessDeniedException(
                        "只能修改自己提交的样品进度（该单申请人是 " + (signName.isEmpty() ? ownerAcct : signName) + "）");
            jdbc.update("UPDATE " + def.headTable() + " SET 进度描述 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                    + " WHERE " + def.groupCol() + " = ?", val, actor, docNo);
            return val;
        }

        throw new IllegalArgumentException("该面板没有进度描述：" + panelCode);
    }

    /** 当前账号在该面板是否持有「改他人行」(edit_others)词 —— 管理员恒有 */
    private boolean canEditOtherRows(String panelCode, String actor) {
        if (isAdminUser(actor)) return true;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_user u JOIN yj_role_panel rp ON rp.role_id = u.role_id"
                            + " WHERE u.username = ? AND rp.panel_code = ? AND rp.perms LIKE '%edit_others%'",
                    Integer.class, actor, panelCode);
            return n != null && n > 0;
        } catch (Exception e) {
            return false;
        }
    }

    /** 表头「单据日期」→ LocalDate(取不到或格式不符则用今天;日期列可能是 date 或 文本两种口径)。 */
    private static java.time.LocalDate docDayOf(Map<String, Object> head) {
        Object v = head == null ? null : head.get("单据日期");
        String s = v == null ? "" : String.valueOf(v).trim();
        if (s.length() >= 10) {
            try { return java.time.LocalDate.parse(s.substring(0, 10)); } catch (Exception ignored) { }
        }
        return java.time.LocalDate.now();
    }

    private Map<String, Object> saveDoc(PanelRegistry.PanelDef def, Map<String, Object> head,
                                        List<Map<String, Object>> items, String no, String user,
                                        boolean markSaved, boolean systemDraft) {
        if ("QC_SCY".equals(def.code())) abnormalOrders.validate(head);
        // 分发自动建草稿与手工保存共用，带入的客户名称也要写到封面字段。
        if ("RD_SPEC_DOC".equals(def.code())) SpecCover.fillCustomerProject(head);
        no = draftNumbers.adopt(def, head, items, no, user,
                key -> "草稿".equals(docStatusOf(def.code(), key).get("status")));
        if ("RD_APPROVAL".equals(def.code())) {
            // Lock an existing draft through assignment and save, including its first save with a customer.
            List<String> stored = no == null ? List.of() : jdbc.queryForList(
                    "SELECT ISNULL(文档编号,N'') FROM rd_approval WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?",
                    String.class, no);
            String assigned = stored.isEmpty() ? "" : stored.get(0).trim();
            if (assigned.isEmpty()) {
                String customer = blankSafe(head.get("客户编号"));
                if (customer.isEmpty()) customer = customerCodeFrom(blankSafe(head.get("客户名")));
                if ((customer == null || customer.isBlank()) && markSaved)
                    throw new IllegalArgumentException("请先选择有客户编码的客户");
                assigned = allocateApprovalNumber(customer);
            }
            head.put("文档编号", assigned);
        }
        // 产成品入库明细(2026-11-24 用户口径):「生产数量」= 接受报工的数量,「实收数量」= 生产数量 − 不合格数量。
        // 保存时后端统一重算,前端改哪一格都落到实收;生产数量为空的老行(金蝶同步/历史单)保持原样不动。
        if ("FINISH_IN".equals(def.code()) && items != null) {
            for (java.util.Map<String, Object> it : items) {
                if (it == null) continue;
                Object prod = it.get("生产数量");
                if (prod == null || String.valueOf(prod).trim().isEmpty()) continue;
                it.put("实收数量", Math.max(0d, roundQty(numOr(prod) - numOr(it.get("不合格数量")))));
            }
        }
        // 工序检验三单:检验人员默认当前电脑端登录人(2026-10-21;空值/历史 system 占位才填)
        defaultQcInspector(def, head, user);
        // 领料部门 / 退料部门默认 = **当前账号所属部门**(2026-11-24 用户口径「扫码填表关联领料部门,
        // 领料部门根据账号所属部门来填入」)。只在该格为空时补,**不覆盖**现场手填的值;
        // 账号没配部门就什么都不写(部门不是必填)。
        // 放在这里而不是只写在手机端控制器:手机扫码、电脑手工新增、工单「转领料单」三条路
        // 都会走到本方法,一处兜住才不会出现"手机端有部门、电脑端没有"的两套单。
        fillDeptByAccount(def, head, user);
        boolean split = def.hasHeadTable();
        // 内部开发样品申请单=「数据记录表」(2026-11-06 用户口径:「谁填写的申请人就是谁,每个人只能改自己
        // 作为申请人的行数据;点保存之后申请人就不能改了,只能由有更改权限的人来改;每一行数据就像一张独立的
        // 单据一样,保存修改状态是不互通的」) ⇒ 落库前逐行套归属规则:
        //   · 新行:申请人 = 当前用户;
        //   · 已存在且申请人是本人:内容可改,但申请人被锁回库里的值;
        //   · 已存在且申请人是别人:整行按库里的原值回写(不改、也不软删——行级状态不互通);
        //   · 有 edit_others 词(组织架构里勾了「改他人行」)/管理员:以上限制全部放开。
        java.util.Set<String> protectRowIds = applySampleIntRowRules(def, items, no, user);
        // ── A1「每月一张单」（2026-11-17 用户口径，Excel #4）─────────────────────
        //   用户原话：「按每月1张申请单，每个人在下面进行新增」。
        //   点「新增」时先看当月那张单在不在：
        //     · 在  → **直接把它交给前端打开**（不新建、不写任何数据）；
        //     · 不在 → 落下去走原来的建单分支（单号 SPN-YYYY-MM-NNNN）。
        //   为什么复用而不是"每月自动建一张"：空单会出现在列表里、也会被人当草稿删掉；
        //   按需复用既保证"一个月就一张"，又不会凭空多出一堆空单。
        //   ⚠ 只在**空表单的新建**（items 为空且非 markSaved）时复用；带数据进来的是保存，不能拦。
        if (no == null && items.isEmpty() && !markSaved && "RD_SAMPLE_INT".equals(def.code())) {
            String month = findSampleMonthDoc(def);
            if (month != null && !month.isBlank()) {
                return result(month, sampleStatusLabelOf(def, month));
            }
        }
        if (no == null) {
            // 两张研发文书的首次保存已经包含正文，哪怕没有明细也需走正常校验和审批。
            if (items.isEmpty() && !DocEditService.applies(def.code())) {
                // directAdd 语义:空表单 -> 建一张空白草稿单(头行式写头表,单表式写一行占位行)
                no = nextDocNoFor(def, user);
                String table = split ? def.headTable() : def.lineTable();
                Map<String, Object> cols = new LinkedHashMap<>();
                cols.put(def.groupCol(), no);
                if (def.dateCol() != null && tableCols(table).contains(def.dateCol())) cols.put(def.dateCol(), LocalDate.now());
                if (!split && def.codeCol() != null) cols.put(def.codeCol(), no);
                // 版本号自动带当日流水(2026-10-16 用户口径):成型工艺清单原先版本号是「V+当天日期」,
                // 同一天建第二张单版本号一模一样 ⇒ 必须加序列数,如 V2026-10-15-01。
                String vno1 = nextVersionNo(table);
                if (vno1 != null && !cols.containsKey("版本号")) cols.put("版本号", vno1);
                // 「版本」默认值(2026-10-29 口径「V+年月日」):仅规格书,仅新建且该格为空
                String vdef1 = newDocVersion(def.code());
                if (vdef1 != null && !cols.containsKey("版本") && tableCols(table).contains("版本")) {
                    cols.put("版本", vdef1);
                }
                // 空草稿也写入随表单提交的头字段(如 规格书种类):
                // 规格书按类型页签过滤列表,不带分类的新单会从当前页签列表消失,导致"新增后无法填写"
                for (Map.Entry<String, Object> e : labelsToCols(def.fieldsAt("header"), head).entrySet()) {
                    if (!e.getKey().equals(def.groupCol())) cols.put(e.getKey(), e.getValue());
                }
                // 空白草稿同口径:存在"创建时间"列即填入(新建时刻)
                if (tableCols(table).contains("创建时间")) cols.put("创建时间", LocalDateTime.now().format(TS_FMT));
                // 质量单据「责任人」预填(2026-10-04 用户口径「预填,让他自己修改」):
                // 建单即带出当前用户姓名当默认值 —— 只在此处(新单、且该列还没有值)写,
                // 之后一律由用户自己改,save 不再回写覆盖。见 PREPARER_EDITABLE_PANELS。
                String preCol = preparerEditableColOf(def.code());
                if (!preCol.isBlank() && !cols.containsKey(preCol) && tableCols(table).contains(preCol)) {
                    cols.put(preCol, realNameOf(user));
                }
                // 编辑人/表单管理人(2026-10-28 用户口径):空白草稿分支也要按当前登录人写入 ——
                // 该分支在下方直接 return,走不到保存末尾那段 UPDATE(实测漏写:AP-2026-10-01 草稿
                // 的「表单管理人」落库为 NULL)。这里与末尾那段同口径(值=realNameOf(user))。
                putEditorCols(def, table, cols, user);
                // 新建默认值(2026-10-29 用户口径「密级/文件使用范围默认保密、银嘉内部,可以换」):
                // 只补没有值的列 ⇒ 用户手改过的不会被抢回默认值。
                putHeadDefaults(def, table, cols);
                // 送样人默认(2026-11-17):检验委托单「联系人」= 送样人,新单直接带入当前登录人姓名
                putSenderDefault(def, table, cols, user);
                // 单表式单据的明细「行序」:空白草稿也占一行,写 1 而不是让列默认值 0 落地
                // (2026-11-04,组装物料清单 ASM_BOM;见 assignNewLineSeq 注释)。
                // 纯排序/展示口径:唯一索引只要求同单内不重复,先占 1 是为了让用户随后「新增数据」的
                // 第一行补到 2,视觉上仍是 1、2、3 连续;不改表结构(该列本就有 DEFAULT(0))。
                if (!split) {
                    PanelRegistry.FieldDef seqDef = def.byLabel("行序");
                    if (seqDef != null && tableCols(table).contains(seqDef.col()) && !cols.containsKey(seqDef.col())) {
                        cols.put(seqDef.col(), 1);
                    }
                }
                clearStaleDocStatus(def, no);
                insertRow(table, cols, user);
                // 纯落款「编制」格(2026-11-02 用户口径「填写人应该默认当前创建的账号名称」):
                // 建单那一刻按创建人姓名补上(仅空值)—— 同段之上 putEditorCols 的理由:本分支直接
                // return,走不到保存末尾那次调用。字段仍只读、save() 仍剥离入参,故不会变成可手改。
                prefillPreparerName(def, no, user);
                // 2026-12-01:QC_JJF/QC_SCP 的「责任人」回归业务值 —— 建单也按创建人姓名补空值
                prefillRespOwner(def, no, user);
                // 紧急放行申请单:建单即带出「责任人 / 责任部门」(仅空值;本分支直接 return,故在此补)
                prefillRespDept(def, no, user);
                // 产品变更申请单:建单即按**会签人所属部门**铺部门评审行(2026-12-02 用户口径第 5 条;
                //   会签人还没填 ⇒ 回退全部部门,见方法注释)
                if (CHANGE_PANEL.equals(def.code())) ensureChangeDeptRows(def, no, user, head);
                // 四个受控文件的编辑门禁在**空草稿分支也要过**(2026-09-21 全流程走查发现的门禁洞):
                // 该分支原来直接 return,于是"带产品编号 + 不带明细"的一次调用就能给**别人负责的已分发
                // 产品**建出一张空白草稿(实测品质部账号建成 MP-xxxx)。UI 的「新增」不带产品编号,
                // 正常建单不受影响;带产品编号建单=替别人开单,本就该拦。
                // ⚠ systemDraft=true(引擎内部代建,如分发责任人时自动建规格书草稿)跳过本条 —— 见 saveDoc 重载注释。
                if (!systemDraft && DevTaskService.isDevFilePanel(def.code())) ensureDevFileEditable(def, no, head, user);
                // directAdd 占位草稿:未保存过 -> saved='N'(前端 isFreshAddedDoc 依赖本标记界定"本次新增"窗口)
                markDocSaved(def.code(), no, markSaved);
                return result(no, "草稿");
            }
            no = nextDocNoFor(def, user);
            clearStaleDocStatus(def, no);
            // 版本号自动带当日流水(同空白草稿分支口径):见 nextVersionNo 注释
            String vno2 = nextVersionNo(split ? def.headTable() : def.lineTable());
            if (vno2 != null && def.byLabel("版本号") != null
                    && (head.get("版本号") == null || String.valueOf(head.get("版本号")).isBlank())) {
                head.put("版本号", vno2);
            }
            // 「版本」默认值:同空白草稿分支口径(V+年月日),仅新建且为空时写
            String vdef2 = newDocVersion(def.code());
            if (vdef2 != null && def.byLabel("版本") != null
                    && (head.get("版本") == null || String.valueOf(head.get("版本")).isBlank())) {
                head.put("版本", vdef2);
            }
            // 存在"创建时间"字段的单据新建时自动填入当前时间(金蝶同步单据字段,nvarchar 字符串口径;
            // save() 已剥离前端传入值,此处是唯一填入点;修改已有单不覆盖)
            if (def.byLabel("创建时间") != null && head.get("创建时间") == null) {
                head.put("创建时间", LocalDateTime.now().format(TS_FMT));
            }
            // 质量单据「责任人」预填:新单且用户没填时带出当前用户姓名(同空白草稿分支口径)
            String preCol2 = preparerEditableColOf(def.code());
            if (!preCol2.isBlank() && def.byLabel(preCol2) != null
                    && (head.get(preCol2) == null || String.valueOf(head.get(preCol2)).isBlank())) {
                head.put(preCol2, realNameOf(user));
            }
            // 2026-12-01:QC_JJF/QC_SCP 的「责任人」是业务值(不再是编制格) —— 同口径预填当前用户姓名
            if (RESP_OWNER_PREFILL.contains(def.code()) && def.byLabel("责任人") != null
                    && (head.get("责任人") == null || String.valueOf(head.get("责任人")).isBlank())) {
                head.put("责任人", realNameOf(user));
            }
            // 送样人默认(2026-11-17):同空白草稿分支 —— 检验委托单「联系人」带入当前登录人姓名
            putSenderDefaultInHead(def, head, user);
        }
        // 规格书两级分发封锁(2026-09-12):①防绕过——载荷编号命中的是已下发产品(而非已有单据)
        // 时要求总负责人/admin(手动以产品码建单的唯一向量);②分配单仅 责任人∪总负责人∪管理员 可保存。
        // 空白 directAdd 草稿在上方分支已 return,不经此处。
        if ("RD_SPEC_DOC".equals(def.code())) {
            ensureSpecCreateAllowed(def, no, user);
            ensureSpecAssignEditable(def, no, user);
        }
        // 四个下游文件的编辑门禁(2026-09-20):未分发禁编 / 分发后只放该文件责任人 ∪ 管理员。
        // 产品编号为空的历史单在门禁里豁免(否则既有单据被锁死);head 传进来是为了拦住
        // "本次保存才第一次填上产品编号"这一档(库里此时还是 NULL)。
        if (DevTaskService.isDevFilePanel(def.code())) ensureDevFileEditable(def, no, head, user);
        // 已审核/审批中/已中止单据不允许保存(照搬 light-mes:仅草稿可改);终止审批中/已终止同样锁定
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.lockDraft(no);
        Map<String, Object> st = docStatusOf(def.code(), no);
        String stStatus = String.valueOf(st.get("status"));
        if ("已审核".equals(stStatus)) throw new IllegalStateException("已审核单据不可保存，请先弃审");
        if ("审批中".equals(stStatus)) throw new IllegalStateException("审批中单据不可保存，请等待审批完成或驳回");
        if ("待二级审批".equals(stStatus)) throw new IllegalStateException("待二级审批单据不可保存，请等待二级审批完成或驳回");
        // 产品变更申请表(2026-11-19):会签全过 → 待批准(admin 终审前)也不可改内容。
        if ("待批准".equals(stStatus)) throw new IllegalStateException("待批准单据不可保存，请等待管理员批准或驳回");
        if ("已中止".equals(stStatus)) throw new IllegalStateException("已中止单据不可保存，请先恢复");
        if ("已终止".equals(stStatus)) throw new IllegalStateException("已终止单据不可保存");
        // 产品变更申请单(2026-09-21):已生效=终态(要改只能再开一张变更单);会签中锁编辑(免得签的和改的不是一版)
        // 产品变更申请表(2026-11-11 用户口径 B)：会签流程保留（审批前会签），
        //   「后续归档之后，会签人可以根据自己的所属部门在对应的部门的行框里面进行填写」。
        //   ⇒ 已生效/已归档**整体仍封存**，只对"本单会签人填本部门那一行"开一个窄口子：
        //     · 只放 RD_CHANGE；管理员不放（他要改走「修改申请」，别绕开契约）；
        //     · 账号必须有匹配的部门行（changeDeptsOf），否则照旧拒绝；
        //     · 进这个模式后**只写明细、不写表头**（见下面 upsertHeadRow 的 deptFillOnly 判断）；
        //     · 状态不变（不退回草稿、不改 pending）。
        // 2026-11-19 用户口径追加：会签人**在会签中**就要能填自己的部门评审意见，不再是"签完再补"。
        //   同一个窄口子的前半段：只放本单待签会签人、只写明细不写表头；签完即关闭。
        boolean deptFillOnly = false;
        boolean signoffFillOnly = false;
        if ("已生效".equals(stStatus) || "已归档".equals(stStatus)) {
            deptFillOnly = allowChangeDeptFill(def, no, user);
            if (!deptFillOnly) throw new IllegalStateException("已生效单据不可保存，如需再次变更请另开一张变更申请单");
        } else if ("会签中".equals(stStatus)) {
            signoffFillOnly = allowChangeSignoffFill(def, no, user);
            if (!signoffFillOnly)
                throw new IllegalStateException("会签中单据仅本单待签会签人可填写其所属部门那一行，其余内容均不可修改");
            deptFillOnly = true;
        }
        if (stStatus.startsWith("终止审批中")) throw new IllegalStateException("终止审批中单据不可保存，请等待审批完成或撤回");
        // 在途申请期间锁定(2026-09-12):删除/修改申请待审批时单据不可保存——此前只拦审批中,
        // 申请期间仍可改数据:改动落在修改快照之后 diff 失真,极端时序还会造出无人能解的死状态
        // (修改申请中保存写入 pending='Y' → 批修改后 pending 残留 → 状态显示审批中,
        //  提交审批/审批通过双双被拒,撤回/弃审也够不着)
        if ("删除申请中".equals(stStatus)) throw new IllegalStateException("删除申请审批期间不可保存，请等待审批完成或撤回申请");
        if ("修改申请中".equals(stStatus)) throw new IllegalStateException("修改申请审批期间不可保存，请等待审批完成或撤回申请");
        // 来料检验单数量守恒:每行 合格数量+不合格数量 ≤ 送检数量,超限拒绝保存
        if ("QC_INSP".equals(def.code())) validateInspQty(items);
        // 三张工序检验单(成型/切炭/组装成品)数量守恒:Σ明细(合格数量+不合格数量) ≤ 表头**检验数量**。
        // 2026-10-15 用户报障「工序报工完成就默认变成合格数量」的落点之一 —— 合格数量是
        // **派生值**(检验数量−Σ不合格),前端不录该列,故这里管两道:
        //   ① 明细里出现「合格数量」直填(物理列还在、接口可绕)不准超过检验数量;
        //   ② 明细 Σ不合格数量 超过表头检验数量 ⇒ 派生合格数会是负数,与追溯页/入库分流口径冲突,拒绝。
        // 这样保存下来的单,合格+不合格 恒 = 检验数量(或 ≤),数据一致性闭环。
        if ("QC_ASM_INSP".equals(def.code())) validateProcInspQty(def, head, items);
        // 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP,2026-12-03 用户口径):
        //   「不合格数量需要小于等于生产量需要实现校验。不合格品比例自动计算。」
        //   前端(DocSheet 纸面 + PanelxList 保存闸门)已拦一道,这里再按同一公式核/重算 ——
        //   绕过界面直调 /api/px/callButton 也不能把超限数量或手填比例写进库。
        if (QC_BH_PANELS.contains(def.code())) normalizeQcBhQtyRatio(head, markSaved);
        // ⚠ 原「样品编号表(RD_SAMPLE_NO)的样品编号唯一性校验」2026-09-30 随面板下架移除
        //   (用户口径「样品编号表删掉」,见 tools/migrate-drop-sample-no-panel-2026-09-30.sql);
        //   连带删掉私有方法 ensureSampleNoUnique —— 面板没了,该分支永不进入。
        // 必填校验(2026-09-20):仅「保存/提交」路径(markSaved=true)执行;
        // 「保存为草稿」「新增」放行 —— 用户口径:草稿不做必填限制,提交审批才做。
        // 补这层的理由:此前必填**只在前端校验**,直连 /px/callButton 就能把缺必填的单提交/归档
        // (实测:文档编号/测试主题为空仍可保存并归档)。前端仍保留校验(即时提示+定位字段),两层各司其职。
        // 会签中填部门意见是"只写明细"的窄口子：文献已经提交过会签，不能因为某个必填
        // 在历史草稿里漏填就把会签人挡在门外；真正的提交/审批仍走完整必填校验。
        if (markSaved && !signoffFillOnly) {
            ensureRequiredFilled(def, head, no);
            // 明细行必填(2026-09-20):表头之外还有明细级必填(如 SO_ORDER 的
            // 数量/单价全在明细),只查表头等于这些面板没校验。
            ensureDetailRequiredFilled(def, items);
            // 来料检验单「合格数量」必填(2026-11-17 用户口径「合格数量要设置为必填」):
            // 上面那条通用校验对**缺键**的行是跳过的(视为选单/局部提交),而库里为 NULL 的列
            // 在 getFormDescriptor 导出的明细行里**没有这个键** ⇒ 必填形同虚设(修前实测:「保存」200 通过)。
            // 本面板改成"缺键按空算";草稿仍按用户口径豁免(只在本分支内)。
            if ("QC_INSP".equals(def.code())) ensureInspOkQtyPresent(items);
        }

        Map<String, String> l2c = def.labelToCol();
        // 规格书修改态:落库前留「4.产品性能检验项目及检验标准」页旧值快照(表区=检验要求),
        // 保存后比对——变了就通知关联出货检验计划表核对(编号=产品编号,2026-09-11 用户口径)
        List<String> specTestOld = "RD_SPEC_DOC".equals(def.code()) && no != null
                && "Y".equals(modifyStateOf(def.code(), no)) ? specTestRowsSnapshot(no) : null;
        // 产品变更申请单:先按**本单会签人所属部门**保部门评审行在册,再按"部门↔账号"过一遍按格门禁
        // (2026-12-02 用户口径第 5 条「根据会签人带入各个部门行」;传 head 是因为表头在本段之后才 upsert,
        //  只读库会拿到上一版会签人 —— 见 ensureChangeDeptRows 注释)
        if (CHANGE_PANEL.equals(def.code())) {
            ensureChangeDeptRows(def, no, user, head);
            gateChangeDetail(def, items, no, user, signoffFillOnly);
        }
        // 批号按「日期+3位流水」补号(用户 2026-10-18 口径「后面新加的真实数据就按日期加三位流水来」):
        // 采购入库单 / 产成品入库单的明细批号为空或金蝶默认占位 PC0000 时,保存即取号写入;
        // 已有真实批号一律不动 —— 号池 yj_lot_seq 按日重置(见 LotSeqService),基准日取单据日期。
        ensureBatchNoByDate(def, head, items);
        // 明细「行序」自动补号(2026-11-04,组装物料清单 ASM_BOM 连加两行保存撞唯一索引):见方法注释
        assignNewLineSeq(def, items, no);
        // 采购订单明细「行号」自动补号(2026-11-28):手工新建的订单行没有 seq,会让下游整条链拿不到行号
        assignPoLineNo(def, items, no);
        // 误删护栏(2026-11-18 立,2026-12-05 推广到**全部**单据面板;判据与来历见常量注释):
        // 库里已有有效明细行、而本次载荷明细是空的 ⇒ 拒绝保存。
        // 事故原型:界面没加载出明细 / 用「删除」把最后一行删空后再保存,upsertLineRows 的
        //   「缺席行=已删除」语义会把剩下的行全部软删(asp_cancel='Y')⇒ 单据变成空壳。
        // 需要作废整张单据请用「删除单据」;要删个别行请逐行删(删到 0 行会被本护栏拦住)。
        ensureDetailNotEmptied(def, items, no);
        // 老版自动单只有生成备注。首次编辑前补来源，避免改备注后丢失报工关联。
        if ("FINISH_IN".equals(def.code())) FinishReportDraft.rememberLegacy(jdbc, no, user);
        var checkPickDraft = pickDraftGuard.beforeSave(def.code(), no, items);
        // 紧急放行申请单:保存时补「责任人 / 责任部门」(仅空值,覆盖"带数据一次保存建单"这条路)
        putRespDept(def, head, user);
        if (split) {
            // 会签中 / 已生效后的"部门填写"模式**只写明细**：表头字段（产品编号/变更事由/会签人…）
            // 一律不落库，否则会签人顺手就能把这张单的实质内容改掉。
            if (!deptFillOnly) upsertHeadRow(def, head, no, user);
            upsertLineRows(def, items, no, l2c, user, protectRowIds);
        } else {
            // 单表式:头字段并入每行
            // 2026-11-04(ASM_BOM 表头可维护,用户报障「表头无法填写」):headWins 分支**只并入真表头字段标签**。
            // 表头字段改成「参照 INV」后,前端选料会把 refMap 带回的异名/多余键(如 子件名称、子件规格、
            // 计量单位 —— 明细字段被同义词映射命中)顺手写进表头对象 cur;这些 stray 键若按原逻辑
            // 全量并进每行,会把每行真实的子件名称/规格/单位冲掉。
            // 对 ROUTE 是纯收紧(ROUTE 表头没有 stray 键),不改变 headWins 其它语义(空值仍不覆盖已有值)。
            Set<String> headLabels = new HashSet<>();
            for (PanelRegistry.FieldDef hf : def.fieldsAt("header")) headLabels.add(hf.label());
            for (Map<String, Object> item : items) {
                boolean headWins = SINGLE_HEAD_WINS_PANELS.contains(def.code());
                Map<String, Object> merged = new LinkedHashMap<>(headWins ? item : head);
                if (headWins) {
                    for (Map.Entry<String, Object> e : head.entrySet()) {
                        if (!headLabels.contains(e.getKey())) continue;
                        Object v = e.getValue();
                        if (v != null && !String.valueOf(v).isBlank()) merged.put(e.getKey(), v);
                    }
                } else { merged.putAll(item); }
                item.putAll(merged);
            }
            upsertLineRows(def, items, no, l2c, user, protectRowIds);
        }
        // 批次号自洽(2026-10-04 口径:生单即定号,不再有入库审核回填):
        // 链路四单(送料暂收/来料检验/暂收退回/采购入库)保存后立刻把**单头**批次号同步到全部明细行,
        // 并在缺号时按「**当天 yyyyMMdd**」取号(2026-10-19 用户口径:批次号改回纯日期,不再拼供应商编码) —— 用户口径:
        // 「单头可改(暂收单草稿态),下面的明细项目与单头一致,审批后一律不可改」。
        // 明细列在 yj_field 里是 editable=0(见 tools/migrate-batch-no-on-generate.sql),
        // 行上的号只由这一处维护;非批次面板/无该列时内部直接返回,不做任何写入。
        batchService.syncBatchNo(def, no, user);
        checkPickDraft.run();
        // 来料检验单「不合格率」= 派生列,落库后由服务端按库里数量重算(2026-12-09 用户口径):
        //   不信前端传值,也不要求用户手填 —— 与「不合格品处理单·不合格品比例」同一份格式化口径。
        if ("QC_INSP".equals(def.code())) refreshInspNgRate(no);
        // 分批送料**占用自洽**(2026-11-24 客户报障「生单 4000、这里只有 200」):
        // 占用 form_flow_link.linked_quantity 与批次台账 batch_qty 原先只在生单那一刻写一次,
        // 之后在草稿里改暂收单行的「数量」不回写 ⇒ 该订单行的「已送」虚高、「剩余」被吃光,
        // 而暂收/入库单只有改后的数量(生产实例:YJ-20261103-06 行6 占用 4000、单据 200)。
        // 这里按**落库后的行数量**重算这两处;只在送料暂收单上生效,不动检验→入库/退回那条链的占用。
        if ("QC_RECV".equals(def.code())) batchService.syncReceiptLinks(no, user);
        // 主保存路径落库成功才写 saved:markSaved=true「保存/提交/保存新增」,false「保存为草稿/新增」。
        // saved='Y' 只表示"这张单存过一次"(不表示已审核),前端 isFreshAddedDoc() 用 'N' 界定"本次新增"窗口。
        markDocSaved(def.code(), no, markSaved);
        // 文件类面板:保存 = 落库 + 按面板语义流转(「保存为草稿/新增」不流转,markSaved=false,
        // 2026-09-12 修复:此前草稿路径同样被自动归档/送审,文书面板实际没有"存一半不送审"的能力);
        // 修改态保存不归档走再审批
        // 🔴 2026-10-28 用户口径:「把所有研发的管理员的保存就归档去掉，一样走审批流程，
        //   但是管理员可以自己提交自己审批」—— 管理员的"保存即归档"捷径**整段移除**:
        //   管理员保存与普通用户同一条路(送审 pending='Y'),再点「审批通过」才归档;
        //   approveApproval 里编制审批分离对管理员早已豁免,故"自己提交自己审批"不需要新增豁免。
        //   唯一的例外是 SELF_MAINTAINED_PANELS(WLBOM,基础数据、根本没有审批)。
        if (markSaved && DOC_ARCHIVE_PANELS.contains(def.code()) && !"Y".equals(modifyStateOf(def.code(), no))) {
            // 自助维护型面板(WLBOM):**没有审批**,谁保存都直接归档 ——
            //   不能落到下面"保存=送审"的分支(那样会永远停在审批中)。
            if (SELF_MAINTAINED_PANELS.contains(def.code())) {
                finalizeOpenModify(def, no, user);
                markArchived(def.code(), no, user);
                // 留痕:审批历史里能看到"谁在什么时候保存归档",便于追溯谁改过基础数据
                recordApproval(def.code(), no, "SUBMIT", "PENDING", "保存即归档（自助维护型面板，无审批）");
                recordApproval(def.code(), no, "APPROVE", "APPROVED", "保存即归档（自助维护型面板，无审批）");
            } else {
                // 管理员与普通用户同口径:保存 → 自动提交审批(pending='Y'),走完整审批流
                // (两级面板 RD_PROD_INFO 还须先选二级审核人,由审批弹窗处理)。
                jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                                + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                                + "WHEN MATCHED THEN UPDATE SET pending = 'Y', pending_by = ?, pending_at = GETDATE(), approve_node = 1, l2_approver = NULL, update_at = GETDATE() "
                                + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, pending, pending_by, pending_at, approve_node, update_at) "
                                + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), 1, GETDATE());",
                        def.code(), no, user, user);
                recordApproval(def.code(), no, "SUBMIT", "PENDING", "");
                // 申请立项人 = 把这张单推进流程的人(2026-10-09 用户口径「一开始提交审批的人」)。
                // 2026-10-28 起管理员也走这条分支 ⇒ 原管理员归档分支里的那次写入随之撤销(只此一处)。
                if ("RD_APPROVAL".equals(def.code())) {
                    jdbc.update("UPDATE rd_approval SET 申请立项人 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                            realNameOf(user), no);
                }
            }
        }
        // 文件类面板保存:实时刷新未收尾修改记录的 diff(修改中/弃审后再编辑,修改记录随时可见已改内容)
        if (DOC_ARCHIVE_PANELS.contains(def.code())) refreshModifyDiff(def, no);
        // 规格书修改态保存且检验项目及标准页发生变化 → 通知关联出货检验计划表(仅变更提醒,不做内容比对)
        if (specTestOld != null) notifyInspPlansOnSpecTestChange(no, specTestOld, user);
        // 送料暂收单(面板编码 QC_RECV,2026-09-20 由 SL_RECV 改):保存(含修改)后同步修改
        // 由它生成的来料检验单(共享字段镜像,见 syncInspFromSlRecv)
        if ("QC_RECV".equals(def.code())) syncInspFromSlRecv(no, user);
        // 工序报工单:保存后即补「工单行号」(2026-10-15 用户口径「报工单必带工单行号」)——
        //   权威行键 gd_id 只在审核时写,草稿期列表上看不出是哪一行;此处按 gd_id/批次号解析后落库。
        woReport.stampRowNo(def.code(), no);
        // 报工单「单据日期」:没人填时补当天(2026-11-01 用户报障「我报工了这一条为什么没有显示
        //   当前日期的实际报工数量」—— 排产看板日期列按 sc_date 给已审报工分桶,空着就整条消失)。
        woReport.stampDocDate(def.code(), no);
        // 报工产品信息(2026-12-03):产品编码/名称/规格/单位与排产线在**保存时**就按工单号+工单行号补进
        //   scjl —— 原来只由审核钩子 writeComplete 写,电脑端建的单在审批中列表上产品编码是空的。
        woReport.stampProductInfo(def.code(), no);

        // 文档编号唯一性(实施计划单号等):不允许与其他单据重复
        // 文档编号唯一性(实施计划单号等):不允许与其他单据重复。
        // 「保存为草稿」不校验(2026-09-20 用户口径):草稿=允许存一半,唯一性属于提交口径;
        // 两条草稿可以先占用同一个文档编号,谁先提交谁占住,后提交的那张在提交时被拒。
        if (markSaved && DOC_NO_PANELS.contains(def.code())) ensureDocNoUnique(def, head, no);
        // 产品编号唯一(2026-10-16 用户口径「一个立项申请的流程可以开发好几个产品,但是产品编号不能相同」):
        // 四个受控文件只按 [产品编号] 关联产品信息表,重号会让"这个产品有哪些文件"分不清 ⇒ 全局唯一。
        // 草稿也占用非空产品编号。整个判重与保存处于同一个编号锁事务内。
        if ("RD_PROD_INFO".equals(def.code())) ensureProductCodeUnique(def, head, no);
        // 规格书:「一个产品信息表只能对应一张规格书」(用户 2026-10-21 口径「不能多次引用」)。
        // 🔴 2026-10-29 全流程验收抓到的缺口:这条规则此前**只做在前端引用弹窗**里
        //   (已引用的行标 __used、点它只提示),后端保存完全没校验 ⇒ 直连 /px/callButton
        //   或换台机器,同一个产品编号能存出**第二张规格书**,两套数据并存且各自走审批归档
        //   (实测 SD-2026-10-0017 / SD-2026-10-0018 两张都绑 YJ-CB-2026-001,后一张返回 200)。
        //   照 ensureProductCodeUnique 的既有做法补齐:保存(提交口径)才校验、已作废不算占用。
        if (markSaved && "RD_SPEC_DOC".equals(def.code())) ensureSpecOnePerProduct(def, head, no);
        // 产品信息表「编辑人」= 本次**保存人**的真实姓名。
        //   2026-10-21 口径:「产品信息表的编辑人是提交审批的人的账号的真实名字」;
        //   2026-10-28 口径扩展:「编辑自动填入当前的对应账号姓名」—— 存草稿同样算一次编辑,
        //   不再只限提交口径(原先 markSaved 才写,保存为草稿后纸面仍是空的)。
        // ⚠ 这一格是"谁最后编辑了这张单"的事实,不该由填单人自己写(写了也不可信)⇒
        //   前端 yj_field.editable=0(只读展示)+ 这里每次保存按登录人回写真名,两处同源。
        //   保存在落库之后执行,所以同一次提交/存稿即可生效。
        if ("RD_PROD_INFO".equals(def.code())) {
            jdbc.update("UPDATE rd_prod_info_head SET 编辑人 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    realNameOf(user), no);
            productBomApprovals.expireIfChanged(def, no, user);
        }
        // 产品信息表保存(提交审批口径) ⇒ 同步刷新它那张**物料清单**,并把它置为**草稿**。
        // 2026-10-30 用户口径:「产品信息表处于审批的时候,物料清单是草稿状态;审批通过归档的时候
        //   物料清单也同时归档」—— 归档那半在 markArchived(唯一归档入口)里做,这里做"进审批那半",
        //   这样在审批期间打开物料清单看到的是草稿 + 当前 BOM,而不是"什么都没有/上次归档的旧状态"。
        // 只在 markSaved(真提交/保存)时同步:纯存草稿不动物料清单,免得填一半的 BOM 就被写进去。
        if (markSaved && "RD_PROD_INFO".equals(def.code())) syncProdBomToMaterialList(no, user, false);
        // 组装工艺清单「表单管理人」= 当前编辑人的账号姓名(2026-10-28 用户口径:
        //   「组装工艺的表单管理人修改为编辑人的账号姓名,选择产品编号之后就自动带入,
        //    或者进行其他编辑也自动带入」)。
        // 与上面编辑人同一套口径:前端只保证纸面显示与保存报文带上,落库一律以本次保存人为准 ——
        // 否则用户把这一格改回别人名字就能伪造"谁管的这张表"。
        if ("RD_ASM_PROC".equals(def.code())) {
            // 2026-11-17：值改为**固定柴善银**（用户口径「是固定的」），不再按本次保存人回写。
            //   保留这段 UPDATE 的作用是"防止前端旧缓存把它改回别人"—— 每次保存都钉一次固定值。
            jdbc.update("UPDATE rd_asm_proc_head SET 表单管理人 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    ASM_PROC_FORM_MANAGER, no);
        }
        // 纯落款「编制」格的创建人预填(2026-11-02):见 prefillPreparerName 注释。
        // 落库后执行 ⇒ 同一次保存即可在纸面上看到;只在为空时写,不覆盖已有/用户已确认的值。
        prefillPreparerName(def, no, user);
        // 2026-12-01:QC_JJF/QC_SCP 的「责任人」业务值同口径补空值(见 prefillRespOwner)。
        prefillRespOwner(def, no, user);
        // 不合格品处理单(制程/成品)保存后:按本单不合格数量**下调**同工单行的产成品入库草稿
        // (2026-11-24 用户口径:「不合格处理数量能影响到后面的产成品入库的实际数量」)
        refreshFinishInAfterNg(def, no, user);
        return result(no, String.valueOf(docStatusOf(def.code(), no).get("status")));
    }

    /**
     * 「编辑人 / 表单管理人」自动带入的列值(2026-10-28 用户口径)。
     *
     * <p>口径:产品信息表的「编辑人」、组装工艺清单的「表单管理人」都 = 当前**编辑人**账号的真实姓名。
     * 前端只在纸面/保存报文里带显示值(yj_field 已改 editable=0),**落库一律以此处为准** ——
     * 否则用户把这一格改回别人名字就能伪造"谁管的这张表"。
     *
     * <p>两个写入点各管一条路径,缺一不可(2026-10-28 实测踩到:只加了末尾那段 UPDATE,
     * 空白草稿分支提前 return,新建的 AP 单「表单管理人」落库为 NULL):
     * · 本方法 → 空白草稿分支(directAdd 建单即 return,不经过保存末尾);
     * · saveDoc 末尾的 UPDATE → 正常保存/修改(落库后按当前人回写,同一次提交即生效)。
     */
    private void putEditorCols(PanelRegistry.PanelDef def, String table, Map<String, Object> cols, String user) {
        String name = realNameOf(user);
        if ("RD_PROD_INFO".equals(def.code()) && tableCols(table).contains("编辑人")) cols.put("编辑人", name);
        // 组装工艺：表单管理人**固定柴善银**（2026-11-17 用户口径），不再跟当前编辑人
        if ("RD_ASM_PROC".equals(def.code()) && tableCols(table).contains("表单管理人")) {
            cols.put("表单管理人", ASM_PROC_FORM_MANAGER);
        }
    }

    /**
     * 面板声明的**新建默认值**(yj_panel.config 的 {@code headDefaults},2026-10-29)。
     *
     * <p>用户口径:「密级以及文件使用范围默认选择保密、内部,这些是可以换的,
     *   只是新增的单据就是默认选择这些」。
     *
     * <p>只补**当前没有值**的列 —— 载荷里已经给了值(用户手改/参照带回)就不覆盖,
     * 否则「默认值」会变成「每次保存都抢回默认值」。
     *
     * @param cols 即将写库的列(键 = 物理列名)
     */
    private void putHeadDefaults(PanelRegistry.PanelDef def, String table, Map<String, Object> cols) {
        Map<String, String> defaults = def.headDefaults();
        if (defaults.isEmpty() || cols == null) return;
        java.util.Set<String> existing = tableCols(table);
        for (Map.Entry<String, String> e : defaults.entrySet()) {
            String label = e.getKey();      // 声明用的是**字段标签**(数据键),与 yj_field.label 同名
            String val = e.getValue();
            if (label == null || label.isBlank() || val == null) continue;
            // 产品信息表两级审批人(2026-11-20):即使 yj_panel.config.headDefaults 里还有历史键
            //   (migrate-prodinfo-approver-no-default-20261120.sql 清掉之前/旧部署回滚),
            //   新建也**不许**把姓名写进这两列 —— 名字只能由审批动作写入。
            if ("RD_PROD_INFO".equals(def.code())
                    && ("审核人（一级审批人）".equals(label) || "审核人（二级审批人）".equals(label))) continue;
            // 落库要换成物理列名(label 与 col_name 会分叉,如「使用日期」)
            PanelRegistry.FieldDef f = def.byLabel(label);
            String col = f != null ? f.col() : label;
            if (!existing.contains(col)) continue;          // 该表没有这一列 ⇒ 跳过
            Object cur = cols.get(col);
            if (cur != null && !String.valueOf(cur).trim().isEmpty()) continue;  // 已有值不覆盖
            cols.put(col, val);
        }
    }

    /**
     * 送样人默认值 = 当前登录人的**真实姓名**(2026-11-17 用户口径:
     * 「送样人进行选择填入嘛,直接带入有账号的人的姓名」)。
     *
     * <p>检验委托单的「联系人」格就是**送样人** —— 纸面标黄「拉选填」,下拉里是所有有账号的人
     * (字典取自 yj_user.real_name,见 migrate-insp-commission-sender-20261117.sql),新建单据时
     * 默认就把当前登录人姓名填进去,不用手打。
     *
     * <p>口径与「责任人」预填一致:**只在新建时补空值**;已有值(用户改过/历史单)一律不覆盖;
     * 后台线程(user=system)没有登录人,留空。
     */
    private static final java.util.Map<String, String> SENDER_DEFAULT_COL =
            java.util.Map.of("INSP_COMMISSION", "联系人");

    /** 新建草稿分支用:目标是**物理列名**键的 cols */
    private void putSenderDefault(PanelRegistry.PanelDef def, String table, Map<String, Object> cols, String user) {
        if (def == null || cols == null || !sendersPanel(def.code())) return;
        String col = SENDER_DEFAULT_COL.get(def.code());
        if (table != null && !tableCols(table).contains(col)) return;
        Object cur = cols.get(col);
        if (cur != null && !String.valueOf(cur).trim().isEmpty()) return;
        String name = senderNameOf(user);
        if (!name.isEmpty()) cols.put(col, name);
    }

    /** 正常保存(新单带明细)分支用:目标是**字段 label(数据键)** 键的 head */
    private void putSenderDefaultInHead(PanelRegistry.PanelDef def, Map<String, Object> head, String user) {
        if (def == null || head == null || !sendersPanel(def.code())) return;
        String col = SENDER_DEFAULT_COL.get(def.code());
        PanelRegistry.FieldDef f = def.byCol(col);
        if (f == null) return;
        Object cur = head.get(f.label());
        if (cur != null && !String.valueOf(cur).trim().isEmpty()) return;
        String name = senderNameOf(user);
        if (!name.isEmpty()) head.put(f.label(), name);
    }

    private static boolean sendersPanel(String code) {
        return code != null && SENDER_DEFAULT_COL.containsKey(code);
    }

    /** 当前登录人的姓名(后台线程/空用户 → 空串,表示"不填") */
    private String senderNameOf(String user) {
        if (user == null || user.isBlank() || "system".equals(user)) return "";
        String name = realNameOf(user);
        return name == null ? "" : name.trim();
    }

    /**
     * 产品编号不允许重复(同面板其它未作废单据占用即拒绝;空值跳过)。
     *
     * <p>为什么必须唯一:产品信息表是"这个产品"的档案,而下游四个受控文件(规格书/成型工艺清单/
     * 组装工艺清单/出货检验计划表)一律**只按 [产品编号]** 关联它(参照带回、产品开发进度概览也是按它匹配)。
     * 一旦两张产品信息表同号,下游就分不清属于哪一张 —— 用户口径「产品编号不能相同」。
     * 一个立项可以开多个产品,靠的正是每张产品信息表各占一个**不同的**产品编号。
     */
    private void ensureProductCodeUnique(PanelRegistry.PanelDef def, Map<String, Object> head, String no) {
        Object raw = head == null ? null : head.get("产品编号");
        if (raw == null && head != null) {
            PanelRegistry.FieldDef f = def.byCol("产品编号");
            if (f != null) raw = head.get(f.label());
        }
        if (raw == null) {
            // 载荷没带(局部提交):退回库里的现值,别把已有重号放过
            try {
                List<String> cur = jdbc.queryForList(
                        "SELECT [产品编号] FROM rd_prod_info_head WHERE [单据编号] = ?", String.class, no);
                if (!cur.isEmpty()) raw = cur.get(0);
            } catch (Exception ignore) { /* 取不到就跳过 */ }
        }
        ensureProductCodeUnique(String.valueOf(raw == null ? "" : raw).trim(), no);
    }

    /** 产品编号唯一性本体(按值判定):空值跳过。 */
    private void ensureProductCodeUnique(String code, String no) {
        if (code == null || code.isEmpty()) return;
        List<Map<String, Object>> dup = jdbc.queryForList(
                "SELECT TOP 1 [单据编号] AS no FROM rd_prod_info_head"
                        + " WHERE [产品编号] = ? AND [单据编号] <> ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_PROD_INFO'"
                        + " AND s.doc_no = rd_prod_info_head.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')",
                code, no == null ? "" : no);
        if (!dup.isEmpty()) {
            throw new IllegalStateException("产品编号「" + code + "」已被产品信息表 " + str(dup.get(0).get("no"))
                    + " 占用：一个产品编号只能对应一张产品信息表，请换号（同号老单已作废才可复用）");
        }
    }

    /**
     * 规格书「一个产品信息表只能对应一张规格书」的唯一性校验(2026-10-29 补)。
     *
     * <p>用户口径(2026-10-21)：「一个产品信息表对应一个产品规格书,不能多次引用」。
     * 此前只在前端引用弹窗里拦(已引用的行标 __used),后端保存完全不校验 ⇒
     * 直连接口就能把同一产品编号存成第二张规格书,两套数据并存且各自走审批归档。
     *
     * <p>判据与 {@link #ensureProductCodeUnique(String, String)} 同源(便于两处口径一致):
     * <ul>
     *   <li>按 [产品编号] 查 rd_spec_doc_head;</li>
     *   <li>排除自己那张({@code 单据编号 <> no})—— 改自己时不能判成冲突;</li>
     *   <li>排除已作废的两侧(业务表 asp_cancel='Y' + 状态表 canceled='Y')——
     *       否则作废后永远无法重录同一产品;</li>
     *   <li>空产品编号跳过(草稿阶段允许还没引用)。</li>
     * </ul>
     */
    private void ensureSpecOnePerProduct(PanelRegistry.PanelDef def, Map<String, Object> head, String no) {
        Object raw = head == null ? null : head.get("产品编号");
        if (raw == null && head != null) {
            PanelRegistry.FieldDef f = def.byCol("产品编号");
            if (f != null) raw = head.get(f.label());
        }
        if (raw == null) {
            // 载荷没带(局部提交):退回库里的现值
            try {
                List<String> cur = jdbc.queryForList(
                        "SELECT [产品编号] FROM rd_spec_doc_head WHERE [单据编号] = ?", String.class, no);
                if (!cur.isEmpty()) raw = cur.get(0);
            } catch (Exception ignore) { /* 取不到就跳过 */ }
        }
        String code = String.valueOf(raw == null ? "" : raw).trim();
        if (code.isEmpty()) return;
        List<Map<String, Object>> dup = jdbc.queryForList(
                "SELECT TOP 1 [单据编号] AS no FROM rd_spec_doc_head"
                        + " WHERE [产品编号] = ? AND [单据编号] <> ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_SPEC_DOC'"
                        + " AND s.doc_no = rd_spec_doc_head.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')",
                code, no == null ? "" : no);
        if (!dup.isEmpty()) {
            throw new IllegalStateException("产品编号「" + code + "」已存在规格书 " + str(dup.get(0).get("no"))
                    + "：一个产品信息表只能对应一张产品规格书，不能再引用（原规格书作废后才可重录）");
        }
    }

    /** 文档编号不允许重复:同面板其它单据占用即拒绝(空值跳过)。
     *  已作废单据不算占用(2026-09-11 口径):作废单仍留在业务表里(头行式单据作废只写
     *  yj_doc_status.canceled='Y',不软删业务行),不排除的话"作废掉再新建同号"永远撞唯一性。
     *  两侧都排:业务表软删标记 asp_cancel='Y'(表若无该列则跳过,故先查 sys.columns)+
     *  状态表 yj_doc_status.canceled='Y'。 */
    /**
     * 必填校验(2026-09-20):仅「保存/提交」路径调用;「保存为草稿」「新增」不调用。
     *
     * 用户口径:保存为草稿不做必填限制(允许存一半);保存/提交审批才做。
     * 为什么要在后端也做:此前必填**只在前端**(PanelxList.validateInlineDraft),
     * 直连 /px/controller callButton 就能把缺必填的单保存并归档(实测:文档编号/测试主题为空仍归档成功)。
     * 前端校验仍保留(即时提示 + 自动翻页定位字段),两层各司其职;此处是"绕过界面也拦得住"的兜底。
     *
     * 口径与前端保持一致:
     *   · 只看 place=header 的必填字段;
     *   · 跳过系统自动填写的字段(单据编号=autoCode、单据日期=当天默认、创建时间/编辑人/编辑日期);
     *   · 表单里**没带**该字段(前端局部提交)时回退查-库存值,避免误报"未填";
     *   · 字段有值但为空串也算未填。
     */
    private void ensureRequiredFilled(PanelRegistry.PanelDef def, Map<String, Object> head, String no) {
        List<PanelRegistry.FieldDef> required = def.fieldsAt("header").stream()
                .filter(ButtonService::requiredEnforced)
                .toList();
        if (required.isEmpty()) return;
        // ⚠ labelsToCols 会把**空串归一化成 null 并跳过**,所以这里取不到"提交了空值"这件事;
        //   取不到时回退查库中已存值(见下),两者都空才算未填。
        Map<String, Object> submitted = labelsToCols(def.fieldsAt("header"), head);
        List<String> missing = new ArrayList<>();
        for (PanelRegistry.FieldDef f : required) {
            Object v = submitted.get(f.col());
            boolean blank = (v == null || String.valueOf(v).isBlank());
            if (blank && no != null && def.hasHeadTable()) {
                // 表单没带该字段(空串被丢弃,或本就未提交)⇒ 用库中已存值判定,避免把"没改"误判成"没填"
                blank = isStoredBlank(def.headTable(), f.col(), def.groupCol(), no);
            }
            if (blank) missing.add(f.displayName());
        }
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException(String.join("、", missing) + "不能为空");
        }
    }

    /**
     * 不参与用户必填校验的字段(与前端 validateInlineDraft 的跳过口径逐条对齐):
     *   · 系统自动填写:单据日期=当天默认、单据编号=后端发号、创建时间/编辑人/编辑日期;
     *   · 规格书种类:页签分类,新单与旧草稿都可能是空的(PanelxList.vue:4055 显式跳过);
     *   · 编号:save() 把载荷里的「编号」当**单据标识**取走(body.remove("编号")),
     *     同名列的字段永远无法随保存落库(实测 rd_spec_doc_head.编号 3 张单全为 NULL)
     *     ⇒ 拿它做必填 = 永远填不进去的死结。
     *     (2026-09-30:规格书那个字段已改名「产品编号」,不再撞名;此条作为通用防线保留 ——
     *      任一将来又把业务字段命名成「编号」的面板仍会被它兜住。)
     * 命中 col_name 或 label 任一即跳过。
     */
    private static final java.util.Set<String> REQUIRED_SYS_FIELDS =
            java.util.Set.of("单据编号", "单据日期", "创建时间", "更新时间", "编辑人", "编辑日期", "规格书种类", "编号",
                    // 2026-11-23 用户口径：「申请立项人不需要自己填，谁填写的就是谁」
                    //   ⇒ 该格由系统写入（新增时带当前登录人、提交审批时按**提交人**回写，
                    //     见 doSubmitApproval / submitApproval 两处 UPDATE），不是用户必填项。
                    //   留在 required 会卡住提交（实测报「申请立项人不能为空」），故归入系统字段跳过。
                    "申请立项人");

    /**
     * 该字段是否**真的要拦必填** —— 所有必填闸门(保存两道 + 状态推进那道)共用的唯一口径。
     *
     * <p><b>隐藏字段一律不校验(2026-11-18 用户口径:「隐藏字段得修改为不校验的形式才可以」)</b>:
     * 前端只渲染 `dataSchema.fields.filter(f => !f.hidden)`(PanelxForm.vue / PanelxList.vue),
     * 隐藏列在界面上**根本没有输入口**;后端若还按 `required=1` 强校验,用户永远补不上 ⇒
     * 单据卡死在提交审批/审核/审批通过,只能改库。
     * 实测踩坑:RD_PROD_INFO.产品类型(hidden=1,required=1,纸面 2026-10-29 改版已不画此格)⇒
     * 「审批通过」必报「『产品类型』不能为空」;同类 SALE_OUT.售价(detail,visible=0,hidden=1)。
     * 改版时把字段从纸面撤下,只置 hidden 即可,不需再记着去改 required。</p>
     *
     * <p>与前端 {@code validateInlineDraft} 逐条对齐:系统自动字段见 {@link #REQUIRED_SYS_FIELDS},
     * 隐藏字段见本条。命中任一即不拦。</p>
     */
    private static boolean requiredEnforced(PanelRegistry.FieldDef f) {
        return f != null && f.required() && !f.hidden()
                && !REQUIRED_SYS_FIELDS.contains(f.col())
                && !REQUIRED_SYS_FIELDS.contains(f.label());
    }

    /**
     * 明细行必填校验(2026-09-20 补):与前端 validateInlineDraft 的**逐行**口径一致
     * (PanelxList.vue「明细第 N 行X不能为空」),只取第一条违规,便于前端定位。
     *
     * 只校验**载荷里明确带了该键**的字段:
     *   · 前端 newDetailRow() 会把每个字段都物化成 ''(空串),所以"用户清空了必填项"
     *     必然是"键在、值为空"——这一档拦得住;
     *   · 键缺失则视为"局部提交/选单生成"(SelectVoucherDialog/NewVoucherDialog 按来源单据
     *     逐字段映射,目标面板多出的必填列本来就不在载荷里),不误报;
     *   · items 为空(未带明细页签)时整体跳过——与表头"取不到就回退查库、不误报"同口径。
     * 刻意**不做**页签级"至少添加一行"(前端 tab.isRequired 那条):后端拿不到"明细页签是空的"
     * 与"这次根本没提交明细"的区别(singleDoc/局部提交路径都只发页签子集),由前端把关。
     * 内部调用方(送料暂收单同步来料检验单、PushGenerateHandler)走的都是
     * markSaved=false,不经此处(原列的 WoPickingHandler 已随 BOM 下架移除,2026-10-04)。
     */
    private void ensureDetailRequiredFilled(PanelRegistry.PanelDef def, List<Map<String, Object>> items) {
        if (items == null || items.isEmpty()) return;
        // 隐藏列不校验(口径见 {@link #requiredEnforced}):界面没有输入口,拦了就是死结
        List<PanelRegistry.FieldDef> required = def.fieldsAt("detail").stream()
                .filter(ButtonService::requiredEnforced)
                .toList();
        if (required.isEmpty()) return;
        for (int i = 0; i < items.size(); i++) {
            Map<String, Object> row = items.get(i);
            if (row == null) continue;
            for (PanelRegistry.FieldDef f : required) {
                if (!row.containsKey(f.label())) continue; // 未提交该键 ⇒ 不误报(见方法注释)
                Object v = row.get(f.label());
                if (v != null && !String.valueOf(v).isBlank()) continue;
                throw new IllegalArgumentException("明细第 " + (i + 1) + " 行" + f.displayName() + "不能为空");
            }
        }
        if (!"FINISH_IN".equals(def.code())) ensureBinRequiredFilled(def, items);
    }

    /**
     * 仓位「逐仓必填」(2026-10-09 用户口径「启用仓位管理逐仓开启,开了才必填」)。
     *
     * <p>为什么不做成 yj_field.required=1:它是**条件性**必填 —— 依赖本行「仓库」在
     * {@code bs_wh.启用仓位管理} 上是否勾了。`required` 是全局静态位,表达不了"这个仓要、那个仓不要"。
     *
     * <p>口径与 {@link #ensureDetailRequiredFilled} 逐条对齐:只对**登记了明细「仓位」字段**的面板生效;
     * 只校验**载荷里明确带了该键**的行(键缺失=局部提交,不误报);取不到仓库/仓库档案查不到 ⇒ 按"不要求",
     * 宁可少拦也不误报(用户还能在仓档上把开关关掉)。
     */
    private void ensureBinRequiredFilled(PanelRegistry.PanelDef def, List<Map<String, Object>> items) {
        // 标签两种都认(2026-12-01):采购入库/暂收/来料检验的仓位字段 label 叫「仓位」,而
        //  材料出库/销售出库/销售退货/生产退料 的叫「仓位编码」(物理列都是 仓位编码)。
        //  只认「仓位」会让那四张单**永远不进必填校验**(开关开了也白开),故两种标签并列。
        PanelRegistry.FieldDef bin = def.fieldsAt("detail").stream()
                .filter(f -> "仓位".equals(f.label()) || "仓位编码".equals(f.label())).findFirst().orElse(null);
        if (bin == null) return;                       // 该面板明细没有仓位字段:整段跳过
        for (int i = 0; i < items.size(); i++) {
            Map<String, Object> row = items.get(i);
            if (row == null || !row.containsKey(bin.label())) continue;
            Object v = row.get(bin.label());
            if (v != null && !String.valueOf(v).isBlank()) continue;
            if (!warehouseNeedsBin(str(row.get("仓库")))) continue;
            throw new IllegalArgumentException("明细第 " + (i + 1) + " 行" + bin.displayName() + "不能为空(该仓库已启用仓位管理)");
        }
    }

    /** 该仓库是否启用了仓位管理(bs_wh.启用仓位管理;按 名称/编码 两路匹配)。
     *  查不到仓库、取不到值、异常 ⇒ 一律按「不要求」返回 false(不因脏数据把保存堵死)。 */
    private boolean warehouseNeedsBin(String wh) {
        if (wh == null || wh.isBlank()) return false;
        try {
            Boolean need = jdbc.queryForObject(
                    "SELECT TOP 1 CONVERT(bit, ISNULL([启用仓位管理], 0)) FROM bs_wh"
                            + " WHERE (RTRIM([仓库名称]) = RTRIM(?) OR RTRIM([仓库编码]) = RTRIM(?))"
                            + "   AND ISNULL(asp_cancel, 'N') <> 'Y'",
                    Boolean.class, wh.trim(), wh.trim());
            return Boolean.TRUE.equals(need);
        } catch (Exception e) {
            log.debug("仓位必填判定回退(视为不要求) wh={} : {}", wh, e.getMessage());
            return false;
        }
    }

    /**
     * 生单预设仓位(2026-10-09 用户口径「物料默认 ⇢ 仓位默认兜底」)。
     *
     * <p>取值顺序:
     * <ol>
     *   <li>商品基本档案 {@code bs_inv.默认仓位}(按 存货编码;两侧 TRIM,防档案尾空格)—— 物料级,最精确;</li>
     *   <li>该仓在仓位档案 {@code bs_wh_loc} 里勾了「是否默认」的仓位(同仓多个时取仓位编码最小者)—— 仓库级兜底。</li>
     * </ol>
     *
     * <p><b>只在该仓启用了仓位管理时预设</b>({@code bs_wh.启用仓位管理=1}):没开仓位管理的仓
     * 本来就不管仓位,凭空塞一个位只会让仓库核单时要删它。取不到返回 null —— 调用方**不写该键**,
     * 界面留空由人工选(配合必填校验:开了仓位管理的仓,人工必须补上)。
     *
     * <p>public 供 {@code PushGenerateHandler.applySourceFlags} 复用 —— 免检直达/选单/分批那条生单
     * 路径不经过本类(inspAutoPurchaseIn),但预设口径必须是同一份实现(代码规范 D:反复制粘贴)。
     */
    public String presetBinFor(String invCode, String whName) {
        String wh = whName == null ? "" : whName.trim();
        if (wh.isEmpty() || !warehouseNeedsBin(wh)) return null;
        String code = invCode == null ? "" : invCode.trim();
        if (!code.isEmpty()) {
            try {
                List<String> own = jdbc.queryForList(
                        "SELECT TOP 1 RTRIM([默认仓位]) FROM bs_inv"
                                + " WHERE RTRIM([存货编码]) = ? AND ISNULL([默认仓位], N'') <> N''"
                                + "   AND ISNULL(asp_cancel, 'N') <> 'Y'", String.class, code);
                if (!own.isEmpty() && own.get(0) != null && !own.get(0).isBlank()) return own.get(0).trim();
            } catch (Exception e) {
                log.debug("物料默认仓位取数失败,回退仓库默认 inv={} : {}", code, e.getMessage());
            }
        }
        try {
            // 仓位档案的「仓库」存的是仓库名称快照(随仓改名同步);编码列另一路兜底
            List<String> whDef = jdbc.queryForList(
                    "SELECT TOP 1 RTRIM(l.[仓位编码]) FROM bs_wh_loc l"
                            + " WHERE (RTRIM(l.[仓库]) = ? OR RTRIM(l.[仓库编码]) = ?)"
                            + "   AND ISNULL(l.[是否默认], 0) = 1 AND ISNULL(l.[停用], 0) = 0"
                            + "   AND ISNULL(l.asp_cancel, 'N') <> 'Y' ORDER BY l.[仓位编码]", String.class, wh, wh);
            return whDef.isEmpty() || whDef.get(0) == null || whDef.get(0).isBlank() ? null : whDef.get(0).trim();
        } catch (Exception e) {
            log.debug("仓库默认仓位取数失败 wh={} : {}", wh, e.getMessage());
            return null;
        }
    }

    /** 库中该列是否为空(列不存在 / 取不到时按"空"处理,不因缺列或异常而报错) */
    private boolean isStoredBlank(String table, String col, String groupCol, String no) {
        if (table == null || table.isBlank() || groupCol == null || groupCol.isBlank()) return true;
        if (!tableCols(table).contains(col)) return true;
        // ⚠ 三个坑(都踩过,靠跨面板探针才发现):
        //   ① 用 queryForList(...).stream().findFirst() 取到的是 **Map** 而不是值,空值被误判为"已填";
        //   ② queryForObject(String.class) 在该单**有多行**时抛
        //      "Incorrect result size: expected 1, actual 2"(RD_FILTER_EFF/RD_MOLD_PROC 都命中);
        //   ③ 头表可能根本没有该列(如单据编号列在头行错位),直接查会报"列名无效"。
        //   ⇒ 取 TOP 1 + 捕获一切异常并回退为"空"(宁可误报必填,也不要 500)。
        try {
            String v = jdbc.queryForObject(
                    "SELECT TOP 1 t.[" + col + "] FROM " + table + " t WHERE t.[" + groupCol + "] = ?",
                    String.class, no);
            return v == null || v.isBlank();
        } catch (Exception e) {
            log.debug("必填校验回退:取库中值失败(视为空) table={} col={} no={} : {}", table, col, no, e.getMessage());
            return true;
        }
    }

    private void ensureDocNoUnique(PanelRegistry.PanelDef def, Map<String, Object> head, String no) {
        Object v = head.get("文档编号");
        if (v == null || String.valueOf(v).isBlank()) return;
        String docNo = String.valueOf(v);
        String table = def.headTable();
        String groupCol = def.groupCol();
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM " + table + " t WHERE t.[文档编号] = ?");
        List<Object> args = new ArrayList<>(List.of(docNo));
        // 业务表软删行不计占用(头表无 asp_cancel 列时不加该条件,避免"列名无效")
        if (tableCols(table).contains("asp_cancel")) sql.append(" AND ISNULL(t.asp_cancel,'N') <> 'Y'");
        // 已作废(状态表 canceled='Y')不计占用
        if (groupCol != null && !groupCol.isBlank()) {
            sql.append(" AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ? AND s.doc_no = t.[")
                    .append(groupCol).append("] AND s.canceled = 'Y')");
            args.add(def.code());
        }
        if (no != null && !no.isBlank()) {
            sql.append(" AND t.[").append(groupCol).append("] <> ?");
            args.add(no);
        }
        Integer dup = jdbc.queryForObject(sql.toString(), Integer.class, args.toArray());
        if (dup != null && dup > 0) throw new IllegalArgumentException("文档编号不允许重复：" + docNo);
    }

    /** ⚠ 原 ensureSampleNoUnique(样品编号表 RD_SAMPLE_NO 的明细列唯一性校验)已随该面板
     *  2026-09-30 下架一并删除(用户口径「样品编号表删掉」——
     *  tools/migrate-drop-sample-no-panel-2026-09-30.sql:元数据/字段/权限已清、两张数据表留档)。
     *  它当年的口径是:样品编号 = 客户项目代号 + 项目编号(确定性拼接、无计数器),重复即同一
     *  (代号, 项目编号) 被录两次,故按**明细列**查重(区别于 ensureDocNoUnique 判头表)。
     *  面板恢复时需从 git 历史取回本方法并重新挂到 save() 的 RD_SAMPLE_NO 分支上。 */

    // ==================== 规格书检验项目变更 → 出货检验计划表核对提醒(2026-09-11) ====================

    /** 规格书「4.产品性能检验项目及检验标准」页明细快照(表区=检验要求;[检验项目] 内含 组·子项)。
     *  按纸面顺序比较有效行（含独立检验子项），增/删/改/调序均能触发核对提醒。 */
    private List<String> specTestRowsSnapshot(String no) {
        try {
            return jdbc.queryForList("SELECT CONVERT(nvarchar(max), ISNULL([检验项目], N'')) + N'◇' + ISNULL([检验子项], N'') + N'◇' + ISNULL([检验要求], N'') "
                            + "+ N'◇' + ISNULL([检验方法], N'') + N'◇' + ISNULL([检验依据], N'') "
                            + "FROM rd_spec_doc_detail WHERE [单据编号] = ? AND [表区] = N'检验要求'"
                            + SpecDetailOrder.ACTIVE_AREA_ORDER,
                    String.class, no);
        } catch (Exception e) {
            return List.of();
        }
    }

    /** 规格书修改态保存后:检验项目及标准页发生变化(快照 vs 落库后)→ 按「规格书编号 = 计划表产品编号」
     *  找关联出货检验计划表,向其经办人+管理员发核对提醒(仅变更提醒,不做两侧内容比对——名称体系不同,
     *  机械比对易误报;差异由经办人按新规格书人工核对)。
     *  注:规格书的「编号」在行模型里就是单据编号(查询服务注入,物理头表无独立编号列),故直接以 specNo 关联。 */
    private void notifyInspPlansOnSpecTestChange(String specNo, List<String> oldRows, String actor) {
        try {
            List<String> newRows = specTestRowsSnapshot(specNo);
            if (newRows.equals(oldRows)) return; // 该页没变,不打扰
            final String name = specNameOf(specNo);
            List<String> plans = jdbc.queryForList(
                    "SELECT [单据编号] FROM rd_insp_plan_head WHERE [产品编号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'",
                    String.class, specNo);
            for (String planNo : plans) {
                List<String> targets = new ArrayList<>(messageService.admins());
                String author = messageService.authorOf("rd_insp_plan_head", planNo);
                if (!author.isBlank()) targets.add(author);
                notify(() -> messageService.send(targets, MessageService.SPEC_ITEMS_CHANGED, "RD_INSP_PLAN", planNo,
                        Map.of("specNo", specNo, "specName", name, "specCode", specNo), actor));
            }
        } catch (Exception e) {
            log.warn("spec-test-change notify failed: spec={} err={}", specNo, e.getMessage());
        }
    }

    /** 规格书名称(通知文案用;取不到返回空串不影响发送) */
    private String specNameOf(String specNo) {
        try {
            return String.valueOf(jdbc.queryForObject(
                    "SELECT ISNULL(MAX([名称]), N'') FROM rd_spec_doc_head WHERE [单据编号] = ?", String.class, specNo));
        } catch (Exception e) {
            return "";
        }
    }

    // ==================== 弃审前置:下游已生单守卫(2026-12-04) ====================

    /**
     * 弃审前置守卫:**本单已生成的下游单据还活着(已审核/归档/审批中)⇒ 拒绝弃审本单**。
     *
     * <p>用户口径(2026-12-04):「已经生单的弃审修改要加一个校验,如果已经生成的单据已经审核,
     * <b>需要先弃审下游的单据才可以解锁上游弃审</b>;如果是草稿,弃审重新审核、再生单可以覆盖改过的数据」。
     *
     * <p>为什么不能只靠原有级联:各面板的级联是**逐条写的**,只覆盖登记过的那几条链路,而现网
     * (2026-12-04 生产库 form_flow_link 实测)漏掉的正是量最大的两条:
     * <ul>
     *   <li>送料暂收单 → 采购入库单(免检直达):382 条 ACTIVE,其中 **381 条下游已审核**
     *       ⇒ 原先暂收单能照样弃审,把已记账/已转ERP 的入库单留成孤儿;</li>
     *   <li>采购订单 → 送料暂收单:461 条下游已审核 ⇒ 订单弃审后暂收/检验/入库全变无源单。</li>
     * </ul>
     *
     * <p>口径细则是三条:
     * <ol>
     *   <li>下游**草稿/修改中**:不拦 —— 由各面板级联负责作废并释放占用,之后重新审核可重新生单;</li>
     *   <li>下游**已作废/已中止**:不拦 —— 链路早已 RELEASED;</li>
     *   <li>下游**已审核/已归档/已生效/审批中/待二级审批**:拦,并列出单号与状态。</li>
     * </ol>
     *
     * <p>例外(必须有,否则会把已经定过的口径反悔):
     * <ul>
     *   <li>{@link #DOWNSTREAM_UNAUDIT_EXEMPT}:2026-11-12 用户明确「入库不和组装成品检验单强关联了」;</li>
     *   <li>{@link #DOWNSTREAM_UNAUDIT_CASCADE} 且下游为**已审核**:交给既有级联自动弃审下游
     *       (暂收→检验那条人手习惯是"弃审暂收自动带下检验单",不改),深层锁定由级联自己报。</li>
     * </ul>
     *
     * <p>守卫自身出错**不阻断弃审**(与 {@code assertSourceAlive} 同口径):状态取不到只记 warn。
     */
    private void assertNoAuditedDownstream(String panelCode, String no) {
        List<Map<String, Object>> downs;
        try {
            downs = jdbc.queryForList(
                    "SELECT DISTINCT target_panel_code, target_form_no FROM form_flow_link"
                            + " WHERE source_panel_code = ? AND source_form_no = ? AND link_status = 'ACTIVE'",
                    panelCode, no);
        } catch (Exception e) {
            log.warn("[弃审守卫] 查下游链路失败 panel={} no={} : {}", panelCode, no, e.getMessage());
            return;
        }
        if (downs == null || downs.isEmpty()) return;
        List<String> blocked = new ArrayList<>();
        for (Map<String, Object> d : downs) {
            String tp = String.valueOf(d.get("target_panel_code"));
            String tn = String.valueOf(d.get("target_form_no"));
            String key = panelCode + ">" + tp;
            if (DOWNSTREAM_UNAUDIT_EXEMPT.contains(key)) continue;
            String st;
            try {
                st = String.valueOf(docStatusOf(tp, tn).get("status"));
            } catch (Exception e) {
                log.warn("[弃审守卫] 取下游状态失败 panel={} no={} 下游={}/{} : {}", panelCode, no, tp, tn, e.getMessage());
                continue;
            }
            // 既有级联会"自动弃审下游"的链路:已审核交给级联处理,避免把熟悉的人手顺序改掉
            if ("已审核".equals(st) && DOWNSTREAM_UNAUDIT_CASCADE.contains(key)) continue;
            boolean alive = "已审核".equals(st) || "已归档".equals(st) || "已生效".equals(st)
                    || "审批中".equals(st) || "待二级审批".equals(st);
            if (alive) blocked.add(tn + "(" + st + ")");
        }
        if (blocked.isEmpty()) return;
        log.warn("[弃审守卫] 拒绝弃审 {} {}:下游仍活着 {}", panelCode, no, blocked);
        throw new IllegalStateException("本单已生成下游单据:" + String.join("、", blocked)
                + "。请先弃审这些下游单据,再回来弃审本单"
                + "(下游还停在草稿/修改中的不用管,弃审本单时会自动作废并释放占用)");
    }

    /**
     * 找「可覆盖的草稿下游单」(2026-12-04 用户口径:「生单重新覆盖草稿的问题 —— 将原来草稿的数据更新」)。
     *
     * <p>场景:上游弃审 → 改数 → 再审核 → 重新生单。原先每生一次就新建一张单,旧的那张被作废,
     * 列表里越堆越多,现场也分不清哪张是准的。现在改成**复用那张还停在草稿的下游单**:
     * 单号不变,表头重写、明细整行覆盖(见 {@code upsertLineRows} 的"缺席行软删")。
     *
     * <p>判定只看三条:同来源面板 + 同来源单号 + 同目标面板,并且该目标单状态是草稿/修改中。
     * **两张以上草稿时返回 null**(不猜,照老路新建)——宁可多一张,也不要把数据写到不该写的那张上。
     *
     * @return 可复用的目标单号;没有/不确定返回 {@code null}
     */
    public String reusableDraftNo(String sourcePanel, String sourceNo, String targetPanel) {
        List<String> candidates;
        try {
            candidates = jdbc.queryForList(
                    "SELECT DISTINCT target_form_no FROM form_flow_link"
                            + " WHERE source_panel_code = ? AND source_form_no = ? AND target_panel_code = ?",
                    String.class, sourcePanel, sourceNo, targetPanel);
        } catch (Exception e) {
            log.warn("[覆盖草稿] 查下游草稿失败 {} {} -> {} : {}", sourcePanel, sourceNo, targetPanel, e.getMessage());
            return null;
        }
        String hit = null;
        for (String tn : candidates) {
            String st;
            try {
                st = String.valueOf(docStatusOf(targetPanel, tn).get("status"));
            } catch (Exception e) {
                continue;
            }
            if (!"草稿".equals(st) && !"修改中".equals(st)) continue;
            if (hit != null) return null;
            hit = tn;
        }
        return hit;
    }

    /** 覆盖草稿前把指向该目标单的 ACTIVE 链路全部释放,否则新旧两套占用会同时算进"已生单量" */
    public void releaseLinksInto(String targetPanel, String targetNo) {
        jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                + " WHERE target_panel_code = ? AND target_form_no = ? AND link_status = 'ACTIVE'",
                targetPanel, targetNo);
    }

    /**
     * 同一来源单 → 同一目标面板,是不是已经有一张**已审核/已归档**的下游单(2026-12-04)。
     *
     * <p>为什么要单独查一遍:弃审时我们把下游草稿**留着待覆盖**,链路是 RELEASED 的 ——
     * 这时如果现场直接把那张旧草稿**审核**掉,再回来重新审核上游,
     * {@link #reusableDraftNo} 就找不到"草稿"可覆盖,一路新建 ⇒ **同一个来源出两张下游单**
     * (库存/金蝶都重复)。所以生成前必须拦:已有已审核的下游,先弃审它,或直接改它。
     *
     * <p>只用于"覆盖草稿"生效的那几条链路(采购入库 / 来料检验);采购订单→暂收这类
     * "分批送料可以多次出单"的链路**不能**用这条判据,否则第二批就生不出来了。
     */
    public boolean hasAuditedDownstream(String sourcePanel, String sourceNo, String targetPanel) {
        List<String> nos;
        try {
            nos = jdbc.queryForList(
                    "SELECT DISTINCT target_form_no FROM form_flow_link"
                            + " WHERE source_panel_code = ? AND source_form_no = ? AND target_panel_code = ?",
                    String.class, sourcePanel, sourceNo, targetPanel);
        } catch (Exception e) {
            log.warn("[重复生单守卫] 查下游失败 {} {} -> {} : {}", sourcePanel, sourceNo, targetPanel, e.getMessage());
            return false;
        }
        for (String tn : nos) {
            String st;
            try {
                st = String.valueOf(docStatusOf(targetPanel, tn).get("status"));
            } catch (Exception e) {
                continue;
            }
            if ("已审核".equals(st) || "已归档".equals(st)) return true;
        }
        return false;
    }

    /** 弃审守卫的**转义名单**(键 = 源面板>目标面板):这些链路"下游已审核"也不挡上游弃审。 */
    private static final Set<String> DOWNSTREAM_UNAUDIT_EXEMPT = Set.of(
            // 2026-11-12 用户口径:「入库不和这个单据强关联了,把之前的实现安全去除掉」
            // ⇒ 组装成品检验单弃审**不再**联动、也不再被产成品入库单拦住接口(存量入库单保持现状)。
            "QC_ASM_INSP>FINISH_IN"
    );

    /** 已有专门级联(会自动弃审/作废下游)的链路:下游"已审核"时交给级联,守卫不再重复拦。 */
    private static final Set<String> DOWNSTREAM_UNAUDIT_CASCADE = Set.of(
            "QC_RECV>QC_INSP",        // slUnauditCascade
            "QC_INSP>PURCHASE_IN",    // inspUnauditCascade
            "QC_INSP>QC_RETURN",      // inspUnauditCascade
            "QC_INSP>QC_TC_IN",       // inspUnauditCascade(2026-09-22~10-04 存量老链)
            "QC_RETURN>QC_TC_IN",     // returnUnauditCascade
            "QC_INSP_REC>QC_TC_IN",   // inspRecUnauditCascade
            "WO_REPORT>QC_ASM_INSP",  // woInspUnauditCascade
            "WO_REPORT>QC_FIRST_INSP" // woInspUnauditCascade
    );

    // ==================== 送料暂收单 → 来料检验单 同步修改(2026-09-15) ====================

    /**
     * 送料暂收单(QC_RECV,原名 SL_RECV,2026-09-20 改面板编码)弃审联动(2026-09-17):
     * ① 由它生成的来料检验单若已审核则一并弃审——
     *    递归复用 unaudit(QC_INSP) 的全部联动(其下游入库/退料草稿作废释放,已审核则拒绝并提示先弃审)。
     *    检验单为草稿则不动(暂收保存时 syncInspFromSlRecv 会镜像同步)。
     * ② 由它生成的**草稿**采购入库单(免检直达 QC_RECV→PURCHASE_IN)一并作废释放(2026-12-04),
     *    否则改完再审核后重新生单会被"该行已生完"挡住,新数据进不去;
     *    已审核的那张不在这里处理,由弃审入口的 assertNoAuditedDownstream 拦下并提示先弃审下游。
     * 链路口径:暂收→IJ 占用在检验单作废时才 RELEASED,审核不变更,联动弃审后链保持 ACTIVE,同步可寻址。
     */
    private List<String> slUnauditCascade(String panelCode, String no, String user) {
        List<String> keptDrafts = new ArrayList<>();
        if (!"QC_RECV".equals(panelCode)) return keptDrafts;
        List<String> targets = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link"
                        + " WHERE source_panel_code = 'QC_RECV' AND source_form_no = ?"
                        + " AND target_panel_code = 'QC_INSP'", String.class, no);
        for (String tno : targets) {
            String st = String.valueOf(docStatusOf("QC_INSP", tno).get("status"));
            if (!"已审核".equals(st)) {
                // 2026-12-04 追加:检验单还停在草稿/修改中时,弃审暂收单要**释放**它身上的占用
                // (留单不作废)。否则暂收行一直算作"已送完",重新审核后再点生单只会得到
                // 「该单据已无剩余可生单」—— 用户要的"改完再生单覆盖原草稿"根本走不到。
                if ("草稿".equals(st) || "修改中".equals(st)) {
                    releaseLinksInto("QC_INSP", tno);
                    keptDrafts.add(tno);
                }
                continue;
            }
            Map<String, Object> fd = new HashMap<>();
            fd.put("编号", tno);
            unaudit(registry.panel("QC_INSP"), fd);
        }
        // ② 免检直达的采购入库单(QC_RECV → PURCHASE_IN,现网 382 条 ACTIVE)弃审时**作废草稿**。
        //   2026-12-04 用户口径:「如果是草稿,弃审重新审核,再生单可以覆盖改过的数据」——
        //   而这张草稿单若不作废,form_flow_link 一直 ACTIVE、行上的已生单量还占着,
        //   暂收单改完再审核后**生单会认为"已生完"**,新数据永远进不去(生单对话框那一行是灰的)。
        //   已审核的不在这里处理:弃审入口的 assertNoAuditedDownstream 已经拦在前面,
        //   提示"先弃审下游单据"(用户口径要的就是这个先后)。
        List<String> piNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link"
                        + " WHERE source_panel_code = 'QC_RECV' AND source_form_no = ?"
                        + " AND target_panel_code = 'PURCHASE_IN' AND link_status = 'ACTIVE'", String.class, no);
        for (String piNo : piNos) {
            String st = String.valueOf(docStatusOf("PURCHASE_IN", piNo).get("status"));
            if (!"草稿".equals(st) && !"修改中".equals(st)) continue;
            // 2026-12-04:草稿不作废,只释放占用 —— 重新生单会用这张草稿覆盖(单号不变、数据更新)
            releaseLinksInto("PURCHASE_IN", piNo);
            keptDrafts.add(piNo);
            log.info("[暂收弃审] 释放草稿采购入库单 {} 的占用(留单待覆盖,不作废)", piNo);
        }
        return keptDrafts;
    }

    /**
     * 来料检验单行数量校验(2026-09-17):合格数量+不合格数量不得超过送检数量,空值按 0。
     * 超限抛错并定位到行,前端以服务异常消息提示。
     * 2026-09-20 修正取值口径:检验行数量字段在面板上叫「送检数量」(旧名 数量),不良侧叫「不合格数量」
     * (库列另有遗留 不良数量)。原实现只读「数量」「不良数量」两个非面板键 → 数量恒 0,
     * 一旦 送检数量 由链路带入,合格数量>0 即被判超限而存不下来(检验→入库链断在这里)。
     * 取值改为按别名优先级兼容:数量口径 送检数量→数量→暂收数量;不良口径 不合格数量→不良数量。
     */
    private void validateInspQty(List<Map<String, Object>> items) {
        for (int i = 0; i < items.size(); i++) {
            Map<String, Object> it = items.get(i);
            double qty = firstNum(it, "送检数量", "数量", "暂收数量");
            double ok = numOf(it.get("合格数量"));
            double bad = firstNum(it, "不合格数量", "不良数量");
            if (ok + bad > qty + 1e-9) {
                throw new IllegalStateException("第" + (i + 1) + "行 合格数量(" + trimZero(ok) + ")+不合格数量("
                        + trimZero(bad) + ") 超过送检数量(" + trimZero(qty) + ")，请核对");
            }
        }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP):数量口径 + 比例自动计算
    //   2026-12-03 用户口径(截图红框):
    //     「不合格数量需要小于等于生产量需要实现校验。不合格品比例自动计算。」
    //   两张单同形(纸面 QC_BHCP 展开继承 QC_BHC 的 rows),数量口径一起管。
    //   前端同一份纯函数:frontend/src/core/views/qcNgRatio.js
    //     · DocSheet 纸面  = 派生格实时显示 + 超限描红/失焦提示;
    //     · PanelxList     = 保存/提交审批前拦(含「保存为草稿」:数量矛盾不是"填了一半");
    //     · 本方法         = 落库闸门 + 比例唯一真源(绕过界面直调接口也写不进超限/手填比例)。
    //   比例格式必须与前端一致(保留一位小数、去尾零,如 12.5% / 33%),否则保存后纸面数字会跳。
    // ══════════════════════════════════════════════════════════════════════════

    /** 不合格品处理单(制程/成品):纸面两格都叫「生产量 / 不合格品数量 / 不合格品比例」 */
    private static final java.util.Set<String> QC_BH_PANELS = java.util.Set.of("QC_BHC", "QC_BHCP");

    /**
     * 不合格品处理单(制程/成品):「不合格品数量 ≤ 生产量」校验 + 「不合格品比例」自动重算。
     *
     * <p><b>校验口径</b>(与前端 qcNgRatio.js 一字对齐):
     * <ul>
     *   <li>不合格品数量 空 / 0 ⇒ 通过(0 不存在"超过");</li>
     *   <li>生产量 有值(&gt;0) 且 不合格品数量 &gt; 生产量 ⇒ **一律拒绝**(草稿也拒:这是数据矛盾,
     *       不是"填了一半" —— 超限数量会让产成品入库实收被下调成负数口径、比例也失真);</li>
     *   <li>生产量 没填 / 0,却填了不合格品数量 ⇒ 只在 {@code markSaved}(用户点保存/提交审批)时拒绝;
     *       ⚠ 不能无条件拒:出货检验判不合格自动生成的草稿走的是 {@code save(..., markSaved=false)},
     *       上游检验数量没填时它也可能带出不合格品数量 —— 那样会把检验单审核直接焊死。</li>
     * </ul>
     *
     * <p><b>比例</b> = 不合格品数量 ÷ 生产量 × 100%,保留一位小数;生产量没填/≤0 或数量没填 ⇒ 清空
     * (不凭空写 0%)。「不合格品比例」是可见字段,空串经 {@code labelsToCols} 落成 NULL,
     * 所以用户把生产量清空后比例也会跟着清掉,不会留下上一次的旧值。
     */
    private void normalizeQcBhQtyRatio(Map<String, Object> head, boolean markSaved) {
        if (head == null) return;
        Double prod = quantityOrNull(head.get("生产量"));
        Double ng = quantityOrNull(head.get("不合格品数量"));
        if (ng != null && ng > 1e-9) {
            if (prod != null && prod > 1e-9) {
                if (ng - prod > 1e-6) {
                    throw new IllegalStateException("不合格品数量（" + trimZero(ng) + "）不能大于生产量（"
                            + trimZero(prod) + "），请核对后再保存");
                }
            } else if (markSaved) {
                throw new IllegalStateException("请先填写生产量（不合格品数量不能大于生产量）");
            }
        }
        if (prod != null && prod > 1e-9 && ng != null) {
            // 与前端/两处自动生单同一公式:12.5% / 33% / 0%
            head.put("不合格品比例", trimZero(Math.round(ng / prod * 1000.0) / 10.0) + "%");
        } else {
            head.put("不合格品比例", "");
        }
    }

    /** 数量解析:空 / 非数字 → null。⚠ 必须区分「没填」与 0 —— 见 {@link #normalizeQcBhQtyRatio} */
    private static Double quantityOrNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).replace(",", "").trim();
        if (s.isEmpty()) return null;
        try {
            return Double.valueOf(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 文档级必填闸门 —— 在「提交审批 / 审核 / 审批通过」三个状态推进点调用(2026-11-17 用户口径:
     *   「为什么来料检验单没有必填的验证，必填没填也可以提交审批。不点保存可以直接提交审批和审核（而且没有必填校验）」)。
     *
     * <p>为什么不复用保存那两道: {@link #ensureRequiredFilled} / {@link #ensureDetailRequiredFilled}
     * 看的是**本次载荷**，缺键一律当成「选单/局部提交」放行 —— 而不点保存直接点提交审批时，
     * 载荷里常常只有单号，等于没校验。这里改成**拿库里的单据**说话:表头 + 明细逐字段核
     * `yj_field.required=1` 的列(系统自动填的字段除外，见 {@link #REQUIRED_SYS_FIELDS})。</p>
     *
     * <p><b>隐藏列不核(2026-11-18)</b>:与保存那两道同口径,统一走 {@link #requiredEnforced} ——
     * 2026-11-17 首版这里只排了系统字段、漏了 hidden,导致 RD_PROD_INFO.产品类型(hidden=1/
     * required=1、纸面 2026-10-29 改版已撤格)让「审批通过」永远报「『产品类型』不能为空」,
     * 用户界面上却找不到这一格。凡界面上没渲染的字段,后端一律不许拿它拦状态推进。</p>
     *
     * <p>只拦状态推进:草稿保存/保存为草稿仍按用户口径不做必填限制(允许存一半)。</p>
     *
     * @param phase 提示语里的动作名(提交审批 / 审核 / 审批通过),让用户知道是哪一步被拦
     */
    private void ensureDocRequiredFilled(PanelRegistry.PanelDef def, String no, String phase) {
        if (no == null || no.isBlank() || !def.isDoc()) return;
        String codeCol = def.codeCol();
        if (codeCol == null || codeCol.isBlank()) return;
        String act = phase == null || phase.isBlank() ? "提交" : phase;
        // ---- 1) 表头:有独立头表才查(单表式 headTable 为空,表头值就存在行表里,按行校验覆盖) ----
        if (def.hasHeadTable()) {
            List<Map<String, Object>> heads = jdbc.queryForList(
                    "SELECT * FROM " + def.headTable() + " WHERE [" + codeCol + "] = ?", no);
            Map<String, Object> head = heads.isEmpty() ? null : heads.get(0);
            if (head != null) {
                for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
                    // 隐藏字段 / 系统自动字段不拦 —— 口径见 {@link #requiredEnforced}
                    if (!requiredEnforced(f)) continue;
                    Object v = head.get(f.col());
                    if (v == null || String.valueOf(v).isBlank()) {
                        throw new IllegalStateException("「" + f.displayName() + "」不能为空，请先补全再" + act);
                    }
                }
            }
        }
        // ---- 2) 明细:逐行核(只报第一条违规,便于前端定位;软删行不算) ----
        List<PanelRegistry.FieldDef> required = def.fieldsAt("detail").stream()
                .filter(ButtonService::requiredEnforced)
                .toList();
        if (required.isEmpty() || def.lineTable() == null || def.lineTable().isBlank()) return;
        boolean softDelete = hasSoftDeleteCol(def.lineTable());
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM " + def.lineTable() + " WHERE [" + codeCol + "] = ?"
                        + (softDelete ? " AND ISNULL(asp_cancel,'N') <> 'Y'" : "") + " ORDER BY id", no);
        for (int i = 0; i < rows.size(); i++) {
            Map<String, Object> row = rows.get(i);
            if (row == null) continue;
            for (PanelRegistry.FieldDef f : required) {
                // 2026-12-09 跳检审核/让步全收:来料检验行「是否全部入库=是」时合格数量允许留空
                //   (该行按送检数量全量进采购入库,见 inspAutoPurchaseIn);其它面板/字段口径不动。
                if ("QC_INSP".equals(def.code()) && "合格数量".equals(f.label())
                        && "是".equals(nz(row.get("是否全部入库")))) continue;
                Object v = row.get(f.col());
                if (v == null || String.valueOf(v).isBlank()) {
                    throw new IllegalStateException("明细第 " + (i + 1) + " 行「" + f.displayName()
                            + "」不能为空，请先补全再" + act);
                }
            }
        }
    }

    /** 行表是否有软删列 asp_cancel(老表可能没有 —— 没有就不加过滤条件,别让整条校验抛"列名无效") */
    private boolean hasSoftDeleteCol(String table) {
        return hasColumn(table, "asp_cancel");
    }

    /**
     * 表里有没有这一列(2026-12-09 抽出来给「凡新列都要能降级」的校验用)。
     *
     * <p>为什么不用 {@code IF COL_LENGTH(...)}:那是迁移脚本的写法;运行期要让**没跑迁移**的库
     * 走"没有这一列"的分支(而不是整条链路报「列名无效」),只能先查 sys.columns 再拼串。
     */
    private boolean hasColumn(String table, String column) {
        if (table == null || table.isBlank() || column == null || column.isBlank()) return false;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, table, column);
            return n != null && n > 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 来料检验单「合格数量」必填 —— 保存路径(2026-11-17 用户口径「合格数量要设置为必填」)。
     *
     * <p>与通用 {@link #ensureDetailRequiredFilled} 的差别只有一条,但正是这条让"必填"形同虚设:
     * 通用校验按「载荷里带了这个键」判,缺键视为选单/局部提交而跳过;而库里为 NULL 的列
     * 在 getFormDescriptor 导出的明细行里**没有这个键** ⇒ 从界面载入一张"合格数量空着"的单
     * 再保存,后端全部放行(2026-11-17 实测:保存 200)。这里对本面板改成**缺键按空算**;</p>
     *
     * <p>「保存为草稿」不经过这里(用户口径:草稿允许存一半),草稿态的兜底见
     * {@link #ensureInspOkQtyFilledForAudit}。合格数量是审核分流入库/退料的依据,不能空。</p>
     */
    private void ensureInspOkQtyPresent(List<Map<String, Object>> items) {
        for (int i = 0; i < items.size(); i++) {
            Map<String, Object> it = items.get(i);
            // 2026-12-09:「是否全部入库=是」的行不要求合格数量(按送检数量全量入库,见 inspAutoPurchaseIn);
            //   空值/否照旧必填 —— 那些行审核后按 合格数量 分流入库、按 不合格数量 走退料。
            if (it != null && "是".equals(nz(it.get("是否全部入库")))) continue;
            Object v = it == null ? null : it.get("合格数量");
            if (v == null || String.valueOf(v).isBlank()) {
                throw new IllegalStateException("明细第 " + (i + 1) + " 行合格数量不能为空"
                        + "（整批入库请在行上把「是否全部入库」选为「是」）");
            }
        }
    }

    /**
     * 来料检验单审核前的必填兜底(2026-11-17):按**库里的行**复核
     * 「合格数量非空 + 送检数量 > 0 + 合格+不合格 ≤ 送检」。
     *
     * <p>保存路径已经拦一道({@link #ensureInspOkQtyPresent}),但「保存为草稿」按用户口径豁免必填,
     * 草稿仍可被直接审核 ⇒ 审核是最后一道闸门。且审核下游(生单)正是按 合格数量 分流入库、
     * 按 不合格数量 分流退料,空了会生成 0 数量入库单/空退料,数据链就断了。</p>
     *
     * <p>2026-11-17 第二轮用户口径:「新增明细行的时候会打入数据默认填 0,这个可能会帮助跳过检验」——
     * 前端新行已不再预填 0({@code blankRowOf}),但"送检数量 0 / 合格数量 0"的行一旦落库,
     * 审核时照样能过、审完既不进采购入库也不退料 ⇒ 这里补两条:送检数量必须 &gt; 0(没有送检数量的行
     * 请删掉,别混进检验),数量守恒(合格+不合格 ≤ 送检)按库里的行再核一遍(草稿可能绕过了保存校验)。</p>
     */
    private void ensureInspOkQtyFilledForAudit(PanelRegistry.PanelDef def, String no,
                                               Map<String, Object> formData, String phase) {
        if (def.lineTable() == null || def.lineTable().isBlank()) return;
        // ⚠ 必须排除软删行(asp_cancel='Y'):保存会"软删旧行 + 插新行",界面看不到旧行(getFormDescriptor 滤掉),
        //   但不过滤的话旧行(合格数量还是 NULL)会先撞上这道闸门 —— 实测"补了合格数量还是审不过"。
        // 2026-12-09:「是否全部入库=是」的行**不要求合格数量、也不报数量差异** ——
        //   该行按送检数量全量进采购入库(见 inspAutoPurchaseIn),合格数量本来就允许留空
        //   (跳检审核/让步全收)。其它行口径一字不改。
        //   列不存在(= 迁移还没跑)时按"没有该列"降级,不让审核直接报「列名无效」。
        String allInSel = hasColumn(def.lineTable(), "是否全部入库")
                ? ", [是否全部入库]" : ", CAST(NULL AS nvarchar(10)) AS [是否全部入库]";
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT [物料编码], [合格数量], [不合格数量], [送检数量]" + allInSel + " FROM " + def.lineTable()
                        + " WHERE [单据编号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y' ORDER BY id", no);
        List<String> shortfalls = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            int line = i + 1;
            Map<String, Object> row = rows.get(i);
            Object sent = row.get("送检数量");
            if (sent == null || String.valueOf(sent).isBlank() || numOf(sent) <= 0) {
                throw new IllegalStateException("明细第 " + line + " 行送检数量必须大于 0，请先补全"
                        + "（没有送检数量的行不参与检验，请直接删掉）");
            }
            boolean allIn = "是".equals(nz(row.get("是否全部入库")));
            Object ok = row.get("合格数量");
            if (!allIn && (ok == null || String.valueOf(ok).isBlank())) {
                throw new IllegalStateException("明细第 " + line + " 行合格数量不能为空，请先补全"
                        + "（审核后按 合格数量 / 不合格数量 分流入库与退料；若要整批入库请在行上把「是否全部入库」选为「是」）");
            }
            double okQty = allIn && (ok == null || String.valueOf(ok).isBlank()) ? 0d : numOf(ok);
            double badQty = numOf(row.get("不合格数量"));
            double sentQty = numOf(sent);
            if (okQty + badQty > sentQty + 1e-9) {
                throw new IllegalStateException("明细第 " + line + " 行 合格数量(" + trimZero(okQty)
                        + ")+不合格数量(" + trimZero(badQty) + ") 超过送检数量(" + trimZero(sentQty) + ")，请核对后再审核");
            }
            if (allIn) continue;   // 全收行没有"未判定差额"这回事
            double gap = sentQty - okQty - badQty;
            if (gap > 1e-9) {
                shortfalls.add("第" + line + "行 " + str(row.get("物料编码"))
                        + "：送检 " + trimZero(sentQty) + "，合格+不合格 " + trimZero(okQty + badQty)
                        + "，差 " + trimZero(gap) + " 未判定");
            }
        }
        if (shortfalls.isEmpty()) return;
        String detail = String.join("；", shortfalls);
        // 软确认(2026-12-04 用户口径):「合格数量与不合格数量总和不等于送料数量,在提交审核的时候要弹窗提示,
        //   点确认才可以提交,审核也是一样」+「要备注在单据上,不上纸」。
        //   ⇒ 不带确认标志 = 拦下并给出同一句话(前端据此弹「仍然提交 / 返回核对」);
        //     带 确认数量差异='Y' = 放行 + log.warn + 把确认痕迹写进表头「备注」(单据上可见,纸面不印:
        //     本单没有打印模板)。
        if (!"Y".equalsIgnoreCase(optionalText(formData, "确认数量差异"))) {
            throw new IllegalStateException("检验数量不一致（" + phase + "前需确认）：" + detail
                    + "。确认无误请点「仍然" + phase + "」。");
        }
        log.warn("[QC_INSP] {} 数量差异已人工确认 环节={} 操作人={}：{}", no, phase, currentUserName(), detail);
        writeInspQtyRemark(def, no, detail, phase);
    }

    /**
     * 把「数量差异已确认」写进来料检验单**表头备注**(2026-12-04 用户口径「要备注在单据上,不上纸」)。
     *
     * <p>为什么写备注而不是新开一列:这是一次人工确认的留痕(谁、哪一步、差多少),不是业务量;
     * 但现场要能在单据上看见、且**不占纸面**。来料检验单没有打印模板
     * (yj_report_template 只有 SO_ORDER / QC_OQC_REPORT / QC_PROC_INSP,print-formats 也没有它),
     * 所以表头备注上屏即满足"上单不上纸"。字段可见性由
     * {@code tools/migrate-qc-gift-qty-20261204.sql} 把 QC_INSP.备注 解隐藏(hidden=0/visible=1)。
     *
     * <p>⚠ 备注列是 nvarchar(500):用 LEFT(...,500) 截断,避免追加历史多次确认后撞 8152 整单失败。
     * 备注列取 {@code def.byLabel("备注").col()} 而不是硬写列名(§5①:label ≠ 物理列名)。
     */
    private void writeInspQtyRemark(PanelRegistry.PanelDef def, String no, String detail, String phase) {
        try {
            PanelRegistry.FieldDef f = def.byLabel("备注");
            if (f == null || def.headTable() == null || def.headTable().isBlank()) return;
            String col = f.col();
            String stamp = java.time.LocalDateTime.now()
                    .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
            String line = "【" + phase + "】数量差异已确认：" + detail + "（" + currentUserName() + " " + stamp + "）";
            if (line.length() > 400) line = line.substring(0, 400) + "…";
            jdbc.update("UPDATE " + def.headTable() + " SET [" + col + "] = LEFT(CASE WHEN ISNULL([" + col
                            + "], N'') = N'' THEN ? ELSE [" + col + "] + NCHAR(10) + ? END, 500)"
                            + " WHERE [" + def.codeCol() + "] = ?",
                    line, line, no);
        } catch (Exception e) {
            // 留痕失败不能挡住状态推进(与 putEditorCols 同口径),但必须留 warn 四要素便于排查
            log.warn("[QC_INSP] 写「备注」数量差异留痕失败 panel={} no={} col=备注 : {}", def.code(), no, e.getMessage());
        }
    }


    /**
     * 三张工序检验单(成型/切炭/组装成品)明细数量守恒(2026-10-15 用户口径「数据一致性」)。
     *
     * <p>背景:合格数量自 2026-10-15 起是**派生值**(表头检验数量 − Σ明细不合格数量),
     * 界面不再录这一列。但只要物理列与接口还在,就有两条出路必须守住:</p>
     * <ol>
     *   <li>明细直填「合格数量」(老单/接口)→ 加总后不得超过表头检验数量;</li>
     *   <li>明细 Σ不合格数量 超过表头检验数量 → 派生合格数为负,工单追溯「质检数据」段的口径
     *       都会打架,直接拒绝保存(2026-11-12 起表观单不再由审核生成产成品入库单,
     *       这条守恒只服务追溯汇总,与入库无关)。</li>
     * </ol>
     * <p>表头检验数量为空(还没检验)时:明细若已填了数量属超前录入,一并拦下,
     * 提示先填表头「检验数量」—— 这正是用户报障「报工完成就默认合格」的根因。
     * 明细全空(草稿态)放行。</p>
     */
    private void validateProcInspQty(PanelRegistry.PanelDef def, Map<String, Object> head,
                                     List<Map<String, Object>> items) {
        if (items.isEmpty()) return;
        double inspQty = 0;
        for (Object v : new Object[]{
                head == null ? null : head.get("检验数量"),
                head == null ? null : head.get("抽检总量"),
                head == null ? null : head.get("抽检量")}) {
            if (v != null && !String.valueOf(v).isBlank()) { inspQty = numOf(v); break; }
        }
        double sumOk = 0, sumNg = 0;
        for (Map<String, Object> it : items) {
            sumOk += firstNum(it, "合格数量");
            sumNg += firstNum(it, "不合格数量", "不良数量");
        }
        double eps = 1e-9;
        if (inspQty <= eps && (sumOk > eps || sumNg > eps)) {
            throw new IllegalStateException("表头「检验数量」还没填(未检验)，明细已填了合格/不合格数量，请核对");
        }
        if (sumOk > inspQty + eps) {
            throw new IllegalStateException("明细合格数量合计(" + trimZero(sumOk) + ") 超过表头检验数量("
                    + trimZero(inspQty) + ")，请核对");
        }
        if (sumNg > inspQty + eps) {
            throw new IllegalStateException("明细不合格数量合计(" + trimZero(sumNg) + ") 超过表头检验数量("
                    + trimZero(inspQty) + ")，合格数量会算成负数，请核对");
        }
    }

    /** 按别名优先级取行内数值(首个非空键;全空按 0)——面板字段改名后防取值断流 */
    private double firstNum(Map<String, Object> row, String... labels) {
        for (String l : labels) {
            Object v = row.get(l);
            if (v != null && !String.valueOf(v).isBlank()) return numOf(v);
        }
        return 0;
    }

    /** 行值转数值(空/非数值按 0) */
    private double numOf(Object v) {
        if (v == null || String.valueOf(v).isBlank()) return 0;
        try {
            return Double.parseDouble(String.valueOf(v));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** 数值显示去尾零(50.0 -> 50) */
    private static String trimZero(double d) {
        return d == Math.floor(d) ? String.valueOf((long) d) : String.valueOf(d);
    }


    /**
     * 送料暂收单(QC_RECV,原名 SL_RECV,2026-09-20 改面板编码)保存后,同步修改由它生成的来料检验单(QC_INSP):
     * - 关联 = form_flow_link(QC_RECV→QC_INSP,ACTIVE,生单时写入;行键=单号#行表id,行 id 跨保存稳定);
     * - 仅当检验单仍可编辑(草稿/修改中)时同步——已审核/审批中/已作废等不越权改动;
     * - 表头镜像 业务员/供应商代码/供应商/数量(单据日期不镜像——
     *   检验单保持自己的创建日期,2026-09-17 口径:被生单据日期=创建当日);
     * - **部门/部门名称不镜像**(2026-10-05 用户口径:「生单不用带入部门,这个生单是跨部门的」)——
     *   暂收单是仓库口(部门=收货仓库),检验单由品质口做,检验单上的部门由检验口自己选;
     *   生单侧同一口径见 {@code PanelConfigService.FLOW_LINK_EXCLUDE}(本类是"暂收保存后再镜像"第二道,
     *   两道都不带才不会把仓库部门悄悄写进检验单);
     * - 明细按行键对行镜像共享列;暂收行已删(软删)时对应检验行一并软删
     *   (检验单为草稿才同步,未生过下游单,删除安全);
     * - 检验单自有字段(合格数量/不良数量/抽样方案等)与附件不动:附件实体锚定
     *   panelCode+单号+field,镜像文件名会造成检验单侧下载失锚。
     */
    private void syncInspFromSlRecv(String no, String user) {
        List<String> targets = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link"
                        + " WHERE source_panel_code = 'QC_RECV' AND source_form_no = ?"
                        + " AND target_panel_code = 'QC_INSP' AND link_status = 'ACTIVE'", String.class, no);
        for (String tno : targets) {
            String st = String.valueOf(docStatusOf("QC_INSP", tno).get("status"));
            if (!"草稿".equals(st) && !"修改中".equals(st)) continue;
            // JOIN 锚定源暂收单号(单号两式 SL-xxx/IJ-xxx 不同,2026-09-17 修复:
            // 原写 s.单据编号 = t.单据编号 恒不匹配,表头镜像从未生效)
            jdbc.update("UPDATE t SET t.业务员 = s.业务员, t.供应商代码 = s.供应商代码,"
                            + " t.供应商 = s.供应商, t.数量 = s.数量,"
                            + " t.暂收单号 = s.单据编号,"
                            + " t.asp_user2 = ?, t.asp_time2 = GETDATE()"
                            + " FROM qc_insp t JOIN sl_recv s ON s.单据编号 = ?"
                            + " WHERE t.单据编号 = ? AND ISNULL(t.asp_cancel, 'N') <> 'Y' AND ISNULL(s.asp_cancel, 'N') <> 'Y'",
                    user, no, tno);
            List<Map<String, Object>> links = jdbc.queryForList(
                    "SELECT source_line_key, target_line_key FROM form_flow_link"
                            + " WHERE source_panel_code = 'QC_RECV' AND source_form_no = ?"
                            + " AND target_panel_code = 'QC_INSP' AND target_form_no = ? AND link_status = 'ACTIVE'",
                    no, tno);
            for (Map<String, Object> lk : links) {
                Integer srcId = lineKeyIdOf(lk.get("source_line_key"));
                Integer tgtId = lineKeyIdOf(lk.get("target_line_key"));
                if (srcId == null || tgtId == null) continue;
                Boolean srcAlive = jdbc.queryForObject(
                        "SELECT CASE WHEN ISNULL(asp_cancel, 'N') <> 'Y' THEN 1 ELSE 0 END"
                                + " FROM sl_recv_detail WHERE id = ?", Boolean.class, srcId);
                if (srcAlive == null) continue;
                if (srcAlive) {
                    // 行镜像同样不含 部门/部门名称(与表头同口径,2026-10-05 跨部门)
                    // ⚠ 2026-12-04 修:原先只写 `d.数量`,而**来料检验单面板上没有「数量」字段**
                    //   (yj_field 只有 送检数量/合格数量/不合格数量/报废数量),生单、审核校验
                    //   (validateInspQty)、赠品拆分(GiftSplit.pickQty)读的全是 `送检数量`
                    //   ⇒ 暂收单改了数量,检验单上数字一个都不动,下游再生的入库单也还是旧的
                    //   (用户口径:「弃审修改后再审核,再生单要覆盖改过的数据」)。两个列同写:
                    //   送检数量 是**活列**,数量 只留给老数据/历史脚本读。
                    jdbc.update("UPDATE d SET d.物料编码 = s.物料编码, d.物料名称 = s.物料名称, d.规格型号 = s.规格型号,"
                                    + " d.物料描述 = s.物料描述, d.数量 = s.数量, d.送检数量 = s.数量,"
                                    + " d.箱数 = s.箱数, d.日期 = s.日期,"
                                    + " d.计量单位 = s.计量单位, d.单价 = s.单价, d.采购订单行号 = s.采购订单行号,"
                                    // 现存量(2026-11-12):采购链透传字段,暂收行 → 检验行镜像同值(隐藏字段)
                                    + " d.现存量 = s.现存量,"
                                    + " d.备注 = s.备注, d.结案 = s.结案,"
                                    + " d.asp_user2 = ?, d.asp_time2 = GETDATE()"
                                    + " FROM qc_insp_detail d JOIN sl_recv_detail s ON s.id = ?"
                                    + " WHERE d.id = ? AND d.单据编号 = ? AND ISNULL(d.asp_cancel, 'N') <> 'Y'",
                            user, srcId, tgtId, tno);
                } else {
                    jdbc.update("UPDATE qc_insp_detail SET asp_cancel = 'Y', asp_user2 = ?, asp_time2 = GETDATE()"
                            + " WHERE id = ? AND 单据编号 = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", user, tgtId, tno);
                }
            }
            // ③ 新增行的补齐(2026-12-04 用户口径「加行也要补」):
            //    上面那段"对行镜像"只处理**已有 form_flow_link** 的行;暂收单后来新增的行没有链
            //    ⇒ 检验单少一行 ⇒ 转入库单也少一行,而且生单对话框里那行显示"未生单"却生不出检验行。
            //    这里给"活着、但没有 ACTIVE 链"的暂收行补一行检验行并把链补上:
            //      · 同物料已有检验行 ⇒ 只把本次数量加回那一行的「送检数量」(暂收→检验的口径就是按物料合并);
            //      · 没有 ⇒ 插一行,共享字段照镜像同款带过去,检验侧自有列(合格数量等)留空等人填。
            syncInspAddMissingRows(no, tno, user);
        }
    }

    /**
     * 「暂收新增行 → 检验单补行」(2026-12-04)。
     *
     * <p>补的是**在检验单里还没有链**的暂收行;已经同步过的行由调用方那段 UPDATE 负责。
     * 数量口径:暂收行的「数量」= 本次送检量 ⇒ 检验行「送检数量」+同样数值、链占用同值
     * (与生单那一刻 {@code linkBatch} 的写法一致,后续"已生单量"的计算才能闭合)。
     *
     * <p>同物料合并:来料检验单的行是**按物料合并**的(送礼暂收可能拆成"正常行 + 赠品行"两行),
     * 故同物料已有检验行时不再新插行,直接把数量累加回「送检数量」——
     * 与 {@code PushGenerateHandler} 的 {@code mergeByMaterial} 同口径。
     */
    private void syncInspAddMissingRows(String slNo, String inspNo, String user) {
        List<Map<String, Object>> orphans = jdbc.queryForList(
                "SELECT s.id, s.物料编码, s.物料名称, s.规格型号, s.物料描述, s.数量, s.箱数, s.日期,"
                        + " s.计量单位, s.单价, s.采购订单行号, s.采购单号, s.批次号, s.现存量, s.备注, s.结案"
                        + " FROM sl_recv_detail s"
                        + " WHERE s.单据编号 = ? AND ISNULL(s.asp_cancel,'N') <> 'Y'"
                        + "   AND NOT EXISTS (SELECT 1 FROM form_flow_link l"
                        + "        WHERE l.source_panel_code = 'QC_RECV' AND l.target_panel_code = 'QC_INSP'"
                        + "          AND l.target_form_no = ? AND l.link_status = 'ACTIVE'"
                        + "          AND l.source_line_key = s.单据编号 + N'#' + CAST(s.id AS nvarchar(20)))"
                        + " ORDER BY s.id", slNo, inspNo);
        if (orphans.isEmpty()) return;
        // 沿用本单已有的批次键/批次号,免得补出来的链跟别的行不同源
        Map<String, Object> carried = new HashMap<>();
        List<Map<String, Object>> any = jdbc.queryForList(
                "SELECT TOP 1 batch_id, batch_no FROM form_flow_link"
                        + " WHERE source_panel_code='QC_RECV' AND source_form_no=? AND target_panel_code='QC_INSP'"
                        + " ORDER BY id DESC", slNo);
        if (!any.isEmpty()) carried = any.get(0);
        List<VoucherFlowService.BatchLine> newLinks = new ArrayList<>();
        for (Map<String, Object> s : orphans) {
            double qty = numOf(s.get("数量"));
            if (qty <= 1e-9) continue;
            String material = str(s.get("物料编码"));
            Integer existTgt = null;
            try {
                List<Integer> hit = jdbc.queryForList(
                        "SELECT TOP 1 id FROM qc_insp_detail WHERE 单据编号 = ? AND ISNULL(物料编码,N'') = ?"
                                + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", Integer.class, inspNo, material);
                if (!hit.isEmpty()) existTgt = hit.get(0);
            } catch (Exception e) {
                log.warn("[暂收→检验补行] 查同物料检验行失败 暂收={} 检验={} 物料={} : {}", slNo, inspNo, material, e.getMessage());
            }
            if (existTgt != null) {
                jdbc.update("UPDATE qc_insp_detail SET 送检数量 = ISNULL(送检数量,0) + ?, 数量 = ISNULL(数量,0) + ?,"
                                + " asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?", qty, qty, user, existTgt);
                log.info("[暂收→检验补行] {} 新增行 物料[{}] 并入检验行 id={}(数量 +{})", slNo, material, existTgt, qty);
            } else {
                Map<String, Object> cols = new LinkedHashMap<>();
                cols.put("单据编号", inspNo);
                cols.put("物料编码", material);
                cols.put("物料名称", s.get("物料名称"));
                cols.put("规格型号", s.get("规格型号"));
                cols.put("物料描述", s.get("物料描述"));
                cols.put("数量", qty);
                cols.put("送检数量", qty);
                cols.put("箱数", s.get("箱数"));
                cols.put("计量单位", s.get("计量单位"));
                cols.put("单价", s.get("单价"));
                cols.put("采购订单行号", s.get("采购订单行号"));
                cols.put("采购单号", s.get("采购单号"));
                cols.put("批次号", s.get("批次号"));
                cols.put("现存量", s.get("现存量"));
                cols.put("备注", s.get("备注"));
                cols.put("结案", s.get("结案"));
                cols.put("asp_user1", user);
                cols.put("asp_time1", LocalDateTime.now());
                Object newId = insertRow("qc_insp_detail", cols, user);
                existTgt = newId instanceof Number n ? n.intValue() : null;
                log.info("[暂收→检验补行] {} 新增行 物料[{}] 在检验单 {} 补新行 id={}", slNo, material, inspNo, existTgt);
            }
            if (existTgt == null) continue;
            newLinks.add(new VoucherFlowService.BatchLine(
                    slNo + "#" + s.get("id"), inspNo + "#" + existTgt, material, qty, qty));
        }
        if (!newLinks.isEmpty()) {
            String batchNo = carried.isEmpty() ? null : str(carried.get("batch_no"));
            Integer batchId = carried.isEmpty() || !(carried.get("batch_id") instanceof Number bn) ? null : bn.intValue();
            // 直接写 form_flow_link(与 VoucherFlowService.linkBatch 同一条 INSERT)。
            // 不注入 VoucherFlowService 是刻意的:该类被 PushGenerateHandler 注入、而后者又反过来调本类,
            // 再加一条本类→它的构造依赖会绕成环;SQL 就这一句,就地写更安全。
            for (VoucherFlowService.BatchLine nl : newLinks) {
                jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                                + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                                + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                                + " VALUES ('QC_RECV', ?, ?, 'QC_INSP', ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)",
                        slNo, nl.sourceLineKey(), inspNo, nl.targetLineKey(), nl.inventoryCode(),
                        nl.sourceQty(), nl.qty(), batchNo, batchId, user);
            }
        }
    }

    /** form_flow_link 行键(单号#行表id)解析行表 id;格式不符返回 null */
    private Integer lineKeyIdOf(Object lineKey) {
        if (lineKey == null) return null;
        String s = String.valueOf(lineKey);
        int at = s.indexOf('#');
        if (at < 0 || at == s.length() - 1) return null;
        try {
            return Integer.valueOf(s.substring(at + 1));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** 归档标记:yj_doc_status.archived='Y'(已归档优先级:已作废>已中止>已审核>审批中>已归档>草稿);
     *  archived_at 仅首次归档写入(CASE 保首次),修改后再归档不覆盖——查询单据的时间区间口径。
     *  2026-09-12 口径反转:归档同时写审核人 shr(首次,CASE 保首审)——此前归档不写 shr,
     *  管理员保存归档的单据纸面「审核人」栏空白、列表无「已审批」角标,文控审计上说不通;
     *  再归档保留首审人,历次再归档经手人看 yj_doc_modify_log.rearchive_by。 */
    private void markArchived(String panelCode, String no, String user) {
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                + "WHEN MATCHED THEN UPDATE SET archived = 'Y', pending = 'N', canceled = 'N', "
                + "shr = CASE WHEN t.shr IS NULL THEN ? ELSE t.shr END, "
                + "shsj = CASE WHEN t.shsj IS NULL THEN GETDATE() ELSE t.shsj END, "
                + "archived_at = CASE WHEN t.archived_at IS NULL THEN GETDATE() ELSE t.archived_at END, update_at = GETDATE() "
                + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, archived, pending, canceled, shr, shsj, archived_at, update_at) "
                + "VALUES (s.panel_code, s.doc_no, 'Y', 'N', 'N', ?, GETDATE(), GETDATE(), GETDATE());",
                panelCode, no, user, user);
        // 四个受控文件:归档即**本文件受控**(2026-09-30 用户口径「受控按文件」)。
        // 需求原文(《产品开发系统需求汇总》5.1):「保存/提交 → 提交后审批 → 审批后自动受控」。
        markFileControlled(panelCode, no, user);
        // 产品信息表归档 ⇒ BOM 明细同步写入物料清单(mate)。
        // 挂在这里是因为 markArchived 是**唯一的归档入口**:保存即归档 / 审批通过 /
        // 二级审批通过 / 再归档,四条路最后都汇到本方法 —— 挂别处必漏。
        if ("RD_PROD_INFO".equals(panelCode)) {
            // 2026-10-30 用户口径:「产品信息表处于审批的时候,物料清单是草稿状态;
            //   审批通过归档的时候物料清单也同时归档」⇒ 同步行数据时按 archived=true 写状态。
            syncProdBomToMaterialList(no, user, true);
        }
        // 工艺清单归档 ⇒ 基础数据清单(2026-11-18 用户口径「只要已归档状态的内容即可」):
        //   · 组装工艺清单  → 组装物料清单(ASM_BOM / bs_asm_bom)
        //   · 烧结工艺清单 / X烧结工艺清单 → 混料物料清单(MIX_BOM / bs_mix_bom)
        // 挂在这里的理由同上面产品信息表那条:markArchived 是**唯一的归档入口**
        // (保存即归档 / 审批通过 / 二级审批通过 / 再归档 四条路最后都汇到本方法 —— 挂别处必漏)。
        // 同步内部自吞异常并记 warning:归档是业务主流程,不能因基础数据没写进去而卡住单据。
        if (ProcBomArchiveSyncService.PANEL_ASM_PROC.equals(panelCode)) {
            procBomSync.syncAsmProc(no, user);
        } else if (ProcBomArchiveSyncService.PANEL_MOLD_PROC.equals(panelCode)
                || ProcBomArchiveSyncService.PANEL_X_SINTER.equals(panelCode)) {
            procBomSync.syncSinterProc(panelCode, no, user);
        }
    }

    /**
     * 把「这个产品对应的那张物料清单」标成已归档。
     *
     * <p>物料清单(WLBOM)在这套流程里是产品信息表的**从属单据**:它不自己走审批,
     * 状态完全跟随产品信息表(2026-10-30 用户口径)。所以这里不走 {@link #markArchived}
     * (那条路还会顺带做受控/文件受控等文件类面板的事),只写状态位。
     */
    private void markMaterialListArchived(String prodNo, String user) {
        try {
            jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?)) AS s(doc_no) "
                            + "ON t.panel_code = 'WLBOM' AND t.doc_no = s.doc_no "
                            + "WHEN MATCHED THEN UPDATE SET archived = 'Y', pending = 'N', saved = 1, "
                            + "shr = CASE WHEN t.shr IS NULL THEN ? ELSE t.shr END, "
                            + "shsj = CASE WHEN t.shsj IS NULL THEN GETDATE() ELSE t.shsj END, "
                            + "archived_at = CASE WHEN t.archived_at IS NULL THEN GETDATE() ELSE t.archived_at END, "
                            + "update_at = GETDATE() "
                            + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, archived, pending, saved, shr, shsj, archived_at, update_at) "
                            + "VALUES ('WLBOM', s.doc_no, 'Y', 'N', 1, ?, GETDATE(), GETDATE(), GETDATE());",
                    prodNo, user, user);
        } catch (Exception e) {
            log.warn("[BOM→物料清单] 物料清单 {} 归档标记失败(不影响产品信息表归档): {}", prodNo, e.toString());
        }
    }

    /**
     * 把物料清单退回**草稿**(产品信息表还在审批 / 被退回时)。
     * 与 {@link #markMaterialListArchived} 对称:只动状态位,不碰行数据。
     */
    private void markMaterialListDraft(String prodNo, String user) {
        try {
            jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?)) AS s(doc_no) "
                            + "ON t.panel_code = 'WLBOM' AND t.doc_no = s.doc_no "
                            + "WHEN MATCHED THEN UPDATE SET archived = NULL, pending = 'N', saved = 1, update_at = GETDATE() "
                            + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, archived, pending, saved, update_at) "
                            + "VALUES ('WLBOM', s.doc_no, NULL, 'N', 1, GETDATE());",
                    prodNo);
        } catch (Exception e) {
            log.warn("[BOM→物料清单] 物料清单 {} 退回草稿失败: {}", prodNo, e.toString());
        }
    }

    /**
     * 产品信息表归档时,把它的 BOM 明细同步成一张**物料清单**。
     *
     * <p>用户口径(2026-10-29):「产品信息表的BOM明细在产品信息表归档之后,同时保存到物料清单
     * 里面去」;问「重复归档怎么处理」选 B:「覆盖更新,这个是因为产品编号是唯一的,
     * 如果BOM更新了,就根据这个产品编号重新覆盖原来的BOM就行了」。
     *
     * <p><b>覆盖语义</b>(与需求逐条对应):
     * <ul>
     *   <li>定位键 = <b>产品编号</b>(物料清单表头 m_no 存的也是产品编号)—— 同编号重新归档时
     *       先删掉该编号的旧子件行,再写新的一批 ⇒ 物料清单里永远只有**一张**该产品的单,
     *       BOM 改了就是覆盖,不会出现第二张;</li>
     *   <li>产品编号改过名(旧号 → 新号):本次归档只按**新号**写;
     *       旧号那张不在本方法处理范围(它对应的是另一次归档,由那次的状态负责),
     *       不在归档热路径上做"清理孤儿"这种不可逆动作。</li>
     * </ul>
     *
     * <p><b>字段映射</b>(mate 的物理列 → 产品信息表的数据键):
     * <pre>
     *   m_no   物料清单号     ← 产品编号
     *   m_date 单据日期       ← 单据日期
     *   wzdm1  物料代码(表头) ← 产品编号(原实现里 wzdm1 ≡ m_no,实测 24/24 相等)
     *   wzmc1  物料名称(表头) ← 产品名称
     *   wzdm2  子件代码       ← 明细 物料编号
     *   wzmc2  子件名称       ← 明细 物料名称
     *   gg2    规格型号       ← 明细 尺寸规格
     *   bzl    标准用量       ← 明细 数量
     * </pre>
     * 规格书「从物料清单引用」读的就是这几个键(见前端 recordSheetPanels 的 mate 分支),
     * 两边口径必须一致 —— 改这里要同步改那边。
     *
     * <p><b>为什么不抛异常</b>:BOM 写失败只记 warning。归档是业务主流程,让它因为
     * "物料清单没写进去"而失败,单子会卡在未归档(比不同步更糟);而物料清单可随时靠
     * 重新归档重算 —— 幂等,补得回来。
     */
    private String syncProdBomToMaterialList(String no, String user, boolean archived) {
        String prodNoOut = null;
        try {
            if (no == null || no.isBlank()) return null;
            PanelRegistry.PanelDef def = registry.panel("RD_PROD_INFO");
            if (def == null) return null;
            String headTbl = def.headTable();
            String dtlTbl = def.lineTable();   // PanelDef 里明细表叫 lineTable(不是 detailTable)
            if (headTbl == null || headTbl.isBlank() || dtlTbl == null || dtlTbl.isBlank()) return null;

            // ── 表头:产品编号(定位键)/ 单据日期 / 产品名称 ──
            java.util.List<java.util.Map<String, Object>> heads = jdbc.queryForList(
                    "SELECT TOP 1 [产品编号], [产品名称], [单据日期] FROM [" + headTbl + "] WHERE ["
                            + def.groupCol() + "] = ?", no);
            if (heads.isEmpty()) return null;
            java.util.Map<String, Object> h = heads.get(0);
            String prodNo = safeStr(h.get("产品编号"));
            if (prodNo.isBlank()) {
                log.warn("[BOM→物料清单] 产品信息表 {} 没有产品编号,跳过同步(物料清单以产品编号为准)", no);
                return null;
            }

            // ── 明细:物料编号 / 物料名称 / 尺寸规格 / 数量 ──
            java.util.List<java.util.Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT [物料编号],[物料名称],[尺寸规格],[数量] FROM [" + dtlTbl + "] WHERE ["
                            + def.groupCol() + "] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY [序号]", no);
            if (rows.isEmpty()) {
                log.info("[BOM→物料清单] 产品信息表 {} (产品编号 {}) 没有 BOM 明细,跳过同步", no, prodNo);
                return null;
            }

            // ── 覆盖更新:先清该产品编号的旧子件(mate 一行 = 一个子件,表头信息重复携带)──
            int del = jdbc.update("DELETE FROM [mate] WHERE [m_no] = ?", prodNo);

            Object mDate = h.get("单据日期");
            String prodName = safeStr(h.get("产品名称"));
            int ins = 0;
            for (java.util.Map<String, Object> r : rows) {
                String subCode = safeStr(r.get("物料编号"));
                if (subCode.isBlank()) continue;
                jdbc.update("INSERT INTO [mate] ([m_no],[m_date],[wzdm1],[wzmc1],[wzdm2],[wzmc2],[gg2],[bzl],"
                                + "[asp_user1],[asp_time1],[asp_cancel]) VALUES (?,?,?,?,?,?,?,?,?,GETDATE(),'N')",
                        prodNo, mDate, prodNo, prodName,
                        subCode, safeStr(r.get("物料名称")), safeStr(r.get("尺寸规格")), safeNum(r.get("数量")), user);
                ins++;
            }
            log.info("[BOM→物料清单] 产品信息表 {} → 物料清单 {} :覆盖 {} 行、写入 {} 行",
                    no, prodNo, del, ins);
            // 状态跟随产品信息表:归档时=已归档,保存(还在审批)时=草稿(2026-10-30 用户口径)
            if (archived) markMaterialListArchived(prodNo, user); else markMaterialListDraft(prodNo, user);
            prodNoOut = prodNo;
        } catch (Exception e) {
            // 不抛:归档主流程优先(见方法注释)
            log.warn("[BOM→物料清单] 产品信息表 {} 同步失败(归档已照常完成):{}", no, e.getMessage());
        }
        return prodNoOut;
    }

    /** 安全取字符串(空/null → "") —— 注意与类里已有的 {@link #str(Object)}(返回 null)区分:
     *  本方法给「拼 SQL 值 / 判空」用,返回空串更省心;那个给「有值才写」用。 */
    private static String safeStr(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    /** 安全取数值(文本"2"→2.0;空/非数字 → null,不伪造 0) */
    private static Double safeNum(Object v) {
        String s = safeStr(v);
        if (s.isEmpty()) return null;
        try { return Double.valueOf(s); } catch (NumberFormatException e) { return null; }
    }

    /**
     * 四个受控文件归档时写「是否受控 / 受控日期」(2026-09-30)。
     * 落点 = 该面板头表**备用列池的 备用1/备用2**(零 DDL,依
     * docs/design/动态字段扩展-备用列池-V1.0.md;四张表各用各自的两列,互不影响),
     * 字段登记见 tools/migrate-rd-file-controlled-2026-09-30.sql。
     *
     * 为什么按文件而不是按产品:需求流程图里"审批后自动受控"只挂在 5.1 规格书这一步上,
     * 说的是**这个文件**走完审批就受控;原先产品文件列表那两列是"4 份全归档 ⇒ 整产品受控"
     * 的产品级派生,一个文件卡住会让另外三个已审批的文件也显示未受控。
     * 非四文件面板 / 表或列缺失时静默跳过(记 warning),不影响归档主流程。
     */
    private void markFileControlled(String panelCode, String no, String user) {
        // 同族模板(X烧结)归档后同样要盖「受控」——它和烧结工艺清单是同一份文件的两种模板
        if (panelCode == null || !DevTaskService.isDevFilePanel(panelCode)) return;
        try {
            PanelRegistry.PanelDef def = registry.panel(panelCode);
            String tbl = def.headTable();
            if (tbl == null || tbl.isBlank() || !tableCols(tbl).contains("备用1")) return;
            jdbc.update("UPDATE [" + tbl + "] SET 备用1 = N'是', 备用2 = CONVERT(nvarchar(20), GETDATE(), 120),"
                            + " asp_user2 = ?, asp_time2 = GETDATE() WHERE [" + def.groupCol() + "] = ?",
                    user, no);
        } catch (Exception e) {
            log.warn("[受控] 写受控标记失败 panel={} no={}: {}", panelCode, no, e.getMessage());
        }
    }

    /**
     * 明细「行序」自动补号(2026-11-04,用户报障「组装物料清单保存不了/新增两行报唯一键冲突」)。
     *
     * <p>病根:{@code bs_asm_bom} 上有过滤唯一索引
     * {@code uq_bs_asm_bom_doc_line(单据编号, 行序) WHERE asp_cancel<>'Y'},而前端「新增数据」
     * 建的新行 行序 恒为默认值 0(该字段 editable=0、界面不提供录入)⇒ 同一张单加两行 = 两个 0,
     * 保存时先插入第一行成功、第二行必撞索引。
     *
     * <p>口径:只给**没有 id 的新行**按提交顺序补号(基线 = 该单存活行的 MAX(行序)),既有行一律不动。
     * <b>不能整单重排</b>:把存量行压缩成 1..N 会先写新值,而旧值此刻还被**尚未软删的旧行**占着
     * ({@code softDeleteMissing} 在 upsert 之后才执行),唯一索引上会瞬时冲突;只往上加号则永远
     * 落在已占用区间之外,而且删行留下的空号无害(索引只要求不重复)。
     *
     * <p>通用实现(不写死面板码):仅当「面板登记了 行序 字段 + 行表真有该列」才执行。
     * ⚠ 2026-11-04 复核更正:实际命中**两个**面板 —— ASM_BOM(行序=列 行序)与
     * WLBOM(物料清单,行序字段物理列 {@code xc},行表 mate 有 xc+asp_cancel)。
     * 对 WLBOM 同样只是「给新行补递增号」:mate 没有 (m_no,xc) 唯一索引、补号只影响排序值,
     * 不改变保存结果(复核时 mate 0 行,无实害)。此句以前写成「全库只有 ASM_BOM…零影响」,不准确。
     *
     * <p>基线取不到(查询异常)时不阻断保存:退化为「只用提交载荷里的既有行抬升 max」——
     * 正常整单提交时载荷就带全部既有行,补号结果与查库一致;只有「部分提交 + 库查询同时失败」这种
     * 双重异常才可能出现与库里旧行撞号,由唯一索引兜底报错(此时保存本来就该失败,不必掩盖)。
     */
    private void assignNewLineSeq(PanelRegistry.PanelDef def, List<Map<String, Object>> items, String no) {
        if (def == null || items == null || items.isEmpty() || no == null) return;
        if (def.lineTable() == null || def.lineTable().isBlank()
                || def.groupCol() == null || def.groupCol().isBlank()) return;
        PanelRegistry.FieldDef seq = def.byLabel("行序");
        if (seq == null || !tableCols(def.lineTable()).contains(seq.col())) return;
        int max = 0;
        try {
            Integer dbMax = jdbc.queryForObject(
                    "SELECT ISNULL(MAX([" + seq.col() + "]), 0) FROM " + def.lineTable()
                            + " WHERE [" + def.groupCol() + "] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'",
                    Integer.class, no);
            max = dbMax == null ? 0 : dbMax;
        } catch (Exception e) {
            // 取不到基线就按 0 起补号:行序只影响排序/唯一性,不能因为一次查询异常把整单保存搞挂
            log.warn("[行序] 取存量最大值失败,按 0 起补号 panel={} no={}: {}", def.code(), no, e.getMessage());
        }
        for (Map<String, Object> item : items) {
            if (item == null) continue;
            Object id = item.get("id");
            boolean existing = id != null && !String.valueOf(id).isBlank();
            if (existing) {
                // 既有行(判据与 upsertLineRows 一致)只参与基线抬升:前端改大过的 行序 不能被新行撞上
                max = Math.max(max, intValueOf(item.get(seq.label())));
            } else {
                max = max + 1;
                item.put(seq.label(), max);
            }
        }
    }

    /**
     * 采购订单明细「行号」自动补号(2026-11-28)。
     *
     * <p><b>为什么要有</b>:这里的「行号」= 金蝶采购订单的**分录序号 seq** —— 下游
     * 「送料暂收单 → 来料检验单 → 采购入库单」靠 `行号 → 采购订单行号 → 源单行号` 逐站带下来,
     * 转ERP 时作 `src_seq` 精确挂到订单行。金蝶同步进来的订单行天然带 seq,但 **MES 手工新建的
     * 采购订单行「行号」是空的**(测试账套 `PO-2026-11-0013`、正式库 4804 行里有 88 行空)⇒
     * 整条链一路空到入库行 ⇒ 转ERP 不带 `src_seq`,金蝶只能按物料自己匹配订单行
     * (同一订单里同物料多行时会挂错行)。
     *
     * <p><b>口径</b>:只给**新增行**补号,既有行一律不动;基线 = 该单现有最大行号(查不到时按本次
     * 载荷里的既有值抬升),不与已占用号重复;补号失败不阻断保存(行号只影响挂单精度)。
     */
    private void assignPoLineNo(PanelRegistry.PanelDef def, List<Map<String, Object>> items, String no) {
        if (def == null || !"PU_ORDER".equals(def.code())) return;
        if (items == null || items.isEmpty() || no == null || no.isBlank()) return;
        if (def.lineTable() == null || def.lineTable().isBlank()
                || def.groupCol() == null || def.groupCol().isBlank()) return;
        PanelRegistry.FieldDef f = def.byLabel("行号");
        if (f == null || !tableCols(def.lineTable()).contains(f.col())) return;
        int max = 0;
        try {
            Integer dbMax = jdbc.queryForObject(
                    "SELECT ISNULL(MAX(TRY_CAST([" + f.col() + "] AS int)), 0) FROM " + def.lineTable()
                            + " WHERE [" + def.groupCol() + "] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'",
                    Integer.class, no);
            max = dbMax == null ? 0 : dbMax;
        } catch (Exception e) {
            log.warn("[采购订单行号] 取存量最大值失败 panel={} no={}: {}", def.code(), no, e.getMessage());
        }
        for (Map<String, Object> item : items) {
            if (item == null) continue;
            Object id = item.get("id");
            boolean existing = id != null && !String.valueOf(id).isBlank();
            int shown = intValueOf(item.get(f.label()));
            if (existing || shown > 0) {
                max = Math.max(max, shown);       // 既有行/前端已填号:只抬升基线,绝不改写
            } else {
                max = max + 1;
                item.put(f.label(), max);
            }
        }
    }

    /** 整数键解析(行序/加工顺序这类):兼容 Integer/Long/Double/String;空白/非法按 0 */
    private static int intValueOf(Object v) {        if (v == null) return 0;
        if (v instanceof Number n) return n.intValue();
        String s = String.valueOf(v).trim();
        if (s.isEmpty()) return 0;
        try {
            return Integer.parseInt(s);
        } catch (NumberFormatException e) {
            try { return (int) Double.parseDouble(s); } catch (NumberFormatException ignored) { return 0; }
        }
    }

    /**
     * 误删护栏:库里**已有有效明细行**、而本次保存的载荷里**一行明细都没有** ⇒ 拒绝保存。
     *
     * <p>为什么要拦:保存走 {@link #upsertLineRows} → {@link #softDeleteMissing},口径是
     * 「本次载荷里没有的行 = 用户删掉的行」⇒ 空载荷会把剩下的行**全部软删**(asp_cancel='Y'),
     * 单据当场变成"有表头没有明细"的空单。这不是业务意图,而是界面误操作/半截载荷造成的
     * (2026-11-18 组装物料清单 6 行子件消失、2026-12-05 来料检验单两张空单)。</p>
     *
     * <p>覆盖范围:**全部单据面板**(2026-12-05 起不再按面板列名单)。档案面板不走本方法
     * (走 {@code saveArchive},其"改动行提交"本身不做"缺席即删除"推断)。</p>
     *
     * <p>不拦的情况(有意放开):
     * <ul>
     *   <li>库里本来就没有有效行(新建草稿 / 之前已删空)⇒ 存量 0,拦它没有意义;</li>
     *   <li>{@code 编号} 为空(新建单据)⇒ 那是 directAdd 建空白草稿的分支,在更早处已 return。</li>
     * </ul>
     * 真要作废整张单据请用「删除单据」({@code voidDoc}),别用"删空明细"来表达。</p>
     */
    private void ensureDetailNotEmptied(PanelRegistry.PanelDef def, List<Map<String, Object>> items, String no) {
        if (items != null && !items.isEmpty()) return;
        if (no == null || no.isBlank()) return;
        if (def.lineTable() == null || def.groupCol() == null) return;
        Integer existing;
        try {
            existing = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM [" + def.lineTable() + "] WHERE [" + def.groupCol() + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, no);
        } catch (Exception e) {
            // 表/列不存在等结构问题不该把保存打死(与既有护栏同口径:护栏自身出错就放行)
            log.warn("[空明细护栏] 计数失败,放行:面板={} 单号={} 原因={}", def.code(), no, e.toString());
            return;
        }
        if (existing == null || existing <= 0) return;
        throw new IllegalArgumentException("明细为空，已拒绝保存：" + def.name() + " " + no
                + " 现有 " + existing + " 行明细，空明细会把它们全部删掉（这是不可逆的）。"
                + "如确需作废整张单据，请用「删除单据」；要删个别行请逐行删除（删到 0 行会被本护栏拦住）。");
    }

    /** 行表 upsert:有 id 更新,无 id 插入(回填自增 id),缺席行软删(asp_cancel='Y') */
    private void upsertLineRows(PanelRegistry.PanelDef def, List<Map<String, Object>> items,
                                String no, Map<String, String> l2c, String user) {
        upsertLineRows(def, items, no, l2c, user, java.util.Set.of());
    }

    /** 同上;{@code protectIds} = 本次载荷**没带**、但也不许软删的行(内部样品单里别人的行)。 */
    private void upsertLineRows(PanelRegistry.PanelDef def, List<Map<String, Object>> items,
                                String no, Map<String, String> l2c, String user,
                                java.util.Set<String> protectIds) {
        Set<Object> liveIds = new HashSet<>();
        // 明细派生列(金额/含税单价/含税金额/税额/折扣金额/总重/损耗率…)在**落库前**由服务端重算一遍。
        // 改前只有前端在改单元格时算 ⇒ 生单(来料检验单审核自动生成采购入库单等)与保存两条路径
        // 写进去的都是源单原值或空值,库里长期存在"有量有价、金额为空"的行(2026-10-05 实测
        // bl_purchase_in 128/269 行)。规则与前端同一份(见 CalcRuleService)。
        List<CalcRuleService.Rule> calcRules = calcRuleService.rulesFor(def);
        SpecDetailOrder specOrder = "RD_SPEC_DOC".equals(def.code()) ? new SpecDetailOrder() : null;
        for (Map<String, Object> item : items) {
            // 2026-11-09:数量先按**该行计量单位**向下取整(个/卷=整数、kg/米=3 位),
            // 再跑派生列(金额=数量×单价)—— 顺序反了会按未取整的数量算金额。
            unitQty.normalizeRow(item);
            calcRuleService.applyRules(calcRules, item);
            Object id = item.get("id");
            // 更新口径:清空一格的空串要落成 NULL(否则"删成空再保存会变回原值");插入时再把 null 去掉
            Map<String, Object> cols = labelsToCols(def.fields(), item, true);
            // 行表没有的列不参与行 upsert:参照带回按同名标签回填(如表头 place 的 数据来源 被
            // INV 存货行带入明细),拼进 INSERT/UPDATE 即 207;单表式列全在行表,此处为空操作
            cols.keySet().retainAll(tableCols(def.lineTable()));
            if (specOrder != null) specOrder.assign(cols);
            cols.put(def.groupCol(), no);
            if (id != null && !String.valueOf(id).isBlank()) {
                liveIds.add(id);
                updateRow(def.lineTable(), def.pkCol(), id, cols, user);
            } else {
                Object newId = insertRow(def.lineTable(), withoutNulls(cols), user);
                if (newId != null) liveIds.add(newId);
            }
        }
        // 缺席行软删:本单中不在 liveIds 的存活行 -> asp_cancel='Y'
        // (protectIds = 本次载荷没带、但也不许软删的行:内部样品单里"别人的行",行级保存状态不互通)
        for (String pid : protectIds) {
            if (pid == null || pid.isBlank()) continue;
            try { liveIds.add(Long.valueOf(pid)); } catch (NumberFormatException ignore) { liveIds.add(pid); }
        }
        softDeleteMissing(def.lineTable(), def.groupCol(), no, def.pkCol(), liveIds, user);
    }

    /** 把 group 下不在 keepIds 的存活行软删 */
    private void softDeleteMissing(String table, String groupCol, String groupVal, String pk,
                                   Set<Object> keepIds, String user) {
        StringBuilder sql = new StringBuilder("UPDATE " + table + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                + " WHERE " + groupCol + " = ? AND ISNULL(asp_cancel,'N')<>'Y'");
        List<Object> args = new ArrayList<>(List.of(user, groupVal));
        if (!keepIds.isEmpty()) {
            sql.append(" AND ").append(pk).append(" NOT IN (")
                    .append(String.join(",", keepIds.stream().map(x -> "?").toList())).append(")");
            args.addAll(keepIds);
        }
        jdbc.update(sql.toString(), args.toArray());
    }

    /** 头表 upsert(头行式):按 group_col 定位 */
    private void upsertHeadRow(PanelRegistry.PanelDef def, Map<String, Object> head, String no, String user) {
        List<PanelRegistry.FieldDef> fields = def.fieldsAt("header");
        // 2026-11-09:表头若带单位列(如检验单的 检验数量 + 计量单位),数量按单位精度向下取整;
        // 没有单位列的表头原样不动(UnitQtyNormalizer 内部判空)
        unitQty.normalizeRow(head);
        // 更新口径:清空一格的空串要落成 NULL(2026-11-06,见 labelsToCols 的说明);插入前再剥掉 null
        Map<String, Object> cols = labelsToCols(fields, head, true);
        // 新建默认值:主保存路径也要补(2026-10-29 用户报障「两个审核人没显示出来」的真因之一)。
        // 原先 putHeadDefaults 只挂在**空白草稿分支**(directAdd),而「新增 → 填数据 → 保存」
        // 走的是本方法 ⇒ 那两格默认值从来没写进去过。这里补上,口径同款:只填空列,不覆盖已有值。
        putHeadDefaults(def, def.headTable(), cols);
        if (DocEditService.applies(def.code())) cols.remove(def.groupCol());
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + def.headTable() + " WHERE " + def.groupCol() + " = ?",
                Integer.class, no);
        if (existing != null && existing > 0) {
            updateRow(def.headTable(), "id", null, cols, user, def.groupCol(), no);
        } else {
            Map<String, Object> ins = withoutNulls(cols);
            ins.put(def.groupCol(), no);
            if (DocEditService.applies(def.code()) && def.dateCol() != null && tableCols(def.headTable()).contains(def.dateCol()))
                ins.putIfAbsent(def.dateCol(), LocalDate.now());
            insertRow(def.headTable(), ins, user);
        }
    }

    /**
     * 档案保存(三种口径,按客户端声明分流)。
     *
     * <p><b>① 改动行提交(推荐;2026-10-03 用户口径「修改提交改动行」)</b>:{@code 只提交改动行=true}
     * —— 前端只把**与载入基线不同**的行发上来,后端逐行 upsert;删除**只认**显式 {@code 作废行id}
     * 列表,不做任何"缺席即删除"推断。几千行的商品档案从此每次保存只写改过的那几行。
     *
     * <p><b>② 整档提交</b>:{@code 档案全量=true} —— 客户端确实提交了整档且未截断时,缺席行 = 已删除。
     *
     * <p><b>③ 都没声明</b>(旧客户端/其它调用方):只 upsert 提交行,**不删任何行**,并在返回里带
     * {@code 未全量跳过软删: N} 让前端如实提示。
     *
     * <p>🔴 为什么 ③ 这层护栏必须有(2026-10-03 事故):档案面板列表查询**带条件**(查询字段 condition /
     * 模糊搜索 keyword / 高级筛选)时后端只回**子集**,前端若把子集当整档提交,"缺席=删除"就会把
     * 没被筛出来的行全删掉 —— 实测正式库「商品」一次保存软删 3873/3874 行
     * (yj_archive_change_log id=8 removedRows=3873),而金蝶同步按外部指纹跳过未变更商品、不会自愈。
     *
     * <p><b>④ 新增行闸门 —— 与前端「新增数据」按钮显隐同源的二道闸(2026-11-19)</b>:
     * 提交里只要出现**无 id 的行**(= 插入新行),就要求当前登录角色在该面板持有「新增保存」({@code add})
     * 词,否则 403({@link PanelPermissionService#hasAnyPerm})。前端 {@code PanelxList} 的绿色
     * 「+ 新增数据」按钮读的是同一份 {@code yj_role_panel.perms},本层专防"绕过界面直调
     * /api/px/callButton"——只靠前端 v-if,拿 token 直接打接口照样能把行塞进库。
     * 带 id 的行(改已有行)不在此闸门内:{@code modify}(申请修改)与 {@code add} 各管一段。
     */
    private Map<String, Object> saveArchive(PanelRegistry.PanelDef def, List<Map<String, Object>> items, String user,
                                            Map<String, Object> buttonParam, Map<String, Object> formData) {
        // ══ 「新增保存」(add)词的二道闸(2026-11-19,与前端按钮显隐**同源**)══
        // 前端 PanelxList 的绿色「+ 新增数据」按钮,显隐读 user.panelPerms[panelCode] 的 add 词
        // (core/auth/panelAccess.canPanelDo → canAddDetailRow)。这里在**落库前**再判一次:
        // 用户口径「取消该面板的『新增保存』后按钮应消失;后端也不能靠直调接口绕过」——
        // 少了这一层,不带界面直接 POST /api/px/callButton(buttonName=保存/保存新增)就能把新行塞进库。
        // 判据:行对象 id 为空 = 插入新行(insertRow 分支)⇒ 必须持有该面板 add 词;
        //       带 id = 改已有行(编辑/申请修改场景,归 modify 管,不属「新增保存」范畴,放行)。
        // 只判 add、不拿 modify 兜底 —— 两个词各管一段:modify 管"改已有行",add 管"加新行"。
        // 管理员由 PanelPermissionService.hasAnyPerm 恒真;无登录态(system)按无权限处理,
        // 而 saveArchive 只由用户点保存/保存新增触发,不受影响。
        boolean hasNewRow = items.stream().anyMatch(it -> {
            Object id = it == null ? null : it.get("id");
            return id == null || String.valueOf(id).isBlank();
        });
        if (hasNewRow && !panelPermissionService.hasAnyPerm(def.code(), "add")) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "当前角色无该面板「新增保存」权限，不能新增数据行");
        }
        boolean patchMode = buttonParam != null && truthy(buttonParam.get("只提交改动行"));
        boolean archiveFullLoad = !patchMode && buttonParam != null && truthy(buttonParam.get("档案全量"));
        List<Object> removeIds = patchMode ? idListOf(formData == null ? null : formData.get("作废行id")) : List.of();
        if (MaterialSubstituteService.PANEL.equals(def.code())) {
            if (items.stream().anyMatch(row -> row.get("id") != null && !row.get("id").toString().isBlank()))
                panelPermissionService.requireAnyPerm(def.code(), "修改", "modify");
            if (!removeIds.isEmpty() || archiveFullLoad)
                panelPermissionService.requireAnyPerm(def.code(), "删除", "del");
            substitutes.prepare(items);
        }
        // 数据量护栏(2026-09-16):只对"缺席即删除"的口径成立(全量提交被截断 ⇒ 会误删未加载行);
        // 改动行提交不做缺席推断,成千上万行的档案也能改一行存一行,故不设上限。
        if (archiveFullLoad) {
            Integer live = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM " + def.lineTable() + " WHERE ISNULL(asp_cancel,'N')<>'Y'", Integer.class);
            if (live != null && live > QueryService.ARCH_LOAD_CAP) {
                throw new IllegalStateException("该档案存活行数 " + live + " 已超出全量加载上限 " + QueryService.ARCH_LOAD_CAP
                        + ",保存已阻止:未加载的行会被当作删除处理,请联系开发提高上限或先清理/归档数据");
            }
        }
        // 存档留痕(2026-09-22):先快照(改动行提交只快照提交行 ∪ 作废行;整档才全表),保存后比对出「修改记录」
        // 唯一键预检(2026-10-16,声明在 yj_panel.config 的 "uniqueKeys" —— 如工序档案 OP 的 工序编码):
        // 必须在**落库前**跑,重复即拦下;数据库侧的过滤唯一索引(ux_bs_op_code)是最后一道闸,
        // 但它的报错是 SQL 原文(duplicate key),用户看不懂 —— 这一层负责给业务话术。
        boolean absentMeansRemoved = archiveFullLoad && removeIds.isEmpty();
        ensureArchiveUniqueKeys(def, items, removeIds, absentMeansRemoved);
        Map<Object, Map<String, String>> before = patchMode
                ? archiveRowSnapshot(def, patchSnapshotIds(items, removeIds)) : archiveRowSnapshot(def);
        Set<Object> liveIds = new HashSet<>();
        for (Map<String, Object> item : items) {
            Object id = item.get("id");
            // 更新口径:清空一格的空串要落成 NULL —— 2026-11-06 用户报障「已写好的数据删成空,
            // 保存又变回原值;改成别的值却能存住」:根因是本方法原先只传「插入口径」的 cols,
            // 空串被归一成 null 后**整列被丢弃**,UPDATE 语句里没有这一列 ⇒ 库里原值原样留着。
            Map<String, Object> cols = labelsToCols(def.fields(), item, true);
            // 派生列不回写(2026-10-18,数据建模·字段管理 FIELDMGR):「面板名称」是 panel_code 关联 yj_panel
            // 带出的显示值,表上根本没有这一列 —— 不清掉就会 INSERT/UPDATE 报「列名无效」。
            // 判定是通用的:该表没有同名的物理列 ⇒ 该字段只读派生(见 QueryService.derivedPanelNameLabel)。
            cols.keySet().removeIf(c -> !tableCols(def.lineTable()).contains(c));
            if (id != null && !String.valueOf(id).isBlank()) {
                liveIds.add(id);
                updateRow(def.lineTable(), def.pkCol(), id, cols, user);
            } else {
                // 档案面板自动编号(2026-11-06):「内部开发样品申请单」改成共享表(单表长列表)后要像单据一样
                // 自动出号(SPN-…),而 saveArchive 原先只认前端传来的值 ⇒ 新行编号永远空着。
                // 口径极窄:仅当面板**同时**声明了 code_col 与 prefix、且该行那一格为空时补号;
                // 用户已填的号不动(要手填编号的档案照旧)。现存档案里只有共享文件库有 code_col(无 prefix)
                // ⇒ 对其它面板零影响。
                String codeCol = def.codeCol();
                if (codeCol != null && !codeCol.isBlank()
                        && def.prefix() != null && !def.prefix().isBlank()
                        && tableCols(def.lineTable()).contains(codeCol)) {
                    Object cur = cols.get(codeCol);
                    if (cur == null || String.valueOf(cur).isBlank()) {
                        cols.put(codeCol, formNoService.next(def.prefix(), user));
                    }
                }
                Object newId = insertRow(def.lineTable(), withoutNulls(cols), user);
                if (newId != null) liveIds.add(newId);
            }
        }
        // 删除口径:改动行提交只作废"点名的行"(作废行id);整档提交才按"缺席=已删除";
        // 都没声明(旧客户端)则一行不删,只把"本会被删的行数"回给前端提示 —— 见方法头误删护栏
        Map<String, Object> out = result(def.name(), "启用");
        Set<Object> removedActually = new LinkedHashSet<>();
        // 2026-10-18:源表可能没有 asp_cancel(数据建模·字段管理的数据源 yj_field 就没有)——
        // 这类表**不做软删**(字段下线走 retireExtField,是显式动作,不是"保存时缺席")。
        // 有该列的业务档案表行为一字未改。
        boolean canSoftDelete = tableCols(def.lineTable()).contains("asp_cancel");
        if (!canSoftDelete) {
            // 没作废列:只 upsert,不做任何"缺席=删除"推断
        } else if (!removeIds.isEmpty()) {
            for (Object id : removeIds) {
                int n = jdbc.update("UPDATE " + def.lineTable()
                        + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE() WHERE " + def.pkCol()
                        + " = ? AND ISNULL(asp_cancel,'N')<>'Y'", user, id);
                if (n > 0) removedActually.add(id);
            }
            out.put("已作废行数", removedActually.size());
        } else if (archiveFullLoad && !liveIds.isEmpty()) {
            removedActually.addAll(jdbc.queryForList("SELECT " + def.pkCol() + " FROM " + def.lineTable()
                    + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND " + def.pkCol() + " NOT IN ("
                    + String.join(",", liveIds.stream().map(x -> "?").toList()) + ")", Object.class, liveIds.toArray()));
            StringBuilder sql = new StringBuilder("UPDATE " + def.lineTable()
                    + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE() WHERE ISNULL(asp_cancel,'N')<>'Y'");
            List<Object> args = new ArrayList<>(List.of(user));
            sql.append(" AND ").append(def.pkCol()).append(" NOT IN (")
                    .append(String.join(",", liveIds.stream().map(x -> "?").toList())).append(")");
            args.addAll(liveIds);
            jdbc.update(sql.toString(), args.toArray());
        } else if (!liveIds.isEmpty()) {
            Integer wouldRemove = jdbc.queryForObject("SELECT COUNT(*) FROM " + def.lineTable()
                    + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND " + def.pkCol() + " NOT IN ("
                    + String.join(",", liveIds.stream().map(x -> "?").toList()) + ")", Integer.class,
                    liveIds.toArray());
            if (wouldRemove != null && wouldRemove > 0) {
                out.put("未全量跳过软删", wouldRemove);
            }
        }
        recordArchiveChange(def, before, items, liveIds, user, removedActually);
        return out;
    }

    /**
     * 档案**唯一键预检**(2026-10-16,起点需求:工序档案「相同工序编码不允许出现重复」)。
     *
     * <p>声明来源 = {@code yj_panel.config} 的 {@code "uniqueKeys"}(解析见
     * {@link PanelRegistry.PanelDef#uniqueKeys})—— 所以"哪张面板哪几列唯一"是**元数据说了算**,
     * 换面板/加一列都不用改这里(与"加面板=插行"同一条规矩)。
     *
     * <p>两道判:
     * <ol>
     *   <li>同一批提交里两行同码 —— 前端档案保存走"只提交改动行",所以这里只看得见改动行之间的重复;</li>
     *   <li>与库里其它**存活**行撞码 —— 排除本次提交行、本次显式作废行;整档提交({@code 档案全量=true})
     *       时还要排除"缺席即删除"的行,否则"把 A 行的码改成 B 行的码并顺手删掉 B"会被误判。</li>
     * </ol>
     *
     * <p>口径:值按**去掉首尾空格的字符串**比(与 SQL Server 中文排序规则下的等值口径一致);
     * 键里任一格为空的行不参与判定(空值不算"重复",必填由字段级 required 管)。
     * 声明项在 yj_field 里找不到对应字段时**整组跳过**(元数据没登记就没法查,不拦业务)。
     */
    private void ensureArchiveUniqueKeys(PanelRegistry.PanelDef def, List<Map<String, Object>> items,
                                        List<Object> removeIds, boolean absentMeansRemoved) {
        List<List<String>> keySets = def.uniqueKeys();
        if (keySets.isEmpty() || items.isEmpty()) return;
        String table = def.lineTable();
        if (table == null || table.isBlank()) return;
        boolean hasCancel = tableCols(table).contains("asp_cancel");
        String pk = def.pkCol();

        for (List<String> labels : keySets) {
            List<PanelRegistry.FieldDef> fields = uniqueKeyFields(def, labels);
            if (fields.isEmpty()) continue;
            List<String> cols = fields.stream().map(PanelRegistry.FieldDef::col).toList();
            String keyName = String.join("+", labels);

            // ① 提交行之间
            Map<String, List<String>> seen = new LinkedHashMap<>();
            for (Map<String, Object> item : items) {
                List<String> tuple = uniqueKeyTuple(item, labels);
                if (tuple == null) continue;
                if (seen.putIfAbsent(String.join("\u0001", tuple), tuple) != null) {
                    throw new IllegalArgumentException(keyName + "「" + String.join(" / ", tuple)
                            + "」重复提交,不允许重复");
                }
            }
            if (seen.isEmpty()) continue;

            // ② 与库里其它存活行撞码(按第一列 IN 收窄后,在 Java 侧比对整组键)
            if (pk == null || pk.isBlank()) continue;
            Set<String> excluded = new LinkedHashSet<>();
            for (Object id : removeIds) if (id != null) excluded.add(String.valueOf(id).trim());
            for (Map<String, Object> item : items) {
                Object id = item.get("id");
                if (id != null && !String.valueOf(id).isBlank()) excluded.add(String.valueOf(id).trim());
            }
            List<String> firstValues = new ArrayList<>(new LinkedHashSet<>(seen.values().stream().map(t -> t.get(0)).toList()));
            StringBuilder sel = new StringBuilder("SELECT [").append(pk).append("] AS __pk");
            for (String c : cols) sel.append(", [").append(c).append("]");
            sel.append(" FROM ").append(table).append(" WHERE ");
            if (hasCancel) sel.append("ISNULL([asp_cancel],'N') <> 'Y' AND ");
            sel.append("[").append(cols.get(0)).append("] IN (");
            String prefix = sel.toString();
            int chunk = 500;
            for (int i = 0; i < firstValues.size(); i += chunk) {
                List<String> part = firstValues.subList(i, Math.min(firstValues.size(), i + chunk));
                String sql = prefix + String.join(",", part.stream().map(x -> "?").toList()) + ")";
                jdbc.query(sql, rs -> {
                    Object rowId = rs.getObject("__pk");
                    boolean excludedRow = rowId != null && excluded.contains(String.valueOf(rowId).trim());
                    // 排除行(本次提交/本次作废);整档提交时"缺席行"本次就会被软删,也不算已存在
                    if (excludedRow || absentMeansRemoved) return;
                    List<String> tuple = new ArrayList<>(cols.size());
                    for (String c : cols) {
                        String v = rs.getString(c);
                        if (v == null || v.isBlank()) return;
                        tuple.add(v.trim());
                    }
                    if (seen.containsKey(String.join("\u0001", tuple))) {
                        throw new IllegalArgumentException(keyName + "「" + String.join(" / ", tuple)
                                + "」已存在,不允许重复(" + def.name() + "档案)");
                    }
                }, part.toArray());
            }
        }
    }

    /** 唯一键声明项 → 字段定义:标签(dataName)优先、列名兜底;任一项找不到 ⇒ 空表(=该组不校验) */
    private static List<PanelRegistry.FieldDef> uniqueKeyFields(PanelRegistry.PanelDef def, List<String> labels) {
        List<PanelRegistry.FieldDef> out = new ArrayList<>(labels.size());
        for (String label : labels) {
            PanelRegistry.FieldDef f = def.byLabel(label);
            if (f == null) f = def.byCol(label);
            if (f == null) return List.of();
            out.add(f);
        }
        return out;
    }

    /**
     * 一行数据的唯一键取值(前端 dataName=label,故按**标签**取);任一格为空 ⇒ null(不参与判重)。
     * 声明里写的是列名而非标签时这里取不到值,判重退化为"只与库里撞码"一道 —— 声明请用标签。
     */
    private static List<String> uniqueKeyTuple(Map<String, Object> item, List<String> labels) {
        List<String> out = new ArrayList<>(labels.size());
        for (String label : labels) {
            Object v = item.get(label);
            if (v == null || String.valueOf(v).isBlank()) return null;
            out.add(String.valueOf(v).trim());
        }
        return out;
    }

    /** 改动行提交时的留痕快照范围:提交行的 id ∪ 作废行 id(去掉空值) */
    private Set<Object> patchSnapshotIds(List<Map<String, Object>> items, List<Object> removeIds) {
        Set<Object> ids = new LinkedHashSet<>(removeIds);
        for (Map<String, Object> item : items) {
            Object id = item.get("id");
            if (id != null && !String.valueOf(id).isBlank()) ids.add(id);
        }
        return ids;
    }

    /** 前端传来的「作废行id」列表(数字/字符串都收;空值丢弃;单值也认,免得调用方少写一层数组就静默丢删除) */
    private static List<Object> idListOf(Object raw) {
        List<Object> out = new ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object v : list) {
                if (v == null || String.valueOf(v).isBlank()) continue;
                out.add(v);
            }
        } else if (raw != null && !String.valueOf(raw).isBlank()) {
            out.add(raw);
        }
        return out;
    }

    /** 标签键 -> 列名键(仅取字段定义内的列,忽略 id/__no 等保留键)。
     *  归一化后为 null(空串)的值同样跳过——否则 NOT NULL 列(如 币种)会被显式插 NULL 报错,
     *  交由 fillRequiredDefaults 补默认值。
     *
     *  <p>⚠ 这个「跳过空值」的口径**只适用于插入**。更新时它会带来一个静默的数据 bug
     *  (2026-11-06 用户报障「已写好的数据删成空,保存又变回原值;改值却正常」):
     *  用户把单元格清空 ⇒ 前端提交 {@code ""} ⇒ 这里归一成 null 并被丢弃 ⇒
     *  UPDATE 语句里**根本没有这一列** ⇒ 库里原值原样留着。更新路径请用
     *  {@link #labelsToCols(List, Map, boolean) labelsToCols(fields, row, true)}。 */
    private Map<String, Object> labelsToCols(List<PanelRegistry.FieldDef> fields, Map<String, Object> row) {
        return labelsToCols(fields, row, false);
    }

    /**
     * 标签键 -> 列名键(带「清空」语义开关)。
     *
     * @param keepClearedAsNull true = **更新**口径:行里带了这一格但值是空(空串/null)时,
     *        以 {@code null} 保留该列 —— 这才是"用户清空了它"的正确表达,由
     *        {@link #dropNullsOnNotNull} 兜住 NOT NULL 列(那些列收到 null 会被剔除,保留库中原值,
     *        不会报"不允许为 Null")。false = **插入**口径(原行为):空值跳过,交给默认值补齐。
     *        ⚠ 判据是 {@code row.containsKey(label)}:行里**没带**这一格 = 没提交 = 一律不动库里原值,
     *        所以局部提交(参照带回、只补缺失项等)不会被误清。
     */
    private Map<String, Object> labelsToCols(List<PanelRegistry.FieldDef> fields, Map<String, Object> row,
                                            boolean keepClearedAsNull) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (PanelRegistry.FieldDef f : fields) {
            if (keepClearedAsNull && !row.containsKey(f.label())) continue;
            Object v = row.get(f.label());
            Object normalized = v == null ? null : normalizeByType(f, v);
            if (normalized != null) out.put(f.col(), normalized);
            else if (keepClearedAsNull) {
                // 🔴 用户红线(2026-11-13):「不显示的字段也要能传 ERP,不能因为隐藏字段就把之前的数据删减」。
                //    界面上不显示的字段(hidden / !visible),前端可能以空串占位提交(新行物化、
                //    局部回填都会这样);这时**绝不能**当成"用户清空了它"写 NULL ——
                //    那些列一旦被清,转 ERP 读的就是空值(KingdeePushService 是 SELECT * + 物理列名,
                //    显隐不影响它,但**数据库里没值**它也就没得推)。
                //    所以:隐藏字段只接受"有值就写",一律不接受空串清空。
                if (f.hidden() || !f.visible()) continue;
                out.put(f.col(), null);   // 可见字段:清空 = 显式写 NULL
            }
        }
        return out;
    }

    /** 插入用:去掉 null 列 —— 空值不显式写 NULL,留给缺省值/默认值补齐(与历史插入口径一致) */
    private static Map<String, Object> withoutNulls(Map<String, Object> cols) {
        Map<String, Object> out = new LinkedHashMap<>(cols);
        out.values().removeIf(java.util.Objects::isNull);
        return out;
    }

    private static final java.util.regex.Pattern ISO_DATETIME =
            java.util.regex.Pattern.compile("^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2}))?)?");

    /**
     * 写入值规范化:
     * - 空串 -> null
     * - 日期/日期时间字段:界面回传的 Jackson ISO-8601(2026-08-26T00:00:00.000+08:00)
     *   转为 SQL Server 可解析的 yyyy-MM-dd 或 yyyy-MM-dd HH:mm:ss
     */
    private Object normalizeByType(PanelRegistry.FieldDef f, Object v) {
        if (!(v instanceof String s)) return v;
        if (s.isBlank()) return null;
        String type = f.dataType() == null ? "" : f.dataType();
        if (type.contains("日期")) {
            java.util.regex.Matcher m = ISO_DATETIME.matcher(s);
            if (m.find()) {
                if (type.contains("时间") && m.group(2) != null) {
                    return m.group(1) + " " + m.group(2) + (m.group(3) != null ? ":" + m.group(3) : ":00");
                }
                return m.group(1);
            }
        }
        return s;
    }

    /** 插入并返回自增主键(无主键时返回 null) */
    private Object insertRow(String table, Map<String, Object> cols, String user) {
        if (cols.isEmpty()) return null;
        // 数值列收到文本 = 直接 500(2026-11-13 用户报「出货检验单保存报 8114 nvarchar→numeric」):
        // 先按**物理列类型**做一次防御性收敛,不让脏值把整单保存打挂。
        coerceNumericValues(table, cols);
        cols.values().removeIf(java.util.Objects::isNull);
        fillRequiredDefaults(table, cols);
        // 审计列按表结构补(同 updateRow 的 2026-10-18 说明)
        Set<String> physical = tableCols(table);
        if (physical.isEmpty() || physical.contains("asp_user1")) cols.put("asp_user1", user);
        if (physical.isEmpty() || physical.contains("asp_time1")) cols.put("asp_time1", LocalDateTime.now());
        // 列名含特殊字符(%、.等)必须方括号包裹
        String names = String.join(",", cols.keySet().stream().map(c -> "[" + c + "]").toList());
        String marks = String.join(",", cols.values().stream().map(x -> "?").toList());
        String sql = "INSERT INTO " + table + " (" + names + ") VALUES (" + marks + ")";
        Object[] args = cols.values().toArray();
        org.springframework.jdbc.support.GeneratedKeyHolder kh = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(con -> {
            java.sql.PreparedStatement ps = con.prepareStatement(sql, java.sql.Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            return ps;
        }, kh);
        if (!kh.getKeyList().isEmpty() && kh.getKeyList().get(0) != null) {
            for (Object v : kh.getKeyList().get(0).values()) {
                if (v instanceof Number) return v;
            }
        }
        return null;
    }

    private final Map<String, List<String[]>> requiredColsCache = new java.util.concurrent.ConcurrentHashMap<>();

    private final Map<String, Set<String>> tableColsCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** 表物理列集合(缺表/异常返回空集):元数据引用了物理表没有的列时跳过该列,避免 INSERT/UPDATE 报 207 */
    private Set<String> tableCols(String table) {
        return tableColsCache.computeIfAbsent(table, t -> {
            try {
                Set<String> s = new HashSet<>();
                jdbc.query("SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(?)",
                        rs -> { s.add(rs.getString(1)); }, t);
                return s;
            } catch (Exception e) {
                return Set.of();
            }
        });
    }

    /** 物理列类型缓存:table|col -> 小写类型名(decimal/nvarchar/int…) */
    private final Map<String, String> colTypeCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** 取物理列类型(缺表/缺列返回空串:调用方按"不是数值列"处理,保持历史行为) */
    private String colTypeOf(String table, String col) {
        return colTypeCache.computeIfAbsent(table + "|" + col, k -> {
            try {
                java.util.List<String> t = jdbc.queryForList(
                        "SELECT ty.name FROM sys.columns c JOIN sys.types ty ON c.user_type_id = ty.user_type_id"
                                + " WHERE c.object_id = OBJECT_ID(?) AND c.name = ?", String.class, table, col);
                return t.isEmpty() || t.get(0) == null ? "" : t.get(0).toLowerCase();
            } catch (Exception e) {
                return "";
            }
        });
    }

    /**
     * 数值列收到文本值时的防御性收敛(2026-11-13 事故:出货检验单保存 500 ——
     * {@code PreparedStatementCallback; SQL state [S0005], error code [8114]; Error converting data type nvarchar to numeric}).
     *
     * <p>根因:「带入检验项目」把《检验项目标准库》的自由文本 `取样要求`(如「称取100g」)原样写进了
     * `抽检量` —— 而该物理列是 decimal ⇒ 插/更新时 SQL Server 报 8114,整张单保存回滚。
     * 前端同批已修(只把能解析成"数量"的取样要求写进抽检量),这里是**服务端兜底**:
     * 任何面板/任何路径把文本塞进数值列,都不应该让"整单保存"失败(客户端绕过、历史脏前端、
     * 移动端 etc. 都可能触发)。规则:
     * <ul>
     *   <li>只处理**物理列是数值类型**(decimal/numeric/money/float/real/int/bigint/smallint/tinyint)的列;</li>
     *   <li>字符串去空格后为空 ⇒ 记 null(与「清空一格」口径一致,由 dropNullsOnNotNull/默认值兜住);</li>
     *   <li>能当 BigDecimal 解析 ⇒ 用数值写(避免 SQL 端隐式转换);否则 ⇒ null + 一条 WARN(不静默造假数据);</li>
     *   <li>非字符串值(Number/日期等)一律不动 —— 既有行为零变化。</li>
     * </ul>
     */
    private void coerceNumericValues(String table, Map<String, Object> cols) {
        for (Map.Entry<String, Object> e : cols.entrySet()) {
            if (!(e.getValue() instanceof String s)) continue;
            String t = colTypeOf(table, e.getKey());
            boolean numeric = t.contains("decimal") || t.contains("numeric") || t.contains("money")
                    || t.contains("float") || t.contains("real") || t.startsWith("int")
                    || t.contains("bigint") || t.contains("smallint") || t.contains("tinyint");
            if (!numeric) continue;
            String x = s.trim();
            if (x.isEmpty()) { e.setValue(null); continue; }
            try {
                e.setValue(new java.math.BigDecimal(x));
            } catch (NumberFormatException ex) {
                log.warn("[数值列] {}.{} 收到非数值文本「{}」,按空值写入(避免 8114 打挂整单保存)",
                        table, e.getKey(), x.length() > 50 ? x.substring(0, 50) + "…" : x);
                e.setValue(null);
            }
        }
    }

    /** 补齐无默认值的 NOT NULL 列(排除 IDENTITY):comm->'0',字符->'',数值->0 —— 与旧系统写入习惯一致 */
    private void fillRequiredDefaults(String table, Map<String, Object> cols) {
        List<String[]> required = requiredColsCache.computeIfAbsent(table, t -> {
            try {
                return jdbc.query(
                        "SELECT c.name, ty.name FROM sys.columns c JOIN sys.types ty ON c.user_type_id = ty.user_type_id"
                                + " WHERE c.object_id = OBJECT_ID(?) AND c.is_nullable = 0 AND c.is_identity = 0"
                                + " AND NOT EXISTS (SELECT 1 FROM sys.default_constraints dc"
                                + " WHERE dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id)",
                        (rs, i) -> new String[]{rs.getString(1), rs.getString(2)}, table);
            } catch (Exception e) {
                return List.of();
            }
        });
        for (String[] col : required) {
            if (cols.containsKey(col[0])) continue;
            String type = col[1] == null ? "" : col[1];
            Object dv = "comm".equals(col[0]) ? "0"
                    : type.contains("char") ? ""
                    : (type.contains("int") || type.contains("decimal") || type.contains("numeric")
                    || type.contains("float") || type.contains("money") || type.contains("bit")) ? 0
                    : null;
            if (dv != null) cols.put(col[0], dv);
        }
    }

    private void updateRow(String table, String pk, Object id, Map<String, Object> cols, String user) {
        updateRow(table, pk, id, cols, user, null, null);
    }

    private void updateRow(String table, String pk, Object id, Map<String, Object> cols, String user,
                           String groupCol, String groupVal) {
        if (cols.isEmpty()) return;
        coerceNumericValues(table, cols);   // 数值列收到文本的防御,同 insertRow(2026-11-13)
        dropNullsOnNotNull(table, cols);
        if (cols.isEmpty()) return;
        // 审计列按表结构补(2026-10-18):数据建模·字段管理(FIELDMGR)的数据源 yj_field 只有 asp_user1/
        // asp_time1,没有 asp_user2/asp_time2 ⇒ 盲写会报「列名 'asp_user2' 无效」。业务表都有这两列,
        // 故此判定不改变既有面板的任何行为。
        Set<String> physical = tableCols(table);
        if (physical.isEmpty() || physical.contains("asp_user2")) cols.put("asp_user2", user);
        if (physical.isEmpty() || physical.contains("asp_time2")) cols.put("asp_time2", LocalDateTime.now());
        StringBuilder set = new StringBuilder();
        List<Object> args = new ArrayList<>();
        for (Map.Entry<String, Object> e : cols.entrySet()) {
            if (set.length() > 0) set.append(", ");
            set.append("[").append(e.getKey()).append("] = ?");
            args.add(e.getValue());
        }
        StringBuilder where = new StringBuilder();
        if (id != null) {
            where.append("[").append(pk).append("] = ?");
            args.add(id);
        } else if (groupCol != null) {
            where.append("[").append(groupCol).append("] = ?");
            args.add(groupVal);
        }
        boolean rdLine = id != null && ("rd_prod_info_detail".equalsIgnoreCase(table)
                || "rd_approval_detail".equalsIgnoreCase(table));
        if (rdLine) {
            // 旧页或复制的行 ID 不得把别张单的明细移入当前草稿。
            where.append(" AND 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'");
            args.add(cols.get("单据编号"));
        }
        int changed = jdbc.update("UPDATE " + table + " SET " + set + " WHERE " + where, args.toArray());
        if (rdLine && changed != 1) throw new IllegalStateException(DocEditService.CONFLICT);
    }

    private final Map<String, java.util.Set<String>> notNullColsCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** UPDATE 清洗:NOT NULL 列收到 null 值时剔除该列(保留库中原值),避免"列不允许有 Null 值"更新失败。
     *  可空列的 null 是合法的"清空"语义,不受影响。对全部单据/档案面板的更新路径统一生效。 */
    private void dropNullsOnNotNull(String table, Map<String, Object> cols) {
        java.util.Set<String> notNull = notNullColsCache.computeIfAbsent(table, t -> {
            try {
                java.util.Set<String> s = new java.util.HashSet<>();
                jdbc.query("SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(?) AND is_nullable = 0",
                        rs -> { s.add(rs.getString(1)); }, t);
                return s;
            } catch (Exception e) {
                return java.util.Set.of();
            }
        });
        if (notNull.isEmpty()) return;
        cols.keySet().removeIf(k -> cols.get(k) == null && notNull.contains(k));
    }

    /**
     * 清理"孤儿状态行"。真实成因(2026-09-11 更正,原文写"单号释放后可重发"是错的):
     * `FormNoService.next()` 按 s_allno 单调递增,`s_allno` 从不回收,单号**不会**被重发。
     * 孤儿状态行的来源是**历史清理脚本把业务表头行物理删掉**(或单据从未真正落库),
     * 而 `yj_doc_status` 里的状态行留了下来;此后若该号被复用(手工建号/直接改库/跨环境搬数据),
     * 新单就会**继承**旧的 archived/canceled/pending —— 表现是"新增一张单据,它一出生就是
     * 已归档/已作废",根本填不了数据。
     * 新建时若单据表里查不到这个号,说明状态行是陈旧的,直接清掉。
     * 2026-09-10 实测:RD_APPROVAL 10 条 + RD_PLAN 5 条孤儿状态行导致该故障。
     */
    private void clearStaleDocStatus(PanelRegistry.PanelDef def, String no) {
        if (no == null || no.isBlank()) return;
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String col = def.groupCol() != null ? def.groupCol() : def.codeCol();
        if (table == null || col == null) return;
        Integer live = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + table + " WHERE [" + col + "] = ?", Integer.class, no);
        if (live != null && live > 0) return;   // 在册单据,状态行有效,不动
        int n = jdbc.update("DELETE FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?", def.code(), no);
        if (n > 0) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("[新建] 单号 {} 存在陈旧状态行({} 条),已清除,避免新单继承旧的归档/作废标记", no, n);
        }
    }
    /** 标记草稿的保存阶段:saved='Y' 已保存(未审核) / 'N' 临时草稿(新增未保存/保存为草稿) */
    private void markDocSaved(String panelCode, String no, boolean saved) {
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET saved = ?, update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, saved, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, ?, GETDATE());",
                panelCode, no, saved ? "Y" : "N", saved ? "Y" : "N");
    }

    // ============ 状态机(照搬 light-mes:草稿⇄已审核 + 审批流) ============

    // ══════════════════════════════════════════════════════════════════════════════════
    // 产成品入库单(FINISH_IN)与两张出货检验单的**关联门禁**(2026-11-12 立;2026-11-13 放宽;
    //   2026-11-18 按商品开关放开;2026-11-24 改按出货检验计划判)
    //   2026-11-12 用户原话:「修改当前的产成品入库,让他需要关联当前的出货检验功能记录表和出货检验表观,
    //   当这两个完成后按照每天的批次实现对这个产成品入库单的入库数量进行填写和创建。」
    //   2026-11-13 用户口径:「门禁口径保持不变(仍要求两张检验单都已审核+全合格)这个只需要保持两个单据
    //   已审核即可,不需要实现全合格。」⇒ 现口径:
    //     ⓪ **2026-11-24 改判据**(用户口径「存在对应的检验需要完成情况下才需要阻拦……都没有就可以
    //        直接入库了」):要不要某张检验单 = 该产品《出货检验计划》最新版明细里有没有「1PCS」(功能单)/
    //        「1%」(表观单),判据唯一实现在 ProcessInspPlanGate(与自动出单同一份),本类见 finishInInspNeeds;
    //        两张都不需要 ⇒ 整条门禁跳过(可直接入库)。旧的商品档案「是否过程检验」开关已整列删除。
    //     ① 需要的那张,表头对应单号必填(功能/表观各自判,不再强制两张都填);
    //     ② 需要的那张必须**已审核**;
    //     ③ **不再**校验本单批次是否出现在检验单明细「内部批次」、**不再**要求该批次每行判「合格」。
    //   ⚠ 只门禁 MES 自建单(外部单据号为空):金蝶导入的历史入库单没有这两张检验单,不追溯。
    //   ⚠ 只在 提交审批/审批通过/审核 三个**真正产生库存**的入口校验;保存草稿不拦(仓库可边填边存)。
    // ══════════════════════════════════════════════════════════════════════════════════
    private void assertFinishInInspLink(String no) {
        if (no == null || no.isBlank()) return;
        java.util.List<java.util.Map<String, Object>> hs = jdbc.queryForList(
                "SELECT ISNULL(外部单据号,N'') AS ext, ISNULL(出货检验功能单号,N'') AS func,"
                        + " ISNULL(出货检验表观单号,N'') AS look, ISNULL(加工单号,N'') AS wo,"
                        + " ISNULL(工单行号,0) AS xc"
                        + " FROM bd_finish_in WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
        if (hs.isEmpty()) return;   // 单据不存在由 ensureDocExists 兜底,这里不重复抛
        java.util.Map<String, Object> h = hs.get(0);
        String ext = String.valueOf(h.get("ext") == null ? "" : h.get("ext")).trim();
        if (!ext.isEmpty()) return; // 金蝶导入的历史单:不纳入本门禁
        // 2026-12-08(用户口径「可以不要默认仓」):自动生成的草稿不再预填仓库 ⇒ 提交审批/审核前必须有人补上,
        //   否则记账会抛「仓库档案不存在:[null]」。判据与记账同一口径(行仓库 > 头仓库,逐行都要有),
        //   给一句人话,别让现场对着 null 猜。
        java.util.List<java.util.Map<String, Object>> whRows = jdbc.queryForList(
                "SELECT ISNULL(l.[仓库],N'') AS 行仓库, ISNULL(h.[仓库],N'') AS 头仓库"
                        + " FROM bd_finish_in h JOIN bl_finish_in l ON l.[单据编号]=h.[单据编号]"
                        + " WHERE h.[单据编号]=? AND ISNULL(l.asp_cancel,'N')<>'Y'"
                        + " ORDER BY l.[序号], l.id", no);
        for (int i = 0; i < whRows.size(); i++) {
            java.util.Map<String, Object> wr = whRows.get(i);
            if (String.valueOf(wr.get("行仓库")).isBlank() && String.valueOf(wr.get("头仓库")).isBlank()) {
                throw new IllegalStateException("本单明细第" + (i + 1) + "行还没有填仓库:"
                        + "请先在明细行(或表头)选好入库仓库,再提交审批/审核");
            }
        }
        String func = String.valueOf(h.get("func") == null ? "" : h.get("func")).trim();
        String look = String.valueOf(h.get("look") == null ? "" : h.get("look")).trim();
        // 2026-11-13:草稿允许先空着两张检验单号,提交/审核时**自动补**同工单行最新已审核的检验单号
        //   (用户流程「等两张检验单审核完成后再提交」——不该再让人手挑单号)
        String wo = String.valueOf(h.get("wo") == null ? "" : h.get("wo")).trim();
        int xc = h.get("xc") instanceof Number n ? n.intValue() : 0;
        // 按本单实际明细复核，审批中只校验，绝不借本次审批新开另一张入库单。
        if (FinishReportDraft.isAutomatic(jdbc, no, wo, xc)) {
            reconcileFinishIn(wo, xc, currentUserName(), FinishReportDraft.Mode.CHECK, no);
        }
        // 2026-11-24 用户口径「存在对应的检验需要完成情况下才需要阻拦……都没有就可以直接入库了」:
        //   要不要某张检验单,按该产品《出货检验计划》最新版明细判(ProcessInspPlanGate,与自动出单同一份):
        //   有「1PCS」行才要功能单、有「1%」行才要表观单;都没有 ⇒ 整条门禁跳过,直接入库。
        boolean[] needs = finishInInspNeeds(no, wo, xc);
        boolean needFunc = needs[0];
        boolean needLook = needs[1];
        if (!needFunc && !needLook) {
            log.info("[FINISH_IN] 单据 {} 的产品出货检验计划里没有 1PCS/1% 行,跳过两张出货检验单门禁", no);
            return;
        }
        if (needFunc && func.isEmpty() && !wo.isEmpty()) {
            String auto = latestInsp("QC_PROC_INSP", wo, xc);
            if (!auto.isEmpty()) {
                func = auto;
                jdbc.update("UPDATE bd_finish_in SET 出货检验功能单号=? WHERE 单据编号=? AND ISNULL(出货检验功能单号,N'')=N''", auto, no);
            }
        }
        if (needLook && look.isEmpty() && !wo.isEmpty()) {
            String auto = latestInsp("QC_ASM_INSP", wo, xc);
            if (!auto.isEmpty()) {
                look = auto;
                jdbc.update("UPDATE bd_finish_in SET 出货检验表观单号=? WHERE 单据编号=? AND ISNULL(出货检验表观单号,N'')=N''", auto, no);
            }
        }
        if (needFunc && func.isEmpty())
            throw new IllegalStateException("本单产品在《出货检验计划》里有「1PCS」项:产成品入库单必须关联「出货检验功能单号」后才能提交审批/审核(检验单审核后自动带入)");
        if (needLook && look.isEmpty())
            throw new IllegalStateException("本单产品在《出货检验计划》里有「1%」项:产成品入库单必须关联「出货检验表观单号」后才能提交审批/审核(检验单审核后自动带入)");
        // 2026-11-13:只要求对应检验单已审核(不再按批次比明细、不再要求全合格)
        if (needFunc) checkInspAudited("出货检验（功能）", "QC_PROC_INSP", func, wo, xc);
        if (needLook) checkInspAudited("出货检验（表观）", "QC_ASM_INSP", look, wo, xc);
    }

    /**
     * 本单**需要哪几张**出货检验单(2026-11-24 用户口径,取代 2026-11-18 的商品档案开关)。
     *
     * <p>用户原话:「产成品的门禁需要修改,就是存在对应的检验需要完成情况下才需要阻拦,就比如当前产品
     * 没有功能检验就不需要功能的检验单,没有表观内容就可以没有表观的检验单,都没有就可以直接入库了。」</p>
     *
     * <p>判据 = 本单明细产品编码对应的《出货检验计划》**最新一张存活计划**的明细:「检测频率」含 1PCS
     * ⇒ 需要功能单;含 1% ⇒ 需要表观单。唯一实现在 {@link ProcessInspPlanGate},与自动出单同一份,
     * 禁止各写一份 SQL(否则「出不出单」与「入库拦不拦」会漂移)。</p>
     *
     * <ul>
     *   <li>明细里**只要有一行**商品的计划含 1PCS / 1% ⇒ 该张单需要;</li>
     *   <li>全部没有(或该产品根本没有出货检验计划)⇒ 两张都不需要,门禁整体跳过;</li>
     *   <li>明细没有产品编码时回退按 加工单号 + 工单行号 取工单行产品;</li>
     *   <li>取数异常 / 连产品都定位不到 ⇒ **fail-closed**(两张都要),不能因一次查询失败就放行。</li>
     * </ul>
     *
     * @return {需要功能单, 需要表观单}
     */
    private boolean[] finishInInspNeeds(String no, String wo, int xc) {
        try {
            java.util.Set<String> codes = new java.util.LinkedHashSet<>();
            for (String c : jdbc.queryForList(
                    "SELECT DISTINCT LTRIM(RTRIM(ISNULL(l.[产品编码],N''))) FROM dbo.bl_finish_in l"
                            + " WHERE l.[单据编号]=? AND ISNULL(l.asp_cancel,'N')<>'Y'", String.class, no)) {
                if (c != null && !c.isBlank()) codes.add(c);
            }
            if (codes.isEmpty() && !wo.isEmpty() && xc > 0) {
                for (String c : jdbc.queryForList(
                        "SELECT DISTINCT LTRIM(RTRIM(ISNULL(p.dm,N''))) FROM dbo.plang p"
                                + " WHERE p.pl_no=? AND ISNULL(p.pl_xc,0)=? AND ISNULL(p.asp_cancel,'N')<>'Y'",
                        String.class, wo, xc)) {
                    if (c != null && !c.isBlank()) codes.add(c);
                }
            }
            if (codes.isEmpty()) {
                log.warn("[FINISH_IN] 单据 {} 定位不到明细产品编码(工单 {} 行 {}),门禁按两张检验单都需要处理", no, wo, xc);
                return new boolean[]{true, true};
            }
            boolean func = false, look = false;
            for (String code : codes) {
                ProcessInspPlanGate.Needs n = ProcessInspPlanGate.of(jdbc, code);
                func |= n.func();
                look |= n.look();
            }
            return new boolean[]{func, look};
        } catch (RuntimeException e) {
            log.warn("[FINISH_IN] 单据 {} 判定出货检验计划失败,门禁按两张都需要处理: {}", no, e.getMessage());
            return new boolean[]{true, true};
        }
    }

    /** 单张检验单必须已审核(2026-11-13 放宽后不再校验批次明细与合格项) */
    private void checkInspAudited(String label, String panel, String docNo, String wo, int xc) {
        String status = String.valueOf(docStatusOf(panel, docNo).get("status"));
        if (!"已审核".equals(status))
            throw new IllegalStateException("「" + label + "」" + docNo + " 当前是「" + status + "」,必须已审核才能入库");
        if (!ProductionInspection.audited(jdbc,panel,wo,xc,docNo))
            throw new IllegalStateException("请核对" + label + " " + docNo + "，必须是工单 "
                    + wo + " 第 " + xc + " 行的有效已审检验单");
    }


    /**
     * **跳检审核**(2026-12-09 用户口径,只服务来料检验单 QC_INSP)。
     *
     * <p>用户原话:「来料检验单加一个跳检审核按钮,可以不输入来料检验的合格数量,直接审核全部到
     *   采购入库单里面去。但是不影响后面的检验记录等,他们可以补检验但是已经不影响下面流程了。
     *   为了处理生产加急的问题」。
     *
     * <p><b>做法</b>:把整单所有未作废明细行写成「是否全部入库=是」——分流逻辑只认这一列
     * (单点真源,见 {@link #inspAutoPurchaseIn} / {@link #inspAutoReturn}),再走**普通审核**:
     * <ul>
     *   <li>「合格数量」不再必填(是 的行由 {@link #ensureInspOkQtyFilledForAudit} 放行);</li>
     *   <li>采购入库按**送检数量**全量生成(合格+不合格一起收),**不生成暂收退回单**;</li>
     *   <li>单据照常变「已审核」,检验数据记录(QC_INSP_REC)之后照常填写/审批 ——
     *       那条链只影响内部流程与品质监控,不会再改已生成的入库单(用户口径「已经不影响下面流程了」)。</li>
     * </ul>
     *
     * <p><b>为什么先"释放"合格数量</b>:不把合格数量硬补成送检数量 —— 用户明确要「按送检数量全部入库,
     * **合格数量留空**」,留空才看得出这一批没真正检验过;而入库实收由 是否全部入库=是 决定,不依赖合格数量。
     *
     * <p>权限与「审核」完全同一把尺子(走 {@link #audit}):无审批权 / 编制审批分离 / 已提交审批 / 两级审批
     * 面板的拒绝口径一字不改。备注里留一行「跳检审核」痕迹(单据上可见,本单无打印模板 ⇒ 不上纸)。
     */
    private Map<String, Object> skipInspectionAudit(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"QC_INSP".equals(def.code()))
            throw new IllegalStateException("「跳检审核」只用于来料检验单:" + def.code());
        String no = requireNo(formData);
        ensureDocExists(def, no);
        // 只服务草稿/修改中(与直审同一口径)。已审核/审批中的提示交给 audit 兜底,这里先给一句更准的。
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if ("已审核".equals(st)) throw new IllegalStateException("单据已是已审核状态,无需再跳检审核");
        if ("审批中".equals(st) || "待二级审批".equals(st))
            throw new IllegalStateException("该单已提交审批:请用「审批通过」完成审批,不能跳检审核");
        if ("已作废".equals(st) || "已中止".equals(st))
            throw new IllegalStateException("已作废/已中止单据不可跳检审核");
        int n = jdbc.update("UPDATE qc_insp_detail SET 是否全部入库 = N'是', asp_user2 = ?, asp_time2 = GETDATE()"
                + " WHERE 单据编号 = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", currentUserName(), no);
        if (n == 0) throw new IllegalStateException("本单没有明细行,无法跳检审核(请先补明细或删除本单)");
        // 不合格率按数量重算一遍(与保存路径同一份实现);跳检行没有不合格数量 ⇒ 留空。
        refreshInspNgRate(no);
        writeSkipInspectRemark(def, no);
        log.info("[QC_INSP] 跳检审核 {}:{} 行全部按送检数量进采购入库(不检验、不生退料)", no, n);
        Map<String, Object> out = new LinkedHashMap<>(audit(def, formData));
        out.put("跳检行数", n);
        return out;
    }

    /** 跳检审核留痕:写进表头「备注」(用户口径同 2026-12-04 的数量差异确认:单上可见、不上纸) */
    private void writeSkipInspectRemark(PanelRegistry.PanelDef def, String no) {
        try {
            PanelRegistry.FieldDef f = def.byLabel("备注");
            if (f == null || def.headTable() == null || def.headTable().isBlank()) return;
            String col = f.col();
            String stamp = java.time.LocalDateTime.now()
                    .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
            String line = "【跳检审核】未做来料检验,全部按送检数量进采购入库(不生成退料单)("
                    + currentUserName() + " " + stamp + ")";
            if (line.length() > 400) line = line.substring(0, 400) + "…";
            jdbc.update("UPDATE " + def.headTable() + " SET [" + col + "] = LEFT(CASE WHEN ISNULL([" + col
                            + "], N'') = N'' THEN ? ELSE [" + col + "] + N'；' + ? END, 500) WHERE ["
                            + def.codeCol() + "] = ?",
                    line, line, no);
        } catch (RuntimeException e) {
            // 备注列缺失/超长不该把审核干掉(留痕失败只告警,§5①)
            log.warn("[QC_INSP] 跳检审核写备注失败 panel={} no={} : {}", def.code(), no, e.getMessage());
        }
    }

    /**
     * 直接「审核」:草稿(或修改中)→ 已审核,**一步到位**。
     *
     * <p>🔴 2026-11-13 用户口径(本方法的权限口径来源):
     * 「这个审批要有个审核按钮,否则对自填自审的角色来说,操作过于麻烦。单据的按钮界面都需要加上这个按钮。
     *   然后只有有审核权限的角色,并且没有提交审批状态的单据才可以点击这个按钮。
     *   如果已经提交审核了,就正常用审批通过来就行,不能点击审核按钮」。
     *
     * <p>⇒ 权限从「仅管理员」(2026-09-22 收权)改为**与「审批通过」同一把尺子**:
     * <ol>
     *   <li>必须有该面板审批权({@link #requireApprover}:yj_role_panel.can_approve ∪ 管理员)——
     *       接口层 PanelPermissionService 的「审核」→audit 词表是第一道闸,这里是第二道;</li>
     *   <li>「编制与审批分离」照旧生效,但豁免口径与审批通过完全一致({@link #canSelfAudit}:
     *       角色勾了「本人自审」∪ 该面板除我之外没有别的启用审批人)。不这么放宽,自填自审的角色
     *       仍会被自己这道门挡回去,等于没修;</li>
     *   <li>只为**未提交审批**的单据服务:审批中/待二级审批一律拒绝,让用户走「审批通过」——
     *       否则审批留痕里会混进一条与流程无关的 AUDIT 行;</li>
     *   <li>两级审批面板(RD_PROD_INFO / RD_SAMPLE_EXT / 质量单据一族)继续拒绝直审:一步跨过
     *       第二级签核会让纸面「审核/批准」两格与流程打架。</li>
     * </ol>
     */
    private Map<String, Object> audit(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String auditor = currentUserName();
        boolean admin = isAdminUser(auditor);
        // 2026-11-13 用户口径「本人自审权限绑定审核按钮」:
        //   原来这里无条件 requireApprover —— 只勾了「本人自审」的角色连**自己的单**都点不动
        //   (接口层先 403,前端按钮也整颗不渲染)。现在改成**条件式**:
        //     · 有审批权(∪管理员) → 照旧,和以前逐字一致;
        //     · 没有审批权、但本面板授了「本人自审」且这单是**本人制的** → 放行(记 self_audit='Y');
        //     · 没有审批权、别人制的单 → 仍然 403(不会因为勾了自审就能审所有人)。
        //   byAuthor 要取到单号和制单人才知道,故把闸门挪到下面取完 author 之后再判。
        boolean hasApprove = canApprove(auditor, def.code());
        if (!def.isDoc()) throw new IllegalStateException("档案面板无审核动作");
        String no = requireNo(formData);
        ensureDocExists(def, no);
        if ("FINISH_IN".equals(def.code())) assertFinishInInspLink(no);
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.lockDraft(no);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if ("已作废".equals(st.get("status"))) throw new IllegalStateException("已作废单据不可审核");
        if ("已中止".equals(st.get("status"))) throw new IllegalStateException("已中止单据不可审核，请先恢复");
        if ("已审核".equals(st.get("status"))) throw new IllegalStateException("单据已是已审核状态");
        // 两级审批(远端 2026-09-20):「待二级审批」同样不可直审,与「审批中」同口径拦截。
        // 2026-11-13 用户口径:「如果已经提交审核了,就正常用审批通过来就行,不能点击审核按钮」。
        if ("审批中".equals(st.get("status")) || "待二级审批".equals(st.get("status")))
            throw new IllegalStateException("该单已提交审批：请用「审批通过」完成审批，不能直接「审核」");
        // 来料检验单「合格数量」必填兜底(2026-11-17 用户口径):保存已拦一道,但「保存为草稿」豁免必填,
        // 草稿仍可直接审核 ⇒ 审核这一环按**库里的行**复核;审核下游按合格数量分流入库/退料,空了就断链。
        if ("QC_INSP".equals(def.code())) ensureInspOkQtyFilledForAudit(def, no, formData, "审核");
        // 文档级必填(表头 + 明细全字段,按库里的单据判):审核/审批通过/提交审批三个状态推进点共用,
        // 2026-11-17 用户口径「必填没填也可以提交审批」。
        ensureDocRequiredFilled(def, no, "审核");
        // 两级审批面板(2026-10-04 用户口径「取消直审」):一律走 提交审批 → 一级审批通过 → 超级管理员批准,
        // 直审会让第二级形同虚设(纸面「审核/批准」两格也就没了两级留痕)。接口层同口径拒绝。
        // · 固定超级管理员作二级的(ADMIN_L2_PANELS:特采单 + 质量单据一族 + 出厂检验报告)= 管理员也拒(原口径不变);
        // · 一级选人的(RD_PROD_INFO / RD_SAMPLE_EXT)= 2026-11-13 起非管理员也拒(管理员维持原有直审捷径)。
        if (ADMIN_L2_PANELS.contains(def.code()) || (!admin && TWO_LEVEL_PANELS.contains(def.code())))
            throw new IllegalStateException(def.name() + "走两级审批：请用「提交审批」→「审批通过」逐级签核，不支持直接审核");
        // 编制审核分离(2026-09-12):审核人不得是制单人本人——此前有审批权的用户可自审自己制的单。
        // 2026-11-13 起豁免口径与「审批通过」对齐(canSelfAudit:本人自审授权 ∪ 单人审批兜底 ∪ 管理员),
        // 否则「自填自审的角色」仍会被自己挡在门外(那正是本次要解决的场景)。
        String author = authorOfDoc(def, no);
        boolean byAuthor = !author.isBlank() && author.equals(auditor);
        boolean selfGranted = byAuthor && canSelfAudit(auditor, def.code());
        // 审批权闸门(2026-11-13 条件化,见方法开头注释):只有「非本人的单」才硬要求审批权
        if (!hasApprove && !selfGranted)
            throw new org.springframework.security.access.AccessDeniedException(
                    "当前用户无审批权限（如需审核自己制的单，请让管理员在组织架构为本角色勾「本人自审」）");
        if (byAuthor && !admin && !selfGranted)
            throw new org.springframework.security.access.AccessDeniedException(
                    "审核人不能与制单人相同（编制与审批分离）：本面板未授「本人自审」，请走「提交审批」→「审批通过」由他人审核");
        // 自审标记:与审批通过同口径,只有**非管理员**本人审自己制的单才记 self_audit='Y'(审批情况里显示「自审」)
        boolean selfAudit = selfGranted && !admin;
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET shr = ?, shsj = GETDATE(), canceled = 'N', pending = 'N', saved = 'Y', update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, shr, shsj, canceled, pending, saved, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, ?, GETDATE(), 'N', 'N', 'Y', GETDATE());",
                def.code(), no, auditor, auditor);
        // 竞态守卫(2026-09-12):并发双审时后来者回查 shr 已非本人 → 抛错整笔回滚,不再重复留痕
        Object rowAfter = docStatusOf(def.code(), no).get("row");
        Object shrAfter = rowAfter instanceof Map<?, ?> rm ? rm.get("shr") : null;
        if (!auditor.equals(shrAfter == null ? "" : String.valueOf(shrAfter))) {
            throw new IllegalStateException("单据已被他人审核，请刷新后查看");
        }
        // 审核留痕(2026-10-17):与提交/通过/驳回/弃审写**同一张** yj_form_approval,
        // 否则「审批情况」里看不到直接审核 —— 研发管理那套动作(提交/通过/驳回/会签/弃审…)全都有留痕,
        // 直审是唯一漏网的;制程检验单只有直审这一条路 ⇒ 不补就是"审了但查不到谁审的、意见是什么"。
        // 位置在竞态守卫**之后**:被守卫挡下的那次不该留痕。
        // 2026-11-13:带 self_audit 标记(与「审批通过」同口径),审批情况里本人审自己的单会显示「自审」。
        recordApproval(def.code(), no, "AUDIT", "APPROVED", auditOpinionOf(formData), 1, selfAudit);
        // 2026-11-20 产品信息表：管理员直审（一步到已审核/已归档）同样补「一级审批人」姓名，
        //   否则纸面门禁放行了状态、格子里却没有名字。普通用户直审本面板仍被上面的两级门禁拦着。
        if ("RD_PROD_INFO".equals(def.code())) writeBackL1Approver(def.code(), no, auditor);
        // 批次号自洽(2026-10-04 口径:批次号在**生单那一刻**就写在单头+全部明细行,不再有"入库审核取号回填"):
        // 保存后把单头值同步到全部明细行、缺号则按「供应商编码 + 当天」取号、顺批次键补齐历史台账。
        // 位置在库存过账**之前** —— kucun.lot_no 的口径是"批次号优先、批号兜底"(见 StockLedgerService.loadRows)。
        batchService.syncBatchNo(def, no, currentUserName());
        // 库存记账(材料入库链):采购入库单审核 → kucun 入账(失败抛错整笔回滚)
        stockLedger.postIn(def.code(), no, currentUserName());
        // 库存成本重算(移动加权):本单已进入 v_stock_movement(仅已审核单据进视图),成本物化表随之作废。
        // 全量重算而非按分区:单据可能改动了仓库/存货编码,旧分区行不会被范围 DELETE 清掉。
        recalcInvCostIfStockDoc(def.code());
        // 出货检验(功能/表观)审核通过 → 总结论=不合格时自动生成对应的不合格品处理单(2026-11-30)。
        // ⚠ 放在 runWoAuditHooks **之前**:处理单 save 会立即按不合格数量下调产成品入库草稿;
        //   若晚于 syncCloseAfterInsp(检验会触发结案重算),会先按未扣减数量结案再扣减。
        shipInspNgGenerate(def.code(), no, currentUserName());
        // 生产报工审核后副作用(报工记账/工序任务/转序派线/检验单/入库回填/结案重算/不良品记账)
        // —— 与「审批通过」共用同一方法,避免再次出现"只在审核路径生效"的漏挂(见 runWoAuditHooks 注释)
        runWoAuditHooks(def, no, currentUserName());
        // 来料检验单审核 → 自动生单(2026-09-16 双出口口径;2026-11-28 起**按明细行「特采」分流**):
        //   合格数量>0 → 采购入库单(实收=合格数量);
        //   不合格数量>0 → 特采=是(源 = 不合格品处理单已审批通过)⇒ 采购入库单(让步接收);
        //                  特采≠是 ⇒ 暂收退回单(退回供应商,照旧转 ERP 采购退货)。
        // 两条合并进 inspRouteDefects(幂等):不合格品处理单后审批通过时再调一次补分流。
        inspAutoPurchaseIn(def.code(), no, currentUserName());
        inspRouteDefects(def.code(), no, currentUserName());
        // 检验数据记录审核通过 → 检验结论=不合格时自动生成不合格品处理单(来料)
        inspRecNgGenerate(def.code(), no, currentUserName());
        // 检验数据记录（自制）审核通过(2026-12-04):合格数量>0 → 产成品入库单草稿;
        // 检验结论=不合格 → 不合格品处理单(自制物料)草稿。两条**互不影响**(让步接收时两张都出),
        // 各自靠回填单号 / form_flow_link ACTIVE 幂等,重审不会生第二张。
        selfmadeInspInbound(def.code(), no, currentUserName());
        selfmadeInspNg(def.code(), no, currentUserName());
        // 项目实施计划归档 → 自动同步项目进度查询(研发管理)
        if ("RD_PLAN".equals(def.code())) syncAllPlansToProgress();
        // 文件类面板:经审核收尾(修改闭环/弃审留痕) → 计算修改记录并再归档
        if (DOC_ARCHIVE_PANELS.contains(def.code()) && finalizeOpenModify(def, no, auditor)) {
            return result(def, no, "已归档");
        }
        return result(def, no, "已审核");
    }

    /**
     * **自助维护型面板的「修改」**:把已归档/已审核的单据直接退回草稿,改完再保存即重新归档。
     *
     * <p>用户口径(2026-10-29):「我现在想的是肯定是要能保存归档的,但是加上一个修改按钮,
     * 点击之后就退回草稿状态,然后就可以继续修改了,修改完再保存就行了」。
     *
     * <p>为什么不是复用 {@link #unaudit}:那条路要求"审批权"(requireApprover),
     * 且对归档单会先拦一道"请先申请修改并经管理员审批"。物料清单是**基础数据**、
     * 谁维护谁就能改,不该被审批权卡住,也不该走文书的两轮闭环。
     *
     * <p>与 unaudit 一致的部分(照搬,别各写一套):
     * <ul>
     *   <li>退回前落一份快照({@link #snapshotOnUnaudit}),改完保存时 finalizeOpenModify 收尾 diff
     *       ⇒ 「修改记录」照样逐条留痕,不是无痕直改;</li>
     *   <li>同时清 archived / shr / shsj / modify_state —— 状态推导里任一残留都会让单据看起来没退回。</li>
     * </ul>
     *
     * <p>只对 SELF_MAINTAINED_PANELS 开放,其它面板调它直接拒绝(防止将来误接线)。
     */
    private Map<String, Object> selfModify(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!SELF_MAINTAINED_PANELS.contains(def.code())) {
            throw new IllegalStateException("该面板不支持「修改」(仅自助维护型面板可用)");
        }
        String no = requireNo(formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        String status = String.valueOf(st.get("status"));
        if (!"已归档".equals(status) && !"已审核".equals(status)) {
            throw new IllegalStateException("仅已归档/已审核状态可点「修改」退回草稿(当前:" + status + ")");
        }
        // 退回前留痕:弃审前的数据落快照,改完保存时 finalizeOpenModify 出 diff 并再归档
        snapshotOnUnaudit(def, no, currentUserName());
        // 清归档/审核标记 + 修改态:任一残留都会让状态推导停在不该停的位置
        jdbc.update("UPDATE yj_doc_status SET shr = NULL, shsj = NULL, archived = NULL,"
                + " modify_state = NULL, update_at = GETDATE() WHERE panel_code = ? AND doc_no = ?",
                def.code(), no);
        recordApproval(def.code(), no, "UNAUDIT", "DRAFT", "修改（自助维护型面板，退回草稿）");
        return result(no, "草稿");
    }

    private Map<String, Object> unaudit(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        // 审批权校验:与 审核 同口径,防"自审自弃"绕过审批权
        // ⚠ 2026-10-16 放宽(用户口径「产品信息表分发下去的 4 类单据没有反审核,写错了改不了」):
        //   四文件面板(规格书/成型工艺清单/组装工艺清单/出货检验计划表)除 审批人 ∪ 管理员 外,
        //   **该文件责任人 ∪ 规格书被分发责任人 ∪ 产品总负责人**同样可弃审 —— 判据与保存门禁
        //   {@link #ensureDevFileEditable} 完全同源(能改这张单的人就该能把它退回来改,
        //   不必走「申请修改→管理员审批→改→再审批」两轮)。其余面板一字不动,仍是 requireApprover。
        String no = requireNo(formData);
        if ("FINISH_IN".equals(def.code())) FinishBinService.guardReceipt(jdbc,no);
        if (DevTaskService.isDevFilePanel(def.code())) requireApproverOrDevFileOwner(def, no);
        else requireApprover(def.code());
        return unauditAuthorized(def, no, formData);
    }

    /** 调用者已校验审批权，或已锁定本人当天的手机单行报工回执。 */
    private Map<String, Object> unauditAuthorized(PanelRegistry.PanelDef def, String no, Map<String, Object> formData) {
        // 手机退料先锁工单再复核已审出库。弃审也先取同一把锁，避免查完退料后又有新退料提交。
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.lockDraft(no);
        ProductionClosure.requireMaterialCorrectionAllowed(jdbc, def.code(), no);
        Map<String, Object> st = docStatusOf(def.code(), no);
        String status = String.valueOf(st.get("status"));
        // 产品变更申请单(2026-09-30 需求《产品开发系统需求汇总.xlsx》sheet「变更」):
        // **生效后允许反审核**重走流程 —— 依据总原则第 3 条「允许修改编辑」,以及流程图那句
        // 「项目有变动-**反审核后,重新走流程**」。此前变更单的「已生效」是死态:它不在
        // DOC_ARCHIVE_PANELS 里(既没有「申请修改」),而本方法又把状态卡在"已审核/已归档",
        // 于是生效之后整张单再也动不了(调研 2026-09-30 实测确认)。
        boolean changeEffective = CHANGE_PANEL.equals(def.code()) && "已生效".equals(status);
        // 2026-10-18 用户口径(把「弃审」与「申请修改」融合):按钮只有一个「弃审」,
        //   **但归档单必须先走申请修改并经管理员审批(状态进入「修改中」)才允许弃审** ——
        //   不再允许对「已归档」直接反审核(旧行为靠 snapshotOnUnaudit 事后补快照,
        //   现在是"先审批、再弃审",审批链与改动原因在弃审之前就已留痕)。
        boolean modifying = "修改中".equals(status);
        if ("已归档".equals(status))
            throw new IllegalStateException("该单据已归档:请先「申请修改」并经管理员审批(状态变为修改中)后再弃审");
        if (!"已审核".equals(status) && !modifying && !changeEffective)
            throw new IllegalStateException("仅已审核/修改中状态可弃审(已归档请先申请修改)");
        // 工艺路线(2026-12-04 用户口径「已经在使用的工序不能修改」):弃审是改工序的唯一入口 ⇒ 在用就不许弃审。
        //   为什么连"只改个名字"也挡:弃审后这张路线对**新建/结转**工单立刻不可用(要审核状态才可选),
        //   留下一个半截态;要改名字/备注就等工单完工,不值得为此把路线摘下来。
        if ("ROUTE".equals(def.code())) ensureRouteNotInUse(no, "弃审(修改)");
        // ★ 已生单守卫(2026-12-04 用户口径):「已经生单的弃审修改要加一个校验:如果已经生成的单据
        //   已经审核,**需要先弃审下游的单据才可以解锁上游弃审**;如果是草稿,弃审重新审核、
        //   再生单可以覆盖改过的数据」。
        //   为什么要有:各面板原有的级联(slUnauditCascade / inspUnauditCascade / returnUnauditCascade)
        //   只覆盖**部分链路**,漏掉的几条正是现场最常走的:
        //     · 送料暂收单 → 采购入库单(免检直达)  382 条 ACTIVE,其中 **381 条下游已审核** ⇒ 原先
        //       暂收单可以照样弃审,把已记账/已转ERP 的入库单留成孤儿(库存、金蝶两张单对不上);
        //     · 采购订单 → 送料暂收单 461 条下游已审核 ⇒ 订单弃审后暂收/检验/入库全成无源单;
        //     · 不合格品处理单 → 采购入库单 4 条下游已审核 ⇒ 同上。
        //   放在**库存冲回之前**:被拦时一笔都没动,不用靠事务回滚兜。
        //   草稿/修改中不拦(由各面板的级联负责作废并释放占用),已作废/已中止不拦(链已 RELEASED)。
        assertNoAuditedDownstream(def.code(), no);
        // 扫码领料(2026-12-11,方案 §3.6 两处连带风险 1):生产领料单**已有有效退料**时不许弃审。
        //   理由同 {@link #voidDoc}:退料单不在 form_flow_link 上,靠 ensureNoLiveDownstream 抓不到。
        //   放在**库存冲回之前**:被拦时一笔都没动。
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.ensureNoActiveReturn(no);
        // 检验目录守卫(2026-09-22 用户口径):挂靠单据在检验目录中已「已完成检验」时不许反审核 ——
        // 需先在检验目录点「修改」把状态回弹为「正在检验中」,再回来反审核修改
        qcCatalog.assertLinkedRowNotCompleted(def.code(), no);
        // 库存冲回(材料入库链):先冲账再弃审,余额不足或台账缺失则拒绝,整笔回滚
        stockLedger.unpostIn(def.code(), no, currentUserName());
        // 库存成本重算:单据退出 v_stock_movement 后,成本物化表同样需重算(与审核对称)
        recalcInvCostIfStockDoc(def.code());
        // 报工冲回(生产过程层):完成数量对称扣减,为负则拒绝
        if ("WO_REPORT".equals(def.code())) manuWriteback.correctCrossLineLink(no);
        woReport.unpost(def.code(), no, currentUserName());
        // 工序任务回退(A 项):报工弃审 → 任务完成量对称回退
        processTask.onUnreport(def.code(), no, currentUserName());
        if ("WO_REPORT".equals(def.code())) reconcileReportReceipts(no, currentUserName(), FinishReportDraft.Mode.REVERSE);
        // 两类工序检验单弃审联动(9.29 批次④):报工弃审 → 关联合格的**草稿**检验单作废+释放占用;
        // 检验单已审核则拒绝弃审(先弃审检验单),防「报工撤了、检验单还算数」的错位
        // (2026-10-16:清单收敛为 组装成品检验单 + 首件检验单,成型/切炭/成品检验规范已下架;
        //  与 woInspUnauditCascade 里的 target_panel_code IN ('QC_ASM_INSP','QC_FIRST_INSP') 同一份名单)
        woInspUnauditCascade(def.code(), no, currentUserName());
        // 组装成品检验单(出货检验表观)弃审**不再联动产成品入库单**(2026-11-12 用户口径:
        //   「入库不和这个单据强关联了,把之前的实现安全去除掉」)⇒ 原 asmInspUnauditCascade 已删除;
        //   存量入库单保持现状,弃审检验单不会再去作废/拦截它们。
        // 不良品处理冲回钩子同样随 QC_DISPOSAL 下架移除(见审核侧注释,2026-10-09)
        // 弃审时会**留下来待覆盖**的草稿下游单(2026-12-04 用户口径「弃审后下游还有单据就要通知」)
        List<String> keptDraftDownstream = new ArrayList<>();
        // 来料检验单弃审联动:自动生成的采购入库单为草稿则作废+释放占用+清入库单号回填;
        // 已审核(可能已记台账)则拒绝,提示先弃审入库单——防止"检验弃审了、库存已入账"的错位
        keptDraftDownstream.addAll(inspUnauditCascade(def.code(), no, currentUserName()));
        // 暂收退料单弃审联动(2026-10-04 老链路,存量的「退料单→特采单」还认):
        // 由它点「特采」生成的特采单草稿一并作废+释放;特采单已审核则拒绝(先弃审那张入库单)
        returnUnauditCascade(def.code(), no, currentUserName());
        // 检验数据记录弃审联动(2026-11-28):由它生成的不合格品处理单草稿一并作废+释放并清回处理单号;
        // 处理单已审批(已回填特采)则拒绝 —— 防「记录退回去了、处理单还挂着」
        inspRecUnauditCascade(def.code(), no, currentUserName());
        // 检验数据记录（自制）弃审联动(2026-12-04):由它生成的产成品入库单 / 不合格品处理单(自制物料)
        // **草稿/修改中**一并作废并清回填;下游已审核/审批中则抛可读异常挡住弃审 ——
        // 防「记录退回去了、入库单还挂着」(与上面来料那条同一口径)
        selfmadeInspUnauditCascade(def.code(), no, currentUserName());
        // 出货检验(功能/表观)弃审联动(2026-11-30):同上,只放草稿;处理单已审批则先弃审处理单
        shipInspNgUnauditCascade(def.code(), no, currentUserName());
        // 送料暂收单弃审联动:由它生成且已审核的来料检验单一并弃审(递归走检验单自身联动,
        // 其下游入库/退料已审核会被拒绝并提示)——否则暂收改完保存时检验单仍"已审核"
        // 被镜像同步跳过,出现"暂收改了检验没改"的错位(2026-09-17 用户报同步失效的根因)
        keptDraftDownstream.addAll(slUnauditCascade(def.code(), no, currentUserName()));
        // 弃审留痕(2026-09-12 修复):文件类面板弃审回到草稿后可直接改,此前的改动不走申请修改闭环,
        // 修改记录完全丢失。弃审时先落一份快照(弃审前的数据),此后再编辑保存/审核/审批通过时
        // 由 finalizeOpenModify 收尾 diff 并盖章再归档——弃审路径与申请修改路径留痕同构。
        if (DOC_ARCHIVE_PANELS.contains(def.code())) snapshotOnUnaudit(def, no, currentUserName());
        // 弃审同时清归档标记(文件面板审批后=已归档,弃审应回到草稿);
        // 产品变更申请单(2026-09-30):生效后反审核必须**连 effective 一起清** ——
        // 状态推导的优先级是「已生效 > 已归档 > 已审核」,只清 archived 的话
        // 单据仍被判定成「已生效」,等于没退回(实测会卡在原地)。
        jdbc.update("UPDATE yj_doc_status SET shr = NULL, shsj = NULL, archived = NULL,"
                + " effective = CASE WHEN ? = 1 THEN NULL ELSE effective END, update_at = GETDATE()"
                + " WHERE panel_code = ? AND doc_no = ?",
                CHANGE_PANEL.equals(def.code()) ? 1 : 0, def.code(), no);
        // 修改态收尾(2026-10-19):弃审 = 退回草稿重新走流程,但「申请修改→审批通过」留下的
        // modify_state='Y' 原先没清 —— 状态推导里「修改中」优先级高于草稿,弃审后单据仍显示「修改中」,
        // 用户口径「立项申请反审核,需要重新走流程」看到的就是停在修改中。这里一并清掉。
        jdbc.update("UPDATE yj_doc_status SET modify_state = NULL, update_at = GETDATE()"
                + " WHERE panel_code = ? AND doc_no = ? AND ISNULL(modify_state, N'') <> N''", def.code(), no);
        // 立项申请弃审回草稿(2026-10-08 流程图:反审核后重新走流程):对接人/项目责任人/项目等级
        // 随审核结果一起作废,否则回草稿的单还挂着上一轮的人和级。
        // ⚠ 2026-10-09 补「项目等级」:定级已改成"确定后不能改"(见 applyGrade),不清级的话
        //   弃审重审后**永远定不了级** —— applyGrade 直接拒、审批通过带等级也被拒 ⇒ 单子卡在审批中。
        //   (子 agent 跑矩阵时实测到这个死锁,根因就是这里少清一列。)
        if ("RD_APPROVAL".equals(def.code())) {
            // 2026-10-19:再加上「责任人确认收到」(备用3/备用4)—— 用户口径「立项申请反审核,需要重新走流程」
            jdbc.update("UPDATE rd_approval SET 备用1 = NULL, 备用2 = NULL, 备用3 = NULL, 备用4 = NULL, 项目等级 = NULL"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
            // 「对应的项目实施计划也跟着反审核」:按 文档编号 = 本立项单号 找到挂着的实施计划,
            // 已审核/已归档的一并退回草稿(清 shr/shsj/archived),并各自留一条联动弃审痕迹。
            for (Map<String, Object> p : jdbc.queryForList("""
                    SELECT p.单据编号, s.shr
                      FROM rd_plan p
                      JOIN yj_doc_status s ON s.panel_code = N'RD_PLAN' AND s.doc_no = p.单据编号
                     WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.文档编号, N'') = ?
                       AND ISNULL(s.shr, N'') <> N''
                    """, no)) {
                String planNo = String.valueOf(p.get("单据编号"));
                jdbc.update("UPDATE yj_doc_status SET shr = NULL, shsj = NULL, archived = NULL, update_at = GETDATE()"
                        + " WHERE panel_code = N'RD_PLAN' AND doc_no = ?", planNo);
                recordApproval("RD_PLAN", planNo, "UNAUDIT", "PENDING",
                        "立项申请 " + no + " 弃审联动:项目实施计划一并反审核");
            }
            // 实施计划退回后把进度汇总(rd_progress)与计划同步一次(幂等),避免进度里还挂着已退单的数据
            try { syncAllPlansToProgress(); } catch (Exception e) { log.warn("[立项弃审联动] 同步进度失败:{}", e.getMessage()); }
        }
        // 质量单据:弃审回草稿,纸面「审核/批准」两格随审批作废清空 + 两级节点标记复位
        // (编制格保留 —— 谁编的单没变;重新提交时会按新的提交人刷新)
        if (ADMIN_L2_PANELS.contains(def.code())) {
            jdbc.update("UPDATE yj_doc_status SET approve_node = NULL, l2_approver = NULL, update_at = GETDATE()"
                    + " WHERE panel_code = ? AND doc_no = ?", def.code(), no);
            clearAuditSignCells(def, no);
        }
        // 规格书:弃审回草稿 ⇒ 「审核 / 批准」两格随审批作废清空（「制订」保留 —— 谁编的单没变）
        if ("RD_SPEC_DOC".equals(def.code())) {
            writeSpecSignCell(def.code(), no, SPEC_SIGN_AUDIT, null);
            writeSpecSignCell(def.code(), no, SPEC_SIGN_APPROVE, null);
        }
        // 转ERP联动:弃审清 是否已转ERP/ERP单号/转ERP操作人/转ERP时间(重新审核后可再转)
        // 产品入库单 / 其他入库单 / 其他出库单 2026-10-14 接入转ERP,同批纳入本联动
        // 暂收退料单 2026-10-19 接入(《10.19 问题》第 8 条),同样纳入
        //
        // ⚠ 面板清单与表名统一取 ERP_HEAD_TABLE(唯一真源):用户 2026-11-12 明确要的
        //   「弃审后重新审核要确保可以重新转ERP(MES 改错、ERP 重新同步)」就靠这一段 ——
        //   这里漏清标记,重审后点转ERP 会被「是否已转ERP=是」守卫挡住,等于单据被永久焊死。
        if (supportsErp(def.code())) {
            String tbl = ERP_HEAD_TABLE.get(def.code());
            int cleared = jdbc.update("UPDATE " + tbl + " SET 是否已转ERP = N'否', ERP单号 = NULL,"
                    + " 转ERP操作人 = NULL, 转ERP时间 = NULL WHERE 单据编号 = ?", no);
            // 留痕:清了几行(0 行 = 该单本就没转过,属正常;>1 行 = 头上同号重复,值得排查)
            if (cleared != 0) log.info("[弃审清ERP标记] {} {} → {} 行", tbl, no, cleared);
        }
        recordApproval(def.code(), no, "UNAUDIT", "PENDING", opinionOf(formData));
        // 2026-11-09:首件/制程检验单单级审批弃审 ⇒ 纸面「审核人/审核时间」与两级节点标记一并清空
        //   (历史两级单据的审批人/审批时间原样保留,不清)
        if (SINGLE_LEVEL_INSP_PANELS.contains(def.code())) {
            jdbc.update("UPDATE yj_doc_status SET approve_node = NULL, l2_approver = NULL, update_at = GETDATE()"
                    + " WHERE panel_code = ? AND doc_no = ?", def.code(), no);
            clearAuditSignCells(def, no);
        }
        // 生产工单执行回填(对称重算):必须在上方 yj_doc_status 置 shr=NULL **之后**执行——
        // 重算以"已审核集合"为真源,挂钩早于状态清除会把弃审单仍按已审核计入,回填回旧值(2026-09-22 实测踩坑)
        manuWriteback.unpost(def.code(), no, currentUserName());
        // 功能/表观检验弃审 → 重算对应工单行结案
        //   (必须在 shr 清掉之后,口径同上方的 manuWriteback 注释)
        syncCloseAfterInsp(def.code(), no, currentUserName());
        // 2026-10-16 用户口径:产品信息表**被弃审**(退回草稿、重新走审核)同样会让四文件里的数据过期
        // ⇒ 与「申请修改」同一条通知(recordApproval 已写 UNAUDIT 留痕,故放在它之后)。
        if ("RD_PROD_INFO".equals(def.code())) notifyProdInfoChanged(no, currentUserName(), "弃审");
        // 2026-11-20 用户口径「审批之后才有对应审批人的名字」：弃审回草稿 ⇒ 两级签名作废，
        //   再走审批时由 writeBackL1Approver / writeBackL2Approver 重新写。
        //   方法内部只认 RD_PROD_INFO，其它面板调用无副作用。
        clearProdInfoApprovers(def.code(), no);
        // 2026-10-30 用户口径「要跟着退回草稿」：产品信息表弃审 ⇒ 它那张物料清单也退回**草稿**
        //   （与归档那半对称：归档时物料清单变已归档，弃审就退回草稿，别让它挂着一份"已归档"
        //     的旧 BOM 而产品信息表却是草稿）。只动状态位，不碰 mate 行。
        if ("RD_PROD_INFO".equals(def.code())) {
            String prodNoOfDoc = safeStr(jdbc.queryForList(
                    "SELECT TOP 1 [产品编号] FROM rd_prod_info_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    no).stream().findFirst().orElse(java.util.Map.of()).get("产品编号"));
            if (!prodNoOfDoc.isBlank()) markMaterialListDraft(prodNoOfDoc, currentUserName());
        }
        Map<String, Object> out = result(no, "草稿");
        // 弃审后草稿仍然占用领料额度，只有作废才回退轮次。
        // 2026-12-04 用户口径「弃审后下游还有单据就要通知」:把"留单待覆盖"的草稿下游单带回去,
        // 前端弹窗提醒现场"必须重新生单才会覆盖成新数据"(提示只走弹窗,不写单据备注)。
        if (!keptDraftDownstream.isEmpty()) {
            out.put("下游草稿待覆盖", new ArrayList<>(new LinkedHashSet<>(keptDraftDownstream)));
        }
        return out;
    }

    /**
     * 生产报工「审核后副作用」—— **审核与「审批通过」两条路共用**(2026-10-15 用户报障:
     * 「当前生产报工内点击审批不会自动填入相应的数据」「自动填入只在审核按钮实现,点击审批按钮不会实现」)。
     *
     * <p>根因:这段钩子原来**只挂在 {@code audit()}** 里;走「提交审批 → 审批通过」的报工单
     * 因此不写 {@code wgzt/wgsj}(用户看不到"相应的数据")、不解析工单行号、不生成工序检验单、
     * 不转序派线、不回填入库/领料/结案 —— 审批完了单子还是空的。
     *
     * <p>⚠ 同类问题 2026-09-16 在**来料检验单**上已经发生过一次(inspAutoPurchaseIn/inspAutoReturn
     * 只挂审核路径);说明"钩子散落在 audit 里、审批路径靠人工补记"这个结构必然反复漏。
     * 故这里把生产报工这一族的钩子抽成**一处**,两个入口共用。
     * 每一步内部都自筛面板(非本面板直接 return),所以对任意面板调用都无副作用。
     */
    private void runWoAuditHooks(PanelRegistry.PanelDef def, String no, String user) {
        // 报工记账(生产过程层):写 wgzt='Y'/wgsj、补工单行号、镜像排产到 scjl
        woReport.post(def.code(), no, user);
        // 工序任务回写(A 项):该工单该工序任务的完成量累计 + 状态推进 + 工单完工状态重算
        processTask.onReport(def.code(), no, user);
        // 转序派线(预排全程线):前道已完工 → 把工单切到下一道工序的预排线
        if ("WO_REPORT".equals(def.code())) {
            for (Map<String, Object> rr : woReport.reportRows(def.code(), no)) {
                String wo = rr.get("工单号") == null ? "" : String.valueOf(rr.get("工单号")).trim();
                Object rid = rr.get("工单行id");
                if (wo.isEmpty() || rid == null) continue;
                try {
                    processTask.applyNextProcess(wo, ((Number) rid).longValue(), user);
                } catch (Exception e) {
                    log.warn("转序派线失败(不阻断报工审核): 工单={} 行={} 报工单={} {}", wo, rid, no, e.getMessage());
                }
            }
        }
        // 任一工序报工复查首件，进入末道时另判表观。功能单仍只随建工单自动出。
        woInspGenerate(def.code(), no, user);
        // 最后一道工序报工审核 → 按日期批次自动生成产成品入库单草稿(2026-11-12 phase2b)
        finishInDraftFromReport(def.code(), no, user);
        // 组装成品检验单审核**不再自动生成产成品入库单**(2026-11-12 用户口径:
        //   「入库不和这个单据强关联了,把之前的实现安全去除掉。之后入库数量的进行得调换到其他单据」)
        //   ⇒ 原 asmInspToStock 及其数量口径类 AsmInspStockQty 已整体删除;存量已生成的入库单不动。
        // 生产工单执行回填(入库回写 rk_sl/rk_no、领料回写 ll_no2)
        manuWriteback.post(def.code(), no, user);
        ProductionClosure.afterMaterialAudit(jdbc, def.code(), no, user);
        syncCloseAfterInsp(def.code(), no, user);
        // 出货检验功能/表观 审核/审批通过 → 把单号同步到同工单行**未提交**的产成品入库单草稿
        //   (2026-11-13 用户报障「表观没有实现自动关联」:ASM 单往往在入库草稿生成之后才审核,
        //    生成时只认已审核单 ⇒ 草稿永远拿不到号;现在审核那一刻补上)
        syncFinishInInspNos(def.code(), no, user);
        // 不良品处理记账钩子已随「不良品处理单 QC_DISPOSAL」下架移除(2026-10-09,origin/main):
        //   该面板 0 单据、0 操作留痕,用户确认不要,对应的 QcDisposalService 整文件已删除。
        // ⚠ 本方法 runWoAuditHooks 是**本分支新抽**的公共方法,远端删钩子时看不到它 ⇒
        //   合并后必须在这里手工去掉 qcDisposal 调用,否则引用已删除的类、编译不过。
    }

    // ══════════════════════════════════════════════════════════════════════════════════
    // 最后一道工序报工审核 → 自动生成**产成品入库单草稿(多批次模型)**(2026-11-13 第二轮)
    //
    //   用户口径(2026-11-13):「当前的生产批次得按照当天完工的数量进行填写产成品入库中, 应该是一个单据
    //   对应一个产成品入库单; 但是这个工单会存在不同天数不同完成, 就会产生不同批次的产品, 就放在这个不同的
    //   明细行处理吧 (如果前面的已经提交审批被锁定了, 才需要生成新的产成品入库单)。意味工单会存在多个批次号,
    //   可以在工单详情追溯中看到不同的批次号进入。」
    //
    //   更早口径(2026-11-12):「产成品入库单在当前生产工单最后一道工序报工产生数量时自动生成。」
    //
    //   ⇒ 规则:
    //     · 批次号 = 该笔报工的**完工日**(scjl.wgsj 本地日期 yyyyMMdd;缺则 sc_date);
    //     · 同一工单行、同一天、最后一道工序的已审报工量合计 = 该批次入库数量(**不跨工序相加**);
    //     · 一张「未提交」的入库单承载多个批次:每个批次一条明细行(批号 + 实收数量);
    //     · 之前的入库单一旦**提交审批/已审核(锁定)**,新批次就**新建**一张入库单承接;锁定单不再改动;
    //     · 报工行键 = scjl.[报工单号](不是历史空列 sc_no);同批次幂等 = 更新数量,不重复加行;
    //     · 只生成草稿;提交/审核仍走 assertFinishInInspLink(两张出货检验单已审核)。
    //   ⚠ 报工审核触发:任何异常只 warn 不阻断报工审核(入库单生成是派生动作);
    //     另给运维/存量补偿入口 {@link #finishInBackfill}(/px/scheduleBoard/finishInBackfill)。
    //   ⚠ 2026-11-13 修掉的三个初版 bug(否则永远生成不出来):
    //     ① 报工行按 sc_no 查 → 实际写的是 [报工单号],sc_no 全空 ⇒ 0 行静默返回;
    //     ② 批次取 lot_no(产品批号,空) → 生产批次在 [批次号],且本需求要按完工日分批;
    //     ③ 数量 SUM 所有工序报工量 → 应只取最后一道工序(否则成型 5 + 装箱 10 被算成 15)。
    // ══════════════════════════════════════════════════════════════════════════════════
    private void finishInDraftFromReport(String panelCode, String reportNo, String user) {
        if (!"WO_REPORT".equals(panelCode)) return;
        try {
            reconcileReportReceipts(reportNo, user, FinishReportDraft.Mode.GENERATE);
        } catch (Exception e) {
            log.warn("[FINISH_IN] 报工 {} 自动生成产成品入库单失败(不阻断报工审核): {}", reportNo, e.getMessage());
        }
    }

    private void reconcileReportReceipts(String reportNo, String user, FinishReportDraft.Mode mode) {
        for (var row : jdbc.queryForList("""
                SELECT DISTINCT s.gldh AS wo, p.pl_xc AS xc, s.gxdm AS op
                FROM dbo.scjl s JOIN dbo.plang p ON p.pl_no=s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'
                WHERE (s.[报工单号]=? OR (ISNULL(s.[报工单号],N'')=N'' AND s.sc_no=?))
                  AND ISNULL(s.asp_cancel,'N')<>'Y' AND
                """ + WoReportService.ON_ROW, reportNo, reportNo)) {
            String wo = str(row.get("wo"));
            int xc = (int) numOr(row.get("xc"));
            if (wo.isEmpty() || xc <= 0) continue;
            if (mode == FinishReportDraft.Mode.REVERSE && !str(row.get("op")).equals(lastProcessOf(wo, xc))) continue;
            reconcileFinishIn(wo, xc, user, mode, null);
        }
    }

    /**
     * 手工补生成(运维/存量补偿):对指定工单行按**全部已审核的最后一道工序报工**重算多批次入库草稿。
     *
     * <p>幂等:未提交的入库单会补齐/更新明细行;已提交/已审核(锁定)的单据不动,后续批次另建新单。
     * 用于「修好代码后补历史工单」或现场发现漏生成时手工触发。
     */
    @Transactional
    public Map<String, Object> finishInBackfill(String wo, Long lineId, String user) {
        java.util.Map<String, Object> out = new java.util.LinkedHashMap<>();
        if (wo == null || wo.isBlank()) throw new IllegalArgumentException("请提供工单号");
        java.util.List<java.util.Map<String, Object>> rows = lineId != null
                ? jdbc.queryForList("SELECT id, ISNULL(pl_xc,0) AS xc FROM dbo.plang"
                        + " WHERE id=? AND pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", lineId, wo.trim())
                : jdbc.queryForList("SELECT id, ISNULL(pl_xc,0) AS xc FROM dbo.plang"
                        + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY pl_xc", wo.trim());
        if (rows.isEmpty()) throw new IllegalArgumentException("工单行不存在:" + wo + (lineId == null ? "" : "#" + lineId));
        int created = 0;
        int updated = 0;
        for (java.util.Map<String, Object> r : rows) {
            int xc = (int) numOr(r.get("xc"));
            var one = reconcileFinishIn(wo.trim(), xc, user, FinishReportDraft.Mode.GENERATE, null);
            created += (int) numOr(one.get("新建单据"));
            updated += (int) numOr(one.get("更新明细"));
        }
        out.put("工单号", wo.trim());
        out.put("新建单据", created);
        out.put("更新明细", updated);
        out.put("提示", created > 0
                ? "已补生成产成品入库单草稿 " + created + " 张"
                : "没有需要补生成的批次(或已有未提交入库单已是最新)");
        return out;
    }

    /**
     * 重算某工单行的多批次入库草稿(带「不合格数量」扣减 —— 2026-11-24 用户口径)。
     *
     * <p>用户口径:「要求需要实现当前的不合格处理数量能影响到后面的产成品入库的实际数量。
     * 也就是这些内容都和工单相关联。」</p>
     *
     * <p>口径:</p>
     * <ul>
     *   <li>不合格数量来源 = 两张不合格品处理单:**制程 {@code qc_bhc}**(出货检验功能判不合格)
     *       + **成品 {@code qc_bhc_cp}**(出货检验表观判不合格);两者都带 工单号/工单行号/批次号;</li>
     *   <li>归集键 = **工单号 + 工单行号(+批次号=yMMdd 完工日)**;处理单没填行号(历史单/手工单)按整工单归集,
     *       处理单没填批次 ⇒ 记到**最新批次**(本次生成里最靠后的那批),并写 warn 日志;</li>
     *   <li>每批明细行:`实收数量 = 完工报工量 − 已锁定批次量 − 不合格数量`(下限 0),
     *       `不合格数量` 同步写进明细列(该列 2026-11-18 起就有,此前只记录不扣减);</li>
     *   <li>不合格处理单保存时只下调实收数量,
     *       绝不把用户手工改小的值再抬回去;</li>
     *   <li>取不到处理单表/列(老库、测试库缺迁移)⇒ 按 0 处理并 warn,不阻断开单。</li>
     * </ul>
     */
    private Map<String, Object> reconcileFinishIn(String wo, int xc, String user, FinishReportDraft.Mode mode, String checkNo) {
        java.util.Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("新建单据", 0);
        out.put("更新明细", 0);
        String lastOp = lastProcessOf(wo, xc);
        if (lastOp.isEmpty()) {
            if (checkNo != null) throw new IllegalStateException("无法核实入库单 " + checkNo + " 的末道工序");
            return out;
        }
        java.util.Map<String, Object> p;
        try {
            p = jdbc.queryForMap("SELECT TOP 1 ISNULL(dm,N'') AS dm, ISNULL(mc,N'') AS mc,"
                    + " ISNULL(gg,N'') AS gg, ISNULL(jldw,N'') AS jldw FROM dbo.plang WITH(UPDLOCK,ROWLOCK)"
                    + " WHERE pl_no=? AND ISNULL(pl_xc,0)=? AND ISNULL(asp_cancel,'N')<>'Y'", wo, xc);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            if (checkNo != null) throw new IllegalStateException("报工入库单 " + checkNo + " 关联工单行不存在");
            return out;
        }
        String inv = str(p.get("dm"));
        String invName = str(p.get("mc"));
        String spec = str(p.get("gg"));
        String unit = str(p.get("jldw"));
        if (inv.isEmpty()) {
            if (checkNo != null) throw new IllegalStateException("报工入库单 " + checkNo + " 关联产品为空");
            return out;
        }
        // 各批次(完工日)的最后一道工序已审报工量
        java.util.List<java.util.Map<String, Object>> batches = jdbc.queryForList(
                "SELECT CONVERT(varchar(8), COALESCE(s.wgsj, s.sc_date), 112) AS batch, ISNULL(SUM(s.sl),0) AS qty"
                        + " FROM dbo.scjl s JOIN dbo.plang p ON p.pl_no=s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " WHERE s.gldh=? AND p.pl_xc=? AND ISNULL(s.gxdm,N'')=? AND " + WoReportService.APPROVED_ON_ROW
                        + " AND COALESCE(s.wgsj, s.sc_date) IS NOT NULL"
                        + " GROUP BY CONVERT(varchar(8), COALESCE(s.wgsj, s.sc_date), 112) ORDER BY 1", wo, xc, lastOp);
        if (batches.isEmpty() && (mode == FinishReportDraft.Mode.GENERATE || mode == FinishReportDraft.Mode.LOWER)) return out;
        // 2026-12-08 用户口径(报障「改成恒亿仓→审核→又变回 C仓」):
        //   「主要不覆盖手动更改内容,可以不要默认仓」⇒ 本方法**不再解析、也不再写仓库**:
        //   · 自动生成的草稿不预填仓库,由仓库审核在界面上自己选;
        //   · 更新既有草稿时**绝不覆盖**已经填好的仓库(原来每次都用 finishWarehouse() 改回去,
        //     而那个方法按「名称/分类含成品的第一个启用仓」取,恰好命中的是 CK-C C仓);
        //   · 仓库为空由提交/审核前的门禁 assertFinishInInspLink 提示补,不在这里兜;
        //   · 记账与转ERP 都是「行仓库 > 头仓库」(StockLedgerService / KingdeePushService),填哪边都算。
        // 既有 MES 自建入库单(外部单据号空)+ 状态:草稿=可追加多批次;审批中/已审核=锁定;作废忽略
        java.util.List<java.util.Map<String, Object>> docs = jdbc.queryForList(
                "SELECT f.单据编号 AS no, " + FinishReportDraft.AUTO_COLUMN
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'作废'"
                        + "      WHEN ISNULL(s.shr,N'')<>N'' THEN N'已审核'"
                        + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' ELSE N'草稿' END AS st"
                        + " FROM dbo.bd_finish_in f WITH(UPDLOCK,ROWLOCK) LEFT JOIN dbo.yj_doc_status s"
                        + "   ON s.panel_code=N'FINISH_IN' AND s.doc_no=f.单据编号"
                        + " WHERE f.加工单号=? AND ISNULL(f.工单行号,0)=? AND ISNULL(f.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(f.外部单据号,N'')=N'' ORDER BY f.id", wo, xc);
        java.util.Map<String, Double> lockedQty = new java.util.LinkedHashMap<>();
        String openNo = null;
        var drafts = new ArrayList<String>();
        for (java.util.Map<String, Object> d : docs) {
            String st = str(d.get("st"));
            String no = str(d.get("no"));
            if ("作废".equals(st) || no.equals(checkNo)) continue;
            if ("草稿".equals(st)) {
                if (numOr(d.get("autoDoc")) != 1) continue;
                drafts.add(no);
                if (openNo == null || no.compareTo(openNo) > 0) openNo = no;   // 最新一张未提交单
                continue;
            }
            if (mode == FinishReportDraft.Mode.REVERSE && "审批中".equals(st) && numOr(d.get("autoDoc")) == 1)
                throw new IllegalStateException("请先撤回审批中的报工入库单 " + no + " 再弃审报工");
            // 已提交审批/已审核 = 锁定:该批次已入库数量参与扣减,后续补差额(锁定单不改)
            for (java.util.Map<String, Object> l : jdbc.queryForList(
                    "SELECT ISNULL(批号,N'') AS batch, ISNULL(实收数量,0) AS qty FROM dbo.bl_finish_in"
                            + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", no)) {
                lockedQty.merge(str(l.get("batch")), numOr(l.get("qty")), Double::sum);
            }
        }
        java.util.List<java.util.Map<String, Object>> need = new java.util.ArrayList<>();
        // ── 不合格数量(2026-11-24):制程 qc_bhc + 成品 qc_bhc_cp,按 工单号+工单行号(+批次) 归集 ──
        java.util.Map<String, Double> ngByBatch = new java.util.LinkedHashMap<>();
        double ngLoose = 0d;
        for (java.util.Map<String, Object> r : ngRowsOf(wo, xc)) {
            String nb = str(r.get("batch"));
            double ng = numOr(r.get("ng"));
            if (ng <= 0) continue;
            if (nb.isEmpty()) ngLoose = roundQty(ngLoose + ng);
            else ngByBatch.merge(nb, ng, (a, b) -> roundQty(a + b));
        }
        // 处理单批次对不上本次报工的任何批次(手工填错/更早批次):并入「未填批次」按最新批次扣,
        // 否则这笔不合格会留在 ngByBatch 里、永远不参与扣减(静默丢失,违背「数量要影响入库」口径)。
        if (!ngByBatch.isEmpty()) {
            java.util.Set<String> knownBatch = new java.util.HashSet<>();
            for (java.util.Map<String, Object> b : batches) knownBatch.add(str(b.get("batch")));
            for (String k : new java.util.ArrayList<>(ngByBatch.keySet())) {
                if (k.isEmpty() || knownBatch.contains(k)) continue;
                ngLoose = roundQty(ngLoose + ngByBatch.remove(k));
                log.warn("[FINISH_IN] 工单 {} 行 {}:不合格处理单批次 {} 不在本次报工批次内,按未填批次归集到最新批次",
                        wo, xc, k);
            }
        }
        double overBatch = 0;
        for (java.util.Map<String, Object> b : batches) {
            String batch = str(b.get("batch"));
            double total = numOr(b.get("qty"));
            double got = lockedQty.getOrDefault(batch, 0d);
            double ng = ngByBatch.getOrDefault(batch, 0d);
            // 2026-11-24 用户口径:明细「生产数量」= 接受报工的数量(= 该批完工报工量 − 已锁定批次量),
            //   「实收数量」= 生产数量 − 不合格数量(自动算,下限 0);不再把报工量直接写进实收数量。
            double produced = roundQty(total - got);
            double qty = roundQty(produced - ng);
            overBatch = roundQty(overBatch + Math.max(0, ng - Math.max(0, produced)));
            if (batch.isEmpty() || (qty <= 0.0001 && produced <= 0.0001 && ng <= 0.0001)) continue;
            java.util.Map<String, Object> item = new java.util.LinkedHashMap<>();
            item.put("batch", batch);
            item.put("produced", Math.max(0d, produced));
            item.put("qty", Math.max(0d, qty));
            item.put("ng", ng);
            need.add(item);
        }
        BigDecimal loose = BigDecimal.valueOf(ngLoose);
        BigDecimal unassigned = FinishReportDraft.assignLoose(need, loose);
        if (loose.signum() > 0)
            log.warn("[FINISH_IN] 工单 {} 行 {} 未定位批次的不合格数量 {}，已扣 {}，余额 {}",
                    wo, xc, loose, loose.subtract(unassigned), unassigned);
        BigDecimal balance = unassigned.add(BigDecimal.valueOf(overBatch));
        if (balance.signum() > 0)
            log.warn("[FINISH_IN] 工单 {} 行 {} 有未分配不合格数量 {}，入库前需核对处理单", wo, xc, balance);
        FinishReportDraft.requireAllocated(mode, balance, wo, xc);
        if (mode == FinishReportDraft.Mode.CHECK) {
            FinishReportDraft.check(jdbc, checkNo, inv, need);
            return out;
        }
        if (mode != FinishReportDraft.Mode.GENERATE) {
            FinishReportDraft.reduce(jdbc, drafts, need, user, mode == FinishReportDraft.Mode.REVERSE
                    ? no -> voidDoc(registry.panel("FINISH_IN"), no, user) : null);
            return out;
        }
        if (need.isEmpty()) return out;
        String procNo = latestInsp("QC_PROC_INSP", wo, xc);
        String asmNo = latestInsp("QC_ASM_INSP", wo, xc);
        if (openNo != null) {
            // 未提交单:补齐/更新明细行(一张单承载多批次)
            for (java.util.Map<String, Object> item : need) {
                String batch = str(item.get("batch"));
                double qty = numOr(item.get("qty"));
                double ng = numOr(item.get("ng"));
                double produced = numOr(item.get("produced"));
                java.util.List<java.util.Map<String, Object>> exists = jdbc.queryForList(
                        "SELECT id, ISNULL(生产数量,0) AS produced, ISNULL(实收数量,0) AS qty FROM dbo.bl_finish_in"
                                + " WHERE 单据编号=? AND ISNULL(批号,N'')=?"
                                + " AND ISNULL(asp_cancel,'N')<>'Y'", openNo, batch);
                if (exists.isEmpty()) {
                    Integer seq = jdbc.queryForObject(
                            "SELECT ISNULL(MAX(序号),0)+1 FROM dbo.bl_finish_in WHERE 单据编号=?", Integer.class, openNo);
                    jdbc.update("INSERT INTO dbo.bl_finish_in (单据编号, 序号, 产品编码, 产品名称, 规格型号, 计量单位,"
                                    + " 批号, 生产数量, 实收数量, 不合格数量, asp_cancel, asp_user1, asp_time1)"
                                    + " VALUES (?,?,?,?,?,?,?,?,?,?,N'N',?,GETDATE())",
                            openNo, seq, inv, invName, spec, unit, batch, produced, qty, ng, user);
                } else {
                    jdbc.update("UPDATE dbo.bl_finish_in SET 生产数量=?, 实收数量=?, 不合格数量=?,"
                                    + " 产品编码=CASE WHEN ISNULL(产品编码,N'')=N'' THEN ? ELSE 产品编码 END,"
                                    + " 产品名称=CASE WHEN ISNULL(产品名称,N'')=N'' THEN ? ELSE 产品名称 END,"
                                    + " 规格型号=CASE WHEN ISNULL(规格型号,N'')=N'' THEN ? ELSE 规格型号 END,"
                                    + " 计量单位=CASE WHEN ISNULL(计量单位,N'')=N'' THEN ? ELSE 计量单位 END"
                                    + " WHERE id=?", produced, qty, ng, inv, invName, spec, unit, exists.get(0).get("id"));
                }
                out.put("更新明细", (int) numOr(out.get("更新明细")) + 1);
            }
            if (!procNo.isEmpty()) jdbc.update("UPDATE dbo.bd_finish_in SET 出货检验功能单号=?"
                    + " WHERE 单据编号=? AND ISNULL(出货检验功能单号,N'')=N''", procNo, openNo);
            if (!asmNo.isEmpty()) jdbc.update("UPDATE dbo.bd_finish_in SET 出货检验表观单号=?"
                    + " WHERE 单据编号=? AND ISNULL(出货检验表观单号,N'')=N''", asmNo, openNo);
            log.info("[FINISH_IN] 工单 {} 行 {} 更新未提交入库单 {} 明细 {} 批次(最后一道工序 {})",
                    wo, xc, openNo, need.size(), lastOp);
            return out;
        }
        // 没有未提交单:新建一张(承载本次全部待入批次;历史锁定单保持不动)
        String firstBatch = str(need.get(0).get("batch"));
        java.util.Map<String, Object> head = new java.util.LinkedHashMap<>();
        head.put("单据日期", firstBatch.length() == 8
                ? firstBatch.substring(0, 4) + "-" + firstBatch.substring(4, 6) + "-" + firstBatch.substring(6, 8)
                : java.time.LocalDate.now().toString());
        head.put("业务类型", "产成品入库");
        // 2026-12-08:不再预填仓库(用户口径「可以不要默认仓」),由仓库审核补充后再提交/审核
        head.put("加工单号", wo);
        head.put("工单行号", xc);
        head.put("批次号", firstBatch);
        if (!procNo.isEmpty()) head.put("出货检验功能单号", procNo);
        if (!asmNo.isEmpty()) head.put("出货检验表观单号", asmNo);
        head.put("备注", "由报工自动生成(最后一道工序 " + lastOp + " 按完工日分批);多批次见明细行,已提交/已审核的单据不再改动");
        java.util.List<java.util.Map<String, Object>> items = new java.util.ArrayList<>();
        for (java.util.Map<String, Object> item : need) {
            java.util.Map<String, Object> line = new java.util.LinkedHashMap<>();
            line.put("序号", items.size() + 1);
            line.put("产品编码", inv);
            line.put("产品名称", invName);
            if (!spec.isEmpty()) line.put("规格型号", spec);
            if (!unit.isEmpty()) line.put("计量单位", unit);
            line.put("批次号", str(item.get("batch")));
            line.put("生产数量", numOr(item.get("produced")));
            line.put("实收数量", numOr(item.get("qty")));
            if (numOr(item.get("ng")) > 0.0001) line.put("不合格数量", numOr(item.get("ng")));
            items.add(line);
        }
        head.put("detail", java.util.Map.of("items", items));
        java.util.Map<String, Object> saved = save(registry.panel("FINISH_IN"), head, false);
        FinishReportDraft.link(jdbc, str(saved.get("编号")), wo, xc, user);
        out.put("新建单据", 1);
        log.info("[FINISH_IN] 工单 {} 行 {} 自动生成产成品入库草稿 {} (最后一道工序 {};批次 {})",
                wo, xc, saved.get("编号"), lastOp,
                need.stream().map(x -> x.get("batch") + "=" + x.get("qty")).toList());
        return out;
    }

    /** 数量四舍五入(与 scjl.sl 精度一致) */
    private static double roundQty(double v) {
        return Math.round(v * 10000d) / 10000d;
    }

    /**
     * 某工单行的「不合格处理数量」明细(2026-11-24):制程 {@code qc_bhc} + 成品 {@code qc_bhc_cp}。
     *
     * <p>行号匹配:处理单行号 = 本行则计入;处理单行号为 0/NULL(历史单、手工建的处理单)
     * **只在「单行工单」上**并入本行 —— 多行工单无法判断这笔不合格属于哪一行,若每行都算一遍
     * 会把同一笔数量重复扣到每条入库草稿上(2026-11-24 审查发现:多行工单重复扣减)。</p>
     *
     * <p>返回 {@code [{batch, ng}]};表/列缺失(老库未跑迁移)⇒ 空列表 + warn,不抛。</p>
     */
    private java.util.List<java.util.Map<String, Object>> ngRowsOf(String wo, int xc) {
        java.util.List<java.util.Map<String, Object>> all = new java.util.ArrayList<>();
        // 未填行号的处理单只在单行工单上按该行归集;多行工单宁可不扣(留 warn),也不能重复扣
        boolean looseOk = xc > 0 && singleLineWorkOrder(wo);
        String lineCond = looseOk
                ? "(ISNULL([工单行号],0)=? OR ISNULL([工单行号],0)=0)"
                : "ISNULL([工单行号],0)=?";
        for (String table : new String[]{"qc_bhc", "qc_bhc_cp"}) {
            try {
                all.addAll(jdbc.queryForList(
                        "SELECT ISNULL([批次号],N'') AS batch, ISNULL(SUM(ISNULL([不合格品数量],0)),0) AS ng"
                                + " FROM dbo." + table
                                + " WHERE [工单号]=? AND " + lineCond
                                + "   AND ISNULL(asp_cancel,'N')<>'Y'"
                                + " GROUP BY ISNULL([批次号],N'')", wo, xc));
            } catch (RuntimeException e) {
                log.warn("[FINISH_IN] 取 {} 的不合格处理数量失败(按 0 处理): {}", table, e.getMessage());
            }
        }
        if (looseOk) {
            // 有未填行号的处理单被并入时才提示一次(便于排查"数量对不上"的来路)
            try {
                Integer loose = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM ("
                                + " SELECT id FROM dbo.qc_bhc WHERE [工单号]=? AND ISNULL([工单行号],0)=0"
                                + "   AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL([不合格品数量],0)>0"
                                + " UNION ALL"
                                + " SELECT id FROM dbo.qc_bhc_cp WHERE [工单号]=? AND ISNULL([工单行号],0)=0"
                                + "   AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL([不合格品数量],0)>0) t",
                        Integer.class, wo, wo);
                if (loose != null && loose > 0) {
                    log.warn("[FINISH_IN] 工单 {} 有 {} 张未填工单行号的不合格处理单,已按单行工单归集到第 {} 行",
                            wo, loose, xc);
                }
            } catch (RuntimeException ignored) {
                // 提示查询失败不影响主链路
            }
        }
        return all;
    }

    /** 该工单是否只有一行(plang.pl_xc 去重后 = 1);查不到/异常 ⇒ false(按多行处理,宁可不猜) */
    private boolean singleLineWorkOrder(String wo) {
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(DISTINCT ISNULL(pl_xc,0)) FROM dbo.plang"
                            + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, wo);
            return n != null && n == 1;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * 不合格品处理单(制程/成品)落库后 → 把该工单行的产成品入库草稿按不合格数量**下调**
     * (只下调,不抬回;用户口径 2026-11-24「不合格处理数量能影响到后面的产成品入库的实际数量」)。
     */
    private void refreshFinishInAfterNg(PanelRegistry.PanelDef def, String no, String user) {
        if (def == null || no == null || !("QC_BHC".equals(def.code()) || "QC_BHCP".equals(def.code()))) return;
        if (def.headTable() == null || def.headTable().isBlank()) return;
        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT ISNULL([工单号],N'') AS wo, ISNULL([工单行号],0) AS xc FROM dbo." + def.headTable()
                            + " WHERE [单据编号]=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
            if (rows.isEmpty()) return;
            String wo = str(rows.get(0).get("wo"));
            if (wo.isEmpty()) return;
            int xc = (int) numOr(rows.get(0).get("xc"));
            if (xc > 0) {
                reconcileFinishIn(wo, xc, user, FinishReportDraft.Mode.LOWER, null);
                return;
            }
            // 处理单没写行号(手工单/历史单):只有单行工单能确定归属;
            // 多行工单若逐行刷新,同一笔不合格会被每行各扣一遍(审查发现),故只留 warn 不猜。
            java.util.List<java.util.Map<String, Object>> lines = jdbc.queryForList(
                    "SELECT DISTINCT ISNULL(pl_xc,0) AS xc FROM dbo.plang"
                            + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 1", wo);
            if (lines.size() == 1) {
                int x = (int) numOr(lines.get(0).get("xc"));
                if (x > 0) reconcileFinishIn(wo, x, user, FinishReportDraft.Mode.LOWER, null);
            } else if (lines.size() > 1) {
                log.warn("[FINISH_IN] 不合格处理单 {} {} 未填工单行号,工单 {} 有 {} 行,无法确定扣减归属,已跳过"
                        + "(从出货检验单判不合格入口自动建单会带出行号;手工建单请按工单行分开)", def.code(), no, wo, lines.size());
            }
        } catch (RuntimeException e) {
            log.warn("[FINISH_IN] 不合格处理单 {} {} 落库后刷新入库草稿失败(不阻断): {}", def.code(), no, e.getMessage());
        }
    }


    /** 工单行的**最后一道工序**名称:优先工序台账(wo_process_line.工序序最大),回退 工单行工艺路线(bs_route.加工顺序最大);取不到返回空(不猜)。 */
    private String lastProcessOf(String wo, int xc) {
        try {
            java.util.List<String> ops = jdbc.queryForList(
                    "SELECT TOP 1 w.工序 FROM dbo.wo_process_line w"
                            + " JOIN dbo.plang p ON p.pl_no = w.工单号 AND p.id = w.工单行id"
                            + " WHERE w.工单号=? AND ISNULL(p.pl_xc,0)=? AND ISNULL(w.asp_cancel,'N')<>'Y'"
                            + " ORDER BY ISNULL(w.工序序,0) DESC", String.class, wo, xc);
            if (!ops.isEmpty() && ops.get(0) != null && !ops.get(0).isBlank()) return ops.get(0).trim();
            java.util.List<String> ops2 = jdbc.queryForList(
                    "SELECT TOP 1 r.工序名称 FROM dbo.plang p"
                            + " JOIN dbo.bs_route r ON r.工艺路线编码 = p.工艺路线"
                            + " WHERE p.pl_no=? AND ISNULL(p.pl_xc,0)=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " AND ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(r.工序名称,N'')<>N''"
                            + " ORDER BY ISNULL(r.加工顺序,999) DESC", String.class, wo, xc);
            return ops2.isEmpty() || ops2.get(0) == null ? "" : ops2.get(0).trim();
        } catch (RuntimeException e) {
            log.warn("[FINISH_IN] 取工单 {} 行 {} 最后一道工序失败: {}", wo, xc, e.getMessage());
            return "";
        }
    }

    private String latestInsp(String panel, String wo, int xc) {
        try {
            return ProductionInspection.latest(jdbc, panel, wo, xc);
        } catch (RuntimeException e) {
            log.warn("[FINISH_IN] 匹配 {} 检验单失败(工单 {} 行 {}): {}", panel, wo, xc, e.getMessage());
            return "";
        }
    }

    /**
     * QC 检验单(出货检验功能/表观)**审核/审批通过**后,把单号同步到同工单行**未提交**的产成品入库单。
     *
     * <p>用户口径(2026-11-13):两张检验单完成后入库单要能自动关联;草稿可以先空着,
     * 检验单审核那一刻自动补上是最自然的时机(否则要人工再点补生成/手工选单)。
     *
     * <p>只补空位、不覆盖已有值;只动**草稿**(未提交/未审核/未作废)的 MES 自建入库单;
     * 非两张检验面板、异常都直接返回/仅 warn(不阻断检验单审核)。
     */
    private void syncFinishInInspNos(String panelCode, String inspNo, String user) {
        try {
            for (var r : ProductionInspection.affected(jdbc,panelCode,inspNo)) {
                String wo = str(r.get("wo"));
                int xc = (int) numOr(r.get("xc"));
                if (wo.isEmpty() || xc <= 0) continue;
                String procNo = latestInsp("QC_PROC_INSP", wo, xc);
                String asmNo = latestInsp("QC_ASM_INSP", wo, xc);
                if (procNo.isEmpty() && asmNo.isEmpty()) continue;
                int n = jdbc.update("UPDATE f SET"
                                + " 出货检验功能单号=CASE WHEN ISNULL(f.出货检验功能单号,N'')=N'' THEN ? ELSE f.出货检验功能单号 END,"
                                + " 出货检验表观单号=CASE WHEN ISNULL(f.出货检验表观单号,N'')=N'' THEN ? ELSE f.出货检验表观单号 END"
                                + " FROM dbo.bd_finish_in f"
                                + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'FINISH_IN' AND s.doc_no=f.单据编号"
                                + " WHERE f.加工单号=? AND ISNULL(f.工单行号,0)=? AND ISNULL(f.asp_cancel,'N')<>'Y'"
                                + "   AND ISNULL(f.外部单据号,N'')=N''"
                                + "   AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.pending,'N')<>'Y' AND s.shr IS NULL",
                        procNo, asmNo, wo, xc);
                if (n > 0) log.info("[FINISH_IN] 检验单 {} 审核 → 同步入库草稿检验单号(工单 {} 行 {}): 功能={} 表观={} 影响 {} 张",
                        inspNo, wo, xc, procNo, asmNo, n);
            }
        } catch (Exception e) {
            log.warn("[FINISH_IN] 检验单 {} 同步入库单检验单号失败(不阻断): {}", inspNo, e.getMessage());
        }
    }

    /** 功能和表观共用行级判据，老单只能按唯一非空批次找到一行。 */
    private void syncCloseAfterInsp(String panelCode, String inspNo, String user) {
        for (var row : ProductionInspection.affected(jdbc,panelCode,inspNo)) {
            processTask.syncCloseState(((Number) row.get("id")).longValue(), user);
        }
    }

    // ---- 中止(对齐 PANDA/T+ 整单中止、生产工单中止执行):仅已审核可中止,恢复保留原审核留痕 ----

    /** 中止:已审核 → 已中止(留痕 stop_by/stop_at;shr 保留,取消中止后回到已审核) */
    private Map<String, Object> stop(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        ensureDocExists(def, no);
        Map<String, Object> st = docStatusOf(def.code(), no);
        String status = String.valueOf(st.get("status"));
        if ("已作废".equals(status)) throw new IllegalStateException("已作废单据不可中止");
        if ("已中止".equals(status)) throw new IllegalStateException("单据已是已中止状态");
        if (!"已审核".equals(status)) throw new IllegalStateException("仅已审核状态可中止");
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET stopped = 'Y', stop_by = ?, stop_at = GETDATE(), update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, stopped, stop_by, stop_at, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), GETDATE());",
                def.code(), no, currentUserName(), currentUserName());
        recordApproval(def.code(), no, "STOP", "STOPPED", opinionOf(formData));
        return result(no, "已中止");
    }

    /** 取消中止(生产工单「草稿」按钮):已中止 → 恢复(shr 保留则已审核,否则草稿) */
    private Map<String, Object> unstop(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"已中止".equals(st.get("status"))) throw new IllegalStateException("仅已中止状态可恢复");
        jdbc.update("UPDATE yj_doc_status SET stopped = 'N', stop_by = NULL, stop_at = NULL, update_at = GETDATE()"
                + " WHERE panel_code = ? AND doc_no = ?", def.code(), no);
        recordApproval(def.code(), no, "UNSTOP", "UNSTOPPED", opinionOf(formData));
        Map<String, Object> after = docStatusOf(def.code(), no);
        return result(no, String.valueOf(after.get("status")));
    }

    // ---- 审批流(照搬 light-mes PxService):提交/通过/驳回全留痕,防伪校验 ----

    /** 提交审批(对外动作:仅草稿/修改中 → 审批中;变更单另有发起人身份与会签前置校验) */
    /** Mobile entry owns its report permission. Desktop keeps the document submit permission. */
    @Transactional
    public Map<String, Object> saveMobileWorkReport(Map<String, Object> line, String token) {
        panelPermissionService.requireAnyPerm(PagePanelRegistry.MOBILE_REPORT, "报工", "report");
        String actor = currentUserName();
        WorkReportReceipt receipt = WorkReportReceipt.of(actor, token, line);
        String previous = receipt.previous(jdbc);
        if (previous != null) {
            var def = registry.panel("WO_REPORT");
            ensureDocExists(def, previous);
            if (!"已审核".equals(docStatusOf("WO_REPORT", previous).get("status")))
                throw new IllegalStateException("原报工单已撤回或状态发生变化，请核对原单 " + previous);
            return result(def, previous, "已审核");
        }
        line.put("报工人", realNameOf(actor));
        Map<String,Object> head = Map.of("单据日期", LocalDate.now().toString(), "detail", Map.of("items", List.of(line)));
        Map<String,Object> saved = callButton("WO_REPORT", "保存", head, Map.of());
        String no = requireNo(saved);
        Map<String,Object> posted = postWorkReport(no);
        receipt.recordSuccess(jdbc, no);
        return posted;
    }

    public List<Map<String, Object>> todayWorkReports(String wo, Long rowId) {
        if (wo == null) panelPermissionService.requireAnyPerm(PagePanelRegistry.MOBILE_REPORT, "报工", "report");
        return MobileWorkReports.today(jdbc, currentUserName(), wo, rowId);
    }

    @Transactional
    public Map<String, Object> withdrawMobileWorkReport(MobileWorkReports.Withdrawal request) {
        panelPermissionService.requireAnyPerm(PagePanelRegistry.MOBILE_REPORT, "报工", "report");
        String actor = currentUserName();
        String no = request.lockOriginal(jdbc, actor);
        var def = registry.panel("WO_REPORT");
        if (!"已审核".equals(docStatusOf(def.code(), no).get("status")))
            throw new IllegalStateException(MobileWorkReports.CHANGED);
        unauditAuthorized(def, no, Map.of("审批意见", "手机端本人撤回报工"));
        var result = deleteDraft(def, no, actor);
        request.cancel(jdbc, actor, no);
        return result;
    }

    private Map<String, Object> postWorkReport(String no) {
        PanelRegistry.PanelDef def = registry.panel("WO_REPORT");
        ensureDocExists(def, no);
        String actor = currentUserName();
        // Consume the draft once. Validation or downstream errors roll this back with the report.
        jdbc.queryForList("SELECT doc_no FROM yj_doc_status WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE panel_code='WO_REPORT' AND doc_no=?", String.class, no);
        if (!"草稿".equals(docStatusOf(def.code(), no).get("status")))
            throw new IllegalStateException("仅草稿报工单可提交");
        ensureDocRequiredFilled(def, no, "提交报工");
        woReport.validateBeforeSubmit(def.code(), no);
        int changed = jdbc.update("UPDATE yj_doc_status SET shr=?, shsj=GETDATE(), saved='Y', update_at=GETDATE()"
                + " WHERE panel_code='WO_REPORT' AND doc_no=? AND NULLIF(shr,N'') IS NULL"
                + " AND ISNULL(pending,'N')='N' AND ISNULL(canceled,'N')='N'", actor, no);
        if (changed != 1) throw new IllegalStateException("报工单状态已变化，请刷新");
        woReport.stampSubmitDate(def.code(), no);
        runWoAuditHooks(def, no, actor);
        recordApproval(def.code(), no, "SUBMIT", "APPROVED", "报工提交生效");
        return result(def, no, "已审核");
    }

    private Map<String, Object> submitApproval(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        ensureDocExists(def, no);
        if ("FINISH_IN".equals(def.code())) assertFinishInInspLink(no);
        String operator = currentUserName();
        // 产品变更申请单(2026-09-21):提交审批 = 发起人(∪管理员)的动作;勾了「需会签=是」的单
        // 必须先会签全部通过才能送审(用户口径:会签通过才进审核)
        if (CHANGE_PANEL.equals(def.code())) {
            requireChangeInitiator(no, operator);
            if ("是".equals(changeHead(no, "需会签")) && !signoffAllApproved(no))
                throw new IllegalStateException("本单勾选了「需会签」，请先提交会签并等全部会签通过后再提交审批");
        }
        return doSubmitApproval(def, no, opinionOf(formData), formData);
    }

    /**
     * 提交审批内核(会签全部通过后由系统自动调用,故**不校验发起人身份**:最后一位会签人不是发起人)。
     * 其余逐字同原路径:仅草稿/修改中可提交,写 pending='Y' + SUBMIT 留痕 + 通知审批人。
     */
    private Map<String, Object> doSubmitApproval(PanelRegistry.PanelDef def, String no, String opinion, Map<String, Object> formData) {
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.lockDraft(no);
        Map<String, Object> st = docStatusOf(def.code(), no);
        // 修改态(文件类:申请修改经管理员审批通过)同样可提交审批,通过后 finalizeModify 再归档
        if (!"草稿".equals(st.get("status")) && !"修改中".equals(st.get("status")))
            throw new IllegalStateException("仅草稿或修改中状态可提交审批");
        // 文档级必填(2026-11-17 用户口径「必填没填也可以提交审批」):
        // 这里按**库里的单据**核表头+明细必填 —— 不点保存直接点提交审批时,载荷里只有单号,
        // 保存那两道载荷校验等于没跑(见 ensureDocRequiredFilled 方法注释)。
        ensureDocRequiredFilled(def, no, "提交审批");
        // 来料检验单:送检数量必须 > 0、合格数量非空、数量守恒(2026-11-17 第二轮口径
        // 「新增明细行会默认填 0,这个可能会帮助跳过检验」)。审核路径同一道闸门;
        // 提交审批这里也核一遍,别让「0 送检 / 0 合格」的单先混进审批流。
        if ("QC_INSP".equals(def.code())) ensureInspOkQtyFilledForAudit(def, no, formData, "提交审批");
        // 工序报工单:报工的**整行校验**前移到「提交审批」(2026-11-01 用户口径:
        //   「这个需要在提交审批处来进行校验而不是点击审批通过的时候出现校验」/「当前这个也是」)。
        //   校验内容 = 审核同一份判据(行锚点 / 工序在本行工艺路线内 / 不跳序 / 数量上限 /
        //   工单存在·未结案·已排产),见 WoReportService.validateRow。原实现只在审核(审批通过)才跑
        //   ⇒ 编制者带坏数据提交,审批人点「审批通过」才被拦,还得先驳回回草稿改。
        woReport.validateBeforeSubmit(def.code(), no);
        // 工序报工单:单据日期在**提交审批这一刻**自动生成(= 提交当天,覆盖草稿期日期)
        //   2026-11-01 用户口径「当前工序报工的单据日期应该在提交审批的时候自动生成」。
        //   排产看板日期列/完工明细都按它归日,草稿存放几天再送审时以送审日为准。
        woReport.stampSubmitDate(def.code(), no);
        String operator = currentUserName();
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET pending = 'Y', pending_by = ?, pending_at = GETDATE(), shr = NULL, shsj = NULL, canceled = 'N', approve_node = 1, l2_approver = NULL, update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, pending, pending_by, pending_at, canceled, approve_node, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), 'N', 1, GETDATE());",
                def.code(), no, operator, operator);
        recordApproval(def.code(), no, "SUBMIT", "PENDING", opinion);
        // 样品申请单(2026-11-06):纸面落款「申请」(外部单)/「申请人」(内部单) = 提交审批的人。
        // 模板《新系统-样品流程和相关表格式.xlsx》:「申请人录完之后提交」⇒ 申请格落提交人。
        writeSampleSign(def.code(), no, SAMPLE_SIGN_APPLY, operator);
        // 申请立项人 = 提交审批的人(2026-10-09 用户口径:「申请立项人是一开始提交审批的人」)。
        // 与「保存=送审」两条路同口径(本文件 :468-500 那两处);前端新增单据时按登录用户预填的姓名
        // 只是草稿期的显示兜底,提交这一刻以操作人为准。下游按这一格认人:项目实施计划的一级审批门禁
        // 就是 ISNULL(rd_approval.[申请立项人]) 比对人。
        if ("RD_APPROVAL".equals(def.code())) {
            jdbc.update("UPDATE rd_approval SET 申请立项人 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    realNameOf(operator), no);
        }
        // 检验报告(来料 QC_INSP_REC / 自制 QC_SELF_INSP_REC):「检验人」= 提交审批的人
        // (2026-12-15 用户口径「谁提交审核谁是检验人,默认留空」;换人重提也随之刷新)。
        writeInspectorOnSubmit(def, no, operator);
        // 质量单据:纸面「编制」格 = **提交审批的人**(2026-10-04 用户口径;
        // 2026-11-04 出厂检验报告加入,它的编制格列名是「检验员」;2026-11-06 首件/制程检验单加入,
        //   编制格同样是「检验员」,但那是检验人业务值 ⇒ 归 PREPARER_EDITABLE_PANELS,仅空值兜底)。
        // 落点在提交这一刻而非保存 —— 编制格各表绑的列不同(编制人/填写人/落款责任人/检测人/检验员,
        // 见 QC_DOC_PREPARER);谁提交谁就是编制人;驳回后换人重提也随之更新。
        // ⚠ 预填型(QC_BHC/QC_BHCP 的落款责任人、QC_BHZ 的责任人、QC_SCP 的责任人、
        //   QC_PROC_INSP/QC_FIRST_INSP 的检验员)例外:**只在为空时**兜底填提交人 ——
        //   用户已经自己填/改过的值不许被审批动作抹掉
        //   (那些是"产品负责人"/"实际检验人"/落款人业务值)。
        String prep = preparerColOf(def.code());
        if (!prep.isBlank()) {
            boolean editable = !preparerEditableColOf(def.code()).isBlank();
            if (!editable || signCellOf(def, no, prep).isBlank()) {
                // 2026-12-03 用户口径(不合格品处理单(来料) 图六):「编制提交审核带入申请人」——
                // 纸面「申请人」是手填格(qc_tc_in.申请人,editable=1),它代表**真正的申请人**;
                // 提交审批时把这一格的值带进底部「编制」,为空才退回"谁提交谁编制"的老口径。
                // 只对 QC_TC_IN 生效:其余质量单据没有「申请人」这一格,口径一字不动。
                writeBackSignName(def, no, prep, null, preparerSignNameOf(def, no, operator));
            }
        }
        // 紧急放行申请单:右上「责任部门」= 责任人所属部门 ⇒ 与上面「责任人=提交人」同一步刷新,
        // 否则提交后会出现「责任人=张三(生产部) 但 责任部门=李四的技术部」的错位。
        if (respDeptPanel(def)) syncRespDeptToSubmitter(def, no, operator);
        // 规格书(RD_SPEC_DOC):「制订」格 = **提交审批的人**（2026-11-06 用户口径
        // 「规格书的底部的首先制定是填写提交审批的账号名字和日期」）。
        // 与质量单据同一时机（提交这一刻），但落的是单列合写「姓名/yyyy.M.d」。
        if ("RD_SPEC_DOC".equals(def.code())) {
            writeSpecSignCell(def.code(), no, SPEC_SIGN_MAKE, operator);
        }
        // 消息:提交审批 → 该面板审批人
        notify(() -> messageService.sendToApprovers(def.code(), MessageService.APPROVAL_SUBMITTED, no,
                Map.of("docNo", no, "actor", operator), operator));
        return result(no, "审批中");
    }

    /**
     * 审批通过(2026-09-20 起支持两级:见 TWO_LEVEL_PANELS)。
     *
     * 一级(节点 1):现有审批权口径(管理员 ∪ 角色 can_approve,即权限界面勾了「审核反审核」的角色)
     *   通过 → 转「待二级审批」(pending 仍为 'Y',approve_node=2),**不归档**。
     *   · RD_PROD_INFO:**必须选取二级审核人**(载荷 key「二级审批人」= 账号,候选=全部启用账号;
     *     被选中即授权,不要求角色审批权),写回纸面「审核人（二级审批人）」,被选人收 APPROVAL_L2_ASSIGNED。
     *   · 质量单据一族({@link #ADMIN_L2_PANELS},2026-10-04 起 8 张、2026-11-04 起含出厂检验报告、
     *     2026-11-06 起含首件检验单/制程检验单共 11 张; // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     *     特采单 QC_TC_IN / 7 张质量单据 / 出厂检验报告 QC_OQC_REPORT / 首件检验单 QC_FIRST_INSP /
     *     制程检验单 QC_PROC_INSP):第二级**固定为超级管理员**,
     *     一级不选人;写回纸面「审核」格 = 一级通过人,超级管理员收 APPROVAL_L2_PENDING。
     * 二级(节点 2):RD_PROD_INFO = **被选定的二级审核人本人 ∪ 管理员**;
     *   质量单据一族 = **仅超级管理员**。
     *   通过 → 已审核(归档面板则归档)。RD_PROD_INFO 的二级节点不再要求 requireApprover(选取即授权);
     *   质量单据一族则要求 is_admin —— 两级**必须各点一次**(同一人也要两次)。
     * 非两级面板(其余全部面板)走原单节点路径,逐字不变。
     */
    private Map<String, Object> approveApproval(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        PendingApproval pending = PendingApproval.lock(jdbc, def.code(), no, formData);
        if ("FINISH_IN".equals(def.code())) assertFinishInInspLink(no);
        // 2026-12-15:审批留痕表被整链重放删表(见 tools/archive/_approval-trail-recover-20261209/)后,
        //   12-08 21:03 ~ 12-09 13:32 的在途单据可能只剩 yj_doc_status.pending='Y'、审批留痕 0 行。
        //   不补这一行,requireSubmission 会把合法的「审批中」误判成「尚未提交审批」。
        ensureLostApprovalSubmitTrail(def.code(), no);
        String operator = currentUserName();
        int node = pending.node();
        // 文档级必填(2026-11-17):一级/二级通过前都核一遍(库里数据可能被修改申请改过)
        ensureDocRequiredFilled(def, no, "审批通过");
        // 来料检验单的「送检数量 > 0 / 合格数量非空 / 数量守恒」在审批通过前再核一遍(同审核口径)
        if ("QC_INSP".equals(def.code())) ensureInspOkQtyFilledForAudit(def, no, formData, "审批通过");
        // 产品变更申请表(2026-11-19):会签全过后的第二节点 = 管理员终审（状态「待批准」）。
        // 与质量单据的「二级审批」共用 approve_node=2，但语义/落点不同 ⇒ 单独分流转发，
        // 不能落进 approveSecond（那里是质量单据的「批准」回填与通知口径）。
        if (node == 2 && CHANGE_PANEL.equals(def.code())) return approveChangeFinal(def, no, operator, formData);
        if (node == 2) return approveSecond(def, no, operator, formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"审批中".equals(st.get("status"))) throw new IllegalStateException("仅审批中状态可审批通过");
        pending.requireSubmission(jdbc, false);
        requireApprover(def.code());
        // 编制审批分离(2026-09-12):审批人不得是提交人本人——此前有审批权的用户可批自己提交的单;
        // 管理员豁免(保存即归档本就是等价权力,且管理员提交后无他人可批会造死路)。
        // 2026-10-28 用户口径:「本人可以提出审核后自己审核确认,增加一个这个权限设置,保留原来的
        //   本人提交审核后不能本人自己审核的逻辑」⇒ 新增面板级动作词 selfaudit(本人自审):
        //   **勾了该词才放行**,默认没有 = 原逻辑一字不动;放行时留痕记 self_audit='Y'(审批情况里
        //   显示「自审」),而不是悄悄混在正常审批里。注意 selfaudit ≠ 审批权:requireApprover 仍然要过。
        Object row = st.get("row");
        Object pendingBy = row instanceof Map<?, ?> mp ? ((Map<?, ?>) mp).get("pending_by") : null;
        String submitter = pendingBy == null ? "" : String.valueOf(pendingBy);
        boolean selfAudit = !isAdminUser(operator) && operator.equals(submitter) && canSelfAudit(operator, def.code());
        if (!isAdminUser(operator) && operator.equals(submitter) && !selfAudit)
            throw new org.springframework.security.access.AccessDeniedException(
                    "审批人不能与提交人相同（编制与审批分离）：本单由 " + realNameOf(submitter) + "（" + submitter + "）提交，请由他人完成一级审批");
        String opinion = opinionOf(formData);
        // 2026-11-06 用户口径:「因为配方及工艺要求是在一级审批的时候填进去的 ⇒ 一级审批时弹窗回填
        //   这个字段，审批通过回填进去，再进二级审批(管理员)，管理员审批完成归档」。
        // 落库时机放在状态迁移**之前**:写失败就直接失败,不会出现"已转二级但内容没写进"的半截状态。
        applySampleBackfill(def, no, formData, 1);
        // ── 两级面板:一级通过 = 转「待二级审批」,不归档 ──
        if (TWO_LEVEL_PANELS.contains(def.code())) {
            // 固定二级面板(质量单据一族,含出厂检验报告/首件/制程检验单):第二级恒为超级管理员,一级不选人;
            // 其余两级面板(RD_PROD_INFO)仍须选人
            // 2026-11-06 用户口径:「二级审批人只有管理员」⇒ 外部开发样品申请单的二级固定为超级管理员,
            //   一级审批不再选人(与质量单据一族同款),载荷里也不需要「二级审批人」。
            boolean fixedAdminL2 = ADMIN_L2_PANELS.contains(def.code()) || "RD_SAMPLE_EXT".equals(def.code());
            String l2 = fixedAdminL2 ? "" : pickOf(formData, "二级审批人");
            if (!fixedAdminL2) {
                if (l2.isEmpty()) throw new IllegalStateException("一级审批通过前必须选取二级审核人");
                if (!isEnabledUser(l2)) throw new IllegalStateException("二级审核人账号不存在或已停用：" + l2);
                if (!isAdminUser(operator) && l2.equals(submitter))
                    throw new IllegalStateException("二级审核人不能是提交人本人（编制与审批分离）：本单由他提交，请另选一位账号");
            }
            // 竞态守卫:WHERE 带 pending='Y' 且节点=1,双击/并发只有一次生效
            int n = jdbc.update("UPDATE yj_doc_status SET approve_node = 2, l2_approver = ?, update_at = GETDATE()"
                            + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y' AND ISNULL(approve_node,1) = 1",
                    fixedAdminL2 ? null : l2, def.code(), no);
            if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
            if (fixedAdminL2) {
                // 质量单据:纸面「审核」格 = 一级审批通过的人(与「一级选二级审核人」的 RD_PROD_INFO 不同 ——
                // 那一栏对质量单据无意义,真源是 yj_doc_status.approve_node)
                writeBackSignCell(def, no, "审核人", "审核时间", operator);
            } else {
                writeBackL2Approver(def.code(), no, l2);
            }
            // 2026-11-20 用户口径「审批之后才有对应审批人的名字」:
            //   产品信息表「审核人（一级审批人）」在一级通过这一刻落**实际审批人姓名**。
            //   此前这一格只有 2026-11-11 的存量回填/默认值,审批动作从不写它 ——
            //   清了默认值后就会出现"审批过了反而没名字"。
            writeBackL1Approver(def.code(), no, operator);
            // 样品申请单(外部单,两级):纸面「审核」格 = 一级审批通过的人(审核人=刘磊)
            writeSampleSign(def.code(), no, SAMPLE_SIGN_AUDIT, operator);
            recordApproval(def.code(), no, "APPROVE_L1", "L1_PASSED", opinion, 1, selfAudit);
            final String l2f = l2;
            final String op1 = operator;
            // 消息:一级通过 → 二级审核人(选定的那位 / 固定超级管理员)
            notify(() -> {
                List<String> targets = fixedAdminL2
                        ? messageService.admins().stream().filter((a) -> !a.equals(op1)).toList()
                        : List.of(l2f);
                String code = fixedAdminL2 ? MessageService.APPROVAL_L2_PENDING : MessageService.APPROVAL_L2_ASSIGNED;
                return messageService.send(targets, code, def.code(), no,
                        Map.of("docNo", no, "actor", op1, "opinion", opinion == null ? "" : opinion), op1);
            });
            return result(no, "待二级审批");
        }
        // 竞态守卫(2026-09-12):WHERE 带 pending='Y',双击/两审批人并发只有一次生效,不再重复留痕
        int n = jdbc.update("UPDATE yj_doc_status SET pending = 'N', shr = ?, shsj = GETDATE(), update_at = GETDATE()"
                        + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y'", operator, def.code(), no);
        if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
        recordApproval(def.code(), no, "APPROVE", "APPROVED", opinion, 1, selfAudit);
        // 2026-11-09:首件/制程检验单改为**单级审批** ⇒ 这一次审批通过即写纸面「审核」格(审批通过人),
        //   不再有二级「批准」(审批人/审批时间列为历史字段,不再写)。与来料检验单的单节点形态一致。
        if (SINGLE_LEVEL_INSP_PANELS.contains(def.code())) {
            writeBackSignCell(def, no, "审核人", "审核时间", operator);
        }
        // 数据记录表(实验室 8 张)：审核人**审核后生成**（1117问题 #5）
        writeDataRecAuditor(def, no, operator);
        // 组装工艺管控清单：新增的「审核人」格 = 审批通过人（1117问题 #6「产品负责人审核后自动填充」）
        // 组装工艺 / 炭棒工艺管控清单：新增的「审核人」格 = 审批通过人
        //   （1117问题 #6「产品负责人审核后自动填充」+「具体问题点」行10「炭棒工艺管控起单…
        //    右上角加多一行审核人，审核完成后自动生成」）
        if ("RD_ASM_PROC".equals(def.code()) || "RD_MOLD_PROC".equals(def.code())) {
            writeFieldByLabel(def, no, "审核人", signNameOf(operator));
        }
        // 规格书(RD_SPEC_DOC):「审核」格 = **审批通过的人**（2026-11-06 用户口径
        // 「审核的是在审批人审批之后，把对应的审批人的账号和日期回填进去」）。
        // 规格书不走两级审批（「一级审批就回填」）⇒ 落点就在这条单节点通过路径上。
        if ("RD_SPEC_DOC".equals(def.code())) {
            writeSpecSignCell(def.code(), no, SPEC_SIGN_AUDIT, operator);
        }
        // 产品变更申请表:纸面「批准 / 签字 / 日期」三格由**审批动作**回填。
        //   2026-11-19 用户口径更新为「点批准时自动写入 admin 的姓名（系统管理员）+ 当天日期」
        //   ⇒ 本路径（需会签=否的单节点审批）与「待批准」节点的 approveChangeFinal 共用同一个写入方法，
        //   三格全部服务端生成，不接受前端载荷。落点仍是 rd_change_head 备用2/3/4（yj_field editable=0）。
        if ("RD_CHANGE".equals(def.code())) {
            writeChangeApprovalSign(def, no, operator);
        }
        // 内部开发样品申请单(单节点:提交 → 确认人确认 → 制备):纸面「确认人」= 审批通过的人
        writeSampleSign(def.code(), no, SAMPLE_SIGN_CONFIRM, operator);
        // 立项申请:审批与定级是**同一步骤的两个动作**(2026-10-08 用户口径②「冯总审核及定级」)——
        // 审批弹窗里一并选项目等级,通过即定级,省掉"审完再点一次项目定级"。载荷没带等级时跳过
        // (兼容旧前端/老单:仍可事后用侧栏「项目定级」按钮补定级)。
        if ("RD_APPROVAL".equals(def.code())) {
            String level = pickOf(formData, "项目等级");
            if (!level.isEmpty()) applyGrade(def.code(), no, level, operator);
            // 2026-10-28 用户口径:「立项申请可以由管理员在审批定级的时候确定一个对接人进行分发，
            //   后续也默认是这个对接人，除非进行修改」⇒ 审批弹窗里一并选对接人,与定级同一动作完成分发。
            // 2026-11-17 用户口径(1117问题 #3):「冯总审核后直接跳转到秀丽分发，**不要下拉选择二级审核人**」
            //   ⇒ 载荷没带对接人时**默认分发给陈秀丽**（chenxiuli），不再留空等人工补发；
            //     已分发给别人的（旧单/改过）由前端把原值带上，不会被这里覆盖。
            //   ⚠ 默认写在服务端而不只写前端：接口直连/旧前端/其他入口调审批也不会漏分发。
            String liaison = pickOf(formData, "对接人");
            if (liaison.isEmpty()) liaison = RD_DEFAULT_LIAISON_ACCOUNT;
            if (!liaison.isEmpty()) assignLiaison(def.code(), no, liaison, operator);
        }
        // 测试申请单:审批时可以**一并分发测试负责人**(2026-10-29 用户口径
        //   「借鉴前面的立项申请的流程,现在也加上在审批的时候可以分发对应的负责人去测试之后填写数据记录表」)。
        // 与立项申请「定级分发」同一范式:审批弹窗里选人 → 通过即写 RD_DOM_TEST 头表「测试负责人」+ 留痕 + 通知。
        // 载荷不带就跳过(兼容旧前端/老单:事后仍可用侧栏按钮补发)。
        if ("RD_DOM_TEST".equals(def.code())) {
            String tester = pickOf(formData, "测试负责人");
            if (!tester.isEmpty()) assignTestOwner(no, tester, operator);
        }
        // 产品变更申请单:审批通过即**生效**(2026-09-21 用户口径第⑤条)——状态转「已生效」,
        // 并按勾选的受控文件建下一版草稿(带来源单号)+ 通知各文件责任人重走受控审核
        if (CHANGE_PANEL.equals(def.code())) {
            jdbc.update("UPDATE yj_doc_status SET effective = 'Y', update_at = GETDATE() WHERE panel_code = ? AND doc_no = ?",
                    def.code(), no);
            String made = applyChangeEffect(no, operator);
            recordApproval(def.code(), no, "EFFECT", "APPLIED", "已生成下一版草稿：" + made);
            final String madeF = made;
            notify(() -> messageService.sendToAuthor(def.headTable(), def.code(), no, MessageService.APPROVAL_APPROVED,
                    Map.of("docNo", no, "actor", operator, "opinion", opinion == null ? "" : opinion, "effect", madeF), operator));
            return result(no, "已生效");
        }
        // 出货检验(功能/表观)审批通过 → 总结论=不合格时自动生成对应的不合格品处理单(2026-11-30)。
        // ⚠ 同 audit():必须早于 runWoAuditHooks(先扣减产成品入库草稿,再重算结案)。
        shipInspNgGenerate(def.code(), no, operator);
        // 🔴 2026-10-15 用户报障:「当前生产报工内点击审批不会自动填入相应的数据;自动填入只在审核按钮实现,
        //   点击审批按钮不会实现」—— 生产报工的审核后副作用(写 wgzt/wgsj、解析工单行号、生成工序检验单、
        //   转序派线、入库/领料回填、结案重算)此前**只挂在 audit()** 里,审批通过这条路整段缺失。
        //   现与审核共用同一方法(各钩子内部自筛面板,对非报工面板无副作用)。
        runWoAuditHooks(def, no, operator);
        // 来料检验单审批通过(与「审核」同效为已审核) → 同样触发自动生单(2026-09-16 修复:
        // 此前钩子只挂在审核路径,走 提交审批→审批通过 的检验单不生成采购入库单/暂收退回单,
        // 用户只好点手工生单按钮,而手工路径实收数量映射错误且退回单被死过滤器挡住)
        // 2026-11-28:不合格分支改按明细行「特采」分流(= 不合格品处理单是否已审批通过),见 inspRouteDefects
        inspAutoPurchaseIn(def.code(), no, operator);
        inspRouteDefects(def.code(), no, operator);
        // 检验数据记录审批通过 → 检验结论=不合格时自动生成不合格品处理单(来料)
        // (2026-11-28 用户口径:「检验结论选择不合格,审批通过后自动生成和进入不合格处理单」)
        inspRecNgGenerate(def.code(), no, operator);
        // 检验数据记录（自制）审批通过(2026-12-04):与「审核」同效 —— 合格数量>0 → 产成品入库单草稿;
        // 检验结论=不合格 → 不合格品处理单(自制物料)草稿(见 selfmadeInspInbound / selfmadeInspNg)
        selfmadeInspInbound(def.code(), no, operator);
        selfmadeInspNg(def.code(), no, operator);
        // 批次号自洽(与「审核」钩子同口径):生单时已写号,此处兜"手工新建/口径上线前的老单"
        batchService.syncBatchNo(def, no, operator);
        // 库存记账(2026-09-22 补):「审批通过」与「审核」同效为已审核,但此前只在审核路径过账 ——
        // 走 提交审批→审批通过 的库存单据(采购入库/产成品入库/材料出库等)漏记台账。
        // 与 audit() 同序:批次号自洽在前、过账在后;非记账面板 postIn 内部直接跳过。
        stockLedger.postIn(def.code(), no, operator);
        // 消息:审批通过 → 制单人 + 单据上的检验人(2026-11-11:检验人也要收到结果)
        notify(() -> notifyApprovalResult(def, no, true,
                Map.of("docNo", no, "actor", operator, "opinion", opinion == null ? "" : opinion), operator));
        // 文件类面板:审批通过后归档(修改闭环/弃审留痕走 finalizeOpenModify 收尾;随后统一归档)
        if (DOC_ARCHIVE_PANELS.contains(def.code())) {
            finalizeOpenModify(def, no, operator);
            markArchived(def.code(), no, operator);
            // 2026-10-09 用户报障「项目实施计划审批归档后没自动进项目进度查询」:
            //   同步此前只挂在 audit()(管理员直审)与管理员「保存即归档」两处,而**正常流程 =
            //   普通用户保存 → 送审 → 管理员「审批通过」→ 归档**走的正是本方法 ⇒ 从来没同步过,
            //   只能靠侧栏「同步进度」手工补。口径与另两处一致(RD_PLAN 归档即同步,幂等可重跑)。
            if ("RD_PLAN".equals(def.code())) syncAllPlansToProgress();
            return result(def, no, "已归档");
        }
        return result(def, no, "已审核");
    }

    /**
     * 二级审批通过:被选定的二级审核人 ∪ 管理员 → 归档(归档面板)/已审核。
     * 固定二级面板({@link #ADMIN_L2_PANELS}:特采单 + 7 张质量单据 + 出厂检验报告 + 2026-11-06 起的 // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     * 首件检验单/制程检验单,共 11 张)的第二级 // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     * = **超级管理员**(即管理员本人),故不查 l2_approver;且**必须真真切切点满两次**
     * (一级一次、二级一次)——同一个人(管理员)也要两次,不允许一次动作跨越两级(2026-10-04 用户口径;
     * 出厂检验报告 2026-11-04 接入、首件/制程检验单 2026-11-06 接入,口径同)。
     */
    private Map<String, Object> approveSecond(PanelRegistry.PanelDef def, String no, String operator, Map<String, Object> formData) {
        if ("FINISH_IN".equals(def.code())) assertFinishInInspLink(no);
        if (ADMIN_L2_PANELS.contains(def.code())) {
            if (!isAdminUser(operator))
                throw new org.springframework.security.access.AccessDeniedException(
                        def.name() + "的批准（二级审批）仅超级管理员可执行");
        } else {
            String l2 = l2ApproverOf(def.code(), no);
            if (!isAdminUser(operator) && (l2 == null || !l2.equals(operator)))
                throw new org.springframework.security.access.AccessDeniedException("仅被选定的二级审核人（或管理员）可完成二级审批");
        }
        String opinion = opinionOf(formData);
        // 二级签核回填(2026-11-11 用户口径:「二级签核无法修改配方」→ 需要修改配方)。
        // 与一级同一份白名单、同一个方法,只是 node=2 ⇒ 留痕记 L2_BACKFILL 并带原值→新值的 diff。
        // 时机同一级:放在状态迁移**之前**,写失败就直接失败,不会出现"已通过但内容没写进"的半截状态。
        applySampleBackfill(def, no, formData, 2);
        int n = jdbc.update("UPDATE yj_doc_status SET pending = 'N', shr = ?, shsj = GETDATE(), approve_node = NULL, update_at = GETDATE()"
                        + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y' AND approve_node = 2", operator, def.code(), no);
        if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
        // 2026-11-20 产品信息表：二级签核通过时再补一次「审核人（一级审批人）」。
        //   迁移会清空未审批单据的两级签名（含部署时正停在「待二级审批」的单据），那类单的
        //   一级审批人不能靠 L1 通过路径补写（在迁移之前就过了）⇒ 这里按审批留痕 APPROVE_L1
        //   的 operator 反查实际姓名补上。新建单在 L1 已写过，这里幂等覆盖为同一人。
        if ("RD_PROD_INFO".equals(def.code())) {
            String l1 = l1ApproverOf(def.code(), no);
            if (!l1.isBlank()) writeBackL1Approver(def.code(), no, l1);
        }
        recordApproval(def.code(), no, "APPROVE", "APPROVED", opinion, 2);
        // 外部开发样品申请单(两级):纸面「确认」格 = 二级确认通过的人(确认人=冯总)
        writeSampleSign(def.code(), no, SAMPLE_SIGN_CONFIRM, operator);
        // 2026-10-15:二级(最终)审批通过同样要跑生产报工的审核后副作用 —— 见 approveApproval 的同款注释
        shipInspNgGenerate(def.code(), no, operator);
        runWoAuditHooks(def, no, operator);
        inspAutoPurchaseIn(def.code(), no, operator);
        inspRouteDefects(def.code(), no, operator);
        inspRecNgGenerate(def.code(), no, operator);
        if (ADMIN_L2_PANELS.contains(def.code())) {
            // 质量单据:纸面「批准」格 = 超级管理员;二级批准通过才算真正通过,
            // 故「按特采分流 / 回填特采」的生单钩子挂在这里(一级通过时**不**动作,见 approveApproval;
            // 对不合格品处理单以外的质量单据 —— 含 2026-11-04 接入的出厂检验报告 —— 该钩子内部直接返回,无副作用)。
            writeBackSignCell(def, no, "审批人", "审批时间", operator);
            // 消息:批准通过 → 提交人(编制人) + 一级审核人,两端都知情
            //        + 单据上的检验人(2026-11-11:「审批通过也要提示对应的检验人」)
            final String opA = operator;
            final String sub = submitterOf(def, no);
            final String l1 = l1ApproverOf(def.code(), no);
            final boolean l1Distinct = !l1.isBlank() && !l1.equals(opA) && !l1.equals(sub);
            // 检验人可能是账号或姓名两种写法 ⇒ 由 MessageService 解析成账号
            final List<String> inspAcc = messageService.inspectorAccounts(def.headTable(), no);
            notify(() -> {
                Map<String, Object> ps = Map.of("docNo", no, "actor", opA, "opinion", opinion == null ? "" : opinion);
                int sent = 0;
                if (!sub.isBlank() && !sub.equals(opA))
                    sent += messageService.send(List.of(sub), MessageService.APPROVAL_APPROVED, def.code(), no, ps, opA);
                if (l1Distinct)
                    sent += messageService.send(List.of(l1), MessageService.APPROVAL_L2_DONE, def.code(), no, ps, opA);
                List<String> toInsp = inspAcc.stream().filter((u) -> !u.equals(opA) && !u.equals(sub)).distinct().toList();
                if (!toInsp.isEmpty())
                    sent += messageService.send(toInsp, MessageService.APPROVAL_APPROVED_INSPECTOR, def.code(), no, ps, opA);
                return sent;
            });
            return result(no, "已审核");
        }
        notify(() -> notifyApprovalResult(def, no, true,
                Map.of("docNo", no, "actor", operator, "opinion", opinion == null ? "" : opinion), operator));
        if (DOC_ARCHIVE_PANELS.contains(def.code())) {
            finalizeOpenModify(def, no, operator);
            markArchived(def.code(), no, operator);
            // 2026-10-09 用户报障「项目实施计划审批归档后没自动进项目进度查询」:
            //   同步此前只挂在 audit()(管理员直审)与管理员「保存即归档」两处,而**正常流程 =
            //   普通用户保存 → 送审 → 管理员「审批通过」→ 归档**走的正是本方法 ⇒ 从来没同步过,
            //   只能靠侧栏「同步进度」手工补。口径与另两处一致(RD_PLAN 归档即同步,幂等可重跑)。
            if ("RD_PLAN".equals(def.code())) syncAllPlansToProgress();
            return result(def, no, "已归档");
        }
        return result(def, no, "已审核");
    }

    /** 审批驳回:仅审批中/待二级审批 → 草稿(意见必填,驳回后修改可重新提交)
     *  2026-09-20:两级面板任一级驳回都直接回草稿并通知制单人(口径:不退回上一级),节点标记一并清空。
     *  2026-10-04 质量单据一族(特采单 + 7 张质量单据;2026-11-04 起含出厂检验报告;
     *    2026-11-06 起含首件检验单/制程检验单): // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     *    驳回同样回草稿,并清空纸面「审核/批准」两格;
     *    通知面扩为 提交人(编制人) + (二级驳回时)一级审核人 —— 两端都知道这张单被退了。 */
    private Map<String, Object> rejectApproval(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        PendingApproval pending = PendingApproval.lock(jdbc, def.code(), no, formData);
        // 同一病根(见 approveApproval 顶部注释):审批中但留痕整条缺失的历史在途单,先补回原 SUBMIT。
        ensureLostApprovalSubmitTrail(def.code(), no);
        int node = pending.node();
        // 产品变更申请表(2026-11-19):待批准节点的驳回 = 管理员专属，与质量单据二级驳回分开走。
        if (node == 2 && CHANGE_PANEL.equals(def.code())) return rejectChangeFinal(def, no, formData);
        if (node == 2) {
            // 二级节点:固定二级面板(质量单据一族)= 超级管理员;
            // 其余 = 被选定的二级审核人 ∪ 管理员(不要求角色审批权,选取即授权)
            String who = currentUserName();
            if (ADMIN_L2_PANELS.contains(def.code())) {
                if (!isAdminUser(who))
                    throw new org.springframework.security.access.AccessDeniedException(
                            def.name() + "的批准（二级审批）仅超级管理员可驳回");
            } else {
                String l2 = l2ApproverOf(def.code(), no);
                if (!isAdminUser(who) && (l2 == null || !l2.equals(who)))
                    throw new org.springframework.security.access.AccessDeniedException("仅被选定的二级审核人（或管理员）可驳回二级审批");
            }
        } else {
            pending.requireSubmission(jdbc, false);
            requireApprover(def.code());
        }
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"审批中".equals(st.get("status")) && !"待二级审批".equals(st.get("status")))
            throw new IllegalStateException("仅审批中或待二级审批状态可审批驳回");
        String opinion = opinionOf(formData);
        if (opinion.isEmpty()) throw new IllegalStateException("审批驳回必须填写审批意见");
        String l1Before = ADMIN_L2_PANELS.contains(def.code()) ? l1ApproverOf(def.code(), no) : "";
        // 竞态守卫(2026-09-12):WHERE 带 pending='Y',并发驳回/通过只有一次生效
        int n = jdbc.update("UPDATE yj_doc_status SET pending = 'N', approve_node = NULL, update_at = GETDATE()"
                + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y'", def.code(), no);
        if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
        recordApproval(def.code(), no, "REJECT", "REJECTED", opinion, node);
        // 2026-11-20 产品信息表：驳回即回草稿，两级审批人签名随审批作废清空（重审时再由审批动作写）。
        //   方法内部只认 RD_PROD_INFO，其它面板调用无副作用。
        clearProdInfoApprovers(def.code(), no);
        // 2026-11-09:单级审批的首件/制程检验单被驳回 ⇒ 纸面「审核人/审核时间」随审批作废清空
        if (SINGLE_LEVEL_INSP_PANELS.contains(def.code())) clearAuditSignCells(def, no);
        String rejectBy = currentUserName();
        // 质量单据:驳回即回草稿 —— 纸面「审核/批准」两格随审批作废清空(编制格保留,人没变)
        if ("RD_SPEC_DOC".equals(def.code())) {
            // 规格书驳回 ⇒ 「审核 / 批准」清空（「制订」保留）
            writeSpecSignCell(def.code(), no, SPEC_SIGN_AUDIT, null);
            writeSpecSignCell(def.code(), no, SPEC_SIGN_APPROVE, null);
        }
        if (ADMIN_L2_PANELS.contains(def.code())) {
            clearAuditSignCells(def, no);
            final String l1f = l1Before;
            final String sub = submitterOf(def, no);
            final List<String> inspAcc = messageService.inspectorAccounts(def.headTable(), no);
            notify(() -> {
                Map<String, Object> ps = Map.of("docNo", no, "actor", rejectBy, "opinion", opinion, "node", String.valueOf(node));
                int sent = 0;
                if (!sub.isBlank() && !sub.equals(rejectBy))
                    sent += messageService.send(List.of(sub), MessageService.APPROVAL_REJECTED, def.code(), no, ps, rejectBy);
                // 二级驳回还要让一级审核人知道(他签过的那张被退了)
                if (node == 2 && !l1f.isBlank() && !l1f.equals(rejectBy) && !l1f.equals(sub))
                    sent += messageService.send(List.of(l1f), MessageService.APPROVAL_L2_REJECTED, def.code(), no, ps, rejectBy);
                // 驳回同样要回到检验人手上(2026-11-11)
                List<String> toInsp = inspAcc.stream().filter((u) -> !u.equals(rejectBy) && !u.equals(sub)).distinct().toList();
                if (!toInsp.isEmpty())
                    sent += messageService.send(toInsp, MessageService.APPROVAL_REJECTED_INSPECTOR, def.code(), no, ps, rejectBy);
                return sent;
            });
            return result(no, "草稿");
        }
        // 消息:审批驳回 → 制单人 + 单据上的检验人(驳回意见随消息带上)
        notify(() -> notifyApprovalResult(def, no, false,
                Map.of("docNo", no, "actor", rejectBy, "opinion", opinion), rejectBy));
        // 产品变更申请单:驳回还要通知**已填写的部门**(部门行的签字人 → 账号),他们会知道要重填(口径 E)
        if (CHANGE_PANEL.equals(def.code())) notifyChangeRejected(def, no, rejectBy, opinion);
        return result(no, "草稿");
    }

    /** 提交人撤回本轮，保留原单和提交留痕。已会签的变更单不能复用旧签名再改内容。 */
    private Map<String, Object> withdrawApproval(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        PendingApproval pending = PendingApproval.lock(jdbc, def.code(), no, formData);
        if (!"审批中".equals(docStatusOf(def.code(), no).get("status"))
                || (CHANGE_PANEL.equals(def.code()) && "是".equals(changeHead(no, "需会签"))))
            throw new IllegalStateException(PendingApproval.NOT_FIRST);
        pending.requireOwner(currentUserName());
        ensureDocExists(def, no);
        ensureLostApprovalSubmitTrail(def.code(), no);
        pending.withdraw(jdbc);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"草稿".equals(status) && !"修改中".equals(status))
            throw new IllegalStateException(PendingApproval.CHANGED);
        recordApproval(def.code(), no, "WITHDRAW", "WITHDRAWN", "");
        return result(no, status);
    }

    /** 审批情况:返回该单据全部审批记录(时间升序) */
    private Map<String, Object> approvalHistory(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        Map<String, Object> out = new HashMap<>();
        out.put("编号", no);
        out.put("list", queryApprovalHistory(def.code(), no));
        return out;
    }

    /**
     * 2026-12-15 · 审批留痕整条丢失的遗留在途单据自愈。
     *
     * <p>2026-12-09 13:32 生产库 {@code yj_form_approval} 被整链重放删表(见
     * {@code tools/archive/_approval-trail-recover-20261209/README.md}),该表在
     * 2026-12-08 21:03 ~ 2026-12-09 13:32 的留痕无法从备份找回,但 {@code yj_doc_status} 的
     * pending/pending_by/pending_at 仍在。表现:界面显示「审批中」、审批情况空白,
     * 点「审批通过/驳回」被 {@link PendingApproval#requireSubmission} 判成「尚未提交审批」。</p>
     *
     * <p>只修这一类行:该单据**一条审批留痕都没有**,且状态行明确是审批中、有提交人和提交时间、
     * 未作废。补一条 SUBMIT/PENDING(create_time=原 pending_at),审批得以继续、历史可见。
     * 任何已有留痕的单据(哪怕只有一条)一律不动 —— 不掩盖正常状态机错误。</p>
     */
    private void ensureLostApprovalSubmitTrail(String panelCode, String formNo) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_form_approval WHERE panel_code = ? AND form_no = ?",
                Integer.class, panelCode, formNo);
        if (n != null && n > 0) return;
        Map<String, Object> info = lostSubmitInfo(panelCode, formNo);
        if (info == null) return;
        String by = String.valueOf(info.get("by"));
        Object at = info.get("at");
        jdbc.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, self_audit, create_time) "
                        + "VALUES (?,?,?,?,?,?,?,?,?)",
                panelCode, formNo, "SUBMIT", "PENDING", 1, by,
                "系统补录原提交记录（审批留痕缺失，按单据状态补齐）", null, at);
        log.warn("[审批留痕补录] panel={} form={} 审批中但无任何留痕，已按 pending_by/pending_at 补 SUBMIT（提交人 {} / {}）",
                panelCode, formNo, by, at);
    }

    /**
     * 从 yj_doc_status 取「审批中且未作废、提交人/提交时间齐全」的原始提交信息;
     * 不适格(非审批中/已作废/缺提交人/缺时间)返回 null。
     */
    private Map<String, Object> lostSubmitInfo(String panelCode, String formNo) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT pending, pending_by, pending_at, canceled FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                panelCode, formNo);
        if (rows.isEmpty()) return null;
        Map<String, Object> s = rows.get(0);
        if (!"Y".equals(blankSafe(s.get("pending"))) || "Y".equals(blankSafe(s.get("canceled")))) return null;
        String by = blankSafe(s.get("pending_by"));
        Object at = s.get("pending_at");
        if (by.isEmpty() || at == null) return null;
        Map<String, Object> info = new HashMap<>();
        info.put("by", by);
        info.put("at", at);
        return info;
    }

    /** 审批情况弹窗用:留痕整条缺失但状态仍是审批中时,把原提交人/原提交时间显示成一条 SUBMIT(只读、不落库)。 */
    private Map<String, Object> syntheticLostSubmitRow(String panelCode, String formNo) {
        Map<String, Object> info = lostSubmitInfo(panelCode, formNo);
        if (info == null) return null;
        String by = String.valueOf(info.get("by"));
        Object at = info.get("at");
        String when = "";
        if (at instanceof java.sql.Timestamp ts) {
            when = ts.toLocalDateTime().format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        } else if (at != null) {
            when = String.valueOf(at);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("action", "SUBMIT");
        m.put("result", "PENDING");
        m.put("operator", by);
        m.put("operatorName", realNameOf(by));
        m.put("opinion", "系统补录原提交记录（审批留痕缺失，按单据状态补齐）");
        m.put("selfAudit", false);
        m.put("nodeNo", 1);
        m.put("createTime", when);
        return m;
    }

    /** 审批权限:管理员,或角色对该面板勾了审批(yj_role_panel.can_approve='Y') */
    private void requireApprover(String panelCode) {
        if (!canApprove(currentUserName(), panelCode))
            throw new org.springframework.security.access.AccessDeniedException("当前用户无审批权限");
    }

    /**
     * 四文件面板的**弃审**放行(2026-10-16 用户口径):审批权(∪管理员) **或** 该文件责任人。
     *
     * 为什么要放宽:产品信息表分发下去的 4 类单据(规格书 RD_SPEC_DOC / 成型工艺清单 RD_MOLD_PROC /
     * 组装工艺清单 RD_ASM_PROC / 出货检验计划表 RD_INSP_PLAN)原先只有「有审批权的角色 ∪ 管理员」
     * 能弃审,而权限表实测这些面板的审批权只在「研发审核」角色手里 ⇒ 文件责任人(柴善银/冯敏等)
     * 写错了只能走「申请修改 → 管理员审批 → 改 → 提交审批 → 再审批」两轮,用户抱怨"写错了改不了"。
     * 判据复用保存门禁的同一把闸门 {@link #devFileEditVerdict}(责任人 ∪ 规格书被分发责任人 ∪
     * 产品总负责人 ∪ 管理员)—— 能改这张单的人就该能把它退回来改,口径不另起一套。
     * 弃审本身仍会先落快照(snapshotOnUnaudit),留痕与申请修改路径同构。
     */
    private void requireApproverOrDevFileOwner(PanelRegistry.PanelDef def, String no) {
        String user = currentUserName();
        if (canApprove(user, def.code())) return;
        DevFileEdit v = devFileEditVerdict(def, no, null, user);
        if (v.applicable() && v.ok()) return;
        String why = (v.reason() == null || v.reason().isBlank())
                ? "只有该文件的责任人（或管理员）可以弃审" : v.reason();
        throw new org.springframework.security.access.AccessDeniedException(why);
    }

    /** 审批判定:管理员恒可;普通用户按角色面板审批权(can_approve) */
    private boolean canApprove(String user, String panelCode) {
        if (isAdminUser(user)) return true;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_user u JOIN yj_role_panel rp ON rp.role_id = u.role_id"
                        + " WHERE u.username = ? AND rp.panel_code = ? AND rp.can_approve = 'Y'",
                Integer.class, user, panelCode);
        return n != null && n > 0;
    }

    private void recordApproval(String panelCode, String formNo, String action, String result, String opinion) {
        recordApproval(panelCode, formNo, action, result, opinion, 1);
    }

    /** 审批留痕(带节点号):node=1 一级 / node=2 二级(两级面板用) */
    private void recordApproval(String panelCode, String formNo, String action, String result, String opinion, int node) {
        recordApproval(panelCode, formNo, action, result, opinion, node, false);
    }

    /**
     * 审批留痕(完整版,2026-10-28 加 {@code selfAudit}):{@code selfAudit=true} = 本次是通过**提交人本人**审的
     * (面板授了「本人自审」)。单独一列而不是往 opinion 里塞前缀 —— 见
     * tools/migrate-form-approval-self-audit-20261028.sql 头部说明。
     */
    private void recordApproval(String panelCode, String formNo, String action, String result, String opinion,
                                int node, boolean selfAudit) {
        jdbc.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, self_audit, create_time) "
                        + "VALUES (?,?,?,?,?,?,?,?,SYSDATETIME())",
                panelCode, formNo, action, result, node, currentUserName(),
                opinion == null || opinion.isEmpty() ? null : opinion,
                selfAudit ? "Y" : null);
    }

    /**
     * 「本人能不能审自己提交的单」(2026-10-28)。
     *
     * <p>两条来源,任一成立即可:
     * <ol>
     *   <li><b>显式授权</b>:角色在该面板勾了 selfaudit(「本人自审」列);</li>
     *   <li><b>单人审批兜底</b>(2026-10-28 用户口径:「我既然拥有审批权限我就应该能审批,
     *       而不是提交了还要其他账户给我批」):该面板**除我之外没有别的启用审批人** ——
     *       这时不放开就等于死路,只能找管理员(super admin 一直被豁免,理由完全一样:
     *       「管理员提交后无他人可批会造死路」,只是同样的事现在发生在只有一个审批人的部门)。</li>
     * </ol>
     *
     * <p>语义边界:
     * <ul>
     *   <li>它**只解除**「编制与审批分离」对**本人提交的单**的限制,不放宽审批权 ——
     *       {@code requireApprover} 仍要求该面板 audit 权,两者都满足才能自审;</li>
     *   <li>管理员本就豁免该限制,这里返回 true 只是让调用点写法统一;</li>
     *   <li>只作用于**单节点**面板;两级面板(RD_PROD_INFO / 质量单据一族共 11 张,含出厂检验报告、 // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     *       首件/制程检验单)不兜底 —— 它们本来就有确定的第二级(超管或被选中的二级审核人),不存在死路;</li>
     *   <li>只管**一级审批通过**;二级审批人仍不能选提交人(见 approveApproval 的 l2 校验)。</li>
     * </ul>
     */
    private boolean canSelfAudit(String user, String panelCode) {
        if (isAdminUser(user)) return true;
        // ① 显式授权(角色在该面板勾了「本人自审」)
        if (hasSelfAuditPerm(user, panelCode)) return true;
        // ② 单人审批兜底:除我之外还有没有别的启用审批人
        if (TWO_LEVEL_PANELS.contains(panelCode)) return false;
        Integer others = jdbc.queryForObject(
                "SELECT COUNT(DISTINCT o.username) FROM yj_role_panel rp2"
                        + " JOIN yj_user o ON o.role_id = rp2.role_id"
                        + " WHERE rp2.panel_code = ? AND rp2.can_approve = 'Y'"
                        + "   AND o.username <> ? AND o.is_admin = 'N'"
                        + "   AND ISNULL(o.enabled,1) = 1 AND ISNULL(o.asp_cancel,'N') <> 'Y'",
                Integer.class, panelCode, user);
        return others == null || others == 0;
    }

    /**
     * 本面板是否**显式**授了「本人自审」(role perms 里含 selfaudit 词)。
     *
     * <p>从 {@link #canSelfAudit} 第 ① 条抽出来复用 —— 手机报工直审判据
     * ({@link #canSelfAuditOwnDoc}) 只认这**一个**来源,不含下方的「单人审批兜底」,
     * 两处口径分开写清楚,避免"面板没配审批人 ⇒ 人人免审"。
     */
    private boolean hasSelfAuditPerm(String user, String panelCode) {
        List<String> perms = jdbc.query(
                "SELECT rp.perms FROM yj_user u JOIN yj_role_panel rp ON rp.role_id = u.role_id"
                        + " WHERE u.username = ? AND rp.panel_code = ?",
                (rs, i) -> rs.getString(1), user, panelCode);
        for (String p : perms) if (hasPermWordCsv(p, "selfaudit")) return true;
        return false;
    }

    /**
     * **本人刚建的这张单能不能当场「审核」**(手机扫码报工的直审判据,2026-12-08)。
     *
     * <p>用户口径(原话):「能不能让当前工序报工存在这个本人自审的人员就可以直接报工后
     * 就是已审批的工序报工单」。判据 = <b>管理员 ∪ 本面板显式授「本人自审」</b>:
     * <ul>
     *   <li>与 {@link #audit} 的 {@code selfGranted} 同一份放行条件 —— audit() 里"有 selfaudit
     *       且是本人制的单"本来就能点「审核」,这里只是把这个判断**提前**到"选审核还是提交审批";</li>
     *   <li>**不含**「单人审批兜底」:那个兜底是给"没有别人可批、别把单卡死"用的,
     *       挪来当直审会让"面板上没配审批人"等于"人人免审" —— 直审只认显式授权的词;</li>
     *   <li>非管理员自审时 {@link #audit} 会自动记 {@code self_audit='Y'},「审批情况」里显示「自审」;</li>
     *   <li>不绕过任何业务校验:审核路径照走 {@code runWoAuditHooks} →
     *       {@code WoReportService.post} → {@code validateRow("审核")}
     *       (行锚点/工序在路线内/不跳序/按量上限/工单未结案),与「审批通过」同一份判据。</li>
     * </ul>
     *
     * @param panelCode 单据面板码(手机报工固定传 {@code WO_REPORT})
     */
    public boolean canSelfAuditOwnDoc(String panelCode) {
        String user = currentUserName();
        if (isAdminUser(user)) return true;
        return hasSelfAuditPerm(user, panelCode);
    }

    /** csv 权限词表是否含某词(trim + 逐词精确匹配;null/空 = 不含) */
    private static boolean hasPermWordCsv(String perms, String word) {
        if (perms == null || perms.isBlank()) return false;
        for (String w : perms.split(",")) {
            if (word.equals(w.trim())) return true;
        }
        return false;
    }

    // ---- 两级审批公共件(2026-09-20)----
    //
    // ⚠ 下面三个常量的**声明顺序即初始化顺序**(静态字段按文本顺序初始化):QC_DOC_PREPARER →
    //   ADMIN_L2_PANELS → TWO_LEVEL_PANELS。若把 TWO_LEVEL_PANELS 提到前面,它的初始化器会读到
    //   尚未赋值的 ADMIN_L2_PANELS(null),启动时直接 ExceptionInInitializerError(2026-10-04 实测踩到)。

    /**
     * 质量单据(品质管理·质量单据一族 + 来料品质·特采单 + 品质管理·出厂检验报告
     * + 品质管理·首件检验单/制程检验单)
     * **纸面底部落款第一格「编制」绑的字段名**。
     *
     * 这些纸面(YJ-QR-05/A1、YJ-QR-11/59/60/64/92/118/119/120、首件检验记录表、制程检验记录表)
     * 底部都是「编制 / 审核 / 批准」三格,
     * 但「编制」那一格各表绑的列不同 —— 有的是 编制人、有的是 责任人 / 填写人 / 检测人 / 检验员,
     * 故逐面板登记;不在此表内的面板 = 不走「编制 = 提交人」的自动落值,两级也退化为单节点。
     *
     * ⚠ 登记前先确认该列在纸面上**只作落款**用:QC_BHC/QC_BHZ/QC_SCP 的「责任人」列同时是
     *   表头业务格(产品负责人)与底部署名格 —— 同一列两处显示,自动落值后两处都是提交人
     *   (2026-10-04 用户明确确认过的口径)。
     *
     * ⚠ 出厂检验报告(2026-11-04):纸面第一格受控表单上印的是「检验员」(不是「编制人」),
     *   用户口径「检验员=编制(提交审批时自动写提交人、只读)」⇒ 按编制格处理:
     *   提交审批时写 qc_oqc_head.[检验员],yj_field 已由 migrate-oqc-twolevel-20261104.sql 置 editable=0。
     *
     * ⚠ 首件检验单 QC_FIRST_INSP / 制程检验单 QC_PROC_INSP(2026-11-06 用户口径:
     *   「首件检验单和制程检验单要实现审批流程」):两张单纸面表尾第一格是「检验人(检验员)」,
     *   语义 = **编制** ⇒ 按编制格登记,提交审批时写 qc_first_insp_head / qc_proc_insp_head 的 [检验员]。
     *   审批口径与出厂检验报告(OQC)完全一致,三格落值同源:
     *     编制 = 提交审批的人、**审核 = 一级审批人**、**批准 = 超级管理员**(二级审批通过才落值),
     *     直审一律拒绝(见 audit 的 ADMIN_L2_PANELS 拦截),两级必须各点一次。
     *   ⚠ 与 OQC 的唯一差别:这两张的「检验员」同时是**检验人业务值**(默认当前电脑端登录人,
     *     见 defaultQcInspector),所以不能当纯落款刷成提交人 ⇒ 另登记在 {@link #PREPARER_EDITABLE_PANELS}:
     *     save() 不剥离该键、提交审批**只在为空时**兜底写提交人(详见该常量注释)。
     *
     * ⚠ 本 Map 的 **key 集就是 {@link #ADMIN_L2_PANELS}**,而 {@link #TWO_LEVEL_PANELS} 又由它派生
     *   —— 加面板只改这一处,不要再另外去改那两个常量(它们不是独立清单,
     *   见紧邻本常量声明上方的「声明顺序即初始化顺序」踩坑记录)。
     * ⚠ 条目数已超 10,必须用 Map.ofEntries —— Map.of 最多 10 对,第 11 对编译期即报错。
     */
    /**
     * 产品规格书(RD_SPEC_DOC)纸面「制订 / 审核 / 批准」三格自动落值（2026-11-06 用户口径）。
     *
     * 与质量单据那套的区别：
     *   · 三格在库里是**单列合写**（制订日期 / 审核日期 / 批准日期，nvarchar(200)，
     *     历史值就是「陈秀丽/2026.11.5」这种姓名+日期串），不是「审核人 + 审核时间」两列；
     *   · **不走两级审批** —— 用户口径「规格书一级审批就回填」，一级通过即写「审核」；
     *   · 「批准」由产品文件列表的独立「批准」按钮触发（独立权限词，见 PanelPermissionService），
     *     不在审批流里。
     *
     * 列名 → 语义：制订 = 提交审批的人；审核 = 一级审批通过的人；批准 = 点批准按钮的人。
     */
    private static final String SPEC_SIGN_MAKE = "制订日期";
    private static final String SPEC_SIGN_AUDIT = "审核日期";
    private static final String SPEC_SIGN_APPROVE = "批准日期";

    /**
     * 开发样品申请单纸面落款（2026-11-06）。
     *
     * 设计依据：《新系统-样品流程和相关表格式.xlsx》sheet1 底部「申请 / 审核 / 确认」三格、
     * sheet2「申请人 / 确认人」两列。真源是审批流：谁提交/谁审/谁确认由 yj_doc_status 留痕决定，
     * 纸面这三格**只读**（yj_field.editable=0），只能由本方法回写 —— 否则手填的姓名会与审批记录打架。
     *
     * 列映射按面板登记（未登记的面板直接跳过；某格为空串 = 该单没有这一格）：
     *   RD_SAMPLE_EXT：申请(提交人) / 审核(一级通过人) / 确认(二级通过人)
     *   RD_SAMPLE_INT：申请人(提交人) / — / 确认人(审批通过人)
     * 值格式与规格书同款：姓名/yyyy.M.d（列宽 200 足够）。
     */
    private static final String SAMPLE_SIGN_APPLY = "申请";
    private static final String SAMPLE_SIGN_AUDIT = "审核";
    private static final String SAMPLE_SIGN_CONFIRM = "确认";
    private static final Map<String, String[]> SAMPLE_SIGN_COLUMNS = Map.of(
            "RD_SAMPLE_EXT", new String[]{"申请", "审核", "确认"},
            "RD_SAMPLE_INT", new String[]{"申请人", "", "确认人"},
            // 外部-非开发样品申请单（2026-11-18 用户口径「加上审批流，要有提交然后审批，一级审批就行」）：
            //   **单级审批** ⇒ 走单节点通过路径，那条路径写的是「确认」槽位（见 saveApproval 里
            //   writeSampleSign(..., SAMPLE_SIGN_CONFIRM, operator)）。本单纸面只有「申请 / 审核」两格，
            //   所以把该槽位**指向「审核」列** —— 等价于「审批通过的人回填审核」，
            //   不需要在通过路径里再加面板分支（两级那条分支本单永远不会进，见 TWO_LEVEL_PANELS）。
            "RD_SAMPLE_ND", new String[]{"申请", "审核", "审核"});
    private static final Map<String, String> SAMPLE_SIGN_TABLES = Map.of(
            "RD_SAMPLE_EXT", "rd_sample_ext_head",
            "RD_SAMPLE_INT", "rd_sample_int_head",
            "RD_SAMPLE_ND", "rd_sample_nondev_head");

    /** 样品申请单落款写入（列名走白名单，不拼外部输入；表缺失/列缺失静默跳过，不阻断审批） */
    private void writeSampleSign(String panelCode, String no, String which, String account) {
        if (no == null || no.isBlank()) return;
        String table = SAMPLE_SIGN_TABLES.get(panelCode);
        String[] cols = SAMPLE_SIGN_COLUMNS.get(panelCode);
        if (table == null || cols == null) return;
        String col = switch (which == null ? "" : which) {
            case SAMPLE_SIGN_APPLY -> cols[0];
            case SAMPLE_SIGN_AUDIT -> cols[1];
            default -> cols[2];
        };
        if (col == null || col.isBlank()) return;
        try {
            String val = account == null || account.isBlank()
                    ? null
                    : signNameOf(account) + "/" + LocalDateTime.now().format(SIGN_DATE_FMT);
            jdbc.update("UPDATE " + table + " SET [" + col + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", val, currentUserName(), no);
        } catch (Exception e) {
            log.warn("[样品申请单落款] 写回 {} 失败 panel={} no={}: {}", col, panelCode, no, e.getMessage());
        }
    }

    /** 规格书这类「姓名/日期合写一格」的落款格式（与历史值一致：陈秀丽/2026.11.5） */
    private static final java.time.format.DateTimeFormatter SIGN_DATE_FMT =
            java.time.format.DateTimeFormatter.ofPattern("yyyy.M.d");

    // ⚠ 2026-11-09 用户口径:「首件 QC_FIRST_INSP、制程 QC_PROC_INSP …… 这两个只需要实现一级审批,
    //   和当前的来料检验一样的审批形式即可」⇒ 两张单**退出**本表(不再两级审批),
    //   ADMIN_L2_PANELS / TWO_LEVEL_PANELS 同步减为 9 张;其「检验员=编制 + 审核人签署格」的
    //   单级路径见 SINGLE_LEVEL_INSP_PANELS / SINGLE_LEVEL_PREPARER。
    private static final Map<String, String> QC_DOC_PREPARER = Map.ofEntries(
            Map.entry("QC_TC_IN", "编制人"),      // YJ-QR-60 特采申请单
            Map.entry("QC_LYB", "编制人"),        // YJ-QR-119 来料异常分析报告
            Map.entry("QC_SCY", "编制人"),        // YJ-QR-120 生产异常分析报告
            Map.entry("QC_BHG", "填写人"),        // YJ-QR-11  不合格报告(制程)
            Map.entry("QC_BHC", "落款责任人"),     // YJ-QR-59  不合格品处理单(制程)
            // 2026-11-24:不合格品处理单(成品) —— 出货检验(表观)判不合格的去向,纸面/审批链与制程单同形
            Map.entry("QC_BHCP", "落款责任人"),
            // 2026-12-02 用户口径(不合格品处理单 制程/成品):「表头的责任人不自动带当前用户,自己填写;
            //   底部的责任人是当前账号,但可以改」—— 底部落款格(纸面印「责任人」)从表头业务格「责任人」拆出来,
            //   改绑独立列「落款责任人」(迁移 tools/migrate-qc-bh-owner-opinion-20261202.sql)。
            //   表头「责任人」回归纯业务值:不预填、提交审批不刷新、save() 照常收下用户填的值。
            //   ⚠ 这两张仍留在 PREPARER_EDITABLE_PANELS(落款格可手改),也仍在本 Map(key 集 =
            //     ADMIN_L2_PANELS ⇒ 两级审批形态不变)。
            Map.entry("QC_BHZ", "责任人"),        // YJ-QR-64  不合格品处理单(自制物料)
            // 2026-12-01 用户口径(紧急放行通知单截图):「放行通知单中的编制要为当前帐号的姓名,
            //   责任人要能修改」—— 编制格从「责任人」拆出来,改绑独立只读列「编制人」
            //   (建单预填当前账号姓名、提交审批时刷成提交人),责任人恢复为可手改的业务值。
            Map.entry("QC_JJF", "编制人"),        // YJ-QR-92  紧急放行通知单
            // 2026-12-01 用户口径(试产材料使用申请单截图):「责任人要可以编写每个独立,编制为当前账号姓名」
            //   —— 同上,编制格改绑「编制人」,责任人(表头)与两处章节落款各自可填。
            Map.entry("QC_SCP", "编制人"),        // YJ-QR-118 试产材料使用申请单
            Map.entry("QC_OQC_REPORT", "检验员")); // YJ-QR-05/A1 出厂检验报告(2026-11-04:纸面第一格=检验员=编制)

    /**
     * {@link #ADMIN_L2_PANELS} 里「编制」格**不是**纯落款、同时充当业务格的那几张 ——
     * QC_BHZ 的「责任人」(= 表头「产品负责人」格;QC_BHC/QC_BHCP 已于 2026-12-02 改绑
     * 「落款责任人」，见表尾说明),
     * 以及 2026-11-06 起加入的首件检验单 / 制程检验单的「检验员」(= 检验人业务值)。 // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     * <p>⚠ 2026-12-01:QC_JJF / QC_SCP 的编制格已从「责任人」拆成独立只读列「编制人」
     *   (用户口径「编制要为当前帐号姓名」/「编制为当前账号姓名」)⇒ 这两张不再登记在本集合,
     *   责任人回归业务值口径(见 {@link #RESP_OWNER_PREFILL})。
     * <p>⚠ 2026-12-02:QC_BHC / QC_BHCP 的编制格同样从「责任人」拆出,改绑独立列「落款责任人」
     *   (用户口径「表头的责任人不自动带当前用户,底部的责任人是当前账号但可以改」)。
     *   这两张**仍留在本集合**,但语义变成「**落款格**可手改」:save() 照常收下「落款责任人」、
     *   建单预填当前账号姓名、提交审批只在为空时兜底;表头「责任人」既不是编制格也不再预填。
     *
     * 用户口径(2026-10-04):「责任人预填,让他自己修改」。故这几张与其余质量单据不同:
     *   · 字段保持 **editable=1**(前端是可编辑输入框,DocSheet 按 yj_field 元数据判只读);
     *   · `save()` **不剥离**该键 —— 用户改的值要存得下;
     *   · **新增草稿时预填**当前用户姓名(只在没有值时写,永不覆盖用户已填/已改的值);
     *   · 提交审批时同样**只在为空时**兜底填提交人(覆盖两级口径上线前建的老草稿)。
     * 其余面板的「编制」格(编制人 / 填写人 / 检测人)= 纯落款,仍为「提交审批时自动写 + 只读」。
     * ⚠ 2026-12-02:本集合里的 QC_BHC/QC_BHCP 已改绑「落款责任人」(表头「责任人」退出编制格),
     *   所以上面四条现在作用在**落款格**上:建单预填、可手改、提交只在为空时兜底;
     *   表头「责任人」不再被这段逻辑碰一下(用户口径「表头的责任人不自动带当前用户」)。
     *
     * <p>⚠ 2026-11-06 首件检验单 QC_FIRST_INSP / 制程检验单 QC_PROC_INSP
     *   (用户口径「首件检验单和制程检验单要实现审批流程」):
     *   纸面表尾第一格是「检验人(检验员)」= 编制格,但「检验员」本身是**检验人业务值**
     *   (默认值 = 当前电脑端登录人,{@link #defaultQcInspector} 保存时只填空值/历史 system 占位)。
     *   若按其余质量单据的「纯落款」处理(save 剥离 + 提交审批刷成提交人),会把**实际检验人**
     *   覆盖成提交人姓名 —— 而这两张单的检验人通常就是填单的检验员本人,只是两者未必同一账号。
     *   故这两张登记在此,口径与 QC_BHC/QC_BHZ 的「责任人」一致:
     *   · save() **不剥离**「检验员」(用户可以自己填/改真实检验人);
     *   · 提交审批时**只在为空时**兜底写提交人(空草稿兜底;已有检验人一律不动);
     *   · 「审核人/审核时间/审批人/审批时间」仍由 save() 剥离 —— 那四格只由审批流动作写。
     *   ⚠ yj_field 的「检验员」保持 editable=1(前端可编辑);不要照 OQC 把它置只读。
     */
    private static final java.util.Set<String> PREPARER_EDITABLE_PANELS =
            java.util.Set.of("QC_BHC", "QC_BHCP", "QC_BHZ");

    /**
     * 「责任人」是**业务值、建单预填当前账号姓名、可随便改**的质量单据(2026-12-01 用户口径)。
     *
     * <p>用户原话(紧急放行通知单 / 试产材料使用申请单截图):「责任人要能修改」「责任人要可以编写每个独立」。
     * 这两张单的「责任人」原先被当成「编制格」(QC_DOC_PREPARER=责任人)：字段被置只读，
     * save() 还把它从入参里剥掉 ⇒ 界面上填了也存不进去。现在编制格另有独立列「编制人」
     * (纯落款，见 {@link #PREPARER_CREATOR_PREFILL})，责任人回到业务值口径：</p>
     * <ul>
     *   <li>yj_field.editable=1(可手改)，save() 照常接收；</li>
     *   <li>建单/首次保存时**只填空值**预填当前账号姓名(见 {@link #prefillRespOwner})，
     *       用户改过的值永不被覆盖；</li>
     *   <li>提交审批**不再刷新**它(它不再是编制格)。</li>
     * </ul>
     */
    private static final java.util.Set<String> RESP_OWNER_PREFILL =
            java.util.Set.of("QC_JJF", "QC_SCP");

    /**
     * **单级审批、但纸面仍有「检验人 / 审核人」签署格**的工序检验单(2026-11-09 用户口径)。
     *
     * <p>用户原话:「首件 QC_FIRST_INSP、制程 QC_PROC_INSP:两级审批 提交审批 → 一级审批通过（待二级）
     * → 超级管理员批准（已审核）→ 弃审 → 草稿;这两个只需要实现一级审批和当前的来料检验一样的审批形式即可」。
     *
     * <p>⇒ 两张单**退出** {@link #QC_DOC_PREPARER}/{@link #ADMIN_L2_PANELS},审批形态与来料检验单
     * {@code QC_INSP} 完全同形:**提交审批 → 审批通过(一次) → 已审核 → 弃审 → 草稿**
     * (不再有「一级/二级/批准」节点;历史两级批准的单据与「审批人/审批时间」列原样保留,只读展示)。
     *
     * <p>⚠ 2026-11-13 用户口径「为当前的出货检验表观增加审批流程」:出货检验表观 {@code QC_ASM_INSP}
     * (原组装成品检验单)并入本集合 —— 它此前**没有任何审批流**(只有管理员直审),现在与出货检验功能
     * 完全同形。存量已审核单据不受影响;自动出单仍是草稿,走 提交审批 → 审批通过。
     *
     * <p>保留的两项纸面能力(与来料单同形、也是这两张单原有能力):
     * <ul>
     *   <li>检验员 = 编制:可手填,保存不剥离;提交审批时**为空才**兜底写提交人;</li>
     *   <li>审批通过时把纸面「审核人/审核时间」写成审批人(表内真值列);驳回/弃审清空这两格
     *       (「批准」格不再写,历史值保留)。</li>
     * </ul>
     */
    /**
     * 「数据记录表」一族（实验室 8 张：碱性/矿物质/抗菌/阻垢/RO保护/浸泡/滴落/功能性滤效）。
     *
     * <p>2026-11-17 用户口径（1117问题 #5）：「审核人需审核后生成，不能自动填充」。
     * 这些表纸面表尾/头部有一格「审核人」（物理列 `表单审核人`），原先前端 docDefaults 建单就
     * 预填「秀丽」⇒ 草稿态就已经"签了名"。现在：**审批通过时由本类回填、弃审/驳回时清空**，
     * 前端不再预填（docDefaults 里那 8 条已删）。</p>
     *
     * <p>⚠ 物理列名是「表单审核人」—— 叫「审核人」的那一列会被 {@code save()} 的
     * {@code body.remove("审核人")} 静默丢弃（那是 yj_doc_status.shr 的虚拟字段）。</p>
     */
    public static final java.util.Set<String> DATA_REC_AUDITOR_PANELS = java.util.Set.of(
            "RD_ALKALINE", "RD_MINERAL", "RD_ANTIBACT", "RD_SCALE",
            "RD_RO_PROTECT", "RD_SOAK", "RD_DROP_PREC", "RD_FILTER_EFF");

    public static final java.util.Set<String> SINGLE_LEVEL_INSP_PANELS =
            // QC_LINE_PATROL（成型车间巡线记录表）2026-11-17 追加：用户口径（Excel #13）
            //   「无审批流（要求程志/李光从账户写报表提交 → 刘磊账户审核）」
            //   该表此前纸头「审核人」只读、注释写"本期不做审批流" ⇒ 现在按单级审批接上：
            //   提交审批 → 审批通过(一次) → 已审核 → 弃审 → 草稿。
            //   编制格 = 巡线人员（业务值，可手填；提交审批时为空才兜底写提交人）。
            java.util.Set.of("QC_FIRST_INSP", "QC_PROC_INSP", "QC_ASM_INSP", "QC_LINE_PATROL");

    /** 单级审批面板的「编制」格列名(检验人业务值,可手填) */
    private static final Map<String, String> SINGLE_LEVEL_PREPARER = Map.of(
            "QC_FIRST_INSP", "检验员", "QC_PROC_INSP", "检验员",
            // 2026-11-13 用户口径「为当前的出货检验表观增加审批流程」:出货检验表观(原组装成品检验单)
            // 与出货检验功能同形 —— 提交审批 → 审批通过(一次) → 已审核 → 弃审 → 草稿;
            // 表尾「检验人」= 编制(业务值,可手填,提交审批时为空才兜底写提交人)。
            "QC_ASM_INSP", "检验员",
            // 巡线记录表的「编制」= 巡线人员（纸面最后一列，业务值）
            "QC_LINE_PATROL", "巡线人员");

    /** 该面板的「编制」格是否可手改(= 预填型);非此类返回空串 */
    private String preparerEditableColOf(String panelCode) {
        if (panelCode != null && SINGLE_LEVEL_INSP_PANELS.contains(panelCode))
            return SINGLE_LEVEL_PREPARER.getOrDefault(panelCode, "");
        return panelCode != null && PREPARER_EDITABLE_PANELS.contains(panelCode)
                ? QC_DOC_PREPARER.getOrDefault(panelCode, "") : "";
    }

    /**
     * 检验报告(QC_INSP_REC 来料 / QC_SELF_INSP_REC 自制)的「检验人」落值口径。
     *
     * <p>用户口径(2026-12-15):「谁提交审核谁是检验人，默认留空」。</p>
     * <ul>
     *   <li>建单/保存**不预填**(两张报告都不再写 检验人;save() 也剥离该键);</li>
     *   <li>提交审批(doSubmitApproval)时写 = 提交人姓名;换人重新提交随之刷新;</li>
     *   <li>弃审/驳回不清(与「编制格」同口径,谁编的单没变;再次提交时按新提交人覆盖)。</li>
     * </ul>
     * <p>⚠ 这两张不走 {@link #QC_DOC_PREPARER} 的「编制=提交人」:它们不是两级审批面板,
     *   也不在 {@link #SINGLE_LEVEL_INSP_PANELS}(那是检验员业务值的工序检验单)。</p>
     */
    private static final java.util.Set<String> INSPECTOR_BY_SUBMITTER_PANELS =
            java.util.Set.of("QC_INSP_REC", "QC_SELF_INSP_REC");

    /**
     * 提交审批 → 检验报告「检验人」= 提交人姓名(列名走 yj_field 元数据,不拼 label)。
     * 表/列缺失时 log.warn 四件事,不阻断审批(与编制格回填同口径)。
     */
    private void writeInspectorOnSubmit(PanelRegistry.PanelDef def, String no, String operator) {
        if (def == null || no == null || no.isBlank() || !INSPECTOR_BY_SUBMITTER_PANELS.contains(def.code())) return;
        PanelRegistry.FieldDef f = def.byLabel("检验人");
        if (f == null || f.col() == null || f.col().isBlank()) {
            log.warn("[检验人] 回填跳过 panel={} no={}: 面板未登记「检验人」字段", def.code(), no);
            return;
        }
        try {
            jdbc.update("UPDATE " + def.headTable() + " SET [" + f.col() + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    signNameOf(operator), currentUserName(), no);
        } catch (Exception e) {
            log.warn("[检验人] 回填失败 panel={} no={} col={}: {}", def.code(), no, f.col(), e.getMessage());
        }
    }

    /**
     * 「编制」格是**纯落款**、但建单/首次保存时也要先带出**创建人姓名**的面板(2026-11-02 用户口径)。
     *
     * <p>用户原话:「不合格处理中的填写人应该默认当前创建的账号名称」。
     * QC_BHG(YJ-QR-11 不合格报告·制程)纸面右上「填写人」与底部落款「编制」是**同一列**
     * (`qc_bhg.填写人`);该字段 yj_field.editable=0 且登记在 {@link #QC_DOC_PREPARER},
     * 所以是纯落款:save() 会把该键从入参剥掉、用户改不了,而原来**只有提交审批那一刻**
     * (submitApproval → writeBackSignCell)才写值 ⇒ 草稿期纸面上一直是空的。
     *
     * <p>这里补的是「建单/首次保存时**只填空值**带出创建人姓名」:纸面立刻有名字、
     * 落库后重开也还在;用户依然改不了(保持只读),提交审批时仍按 2026-10-04 口径
     * 刷成**提交人**(谁提交谁就是编制人)—— 两处不冲突,后者在后、是最终值。
     *
     * <p>与 {@link #PREPARER_EDITABLE_PANELS} 的区别:那边是"预填且用户可改",
     * 这边是"预填但用户不可改"。要扩大范围只改本集合。
     */
    private static final java.util.Set<String> PREPARER_CREATOR_PREFILL =
            java.util.Set.of("QC_BHG", "QC_JJF", "QC_LYB", "QC_SCY", "QC_SCP");

    /**
     * 纯落款「编制」格的**创建人预填**(只在为空时写,绝不覆盖已有值)。
     *
     * <p>两个调用点缺一不可(与 putEditorCols 同一踩坑记录):空白草稿分支在建单后直接 return,
     * 走不到保存末尾的那段,所以两处各调一次。
     */
    private void prefillPreparerName(PanelRegistry.PanelDef def, String no, String user) {
        if (def == null || no == null || !PREPARER_CREATOR_PREFILL.contains(def.code())) return;
        String col = preparerColOf(def.code());
        if (col.isBlank()) return;
        try {
            jdbc.update("UPDATE " + def.headTable() + " SET [" + col + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " AND ([" + col + "] IS NULL OR LTRIM(RTRIM([" + col + "])) = '')",
                    realNameOf(user), currentUserName(), no);
        } catch (Exception e) {
            log.warn("[编制格] 预填 {} 失败 no={}: {}", def.code(), no, e.getMessage());
        }
    }

    /**
     * 「责任人」业务值的**创建人预填**(2026-12-01;只在为空时写,绝不覆盖已有值)。
     *
     * <p>紧急放行通知单 QC_JJF / 试产材料使用申请单 QC_SCP:编制格拆出「编制人」后,
     * 责任人不再是编制格 ⇒ 原先由 {@link #prefillPreparerName} 顺带预填的姓名也没了。
     * 用户口径「责任人预填,让他自己修改」仍要保留,故单独补这一处。</p>
     *
     * <p>调用点与 {@link #prefillPreparerName} 完全一致(空白草稿分支 + 保存末尾各一次)。</p>
     */
    private void prefillRespOwner(PanelRegistry.PanelDef def, String no, String user) {
        if (def == null || no == null || !RESP_OWNER_PREFILL.contains(def.code())) return;
        try {
            jdbc.update("UPDATE " + def.headTable() + " SET [责任人] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " AND ([责任人] IS NULL OR LTRIM(RTRIM([责任人])) = '')",
                    realNameOf(user), currentUserName(), no);
        } catch (Exception e) {
            log.warn("[责任人] 预填 {} 失败 no={}: {}", def.code(), no, e.getMessage());
        }
    }

    // ══════════ 质量单据一族:表头「责任部门」自动生成(= 责任人所属部门) ══════════
    // 用户口径:
    //   2026-11-17(紧急放行申请单截图):右上信息表「责任部门: 责任人所属部门」;
    //   2026-11-18(其余质量单据):「都是一样的模式进行改动」+ 追问确认
    //     「责任部门改成责任人所属部门(动态)」。
    // 落地:
    //   · 责任部门 = **责任人(建单 / 提交审批的人)所属部门** —— 建单按建单人写,
    //     提交审批按提交人刷新(与「编制=提交人」同一步,否则两格会错位);
    //   · 只补/只刷新这一列,不动其它字段;非登记面板直接返回;
    //   · 日期 = 单据日期(建单即当天,由单据引擎默认值写;yj_field.editable=0 ⇒ 纸面只读)。
    //   · **QC_BHG(不合格报告·制程)刻意不在名单**:它的「责任部门」是表头录入的**业务值**
    //     (问题责任部门,识别是哪条线出的问题),不是"谁填单的部门";且该单右上信息表印的是
    //     「填写部门/填写人/填写日期」,口径不同。

    /** 走「责任部门 = 责任人所属部门」的质量单据(2026-11-17 QC_JJF + 2026-11-18 其余 5 张) */
    private static final java.util.Set<String> RESP_DEPT_PANELS = java.util.Set.of(
            "QC_JJF", "QC_BHC", "QC_BHCP", "QC_BHZ", "QC_SCP", "QC_LYB", "QC_SCY");
    /** 「责任部门」列(各表标签=物理列同名) */
    private static final String RESP_DEPT_COL = "责任部门";

    /** 账号所属部门名(取 yj_user.dept_id → yj_dept.dept_name;查不到/系统线程返回空串) */
    private String deptNameOf(String user) {
        if (user == null || user.isBlank() || "system".equals(user)) return "";
        try {
            List<String> v = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(d.dept_name, N'') FROM yj_user u LEFT JOIN yj_dept d ON d.id = u.dept_id"
                            + " WHERE u.username = ?", String.class, user);
            return v.isEmpty() ? "" : String.valueOf(v.get(0)).trim();
        } catch (Exception e) {
            log.warn("[责任部门] 取部门失败 user={}: {}", user, e.getMessage());
            return "";
        }
    }

    /** 该面板是否走「责任部门 = 责任人所属部门」 */
    private boolean respDeptPanel(PanelRegistry.PanelDef def) {
        return def != null && RESP_DEPT_PANELS.contains(def.code());
    }

    /** 表头对象里补「责任部门」(只补空值,不覆盖已有值) */
    private void putRespDept(PanelRegistry.PanelDef def, Map<String, Object> head, String user) {
        if (!respDeptPanel(def) || head == null) return;
        if (user == null || user.isBlank() || "system".equals(user)) return;
        if (blankSafe(head.get(RESP_DEPT_COL)).isEmpty() && tableCols(def.headTable()).contains(RESP_DEPT_COL)) {
            String dept = deptNameOf(user);
            if (!dept.isEmpty()) head.put(RESP_DEPT_COL, dept);
        }
    }

    /**
     * 落库后补「责任部门」(只补空值)。
     * 空白草稿分支在建单后直接 return,走不到保存末尾那次 {@link #putRespDept},故两处各调一次。
     */
    private void prefillRespDept(PanelRegistry.PanelDef def, String no, String user) {
        if (!respDeptPanel(def) || no == null) return;
        if (user == null || user.isBlank() || "system".equals(user)) return;
        String dept = deptNameOf(user);
        if (dept.isEmpty()) return;
        try {
            if (!tableCols(def.headTable()).contains(RESP_DEPT_COL)) return;
            jdbc.update("UPDATE " + def.headTable() + " SET [" + RESP_DEPT_COL + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " AND ([" + RESP_DEPT_COL + "] IS NULL OR LTRIM(RTRIM([" + RESP_DEPT_COL + "])) = '')",
                    dept, currentUserName(), no);
        } catch (Exception e) {
            log.warn("[责任部门] 预填失败 panel={} no={}: {}", def.code(), no, e.getMessage());
        }
    }

    /** 提交审批时「责任部门」跟着提交人走(与「编制=提交人」同口径) */
    private void syncRespDeptToSubmitter(PanelRegistry.PanelDef def, String no, String operator) {
        if (!respDeptPanel(def) || no == null) return;
        String dept = deptNameOf(operator);
        if (dept.isEmpty()) return;
        try {
            String table = def.headTable();
            if (table == null || table.isBlank() || !tableCols(table).contains(RESP_DEPT_COL)) return;
            jdbc.update("UPDATE " + table + " SET [" + RESP_DEPT_COL + "] = ?"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", dept, no);
        } catch (Exception e) {
            log.warn("[责任部门] 提交刷新失败 panel={} no={}: {}", def.code(), no, e.getMessage());
        }
    }

    /**
     * 两级审批的第二种形态:第二级**固定为超级管理员**(不选人)= 质量单据一族
     * (2026-10-04 特采单 + 7 张质量单据 = 8 张;2026-11-04 起加入出厂检验报告;
     *  2026-11-06 起加入首件检验单 QC_FIRST_INSP / 制程检验单 QC_PROC_INSP = 11 张)。 // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     * 判据是 yj_user.is_admin='Y',存量的 l2_approver 列对这些面板保持 NULL(前后端都按 is_admin 判)。
     * 与 RD_PROD_INFO 的「一级选人、被选中即授权」并列。
     * public:QueryService 的「审核人」虚拟字段例外共用这一份清单(避免两处各写一套名单)。
     * ⚠ 本常量是 {@link #QC_DOC_PREPARER}.keySet() 的视图,**不是**独立清单 —— 加面板改 Map,别改这里。
     */
    public static final java.util.Set<String> ADMIN_L2_PANELS = QC_DOC_PREPARER.keySet();

    /**
     * 走两级审批的面板(其余面板单节点路径逐字不变)。
     * - RD_PROD_INFO(2026-09-20):一级通过时必须**选取**二级审核人(候选=全部启用账号);
     * - RD_SAMPLE_EXT 外部开发样品申请单(2026-11-06):同「一级选人」形态 —— 设计文件写
     *   「申请人 → 审核人(刘磊) → 确认人(冯总)确认信息并进行补充 ⇒ 执行制备、入样品仓库」,
     *   故一级(审核)通过时必须选二级(确认)人;纸面「审核」= 一级通过人、「确认」= 二级通过人。
     *   ⚠ 内部开发样品申请单(RD_SAMPLE_INT)只有「确认人」一步 ⇒ **不进本集合**,走单节点路径。
     * - 质量单据一族(2026-10-04,{@link #ADMIN_L2_PANELS};2026-11-04 起含出厂检验报告;
     *   2026-11-06 起含首件检验单/制程检验单): // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
     *   第二级**固定为超级管理员**,一级不选人。
     *   纸面(YJ-QR 体系)底部都是「编制 / 审核 / 批准」三格:编制=提交审批的人、
     *   审核=一级审批通过的人、批准=超级管理员(出厂检验报告、首件/制程检验单纸面第一格印
     *   「检验员」/「检验人」,语义同为编制)。
     */
    /**
     * 立项申请审批通过后**自动分发**的对接人账号（2026-11-17 用户口径，1117问题 #3）：
     * 「冯总审核后直接跳转到秀丽分发，不要下拉选择二级审核人」。
     *
     * <p>陈秀丽 = `chenxiuli`（研发审核角色；同时也是产品信息表的一级审核人）。</p>
     */
    private static final String RD_DEFAULT_LIAISON_ACCOUNT = "chenxiuli";

    /**
     * 组装工艺管控清单（RD_ASM_PROC）纸面「表单管理人」的**固定值**（2026-11-17 用户口径）：
     * 「这个表单管理员应该是柴善银，是**固定的**」—— 覆盖 2026-10-28「=当前编辑人」那条。
     *
     * <p>⚠ 三处写入点必须同时固定，漏一处就会被"当前编辑人"覆盖回去：
     * ① 前端 PanelxList 的 EDITOR_STAMP_FIELDS（纸面显示）；
     * ② putEditorCols（空白草稿分支落库）；
     * ③ saveDoc 末尾那段 UPDATE（正常保存落库）。</p>
     */
    private static final String ASM_PROC_FORM_MANAGER = "柴善银";

    private static final java.util.Set<String> TWO_LEVEL_PANELS = twoLevelPanels();

    /** 两级面板集合 = RD_PROD_INFO / RD_SAMPLE_EXT(一级选人)+ 质量单据一族(二级固定超级管理员) */
    private static java.util.Set<String> twoLevelPanels() {
        java.util.Set<String> s = new java.util.LinkedHashSet<>(ADMIN_L2_PANELS);
        s.add("RD_PROD_INFO");
        s.add("RD_SAMPLE_EXT");
        return java.util.Set.copyOf(s);
    }

    /**
     * 「管理员保存 = 保存即归档」这条自审自批捷径**不适用的面板**(2026-10-13 用户口径)。
     *
     * 为什么要单独列:RD_PROD_INFO 是两级审批面板(一级通过 → 「待二级审批」→ 二级签核 → 归档),
     * 而管理员「保存」走的是 save() 里的自审自批捷径 ⇒ **整条两级审批被跳过**:
     * 纸面「审核人（一级审批人）/（二级审批人）」恒空、approve_node 不置位、
     * 「分发责任人」凭管理员兜底提前放行。
     * 实测(测试账套 PI-2026-10-0013):留痕 APPROVE/APPROVED 意见 =「保存即归档（管理员保存）」,
     * 而该单按设计应当停在「待二级审批」。
     *
     * <p>🔴 2026-10-28 用户口径「把所有研发的管理员的保存就归档去掉，一样走审批流程，
     * 但是管理员可以自己提交自己审批」⇒ 这条捷径**整段移除**,管理员与普通用户走同一条
     * 送审路径 ⇒ 上述白名单已无存在意义,一并删除(别再逐个往名单里加面板:
     * 判据现在是"只要是归档面板就送审",见 saveDoc 里的分支)。
     *
     * <p>保留本注释只为记录历史位置与原因;代码中不再有 ADMIN_SAVE_DEFERS_TO_FLOW。
     */

    /** 该单据一级通过时选定的二级审核人账号(无则空串) */
    private String l2ApproverOf(String panelCode, String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 l2_approver FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?", panelCode, no);
        if (rows.isEmpty() || rows.get(0).get("l2_approver") == null) return "";
        return String.valueOf(rows.get(0).get("l2_approver")).trim();
    }

    /** 从载荷取一个字符串参数(去空白);键不存在返回空串 */
    private static String pickOf(Map<String, Object> formData, String key) {
        Object v = formData == null ? null : formData.get(key);
        return v == null ? "" : String.valueOf(v).trim();
    }

    /** 账号是否存在且启用 */
    private boolean isEnabledUser(String username) {
        if (username == null || username.isBlank()) return false;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_user WHERE username = ? AND ISNULL(enabled,'1') = '1'", Integer.class, username);
        return n != null && n > 0;
    }

    /**
     * 产品信息表：**一级审批通过**时把「审核人（一级审批人）」写成实际审批人姓名。
     *
     * <p>2026-11-20 用户口径：「审批人没有默认显示名字，在审批之后才填进去」。
     * 同批把 docDefaults / yj_panel.config.headDefaults 的默认「陈秀丽」清空 ⇒ 必须由审批动作补名，
     * 否则批准后的纸面反而空白。落点列 = yj_field.col_name「审核人一级」（label 是
     * 「审核人（一级审批人）」，纸面读 label；raw SQL 这里写物理列，别照抄 label）。</p>
     *
     * <p>只在 RD_PROD_INFO 生效；其它面板调用无副作用。写失败不阻断审批（与
     * {@link #writeBackL2Approver} 同一容错口径），但必须留 warn 四要素。</p>
     */
    private void writeBackL1Approver(String panelCode, String no, String operator) {
        if (!"RD_PROD_INFO".equals(panelCode)) return;
        try {
            jdbc.update("UPDATE rd_prod_info_head SET 审核人一级 = ?"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    realNameOf(operator), no);
        } catch (Exception e) {
            log.warn("[两级审批] 写回审核人一级失败 panel={} no={}: {}", panelCode, no, e.getMessage());
        }
    }

    /**
     * 产品信息表：**未审批/退回草稿**时清掉两级审批人签名（2026-11-20 用户口径）。
     *
     * <p>驳回/弃审后单据回到草稿，纸面继续挂着上一轮的审批人名字，与「审批之后才有名字」相悖。
     * 这里直接置 NULL；纸面另有一层 signoffVisibility 状态门禁（未审批不显示），
     * 两处一起保证老单据/旧页面也看不到历史签名。</p>
     */
    private void clearProdInfoApprovers(String panelCode, String no) {
        if (!"RD_PROD_INFO".equals(panelCode)) return;
        try {
            jdbc.update("UPDATE rd_prod_info_head SET 审核人一级 = NULL, 审核人二级 = NULL"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        } catch (Exception e) {
            log.warn("[两级审批] 清空审批人签名失败 panel={} no={}: {}", panelCode, no, e.getMessage());
        }
    }

    /**
     * 一级通过:把选定的二级审核人姓名写回纸面「审核人（二级审批人）」**和**「产品负责人」两格。
     *
     * <p>用户口径(2026-11-11):「二级审核人是分配的产品责任人（规格书的责任人）是谁就回填显示谁的名字…
     * 这三个都是只读的，但是都要有对应的数据回填进去」;追问后补充:
     * 「责任人在一级审批选择二级签核人之前都是空的，选了二级签核人就回填二级签核人进去，后续改动也对应改动」。</p>
     *
     * <p>⇒ 两格一起写:纸面「审核人（二级审核）」的物理列是 {@code 审核人二级},
     * 纸面「产品负责人」的物理列是 {@code 责任人}（实测 yj_field.col_name）。
     * **时机**固定在"一级审批通过、转待二级"那一刻 —— 选人之前两格都保持空,
     * 与用户口径「选择之前都是空的」一致。</p>
     *
     * <p>⚠ 两格现在都是只读(recordSheetConfigs 的 ro:true + yj_field.editable=0, 见
     * migrate-prodinfo-approver-cells-20261111.sql) ⇒ 这里是**唯一**能把它们填上的路径,
     * 别的入口(前端保存)已经写不进来了。改这里前先确认没有别的链路需要写入。</p>
     */
    private void writeBackL2Approver(String panelCode, String no, String l2Account) {
        if (!"RD_PROD_INFO".equals(panelCode)) return;
        List<String> names = jdbc.queryForList("SELECT real_name FROM yj_user WHERE username = ?", String.class, l2Account);
        String name = names.isEmpty() || names.get(0) == null ? l2Account : names.get(0);
        try {
            jdbc.update("UPDATE rd_prod_info_head SET 审核人二级 = ?, 责任人 = ?"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    name, name, no);
        } catch (Exception e) {
            log.warn("[两级审批] 写回审核人二级/责任人失败 panel={} no={}: {}", panelCode, no, e.getMessage());
        }
    }

    /**
     * 产品变更申请表：把「批准人 / 批准签字 / 批准日期」写回纸面三格（2026-11-11 用户口径）。
     *
     * <p>用户原话：「审批的时候弹出弹窗，审批人可以进行批准，还有签字，把信息回填进这里面，
     * 还有日期，…保存之后该单据可见内容，打印出来也是有数据的」。</p>
     *
     * <p>三格绑在 rd_change_head 的备用列池（批准人=备用2 / 批准签字=备用3 / 批准日期=备用4），
     * 且这三个 yj_field 是 editable=0 ⇒ **本方法就是唯一真源**；前端保存链写不进这三格。</p>
     *
     * <p>取值（2026-11-19 用户口径更新）：**批准人 = 当前操作人姓名、签字 = 同姓名、日期 = 当天**，
     * 三格全部由服务端写入，**不再接受前端载荷**（此前弹窗可手填签字/日期；用户确认
     * 「点批准时自动写入 admin 的姓名（系统管理员）+ 当天日期」）。</p>
     *
     * <p>admin 的 real_name 实测为「系统管理员」⇒ signNameOf(admin) 即用户说的那个名字。</p>
     */
    private void writeChangeApprovalSign(PanelRegistry.PanelDef def, String no, String operator) {
        String approver = signNameOf(operator);
        if (approver.isEmpty()) return;
        String sign = approver;
        String date = java.time.LocalDate.now().toString();
        try {
            jdbc.update("UPDATE rd_change_head SET 备用2 = ?, 备用3 = ?, 备用4 = ?"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    approver, sign, date, no);
        } catch (Exception e) {
            // 备用列缺失(未跑迁移)不该阻断审批 —— 与 writeBackSignCell 同一口径,静默降级
            log.warn("[变更审批] 写回批准人/签字/日期失败 no={}: {}", no, e.getMessage());
        }
    }

    /**
     * 产品变更申请表：管理员最终批准（2026-11-19 用户口径）。
     *
     * <p>用户原话：「所有会签人会签通过之后，由管理员进行一个最终的审批然后归档，
     * 管理员的签字日期也要显示在这里」。</p>
     *
     * <p>门禁：**只有 admin**（本单会签人/发起人/普通审批角色一律拒绝）。
     * 落点：先回填批准三格（姓名=系统管理员、日期=当天），再
     * pending='N' + approve_node=NULL + effective='Y'（既有终态「已生效」）→
     * markArchived 置归档标记 → applyChangeEffect 生成下一版受控文件草稿（沿用 2026-09-21 生效钩子）。</p>
     */
    private Map<String, Object> approveChangeFinal(PanelRegistry.PanelDef def, String no, String operator,
                                                   Map<String, Object> formData) {
        if (!isAdminUser(operator))
            throw new org.springframework.security.access.AccessDeniedException(
                    "产品变更申请单的最终批准（待批准节点）仅管理员（admin）可执行");
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"待批准".equals(String.valueOf(st.get("status"))))
            throw new IllegalStateException("仅待批准状态可执行最终批准（当前：" + st.get("status") + "）");
        String opinion = opinionOf(formData);
        // 先回填签名再迁移状态：写失败直接抛出，不会留下"已批准但纸面没签名"的半截状态
        writeChangeApprovalSign(def, no, operator);
        // 竞态守卫：双击/两个管理员并发只有一次生效
        int n = jdbc.update("UPDATE yj_doc_status SET pending = 'N', approve_node = NULL, effective = 'Y', update_at = GETDATE()"
                        + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y' AND approve_node = 2",
                def.code(), no);
        if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
        // 「归档」：RD_CHANGE 的既有终态是 effective='Y'（状态显示「已生效」），但同时置 archived
        // 标记（markArchived 是唯一归档入口；本面板不触发受控文件/物料清单同步副作用）——
        // 这样既满足"最终审批然后归档"，也不破坏下游"变更已生效"的口径与弃审/部门补填逻辑。
        markArchived(def.code(), no, operator);
        recordApproval(def.code(), no, "APPROVE", "APPROVED", opinion, 2);
        String made = applyChangeEffect(no, operator);
        recordApproval(def.code(), no, "EFFECT", "APPLIED", "已生成下一版草稿：" + made);
        final String madeF = made;
        final String op = operator;
        final String opi = opinion == null ? "" : opinion;
        notify(() -> messageService.sendToAuthor(def.headTable(), def.code(), no, MessageService.APPROVAL_APPROVED,
                Map.of("docNo", no, "actor", op, "opinion", opi, "effect", madeF), op));
        return result(no, "已生效");
    }

    /**
     * 产品变更申请表：管理员在「待批准」节点驳回（2026-11-19）。
     *
     * <p>只有 admin 能驳回；意见必填（与所有审批驳回同口径）。状态回「草稿」，
     * 通知发起人与已填写的部门（复用 change 的既有驳回通知口径）。</p>
     */
    private Map<String, Object> rejectChangeFinal(PanelRegistry.PanelDef def, String no, Map<String, Object> formData) {
        String who = currentUserName();
        if (!isAdminUser(who))
            throw new org.springframework.security.access.AccessDeniedException(
                    "产品变更申请单的最终驳回（待批准节点）仅管理员（admin）可执行");
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"待批准".equals(String.valueOf(st.get("status"))))
            throw new IllegalStateException("仅待批准状态可执行最终驳回（当前：" + st.get("status") + "）");
        String opinion = opinionOf(formData);
        if (opinion.isEmpty()) throw new IllegalStateException("最终驳回必须填写审批意见");
        int n = jdbc.update("UPDATE yj_doc_status SET pending = 'N', approve_node = NULL, shr = NULL, shsj = NULL, update_at = GETDATE()"
                        + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y' AND approve_node = 2",
                def.code(), no);
        if (n == 0) throw new IllegalStateException("单据已被审批或驳回，请刷新后查看");
        recordApproval(def.code(), no, "REJECT", "REJECTED", opinion, 2);
        notifyChangeRejected(def, no, who, opinion);
        return result(no, "草稿");
    }

    // ---- 质量单据纸面「编制 / 审核 / 批准」三格自动落值(2026-10-04) ----
    //
    // 口径(用户 2026-10-04,适用于品质管理·质量单据一族 + 特采单;
    //       2026-11-04 起含出厂检验报告 —— 它的第一格受控表单印「检验员」,语义同为编制;
    //       2026-11-06 起含首件检验单/制程检验单 —— 表尾第一格印「检验人(检验员)」,语义同为编制): // ⚠ 2026-11-09 起首件/制程改**单级审批**,已移出两级名单(见 SINGLE_LEVEL_INSP_PANELS)
    //   编制 = 提交审批的人;审核 = 一级审批通过的人;批准 = 超级管理员(二级审批通过的人)。
    // 三格在 yj_field 里 editable=0(readonly),前端 DocSheet 按字段只读渲染成纯文本;
    // 且 save() 剥离这些键的入参 —— 真源只有审批流动作一个。
    // 表列口径(逐面板不同):编制格 = QC_DOC_PREPARER 登记的列(出厂检验报告/首件/制程 = 检验员);
    // ⚠ 首件/制程的「检验员」是例外:它是检验人业务值,归 PREPARER_EDITABLE_PANELS(可填、只在空时兜底)。

    /** 该面板纸面「编制」格绑的字段(非质量单据返回空串) */
    private String preparerColOf(String panelCode) {
        // 2026-11-09:首件/制程检验单改为单级审批后仍有「编制」格(检验员),其列名不在 QC_DOC_PREPARER
        if (panelCode != null && SINGLE_LEVEL_INSP_PANELS.contains(panelCode))
            return SINGLE_LEVEL_PREPARER.getOrDefault(panelCode, "");
        return panelCode == null ? "" : QC_DOC_PREPARER.getOrDefault(panelCode, "");
    }

    /** 读纸面签名格当前值(表/列缺失或单据不存在时返回空串;用于"只在为空时才兜底填"的判断) */
    private String signCellOf(PanelRegistry.PanelDef def, String no, String col) {
        if (def == null || col == null || col.isBlank()) return "";
        try {
            String v = jdbc.queryForObject(
                    "SELECT TOP 1 [" + col + "] FROM " + def.headTable() + " WHERE 单据编号 = ?", String.class, no);
            return v == null ? "" : v.trim();
        } catch (Exception e) {
            return "";
        }
    }

    /** 账号 → 姓名(复用 {@link #realNameOf};写纸面签名格统一走这里) */
    private String signNameOf(String account) {
        return account == null || account.isBlank() ? "" : realNameOf(account);
    }

    /**
     * 写纸面签名格(姓名 [+ 时间];timeCol 传 null 则只写姓名 —— 如「编制」那格只落人)。
     * 表名取面板头表;列缺失/面板不对时静默跳过,不阻断审批。
     */
    private void writeBackSignCell(PanelRegistry.PanelDef def, String no, String whoCol, String timeCol, String account) {
        writeBackSignName(def, no, whoCol, timeCol, signNameOf(account));
    }

    /**
     * 同上,但**值是已经算好的姓名**(不再走 账号→姓名 转换)。
     *
     * <p>2026-12-03:「编制 = 申请人」那一格的值是**手填的姓名**,不是登录账号 ——
     * 再走一遍 realNameOf 会把它当账号去查,查不到就变成空值。</p>
     */
    private void writeBackSignName(PanelRegistry.PanelDef def, String no, String whoCol, String timeCol, String name) {
        // 2026-11-09:首件/制程检验单改为单级审批后已移出 QC_DOC_PREPARER,但纸面「审核人/审核时间」仍要写 → 一并放行
        if (def == null || (!QC_DOC_PREPARER.containsKey(def.code()) && !SINGLE_LEVEL_INSP_PANELS.contains(def.code()))) return;
        try {
            String sets = "[" + whoCol + "] = ?" + (timeCol == null ? "" : ", [" + timeCol + "] = ?");
            Object[] args = timeCol == null
                    ? new Object[]{name, currentUserName(), no}
                    : new Object[]{name, LocalDateTime.now().format(TS_FMT), currentUserName(), no};
            jdbc.update("UPDATE " + def.headTable() + " SET " + sets + ", asp_user2 = ?, asp_time2 = SYSDATETIME()"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", args);
        } catch (Exception e) {
            log.warn("[两级审批] 写回 {} 签名格 {} 失败 no={}: {}", def.code(), whoCol, no, e.getMessage());
        }
    }

    /**
     * 「编制」格该落哪个姓名(2026-12-03 用户口径:不合格品处理单(来料)「编制提交审核带入申请人」)。
     *
     * <p>纸面「申请人」是**手填格**(`qc_tc_in.申请人`,yj_field editable=1),谁申请就写谁;
     * 提交审批时把它的值带进底部「编制」。规则:</p>
     * <ol>
     *   <li>面板有「申请人」列且**有值** ⇒ 落那个值(手填姓名,原样写,不当账号解析);</li>
     *   <li>否则退回老口径 = 提交审批的人(账号 → 姓名)。</li>
     * </ol>
     * 列名走 {@link #tableCols} 白名单判断,列缺失不会拼出无效 SQL(AGENTS §5①)。
     */
    private String preparerSignNameOf(PanelRegistry.PanelDef def, String no, String operator) {
        String fallback = signNameOf(operator);
        if (def == null || no == null || no.isBlank()) return fallback;
        try {
            if (!tableCols(def.headTable()).contains("申请人")) return fallback;
            String applicant = signCellOf(def, no, "申请人");
            return applicant.isBlank() ? fallback : applicant;
        } catch (Exception e) {
            log.warn("[编制格] 取申请人失败 panel={} no={}: {}", def.code(), no, e.getMessage());
            return fallback;
        }
    }

    /**
     * 数据记录表：审批通过 → 回填纸面「表单审核人」= 审批通过人（2026-11-17 用户口径，1117问题 #5）。
     *
     * <p>用户原话：「审核人需审核后生成，不能自动填充」。原来前端建单即预填「秀丽」，
     * 草稿态就有签名；现在只有**真正审批通过**这一步才写。</p>
     */
    private void writeDataRecAuditor(PanelRegistry.PanelDef def, String no, String account) {
        String col = dataRecAuditorCol(def);
        if (col == null || no == null || no.isBlank()) return;
        try {
            jdbc.update("UPDATE " + def.headTable()
                    + " SET [" + col + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    signNameOf(account), currentUserName(), no);
        } catch (Exception e) {
            log.warn("[数据记录表] 回填表单审核人失败 {} {}: {}", def.code(), no, e.toString());
        }
    }

    /**
     * 「表单审核人」这一格在**该面板**的物理列名。
     *
     * <p>⚠ 必须走 yj_field 元数据取 col_name，**不能直接写 `[表单审核人]`**：
     * 实测这 8 张表的 label「表单审核人」映射到物理列 **`备用1`**
     * （见 tools/migrate-rd-datarec-reviewer-2026-09-30.sql 把审核人落进备用列池）。
     * 直接按 label 拼列名会报「列名无效」，而本方法外层是 try/catch ⇒ 会被静默吞掉，
     * 表现为「审批通过了但纸面审核人还是空」——比报错更难查（2026-11-17 首次上线即踩到）。</p>
     *
     * @return 物理列名；面板不在集合内或该格未登记则 null
     */
    private String dataRecAuditorCol(PanelRegistry.PanelDef def) {
        if (def == null || !DATA_REC_AUDITOR_PANELS.contains(def.code())) return null;
        PanelRegistry.FieldDef f = def.byLabel("表单审核人");
        if (f == null || f.col() == null || f.col().isBlank()) return null;
        return f.col();
    }

    /**
     * 按**字段 label** 写单格值（列名从 yj_field 元数据取，绝不拼 label）。
     *
     * <p>为什么要这个通用方法：本系统的纸面 label 与物理列常年不同名
     * （数据记录表 表单审核人→备用1、组装工艺 审核人→备用3）。
     * 直接按 label 拼列名会「列名无效」，而调用方多包 try/catch ⇒ 静默失败，极难查。</p>
     */
    private void writeFieldByLabel(PanelRegistry.PanelDef def, String no, String label, String value) {
        if (def == null || no == null || no.isBlank() || def.headTable() == null) return;
        PanelRegistry.FieldDef f = def.byLabel(label);
        if (f == null || f.col() == null || f.col().isBlank()) return;
        try {
            jdbc.update("UPDATE " + def.headTable() + " SET [" + f.col() + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", value, currentUserName(), no);
        } catch (Exception e) {
            log.warn("[签核格] 写 {} 失败 {} {}: {}", label, def.code(), no, e.toString());
        }
    }

    /** 数据记录表：弃审/驳回 → 清空「表单审核人」（签名随审批作废，与 writeDataRecAuditor 成对） */
    private void clearDataRecAuditor(PanelRegistry.PanelDef def, String no) {
        String col = dataRecAuditorCol(def);
        if (col == null || no == null || no.isBlank()) return;
        try {
            jdbc.update("UPDATE " + def.headTable() + " SET [" + col + "] = NULL"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        } catch (Exception e) {
            log.warn("[数据记录表] 清空表单审核人失败 {} {}: {}", def.code(), no, e.toString());
        }
    }

    /**
     * 清「审核 / 批准」两格(驳回或弃审 → 回草稿:签名随审批作废)。
     * **编制格不清** —— 谁编的单没变;重新提交时会按新的提交人刷新。
     */
    private void clearAuditSignCells(PanelRegistry.PanelDef def, String no) {
        // 数据记录表：签名随审批作废（1117问题 #5）。挂在**这个入口**而不是 4 个调用点，
        // 是因为弃审/驳回/撤回共 4 条路都汇到这里，逐处挂必漏。
        clearDataRecAuditor(def, no);
        if (def == null || (!QC_DOC_PREPARER.containsKey(def.code()) && !SINGLE_LEVEL_INSP_PANELS.contains(def.code()))) return;
        try {
            // ⚠ 2026-11-13:不能盲写「审批人/审批时间」—— 出货检验表观(qc_asm_insp_head)当年没有两级审批,
            //   这两列**不存在**;盲写会报「列名无效」被下方 catch 吞掉 ⇒ 审核人/审核时间根本没清,
            //   弃审后的草稿纸上还挂着上一轮的审核签名(实测 ZJ-2026-10-0085)。改成按表结构拼 SET。
            java.util.Set<String> cols = tableCols(def.headTable());
            StringBuilder set = new StringBuilder("审核人 = NULL, 审核时间 = NULL");
            if (cols.isEmpty() || cols.contains("审批人")) set.append(", 审批人 = NULL");
            if (cols.isEmpty() || cols.contains("审批时间")) set.append(", 审批时间 = NULL");
            if (cols.isEmpty() || cols.contains("asp_user2")) set.append(", asp_user2 = ?, asp_time2 = SYSDATETIME()");
            String sql = "UPDATE " + def.headTable() + " SET " + set
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'";
            if (set.indexOf("asp_user2") >= 0) {
                jdbc.update(sql, currentUserName(), no);
            } else {
                jdbc.update(sql, no);
            }
        } catch (Exception e) {
            log.warn("[审批] 清空 {} 签名格失败 no={}: {}", def.code(), no, e.getMessage());
        }
    }

    /** 提交审批的人(= 特采单的「编制人」):取 yj_doc_status.pending_by,历史单退回制单人 */
    private String submitterOf(PanelRegistry.PanelDef def, String no) {
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 pending_by FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?", String.class,
                    def.code(), no);
            if (!rows.isEmpty() && rows.get(0) != null && !String.valueOf(rows.get(0)).isBlank()) {
                return String.valueOf(rows.get(0)).trim();
            }
        } catch (Exception e) {
            log.warn("[两级审批] 取提交人失败 panel={} no={}: {}", def.code(), no, e.getMessage());
        }
        return authorOfDoc(def, no);
    }

    /**
     * 规格书(RD_SPEC_DOC)三格落款的**统一写入口**。
     *
     * @param which  {@link #SPEC_SIGN_MAKE} / {@link #SPEC_SIGN_AUDIT} / {@link #SPEC_SIGN_APPROVE}
     * @param account 要落的人（空 ⇒ 该格置空，用于驳回/弃审回草稿）
     *
     * 列缺失/面板不对时静默跳过，不阻断审批（与 {@link #writeBackSignCell} 同一容错口径）。
     */
    private void writeSpecSignCell(String panelCode, String no, String which, String account) {
        if (!"RD_SPEC_DOC".equals(panelCode) || no == null || no.isBlank()) return;
        try {
            String val = account == null || account.isBlank()
                    ? null
                    : signNameOf(account) + "/" + LocalDateTime.now().format(SIGN_DATE_FMT);
            jdbc.update("UPDATE rd_spec_doc_head SET [" + which + "] = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", val, currentUserName(), no);
        } catch (Exception e) {
            log.warn("[规格书落款] 写回 {} 失败 no={}: {}", which, no, e.getMessage());
        }
    }

    /** 一级审批的通过人账号(取最近一条 APPROVE_L1 留痕);没批过返回空串 */
    private String l1ApproverOf(String panelCode, String no) {
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 operator FROM yj_form_approval WHERE panel_code = ? AND form_no = ?"
                            + " AND node_no = 1 AND action = 'APPROVE_L1' ORDER BY id DESC", String.class, panelCode, no);
            return rows.isEmpty() || rows.get(0) == null ? "" : String.valueOf(rows.get(0)).trim();
        } catch (Exception e) {
            return "";
        }
    }

    private String opinionOf(Map<String, Object> formData) {
        Object v = formData == null ? null : formData.get("审批意见");
        return v == null ? "" : String.valueOf(v).trim();
    }

    /**
     * 直接「审核」的意见取值(2026-10-17)。
     *
     * <p>为什么不能直接用 {@link #opinionOf}:它只认「审批意见」,而前端直审弹窗(人工审核确认)填的是
     * **「审核意见」**(PanelxList 的 审核 分支把 `auditOpinion` 放进载荷),照 opinionOf 取会恒为空 ——
     * 于是留痕里"动作有了、意见丢了"。两个键都认,审核意见优先。
     */
    private String auditOpinionOf(Map<String, Object> formData) {
        for (String k : new String[]{"审核意见", "审批意见"}) {
            Object v = formData == null ? null : formData.get(k);
            if (v != null && !String.valueOf(v).isBlank()) return String.valueOf(v).trim();
        }
        return "";
    }

    /**
     * 「申请修改」的修改原因(2026-09-30)。
     * 需求原文(《产品开发系统需求汇总.xlsx》sheet「数据记录表」第 2 条):「修改:不需要反审核,
     * 只需填写修改原因」;用户口径:「改完需要再审核」—— 故只在申请环节补这一格,审批闭环不动。
     * ⚠ 用**独立键**「修改原因」而不是复用「审批意见」:后者是审批人写的话,
     *   混在同一列(以及 yj_form_approval.opinion)里会分不清是申请人写的还是审批人写的。
     */
    private String modifyReasonOf(Map<String, Object> formData) {
        Object v = formData == null ? null : formData.get("修改原因");
        return v == null ? "" : String.valueOf(v).trim();
    }

    public List<Map<String, Object>> queryApprovalHistory(String panelCode, String formNo) {
        // 按**时间**排序而不是 id(2026-10-17):历史补录(migrate-qc-proc-insp-audit-trail-20261017.sql)
        // 是后插的行,id 比当时的弃审行大 —— 按 id 排会把"审核 → 弃审"显示成"弃审 → 审核"(时间倒挂)。
        // 同一秒内多行用 id 兜底定序。
        // 2026-12-12 用户报障「填写人是李梓维，为什么这里显示是 lily」：
        //   operator 存的是**登录账号**（Lily），而账号 Lily 的真实姓名是「张莉」—— 弹窗只显示账号，
        //   用户自然认不出是谁、还以为是别人。这里顺带把 real_name 查出来，前端显示「姓名（账号）」。
        //   取不到姓名（账号已删/历史迁移账号）时前端退回账号本身，不影响历史记录显示。
        // 仅在展示审批情况时合并独立确认留痕，整单审批的节点、撤回和提交判据仍只查原范围。
        boolean product = ProductBomApprovalService.PANEL.equals(panelCode);
        String scope = product ? "a.panel_code IN (?, ?)" : "a.panel_code = ?";
        Object[] args = product ? new Object[]{panelCode, ProductBomApprovalService.TRAIL, formNo}
                : new Object[]{panelCode, formNo};
        List<Map<String, Object>> rows = jdbc.query("SELECT a.action, a.result, a.node_no, a.operator,"
                        + " ISNULL(u.real_name, N'') AS operator_name,"
                        + " a.opinion, a.self_audit, a.create_time"
                        + " FROM yj_form_approval a LEFT JOIN yj_user u ON u.username = a.operator"
                        + " WHERE " + scope + " AND a.form_no = ? ORDER BY a.create_time ASC, a.id ASC",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("action", rs.getString("action"));
                    m.put("result", rs.getString("result"));
                    m.put("operator", rs.getString("operator"));
                    m.put("operatorName", rs.getString("operator_name"));
                    boolean section = rs.getString("action").startsWith("BOM_");
                    m.put("opinion", section ? "" : rs.getString("opinion"));
                    // 自审标记(2026-10-28):前端「审批情况」据此显示「自审」—— 编制人=审批人的单据
                    // 必须一眼可辨,不能与正常他人审批长得一样。
                    m.put("selfAudit", "Y".equals(rs.getString("self_audit")));
                    m.put("nodeNo", section ? null : rs.getInt("node_no"));
                    m.put("createTime", rs.getTimestamp("create_time") == null ? ""
                            : rs.getTimestamp("create_time").toLocalDateTime()
                            .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
                    return m;
                }, args);
        // 2026-12-15:12-09 删表事故窗口内的在途单整条留痕丢失(见 ensureLostApprovalSubmitTrail),
        // 审批情况弹窗不能一直显示「暂无审批记录」—— 按状态行把原提交人/原提交时间显示成一条 SUBMIT。
        // 只在一条留痕都没有时兜底;有点击审批动作时该行会由 ensureLostApprovalSubmitTrail 真正落库。
        if (rows.isEmpty() || (product && rows.stream().allMatch(row -> row.get("nodeNo") == null))) {
            Map<String, Object> lost = syntheticLostSubmitRow(panelCode, formNo);
            if (lost != null) {
                rows.add(lost);
                rows.sort(java.util.Comparator.comparing(row -> String.valueOf(row.get("createTime"))));
            }
        }
        return rows;
    }

    /** 删除:单据=作废(仅草稿可删,对齐 light-mes);档案=当前行软删 */
    private Map<String, Object> delete(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (def.isDoc()) {
            String no = requireNo(formData);
            if ("MATERIAL_OUT".equals(def.code()))
                return pickRounds.deleteDraft(no, () -> deleteDraft(def, no, user));
            if ("OTHER_OUT".equals(def.code())) pickDraftGuard.lockOtherRequest(no);
            return deleteDraft(def, no, user);
        }
        Object no = formData.get("编号");
        if (no != null && !String.valueOf(no).isBlank()) {
            jdbc.update("UPDATE " + def.lineTable() + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE " + def.codeCol() + " = ?", user, no);
        }
        return result(String.valueOf(no), "已作废");
    }

    private Map<String, Object> deleteDraft(PanelRegistry.PanelDef def, String no, String user) {
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"草稿".equals(st.get("status"))) throw new IllegalStateException("仅草稿状态可删除（已审核请先弃审）");
        // 2026-12-07 用户口径:检验单 / 检验数据记录**保持可分别删除**,不加"必须先删检验单"的闸。
        // 代价:只删报告时来料流程会停在「检验」(报告没有重新生成入口),这是业务自己的选择;
        // 目录行在检验单作废时会自动清理,不替用户做"删报告=完成检验"的推断。
        return voidDoc(def, no, user);
    }

    /** 单据作废(软删):yj_doc_status.canceled='Y' + 选单占用释放(文件类面板无流转,语义一致) */
    private Map<String, Object> voidDoc(PanelRegistry.PanelDef def, String no, String user) {
        if ("FINISH_IN".equals(def.code())) FinishBinService.guardReceipt(jdbc,no);
        ProductionClosure.requireMaterialCorrectionAllowed(jdbc, def.code(), no);
        // 工艺路线(2026-12-04 用户口径「已经在使用的工序不能修改」):作废 = 把路线从在用工单底下抽走
        //   (报工/台账会退回 DEFAULT_OPS 五道),在用就不许作废/删除。
        if ("ROUTE".equals(def.code())) ensureRouteNotInUse(no, "作废/删除");
        // 扫码领料(2026-12-11,方案 §3.6 两处连带风险 1):生产领料单**已有有效退料**时不许作废。
        //   为什么必须补:退料单**不在** form_flow_link 链上,下面的 ensureNoLiveDownstream 抓不到 ——
        //   可以作废一张已退过料的领料单,留下"料退回去了、领料单却不在了"的悬空台账。
        //   分批后单数变多,更容易踩。
        if ("MATERIAL_OUT".equals(def.code())) pickRounds.requireNoReturnForDelete(no);
        // 下游守卫(2026-12-05 用户口径「删除订单要加上这个下游检验,要查到最下游」):
        // 原先作废只看自身状态 —— 下游单据(暂收→检验→入库→退回/特采…)整串原地悬空。
        // 实测遗留:SL-2026-11-0031 → PI-2026-11-0037 / SL-2026-11-0037 → PI-2026-11-0051 /
        //   SL-2026-11-0153 → PI-2026-11-0162 —— 暂收单已作废、入库单已审核(库存已记账)、链路还 ACTIVE。
        // 现在沿 form_flow_link(ACTIVE) **逐层查到最下游**,只要还有"没作废"的下游单据就拒绝作废。
        ensureNoLiveDownstream(def, no);
        // 参照守卫(2026-09-12):立项申请仍被实施计划/数据记录表引用时不可作废——
        // 此前作废只看自身状态,下游单据全部悬空,进度同步与数据记录关联失联。
        // 引用键=文档编号(下游单据存的是它),先把本单的编号解析成文档编号
        if ("RD_APPROVAL".equals(def.code())) {
            String refDocNo = approvalDocNoOf(no);
            if (refDocNo != null) ensureApprovalNotReferenced(refDocNo);
        }
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                + "WHEN MATCHED THEN UPDATE SET canceled = 'Y', cancel_by = ?, cancel_at = GETDATE(), update_at = GETDATE() "
                + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, cancel_by, cancel_at, update_at) "
                + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), GETDATE());",
                def.code(), no, user, user);
        // 待检验目录:挂靠单据作废后,把**两张单都已作废**的目录行一并软删(2026-12-07 用户报障)。
        // 原实现只写单据状态 ⇒ 目录里一直挂着「正在检验中 + 已作废单」;点「删除记录」时旧守卫
        // 又按业务行判活,把作废单当成"仍挂靠"拒绝 ⇒ 目录行删不掉、单据又点不进去(作废单不进列表)。
        // ⚠ 清理条件与删除守卫同口径:两张挂靠单据都作废才清。只删报告时检验单还活着,目录行必须留着
        //   让人看见(否则会把"流程卡在检验"掩盖掉);两单仍可分别删除,最后一张也作废时这里收尾。
        if (QcCatalogService.INSP_PANEL.equals(def.code()) || QcCatalogService.REC_PANEL.equals(def.code())) {
            qcCatalog.detachVoidedDoc(def.code(), no, user);
        }
        jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                + " WHERE target_panel_code = ? AND target_form_no = ? AND link_status = 'ACTIVE'", def.code(), no);
        // 生产退料单作废 ⇒ **把这次退料从"已退数量"台账里放回去**(2026-11-18)。
        //
        // 背景:手机端提交退料时只生成**草稿**(用户口径「生成的单都要是草稿状态」),但
        // 「可退量 = 已领 − 已退」的台账({@code wo_pick_return})是在提交那一刻写的(必须即扣,
        // 否则两人能各退一遍同一批料)。草稿被仓管作废 = 这次退料没发生 ⇒ 台账必须一并作废,
        // 不然那张领料单的可退量被一张废单永久吃掉,现场再也退不了这份料。
        if ("MATERIAL_RET".equals(def.code())) {
            int released = jdbc.update("UPDATE dbo.wo_pick_return SET asp_cancel='Y', asp_user2=?,"
                            + " asp_time2=GETDATE() WHERE 退料单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    user, no);
            if (released > 0) log.info("[生产退料作废] {} → 释放退料台账 {} 行(可退量已回补)", no, released);
        }
        // 分批送料:作废**不回收**批次号与台账号(2026-09-21 口径 —— 批次号在采购入库单审核时已定,
        // 回收会让已编号批次重号;弃审/作废只作废单据,台账号原样保留,见 BatchService.RECYCLE_ON_RELEASE)
        batchService.releaseByTarget(def.code(), no);
        // 研发链:作废/删除立项申请或实施计划 → **立刻**把对应进度行清掉(2026-10-30 用户报障
        //   「服务器上把立项申请和项目实施计划删掉了,现在还出现在项目进度查询,而且删除不了」)。
        //   此前只有"下一次同步进度"才跑 pruneProgressRows,作废后不点「同步进度」就永远挂着;
        //   而进度查询是只读面板,用户没有别的手段删掉它。
        if ("RD_APPROVAL".equals(def.code()) || "RD_PLAN".equals(def.code())) {
            try { syncAllPlansToProgress(); } catch (Exception e) {
                log.warn("[研发作废联动] 清理进度行失败(不影响作废):{}", e.getMessage());
            }
        }
        // 扫码领料回退(2026-12-11,方案 §2.4.2):这张生产领料单作废 ⇒ 它对应的那一轮领料**不算了**
        //   —— 轮次置 asp_cancel='Y'、已提交数量回退、台账按完成方式重开(领满/提交回未完成;
        //   手工结单的不自动重开),之后现场可以重新领这一批。
        //   ⚠ 必须在状态写完之后做:重开判据读的是台账状态与完成方式。
        if ("MATERIAL_OUT".equals(def.code())) {
            try {
                boolean reopened = pickRounds.onVoid(no, pickDocs, user);
                if (reopened) log.info("[领料作废回退] {} 作废 → 领料台账已重开(可重新提交/领料)", no);
            } catch (Exception e) {
                throw new IllegalStateException("生产领料单回退失败 " + no,e);
            }
        }
        ProductionClosure.afterMaterialVoid(jdbc, def.code(), no, user);
        return result(no, "已作废");
    }

    /**
     * 作废前的「最下游」守卫(2026-12-05 用户口径:「删除订单要加上这个下游检验,要查到最下游」)。
     *
     * <p>判据:从本单出发,沿 {@code form_flow_link}({@code link_status='ACTIVE'})**逐层展开**,
     * 任何一层只要还挂着"没作废"的下游单据,就拒绝本次作废,并把链上各层的单据列进提示
     * (由浅到深),让操作人知道该先作废哪几张。</p>
     *
     * <p>为什么必须有:作废只写自己那行状态({@code yj_doc_status.canceled='Y'})+ 释放指向自己的链路,
     * 原先**完全不看下游** ⇒ 下游单据原地悬空。已发现实例(生产库):
     * {@code SL-2026-11-0031→PI-2026-11-0037}、{@code SL-2026-11-0037→PI-2026-11-0051}、
     * {@code SL-2026-11-0153→PI-2026-11-0162} —— 暂收单已作废、入库单**已审核(库存已记账)**、
     * 链路仍 ACTIVE;而作废暂收单又把 {@code 采购订单→暂收单} 的已送量整段退回,
     * 于是"同一批货既已入库、订单又显示未送",存在重复送料/重复入库风险。</p>
     *
     * <p>边界:① 只走 ACTIVE 链路 —— 下游作废时会把自己的入边置 RELEASED,所以已作废的分支不会被误报;
     * ② 已作废的下游**不计入提示**,但**仍继续往下走**(它的下游还活着的情况更要报出来);
     * ③ 深度上限 {@link #DOWNSTREAM_GUARD_MAX_DEPTH}、节点上限 {@link #DOWNSTREAM_GUARD_MAX_NODES},
     * 链路数据异常时宁可放行也不死循环;④ 取链路/查状态出错只记 warn 并放行(与其它护栏同口径)。</p>
     */
    private void ensureNoLiveDownstream(PanelRegistry.PanelDef def, String no) {
        List<String> live = liveDownstream(def.code(), no);
        if (live.isEmpty()) return;
        throw new IllegalStateException("该单据还有 " + live.size() + " 张下游单据没作废，不能作废："
                + String.join("、", live)
                + "。请从最下游开始逐级作废（先作废最后一张）后再操作。");
    }

    /** 递归(逐层 BFS)收集"没作废"的下游单据;返回形如「来料检验单 IJ-2026-12-0002（草稿）」,按层序排列 */
    private List<String> liveDownstream(String panelCode, String no) {
        List<String> hits = new ArrayList<>();
        if (panelCode == null || panelCode.isBlank() || no == null || no.isBlank()) return hits;
        java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
        java.util.ArrayDeque<String[]> queue = new java.util.ArrayDeque<>();
        seen.add(panelCode + "|" + no);
        queue.add(new String[]{panelCode, no, "0"});
        int visited = 0;
        while (!queue.isEmpty() && visited < DOWNSTREAM_GUARD_MAX_NODES) {
            String[] cur = queue.poll();
            int depth = Integer.parseInt(cur[2]);
            if (depth >= DOWNSTREAM_GUARD_MAX_DEPTH) continue;
            List<Map<String, Object>> links;
            try {
                links = jdbc.queryForList(
                        "SELECT DISTINCT target_panel_code AS pc, target_form_no AS tno FROM form_flow_link"
                                + " WHERE source_panel_code = ? AND source_form_no = ? AND link_status = 'ACTIVE'",
                        cur[0], cur[1]);
            } catch (Exception e) {
                log.warn("[作废下游校验] 取链路失败,跳过:{} {} {}", cur[0], cur[1], e.toString());
                break;
            }
            for (Map<String, Object> l : links) {
                String pc = l.get("pc") == null ? "" : String.valueOf(l.get("pc")).trim();
                String tno = l.get("tno") == null ? "" : String.valueOf(l.get("tno")).trim();
                if (pc.isEmpty() || tno.isEmpty()) continue;
                if (!seen.add(pc + "|" + tno)) continue;
                visited++;
                // 业务表里已经查不到行(被物理删/历史脏链)⇒ 既不算"没作废的下游",也没必要再往下走
                if (!docRowExists(pc, tno)) continue;
                String status = String.valueOf(docStatusOf(pc, tno).get("status"));
                if (!"已作废".equals(status)) hits.add(panelNameOf(pc) + " " + tno + "（" + status + "）");
                queue.add(new String[]{pc, tno, String.valueOf(depth + 1)});
            }
        }
        return hits;
    }

    /** 该面板这张单在业务表里还有没有行(查不到结构/出错时按"有"处理,宁可多拦不漏拦) */
    private boolean docRowExists(String panelCode, String no) {
        try {
            PanelRegistry.PanelDef d = registry.panel(panelCode);
            String table = d.hasHeadTable() ? d.headTable() : d.lineTable();
            String col = d.groupCol() != null ? d.groupCol() : d.codeCol();
            if (table == null || col == null) return true;
            Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM [" + table + "] WHERE [" + col + "] = ?",
                    Integer.class, no);
            return n == null || n > 0;
        } catch (Exception e) {
            return true;
        }
    }

    /** 面板中文名(取不到时退回面板码,只为把提示写准) */
    private String panelNameOf(String panelCode) {
        try { return registry.panel(panelCode).name(); } catch (Exception e) { return panelCode; }
    }

    /** 立项申请的文档编号(单据编号 → 文档编号;无/为空返回 null 不启用守卫) */
    private String approvalDocNoOf(String no) {
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 RTRIM([文档编号]) FROM rd_approval WHERE [单据编号] = ?", String.class, no);
            return rows.isEmpty() || rows.get(0) == null || rows.get(0).isBlank() ? null : rows.get(0);
        } catch (Exception e) {
            return null;
        }
    }

    /** 立项作废参照守卫:该文档编号仍被非作废的实施计划/数据记录表单据引用时拒绝作废。
     *  引用口径与 progressDataSheets 一致:业务行存活(asp_cancel)且单据未作废(yj_doc_status.canceled)。 */
    private void ensureApprovalNotReferenced(String docNo) {
        List<String> refs = new ArrayList<>();
        Integer plans = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rd_plan t WHERE t.[文档编号] = ? AND ISNULL(t.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_PLAN'"
                        + " AND s.doc_no = t.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')", Integer.class, docNo);
        if (plans != null && plans > 0) refs.add("项目实施计划 " + plans + " 张");
        for (String pc : DATARECORD_PANELS) {
            PanelRegistry.PanelDef d;
            try { d = registry.panel(pc); } catch (Exception e) { continue; }
            String table = d.hasHeadTable() ? d.headTable() : d.lineTable();
            Integer cnt = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM " + table + " t WHERE t.[文档编号] = ? AND ISNULL(t.asp_cancel,'N') <> 'Y'"
                            + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = '" + pc + "'"
                            + " AND s.doc_no = t.[" + d.groupCol() + "] AND ISNULL(s.canceled,'N') = 'Y')",
                    Integer.class, docNo);
            if (cnt != null && cnt > 0) refs.add(d.name() + " " + cnt + " 张");
        }
        if (!refs.isEmpty()) throw new IllegalStateException("该立项申请仍被引用，不可作废：" + String.join("，", refs)
                + "；请先作废或删除引用单据");
    }

    /**
     * 工艺路线:**正在被未完工工单使用**的路线不许改工序(2026-12-04 用户口径「已经在使用的工序不能修改」)。
     *
     * <p>判据(与 {@link RouteUsage} 同源):
     * <pre>
     *   在用的路线 + 本次提交的工序指纹(工序名称|换算率|加工顺序)与库里**不同** ⇒ 拒绝
     * </pre>
     * 只改了标题/备注/生效日期 ⇒ 指纹不变 ⇒ 放行(这类改动不破坏存量台账)。
     *
     * <p>为什么必须拦在**保存**这一层:路线不是"审核后才生效的配置副本",{@code ProcessFlow}、
     * 排产、报工闸门读的都是 {@code bs_route} 的**当前行** —— 工序一改,存量工单按旧路线生成的
     * {@code wo_process_line} 立刻对不上(2026-12-02 给全部路线加首道「投料」,463 张在制单的
     * 「成型」可加工量当场归零、手机端一道都报不了,见 tools/archive/_mob-report-route-ops-20261204/)。
     */
    private void ensureRouteProcessesMutable(String no, Map<String, Object> body, List<Map<String, Object>> items,
                                             PanelRegistry.PanelDef def) {
        String route = blankSafe(no);
        // 新建路线(还没有编号)⇒ 一定没在用;编号可能在 body 里(单表式面板的表头列也叫 工艺路线编码)
        if (route.isEmpty()) route = blankSafe(body == null ? null : body.get("工艺路线编码"));
        if (route.isEmpty()) route = blankSafe(body == null ? null : body.get("编号"));
        if (route.isEmpty()) return;
        // ⚠ 明细行的键是**标签**不是物理列名(面板引擎按 yj_field.label 提交):
        //   换算率 = 标签「计划数量换算率」、加工顺序 = 标签「工序序列」。
        //   只读列名会把每一行的换算率/加工顺序读成空 ⇒ "什么都没改"也被判成"改了"(2026-12-04 实测踩到)。
        PanelRegistry.FieldDef rateDef = def.byLabel("计划数量换算率");
        PanelRegistry.FieldDef seqDef = def.byLabel("工序序列");
        List<Map<String, Object>> incoming = new ArrayList<>(items.size());
        for (Map<String, Object> it : items) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("工序名称", pick(it, "工序名称", "工序名称"));
            row.put("工序编码", pick(it, "工序编码", "工序编码"));
            row.put("换算率", pick(it, rateDef == null ? null : rateDef.label(), "换算率"));
            row.put("加工顺序", pick(it, seqDef == null ? null : seqDef.label(), "加工顺序"));
            incoming.add(row);
        }
        List<String> before = RouteUsage.signature(jdbc.queryForList(
                "SELECT ISNULL(工序名称,N'') AS 工序名称, ISNULL(换算率,1) AS 换算率, ISNULL(加工顺序,999) AS 加工顺序"
                        + " FROM dbo.bs_route WHERE 工艺路线编码=? AND ISNULL(asp_cancel,'N')<>'Y'", route));
        List<String> after = RouteUsage.signature(incoming, RouteUsage.nameResolver(jdbc));
        if (before.equals(after)) return;                       // 只改表头/备注:放行
        int n = RouteUsage.activeCount(jdbc, route);
        if (n <= 0) return;                                     // 没在用的路线可以随便改
        throw new IllegalStateException("工艺路线「" + route + "」正在被 " + n + " 张未完工工单使用("
                + RouteUsage.sampleText(jdbc, route, 3) + "),不能修改工序(增删/排序/换算率)。"
                + "工序一改,这些工单按旧路线生成的工序台账就对不上,报工/看板会整片错位;"
                + "要改请等这些工单完工,或新增一条工艺路线给新工单用。");
    }

    /** 明细行取值:先按**标签**(引擎口径),空再回退物理列名(老页面/直连接口) */
    private static Object pick(Map<String, Object> row, String label, String col) {
        Object v = label == null || row == null ? null : row.get(label);
        if (v == null || String.valueOf(v).isBlank()) v = row == null ? null : row.get(col);
        return v;
    }

    /**
     * 工艺路线:**在用**就不许弃审/作废(2026-12-04)。
     *
     * <p>弃审是"改工序"的唯一入口(已审核单据不许保存),作废等于把路线从在用工单底下抽走
     * (报工/台账会退回 {@code DEFAULT_OPS} 五道)⇒ 两者都用同一个判据挡。
     *
     * @param action 报错文案里的动作名(弃审(修改) / 作废/删除)
     */
    private void ensureRouteNotInUse(String no, String action) {
        String route = blankSafe(no);
        if (route.isEmpty()) return;
        int n = RouteUsage.activeCount(jdbc, route);
        if (n <= 0) return;
        throw new IllegalStateException("工艺路线「" + route + "」正在被 " + n + " 张未完工工单使用("
                + RouteUsage.sampleText(jdbc, route, 3) + "),不能" + action + "。"
                + "要改工序请等这些工单完工,或新增一条工艺路线给新工单用。");
    }

    @Transactional
    public void deleteForms(String panelCode, List<String> rowCodes) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        for (String code : rowCodes) {
            Map<String, Object> fd = new HashMap<>();
            fd.put("编号", code);
            var transition = DocEditService.beforeTransition(jdbc, def.code(), "删除", fd, currentUserName());
            delete(def, fd);
            if (transition != null) transition.finishTransition(jdbc, currentUserName());
        }
    }

    /** 文件类面板删除:草稿直接作废;已归档单据需删除申请(待管理员审批),管理员可直接作废 */
    private Map<String, Object> deleteDocFile(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (!def.isDoc()) return delete(def, formData);
        String no = requireNo(formData);
        ensureSpecAssignEditable(def, no, user); // 已分配规格书:删除/删除申请同样仅 责任人∪总负责人∪管理员
        if (DevTaskService.isDevFilePanel(def.code())) ensureDevFileEditable(def, no, null, user); // 四文件门禁同口径
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if ("删除申请中".equals(st)) throw new IllegalStateException("删除申请已提交，待管理员审核");
        if ("草稿".equals(st)) return delete(def, formData);
        if (isAdminUser(user)) return voidDoc(def, no, user);
        int n = jdbc.update("UPDATE yj_doc_status SET deleting='Y', delete_req_by=?, delete_req_at=GETDATE(), update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=?", user, def.code(), no);
        if (n == 0) throw new IllegalStateException("单据不存在或状态已变更");
        // 消息:申请删除 → 管理员
        notify(() -> messageService.sendToAdmins(def.code(), no, MessageService.DELETE_REQUESTED,
                Map.of("docNo", no, "actor", user), user));
        return result(no, "删除申请中");
    }

    /** 删除申请审批通过(仅管理员):单据作废 */
    private Map<String, Object> approveDelete(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (!canApprove(user, def.code())) throw new IllegalStateException("当前角色无该面板的删除审批权限");
        String no = requireNo(formData);
        // 发起人先取(作废后回查不便),意见随留痕与通知带上(2026-09-12:此前留痕/通知双双缺位)
        String reqBy = requestByOf(def.code(), no, "delete_req_by");
        String opinion = opinionOf(formData);
        int n = jdbc.update("UPDATE yj_doc_status SET canceled='Y', cancel_by=?, cancel_at=GETDATE(), deleting='N', update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND deleting='Y'", user, def.code(), no);
        if (n == 0) throw new IllegalStateException("无待审批的删除申请");
        recordApproval(def.code(), no, "DELETE_APPROVE", "APPROVED", opinion);
        // 作废同步释放选单占用(与草稿作废 voidDoc 同口径,2026-09-12:此前审批作废不释放,来源行永久占死)
        jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                + " WHERE target_panel_code = ? AND target_form_no = ? AND link_status = 'ACTIVE'", def.code(), no);
        batchService.releaseByTarget(def.code(), no); // 分批送料:同 voidDoc,不回收批次号/台账号(2026-09-21 口径)
        // 消息:审批结果 → 删除申请人
        if (!reqBy.isBlank()) notify(() -> messageService.send(List.of(reqBy), MessageService.DELETE_APPROVED, def.code(), no,
                Map.of("docNo", no, "actor", user, "opinion", opinion), user));
        return result(no, "已作废");
    }

    /** 删除申请驳回(仅管理员):恢复归档状态(返回回查的真实状态,不硬编码) */
    private Map<String, Object> rejectDelete(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (!canApprove(user, def.code())) throw new IllegalStateException("当前角色无该面板的删除审批权限");
        String no = requireNo(formData);
        String reqBy = requestByOf(def.code(), no, "delete_req_by");
        String opinion = opinionOf(formData);
        int n = jdbc.update("UPDATE yj_doc_status SET deleting='N', update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND deleting='Y'", def.code(), no);
        if (n == 0) throw new IllegalStateException("无待审批的删除申请");
        recordApproval(def.code(), no, "DELETE_REJECT", "REJECTED", opinion);
        if (!reqBy.isBlank()) notify(() -> messageService.send(List.of(reqBy), MessageService.DELETE_REJECTED, def.code(), no,
                Map.of("docNo", no, "actor", user, "opinion", opinion), user));
        return result(no, String.valueOf(docStatusOf(def.code(), no).get("status")));
    }

    // ---- 卡死单据出口(2026-09-11):删除/修改申请提交后无人审批时,发起人或审批人可撤回 ----

    /** 撤回删除申请:删除申请中 → 回到真实状态(发起人本人或审批人;清 deleting 并留痕) */
    private Map<String, Object> withdrawDeleteRequest(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"删除申请中".equals(st.get("status"))) throw new IllegalStateException("仅删除申请中状态可撤回删除申请");
        requireRequesterOrApprover(def.code(), no, "delete_req_by", user);
        int n = jdbc.update("UPDATE yj_doc_status SET deleting='N', update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND deleting='Y'", def.code(), no);
        if (n == 0) throw new IllegalStateException("无待撤回的删除申请");
        recordApproval(def.code(), no, "DELETE_WITHDRAW", "WITHDRAWN", "撤回人：" + user);
        return result(no, String.valueOf(docStatusOf(def.code(), no).get("status")));
    }

    /** 撤回修改申请:修改申请中 → 回到真实状态(发起人本人或审批人;清 modify_state 并留痕) */
    private Map<String, Object> withdrawModifyRequest(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"修改申请中".equals(st.get("status"))) throw new IllegalStateException("仅修改申请中状态可撤回修改申请");
        requireRequesterOrApprover(def.code(), no, "modify_req_by", user);
        int n = jdbc.update("UPDATE yj_doc_status SET modify_state=NULL, update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND modify_state='R'", def.code(), no);
        if (n == 0) throw new IllegalStateException("无待撤回的修改申请");
        recordApproval(def.code(), no, "MODIFY_WITHDRAW", "WITHDRAWN", "撤回人：" + user);
        return result(no, String.valueOf(docStatusOf(def.code(), no).get("status")));
    }

    /** 撤回权限:该申请的发起人本人(reqByCol),或该面板审批人(管理员恒可) */
    private void requireRequesterOrApprover(String panelCode, String no, String reqByCol, String user) {
        if (user.equals(requestByOf(panelCode, no, reqByCol))) return;
        if (!canApprove(user, panelCode))
            throw new org.springframework.security.access.AccessDeniedException("仅申请人本人或审批人可撤回该申请");
    }

    /** 申请发起人(delete_req_by / modify_req_by):撤回权限判定用;列名由本类常量传入,非外部输入 */
    private String requestByOf(String panelCode, String no, String col) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT " + col + " FROM yj_doc_status WHERE panel_code=? AND doc_no=?", panelCode, no);
        return rows.isEmpty() || rows.get(0).get(col) == null ? "" : String.valueOf(rows.get(0).get(col));
    }

    // ============ 文件类面板:归档后申请修改 + 修改记录(全量留痕,展示取最近3条) ============

    /** 新增库存(库存状况):向 kucun 插一行记录;存货编码/仓库编码按基础档案校验(绑定编码,改名不影响) */
    private Map<String, Object> addStock(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"STOCK_STATUS".equals(def.code())) throw new IllegalStateException("仅库存状况面板支持新增库存");
        String user = currentUserName();
        String wzdm = requiredText(formData, "存货编码");
        String ckdm = requiredText(formData, "仓库");
        String ylRaw = requiredText(formData, "现存量");
        double yl;
        try {
            yl = Double.parseDouble(ylRaw);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("现存量必须是数字");
        }
        String lot = optionalText(formData, "批号");
        String inDate = optionalText(formData, "入库日期");
        String warnRaw = optionalText(formData, "预警数量");
        Double warn = null;
        if (!warnRaw.isBlank()) {
            try {
                warn = Double.parseDouble(warnRaw);
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("预警数量必须是数字");
            }
        }
        Integer inv = jdbc.queryForObject(
                "SELECT COUNT(*) FROM bs_inv WHERE [存货编码] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, wzdm);
        if (inv == null || inv == 0) throw new IllegalArgumentException("存货档案中不存在：" + wzdm);
        Integer wh = jdbc.queryForObject(
                "SELECT COUNT(*) FROM bs_wh WHERE [仓库编码] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, ckdm);
        if (wh == null || wh == 0) throw new IllegalArgumentException("仓库档案中不存在：" + ckdm);
        jdbc.update("INSERT INTO kucun (wzdm, ckdm, lot_no, in_date, rkl, yl, price, [预警数量], asp_user1, asp_time1, asp_cancel)"
                        + " VALUES (?,?,?,?,?,?,0,?,?,GETDATE(),'N')",
                wzdm, ckdm, lot.isBlank() ? null : lot, inDate.isBlank() ? LocalDate.now().toString() : inDate,
                yl, yl, warn, user);
        return result(wzdm + "@" + ckdm, "已新增");
    }

    /**
     * 生成产品批号:成型后打印产品二维码的数据源(V1.2 #8)。
     * 批号=入库日期+3位流水(与材料批号同一号池);一次生成终身复用,重复调用返回已有批号。
     * 2026-10-28 生产加工单 MANU_ORDER 下架后只剩「生产工单(旧版)」WO_ORDER 走本条(现役工单批号由
     * 报工/入库链在 plang.lot_no 上按需取号,不经过本按钮)。
     */
    private Map<String, Object> genProductLot(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"WO_ORDER".equals(def.code())) throw new IllegalStateException("仅生产工单(旧版)支持生成产品批号");
        String no = requireNo(formData);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT [产品批号] FROM wo_order WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (rows.isEmpty()) throw new IllegalStateException("工单不存在:" + no);
        Object cur = rows.get(0).get("产品批号");
        String lot = cur == null || String.valueOf(cur).isBlank() ? null : String.valueOf(cur).trim();
        if (lot == null) {
            lot = lotSeqService.next();
            jdbc.update("UPDATE wo_order SET [产品批号] = ? WHERE [单据编号] = ?", lot, no);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", no);
        out.put("产品批号", lot);
        return out;
    }


    private static double numOr(Object o) {
        if (o == null || String.valueOf(o).isBlank()) return 0;
        try { return Double.parseDouble(String.valueOf(o)); } catch (NumberFormatException e) { return 0; }
    }

    /**
     * 报工单号 → 该单锚定的**排产行id**(scjl.gd_id = plang_pc.id);取不到返回 0(不猜)。
     * 入库单要按行写行键时,经「报工单号」反推比经检验单头更直接(检验单头自带工单行号列后
     * 也可以走它,但报工单号是这条链上的原始锚,2026-10-15)。
     */
    private long gdIdOfReport(String reportNo) {
        if (reportNo == null || reportNo.isBlank()) return 0;
        List<Long> r = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(gd_id,0) FROM dbo.scjl WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND ISNULL(gd_id,0) > 0 ORDER BY id", Long.class, reportNo);
        return r.isEmpty() || r.get(0) == null ? 0 : r.get(0);
    }

    /**
     * 报工行 → **工单行**(plang 行):入库单要按「工单号 + 工单行号」写行键(2026-10-15)。
     * <p>行级键口径(与 {@code WoReportService.reportRows} / {@code ScheduleBoardService.trace} 同源):
     * {@code scjl.gd_id = plang_pc.id} → {@code plang_pc.plang_id = plang.id}(**不是** gd_id 直接当 plang.id);
     * 老数据没有 gd_id 时退回按(工单号 + 批次号)找该行。取不到返回 null(不猜行)。
     */
    private Map<String, Object> resolveWoRow(String wo, long gdId, String batch) {
        if (wo == null || wo.isBlank()) return null;
        if (gdId > 0) {
            List<Map<String, Object>> r = jdbc.queryForList(
                    "SELECT TOP 1 p.id, p.pl_xc, ISNULL(p.[批次号],N'') AS 批次号 FROM dbo.plang_pc pc"
                            + " JOIN dbo.plang p ON p.id = pc.plang_id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " WHERE pc.id=?", gdId);
            if (!r.isEmpty()) return r.get(0);
        }
        if (batch != null && !batch.isBlank()) {
            List<Map<String, Object>> r = jdbc.queryForList(
                    "SELECT TOP 1 p.id, p.pl_xc, ISNULL(p.[批次号],N'') AS 批次号 FROM dbo.plang p"
                            + " WHERE p.pl_no=? AND ISNULL(p.[批次号],N'')=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " ORDER BY p.id", wo, batch);
            if (!r.isEmpty()) return r.get(0);
        }
        return null;
    }

    // ══════════════════════════════════════════════════════════════════════════════════
    // 工序检验单(9.29 生产管理批次 ④,2026-10-05;2026-10-16 收敛)
    //   会议口径:「成型、切断(切炭)、组装报工时各自自动生成一张检验单(三张独立,不合并——格式都不一样)」;
    //   组装成品检验单功能最全(合格/不合格各一行,合格数转库存、不合格数留系统待处理);
    //   成型/切炭先按通用模板做触发和流转(品质给格式后替换模板:只改 yj_field/版式,触发链不动)。
    //   🔴 2026-10-16 用户口径「删除当前成型检验单和切炭检验单,以及成品检验规范」⇒ 本类只保留
    //     **组装成品检验单 QC_ASM_INSP** 这一条自动生单链(两张工序检验单与成品检验规范的面板/表已整体下架,
    //     见 tools/migrate-drop-qc-mold-cut-finspec-20261016.sql);制程/首件的工序检验能力由
    //     QC_PROC_INSP 与 QC_FIRST_INSP 承接,判据与单头组装统一在 QcInspAutoService
    //     (2026-10-18:手机端直写报工也按「累计报工 ≥ 计划量」出单)。
    //   本类只保留「保存草稿 + 写占用链」这一段,判定不在这里 —— 与手机端吸收共用同一份实现。
    // ══════════════════════════════════════════════════════════════════════════════════

    /** 检验单面板 → 头表名(作废/幂等查重用;取值全是本类常量,无拼接注入面) */
    private static final java.util.Map<String, String> WO_INSP_HEAD = java.util.Map.of(
            "QC_ASM_INSP", "qc_asm_insp_head",
            // 2026-10-29 修正:成型侧恢复为现役的「首件检验 QC_FIRST_INSP + 制程检验 QC_PROC_INSP」
            //   (2026-10-21 曾改指 QC_MOLD_INSP,但那张单/表 2026-10-16 已下架、现库不存在 ——
            //    继续指着它会让弃审报工与报工审核双双「对象名无效」;与 QcInspAutoService/ScheduleBoardService 同批)
            "QC_FIRST_INSP", "qc_first_insp_head",
            "QC_PROC_INSP", "qc_proc_insp_head");

    /**
     * 报工单审核 → 自动生成检验单草稿(判据/单头组装都在 {@link QcInspAutoService})。
     *
     * <p>2026-10-18 口径变更(用户原话):「手机端报工是直接写入当前数据库表……检验单生成的形式
     * 修改为当前排产转产线相同的形式实现,**只要当前报工数量达到当前要求就可以进入到下一步**」
     * ⇒ 手机端/外部直写走 {@link ExternalReportAbsorbService} 调
     * {@link #generateInspFromReportRow(long, String)},与报工审核共用同一份判定。</p>
     *
     * <p>首件缺单按工单行补草稿，表观单沿用 {@link AsmInspEntry} 的进入末道工序判据。</p>
     */
    private void woInspGenerate(String panelCode, String repNo, String user) {
        if (!"WO_REPORT".equals(panelCode)) return;
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM dbo.scjl WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id",
                Long.class, repNo);
        for (Long scjlId : ids) {
            // 与旧实现同事务:出单失败会让本次审核回滚(旧 firstInspGenerate 也是这个语义)。
            // 手机端那条路在吸收事务**提交后**才出单,不受影响。
            saveDrafts(qcInspAuto.build(scjlId, repNo), user);
        }
    }

    /**
     * **手机端/外部直写报工**的吸收钩子:不要求报工单、不要求审核,数据达标就出检验单草稿。
     *
     * <p>由 {@link ExternalReportAbsorbService} 在每行吸收事务**提交之后**调用 ——
     * 不放进吸收事务内部:出单要读同一批 {@code scjl}/{@code plang} 行,放进外层事务会与本进程
     * 已持有的行锁互相等待(2026-10-18 的锁事故,见《扫码报工卡住-根因与处置》)。</p>
     *
     * @return 回执:{@code 已出单}=「面板 单号」清单、{@code 原因}(未出单时)、{@code 工序/已报工/计划量}
     */
    @Transactional
    public Map<String, Object> generateInspFromReportRow(long scjlId, String user) {
        QcInspAutoService.Result r = qcInspAuto.build(scjlId, "");
        List<String> nos = saveDrafts(r, user);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工序", r.op());
        out.put("已报工", r.done());
        out.put("计划量", r.plan());
        out.put("已出单", nos);
        if (nos.isEmpty() && !r.reason().isBlank()) out.put("原因", r.reason());
        return out;
    }

    /** 预建和报工补建共用。工单行草稿不挂报工占用链，弃审报工不能作废它。 */
    String saveWorkOrderInspDraft(QcInspAutoService.Draft draft) {
        var def = registry.panel(draft.panelCode());
        String no = str(save(def, draft.head(), false).get("编号"));
        // save 默认带入当前登录人。建单人、报工人都不能代签，仅清本次生成的草稿。
        String inspector = def.byLabel("检验员").col();
        jdbc.update("UPDATE dbo." + def.headTable() + " SET [" + inspector + "]=NULL WHERE "
                + def.groupCol() + "=?", no);
        log.info("[工单检验] 工单 {} #{} ⇒ 生成 {} {} 草稿",
                draft.head().get("工单号"), draft.head().get("工单行号"), draft.panelCode(), no);
        return draft.panelCode() + " " + no;
    }

    private List<String> saveDrafts(QcInspAutoService.Result r, String user) {
        List<String> nos = new ArrayList<>();
        for (QcInspAutoService.Draft d : r.drafts()) {
            if (!d.entryTriggered()) {
                nos.add(saveWorkOrderInspDraft(d));
                continue;
            }
            // 进入末道触发的表观单只记 ASM_ENTRY，保留原有追溯。
            Map<String, Object> saved = save(registry.panel(d.panelCode()), d.head(), false);
            String no = str(saved.get("编号"));
            String srcNo = str(d.head().get("工单号"));
            String srcLine = srcNo + "#" + str(d.head().get("工单行号"));
            jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                            + " target_panel_code, target_form_no, link_status, create_by, create_time)"
                            + " VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, GETDATE())",
                    "ASM_ENTRY", srcNo, srcLine, d.panelCode(), no, user);
            nos.add(d.panelCode() + " " + no);
            log.info("[工序检验] 进入组装/装箱 {} {} ⇒ 生成 {} {} 草稿", srcLine, r.op(), d.panelCode(), no);
        }
        return nos;
    }

    // 【已删除】finSpecGenerate(组装报工审核 → 生成「成品检验规范 QC_FIN_SPEC」空格式草稿)——
    //   2026-10-16 用户口径「删除…以及成品检验规范」,面板与 qc_fin_spec_head/_detail 已随
    //   tools/migrate-drop-qc-mold-cut-finspec-20261016.sql 整体下架(含 form_flow_link 占用链)。
    //   成品检验的纸面能力现由「组装成品检验单 QC_ASM_INSP」承接(报表 qc_asm_insp.jrxml)。

    // 【已删除】inspLine(检验单「数量判定」预铺行)—— 2026-10-15 用户口径「明细行不填入」后不再预铺明细,
    //   该辅助方法成了死代码(代码规范 D/E:不留无用方法)。合格/不合格改由明细列 合格数量/不合格数量 表达。

    /**
     * 报工单弃审联动:把该报工生成的检验单**草稿**作废(软删)+ 释放占用链;
     * 检验单已审核/审批中则拒绝弃审(先弃审检验单)。这就是检验单链路的「可撤回」。
     * <p>2026-10-16:清单随「成型/切炭/成品检验规范」下架收敛为 组装成品检验单 + 首件检验单两条。</p>
     */
    private void woInspUnauditCascade(String panelCode, String repNo, String user) {
        if (!"WO_REPORT".equals(panelCode)) return;
        List<Map<String, Object>> links = jdbc.queryForList(
                "SELECT target_panel_code, target_form_no FROM form_flow_link"
                        + " WHERE source_panel_code='WO_REPORT' AND source_form_no=?"
                        + "   AND target_panel_code IN ('QC_ASM_INSP','QC_FIRST_INSP','QC_PROC_INSP')"
                        + "   AND link_status='ACTIVE'", repNo);
        for (Map<String, Object> l : links) {
            String p = String.valueOf(l.get("target_panel_code"));
            String no = String.valueOf(l.get("target_form_no"));
            String tbl = WO_INSP_HEAD.get(p);
            if (tbl == null) continue;
            String st = String.valueOf(docStatusOf(p, no).get("status"));
            if (!"草稿".equals(st) && !"修改中".equals(st))
                throw new IllegalStateException("该报工已生成检验单 " + no + "(" + st + "),不能弃审报工;"
                        + "请先弃审/作废该检验单");
            jdbc.update("UPDATE " + tbl + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", user, no);
            jdbc.update("UPDATE " + tbl.replace("_head", "_detail")
                    + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", user, no);
            jdbc.update("UPDATE form_flow_link SET link_status='RELEASED', release_time=SYSDATETIME()"
                    + " WHERE target_panel_code=? AND target_form_no=? AND link_status='ACTIVE'", p, no);
        }
    }

    // ==================== 来料检验单审核 → 自动生成采购入库单(2026-09-15) ====================

    /**
     * 「上游审核自动生成下游草稿」的两类收件角色(2026-11-17 用户口径,第二轮修订)。
     *
     * <p>用户原话:「1. 生产销售**只用收到暂收退料**就行。2. 生成单据的时候就要有消息,
     * **这个草稿单是需要他们去补充的**,不是待审批的消息。」
     *
     * <ul>
     *   <li><b>fill</b>(草稿要去补充的人)= **仓库审核 `cksh`**:两张单一视同仁。文案说"请补充完善后再审核",
     *       不说"待审批"——草稿不是审批节点;</li>
     *   <li><b>fyi</b>(只需知情)= **生产销售 `scxs`**,且**只对暂收退料单**发;
     *       ⚠ 采购入库单**不发**给生产销售(用户第二轮明确「只用收到暂收退料」)。</li>
     * </ul>
     *
     * <p>角色编码取 {@code yj_role.role_code}。⚠ 刻意**不用**审批权解析
     * ({@code MessageService.approversOf}):生产销售在这两张单上没有 audit 权限
     * (perms 只有 view/query/export/print/warn)⇒ 按审批权找人它永远收不到;
     * 而且自动生成的是**草稿**,草稿不进门户「待办」(待办只认 {@code pending='Y'})。
     * 面板级要改收件人不必改代码:{@code yj_panel.config} 的
     * {@code fillNotify}/{@code fillNotifyRoles}/{@code fyiNotify}/{@code fyiNotifyRoles},
     * 见 {@link MessageService#draftNotifyTargets}。
     */
    private static final java.util.List<String> DRAFT_FILL_ROLES = java.util.List.of("cksh");

    /**
     * 按**下游面板**覆盖「草稿待补充」的收件角色(2026-11-28):
     * 不合格品处理单(来料)是**品质**的纸,不该发给仓库审核 ⇒ 改发 {@code pzsh}(品质审核);
     * 2026-11-30:出货检验自动生成的两张生产不合格处理单同样是品质的纸 ⇒ 也发 {@code pzsh};
     * 其余面板不在表里,沿用 {@link #DRAFT_FILL_ROLES}(仓库审核)。
     */
    private static final java.util.Map<String, java.util.List<String>> DRAFT_FILL_ROLES_BY_PANEL =
            java.util.Map.of("QC_TC_IN", java.util.List.of("pzsh"),
                    "QC_BHC", java.util.List.of("pzsh"),
                    "QC_BHCP", java.util.List.of("pzsh"));

    /** 只**知情**的角色(按下游面板区分;采购入库单 = 空 ⇒ 生产销售收不到它) */
    private static final java.util.Map<String, java.util.List<String>> DRAFT_FYI_ROLES = java.util.Map.of(
            "PURCHASE_IN", java.util.List.of(),
            "QC_RETURN", java.util.List.of("scxs"));

    /**
     * 上游单据审核**自动生成了下游草稿** → 两条消息(2026-11-17 第二轮口径)。
     *
     * <p>时机 = **生单那一刻**(来料检验单审核时),不是审批节点:草稿是"要人补"的纸,不是"要人批"的单。
     * <ul>
     *   <li>{@link MessageService#AUTO_DRAFT_TO_FILL} → 仓库审核:请补充完善后再审核;</li>
     *   <li>{@link MessageService#AUTO_DRAFT_FYI} → 生产销售:只在暂收退料单上发一条纯知会。</li>
     * </ul>
     * 消息挂在**下游草稿单**上({@code panelCode}=目标面板、{@code docNo}=新单号),
     * 前端「消息」里点「去处理」直接跳到那张草稿。操作者本人不收自己的动作消息;
     * 发送失败不影响生单({@link #notify} 内部吞异常)。
     *
     * @param targetPanel 下游面板编码(PURCHASE_IN / QC_RETURN)
     * @param targetNo    自动生成的下游单号
     * @param inspNo      来源来料检验单号(消息正文带出来源,收件人不用自己回查)
     * @param actor       触发人(审核来料检验单的人)
     */
    private void notifyAutoDraft(String targetPanel, String targetNo, String inspNo, String actor) {
        java.util.Map<String, Object> params = java.util.Map.of(
                "docNo", targetNo, "actor", actor, "sourceNo", inspNo);
        notify(() -> {
            java.util.List<String> fillRoles = DRAFT_FILL_ROLES_BY_PANEL.getOrDefault(targetPanel, DRAFT_FILL_ROLES);
            java.util.List<String> fill = messageService
                    .draftNotifyTargets(targetPanel, "fill", fillRoles)
                    .stream().filter((u) -> !u.equals(actor)).toList();
            return messageService.send(fill, MessageService.AUTO_DRAFT_TO_FILL, targetPanel, targetNo, params, actor);
        });
        java.util.List<String> fyiRoles = DRAFT_FYI_ROLES.getOrDefault(targetPanel, java.util.List.of());
        if (fyiRoles.isEmpty()) return;   // 采购入库单:生产销售不收(用户口径「只用收到暂收退料」)
        notify(() -> {
            java.util.List<String> fyi = messageService
                    .draftNotifyTargets(targetPanel, "fyi", fyiRoles)
                    .stream().filter((u) -> !u.equals(actor)).toList();
            return messageService.send(fyi, MessageService.AUTO_DRAFT_FYI, targetPanel, targetNo, params, actor);
        });
    }

    // ══════════════════════════════════════════════════════════════════════════
    // 来料检验单·明细「不合格率」(2026-12-09 用户口径)
    //   「来料检验单加一个不合格率,带到采购入库单那边过去,不合格率不是为了退货,可能只有几个料
    //     不合格没有问题。客户这边不用直接就退,基本上是全部入库的」
    //   ⇒ 口径 = 不合格数量 ÷ 送检数量 × 100,百分比文本(如 20%),**只记录、不参与退货判定**;
    //     检验行算一遍、随链带到采购入库明细行(仓库看得到这批货的不良比例)。
    //   格式与「不合格品处理单·不合格品比例」逐字一致(一位小数、去尾零),前端同一份
    //   frontend/src/core/views/sheetAutoRatio.js#ratioPercentText。
    // ══════════════════════════════════════════════════════════════════════════

    /** 不合格率文本:算不出(送检 ≤ 0)返回空串 —— 调用方据此留空,不写 '0%' 混淆"没检验"与"全合格"。 */
    static String inspNgRateText(double bad, double sent) {
        if (!(sent > 1e-9)) return "";
        return trimZero(Math.round(bad / sent * 1000.0) / 10.0) + "%";
    }

    /**
     * 该检验行要进采购入库的数量(2026-12-09):
     * 「是否全部入库=是」⇒ **送检数量**(合格+不合格全收);否/空 ⇒ 合格数量(既有口径)。
     * 与 {@link #inspAutoReturn} 的分流判据同一列,两处必须一致。
     */
    private static double inboundQtyOf(Map<String, Object> r) {
        if (r == null) return 0d;
        if ("是".equals(nz(r.get("是否全部入库")))) return numOr(r.get("送检数量"));
        return numOr(r.get("合格数量"));
    }

    /** 该行是否「整批入库」(是) —— 为空按否(保持既有"合格入库 / 不良退料"口径) */
    private static boolean receiveAllOf(Map<String, Object> r) {
        return r != null && "是".equals(nz(r.get("是否全部入库")));
    }

    /**
     * 按库里的行重算来料检验明细「不合格率」(保存后与审核前各调一次)。
     * 列不存在(迁移没跑)只告警,不影响保存/审核。
     */
    private void refreshInspNgRate(String no) {
        if (no == null || no.isBlank()) return;
        if (!hasColumn("qc_insp_detail", "不合格率")) return;
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT id, 不合格数量, 送检数量 FROM qc_insp_detail"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", no);
            for (Map<String, Object> r : rows) {
                String rate = inspNgRateText(numOr(r.get("不合格数量")), numOr(r.get("送检数量")));
                jdbc.update("UPDATE qc_insp_detail SET 不合格率 = ? WHERE id = ?",
                        rate.isEmpty() ? null : rate, r.get("id"));
            }
        } catch (RuntimeException e) {
            log.warn("[QC_INSP] 重算不合格率失败 no={} : {}", no, e.getMessage());
        }
    }

    /**
     * 来料检验单(QC_INSP)审核后,把 合格数量>0 的明细行自动生成采购入库单(PURCHASE_IN)草稿:
     * 实收数量=合格数量;存货编码/存货名称/规格型号 ← 物料编码/物料名称/型号;行仓库 ← 仓库代码;
     * 计量单位/单价随行带入(2026-09-17 补单价——此前清单漏列致入库单单价断流);
     * 头带入 供应商/供应商编码(供应商代码),外部单据号与来源单号=检验单号;单据日期=创建当日不继承。
     * 2026-09-20:随链带入 头 采购订单号 + 行 采购订单行号(检验单上由送料暂收单带下来的同一对字段),
     * 使采购入库单具备金蝶源单关联(转ERP 时 src_bill_no/src_seq)——此前该对字段只走选单路径会丢。
     * 行级占用写 form_flow_link(source_quantity=数量,linked_quantity=合格数量,余量=不良部分,
     * 供后续暂收退回链使用)并回填检验行 入库单号。幂等:已有 ACTIVE 占用(重审)跳过;
     * 无合格数量的行不生成(全不良/未检完的检验单审核不产生空入库单)。
     * 生成的入库单留草稿由仓库确认审核(不自动记账,对齐 编制/审核分离)。
     */
    private void inspAutoPurchaseIn(String panelCode, String no, String user) {
        if (!"QC_INSP".equals(panelCode)) return;
        // 派生列先把「不合格率」按库里数量重算一遍(用户口径「加一个不合格率,带到采购入库单那边过去」):
        // 老单/未保存过的新列都能在下游落值,不依赖前端传值。
        refreshInspNgRate(no);
        Integer linked = jdbc.queryForObject(
                "SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no=?"
                        + " AND target_panel_code='PURCHASE_IN' AND link_status='ACTIVE'", Integer.class, no);
        if (linked != null && linked > 0) return; // 已自动生单(重审幂等;下游作废释放后可再生成)
        // ★ 覆盖草稿(2026-12-04 用户口径「再生单可以覆盖原来草稿的数据」):本检验单**曾经生成过**
        //   一张还停在草稿的采购入库单时,这一次不再新建 —— 复用它的单号、把表头与明细整单重写。
        //   配套:检验单弃审时对草稿入库单只**释放链路**、不作废(见 inspUnauditCascade),
        //   这样"弃审-改数-再审核"走完,下游永远是同一张单号、数据是最新的。
        String reusePiNo = reusableDraftNo("QC_INSP", no, "PURCHASE_IN");
        // 2026-12-04:弃审后若现场把那张留下的旧草稿**审核**掉了,这里再生成就是同一来源第二张
        // (库存/金蝶重复)⇒ 直接拒绝并说清怎么办。判据只看"有没有已审核的下游入库单"。
        if (reusePiNo == null && hasAuditedDownstream("QC_INSP", no, "PURCHASE_IN")) {
            throw new IllegalStateException("本检验单已有一张**已审核**的采购入库单,不能再重复生成。"
                    + "请先弃审那张入库单(或直接改它),再回来审核检验单");
        }
        // 2026-12-09:多取「是否全部入库 / 不合格数量 / 不合格率」——
        //   · 是 ⇒ 该行按**送检数量**全量进采购入库(不生成暂收退回单);
        //   · 不合格率随链带到入库行(用户口径「带到采购入库单那边过去」)。
        //   列不存在(迁移没跑)时按"没有该列"降级,不让审核直接报「列名无效」。
        String allInSel = hasColumn("qc_insp_detail", "是否全部入库")
                ? ", 是否全部入库" : ", CAST(NULL AS nvarchar(10)) AS 是否全部入库";
        String rateSel = hasColumn("qc_insp_detail", "不合格率")
                ? ", 不合格率" : ", CAST(NULL AS nvarchar(50)) AS 不合格率";
        List<Map<String, Object>> rows = jdbc.queryForList(
                // 2026-10-15:原先 SELECT 里没有「单位」,而下面 line.put("单位", ...) 恒拿 NULL 被守卫挡掉
                //   (注释写着"退回行另有单位列,原先只写计量单位 → 单位全空"却没把列取回来)⇒ 补进 SELECT。
                //   「数量」是 2026-09-20 已改名为「送检数量」的旧列(无 yj_field、恒 NULL),不再取。
                "SELECT id, 物料编码, 物料名称, ISNULL(NULLIF(规格型号, N''), 型号) AS 规格型号, 合格数量, 仓库代码, 计量单位, 单位, 单价, 采购订单行号,"
                        // 行级采购单号(2026-11-13 合单生单):合单后一张检验单跨多张采购订单,
                        // 入库行必须逐行带自己的订单号(转ERP 行级 src_bill_no),所以这里要取回来。
                        // ⚠ 仓位:标签叫「仓位」、物理列叫 **仓位编码**(AGENTS §5① label ≠ 列名);
                        //   下面 r.get("仓位") 取的是别名 —— 2026-11-28 之前漏取,「先吃上游仓位」那段恒走预设。
                        + " 采购单号," + " 仓位编码 AS 仓位,"
                        + " 批次号,"
                        + " 送检数量, 赠品数量, 部门名称, 生产日期, 备注, 现存量, 不合格数量"
                        + allInSel + rateSel
                        + " FROM qc_insp_detail"
                        // 2026-10-04:特采判定已移到「暂收退料单」按钮 —— 检验行不再分流,
                        // 合格数量>0 一律进采购入库单(特采与否由退料单→特采单那条链表达)
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        // 入库口径(2026-12-09):「是否全部入库=是」⇒ 送检数量全量入库;否则按合格数量(既有口径)。
        //   两种都只收**实收 > 0**的行 —— 0 数量行会在入库单上留一条空行,没有意义。
        List<Map<String, Object>> pass = rows.stream()
                .filter(r -> inboundQtyOf(r) > 1e-9).toList();
        if (pass.isEmpty()) return;
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 供应商代码, 供应商, 采购订单号, 批次号, 批次键"
                        + " FROM qc_insp"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (heads.isEmpty()) throw new IllegalStateException("检验单头不存在:" + no);
        Map<String, Object> h = heads.get(0);
        List<Map<String, Object>> items = new ArrayList<>();
        // 每行产出几条入库明细(正常行 + 可能的赠品行)—— 下面写链路 target_line_key 时按它跳号,
        // 否则"第 1 行带赠品"会把后续行全错位到别人的目标行上。
        List<Integer> madePerPass = new ArrayList<>();
        for (Map<String, Object> r : pass) {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("存货编码", r.get("物料编码"));
            line.put("存货名称", r.get("物料名称"));
            line.put("规格型号", r.get("规格型号"));
            // ★ 赠品口径(2026-12-04):检验行是**合并行**(送检数量 = 正常 + 赠品、赠品数量单列、合格数量 = 实收基数),
            //   入库要**再拆回两行** —— 正常行(带价)+ 赠品行(0 价 0 金额、采购订单行号 0)。
            //   短装时**赠品先被扣**(用户拍板:正常 1000 + 赠 100、合格 800 ⇒ 正常 800 + 赠品 0),
            //   算术全在 GiftSplit.pickQty;赠品数量为 0 的老数据走原路径(实收 = 合格数量)。
            double sentQty = numOr(r.get("送检数量"));
            double giftQty = numOr(r.get("赠品数量"));
            // 2026-12-09:「是否全部入库=是」⇒ 实收基数是**送检数量**(合格+不合格全收),
            //   否则仍是合格数量(既有口径)。合格数量留空(跳检审核)时是 0,只有全收行能走通。
            double passedQty = inboundQtyOf(r);
            double[] split = giftQty > GiftSplit.EPS
                    ? GiftSplit.pickQty(sentQty, giftQty, passedQty)
                    : new double[]{passedQty, 0d};
            line.put("实收数量", split[0]);
            // 不合格率随链带入(用户口径「带到采购入库单那边过去」):只记录,不参与任何退货判定。
            String ngRate = nz(r.get("不合格率"));
            if (ngRate.isEmpty()) ngRate = inspNgRateText(numOr(r.get("不合格数量")), sentQty);
            if (!ngRate.isEmpty()) line.put("不合格率", ngRate);
            line.put("计量单位", r.get("计量单位"));
            if (r.get("单位") != null) line.put("单位", r.get("单位")); // 退回行另有「单位」列(2026-09-21 补齐,原先只写计量单位 → 单位全空)
            line.put("单价", r.get("单价"));
            // 是否来料检验:本单由**来料检验单**审核自动生成 → 该批物料走过检验 = 是
            // (免检直达的入库单由采购订单生单,写「否」,见 PushGenerateHandler.applySourceFlags)
            line.put("是否来料检验", "是");
            // 特采(2026-10-04 口径):**不再**从检验行带 —— 特采与否由「暂收退料单→特采单」那条链表达,
            // 本路径生成的入库单恒为普通入库。特采单审批通过生成的入库单由 tcInApprovedGenerate 写「是」。
            line.put("特采", "否");
            // 采购入库单补齐(2026-09-21 用户口径「保证采购入库单完整」):送检数量/部门名称/生产日期/行备注随链带入
            line.put("送检数量", r.get("送检数量"));
            if (r.get("部门名称") != null) line.put("部门名称", r.get("部门名称"));
            if (r.get("生产日期") != null) line.put("生产日期", r.get("生产日期"));
            if (r.get("备注") != null) line.put("备注", r.get("备注"));
            // 采购订单行号 → 采购入库行(列 源单行号,标签 采购订单行号):转ERP 时推 src_seq
            if (r.get("采购订单行号") != null) line.put("采购订单行号", r.get("采购订单行号"));
            // 行级「采购单号」(2026-11-13 合单生单):合单后一张暂收/检验单跨多张采购订单,
            // 每行必须自己带订单号 —— 转ERP 的行级 src_bill_no 就用它(见 KingdeePushService)。
            // ⚠ 落到入库行时用的列是**已有的 源单编号**(与金蝶 src_bill_no 同名同义,见
            //   docs/development/金蝶采购入库单-多订单混装核查.md §四.1),不再另开 采购单号 列。
            if (r.get("采购单号") != null) line.put("源单编号", r.get("采购单号"));
            // 现存量(2026-11-12 用户口径):采购链透传字段,检验行 → 采购入库行,隐藏但全流程都在
            if (r.get("现存量") != null) line.put("现存量", r.get("现存量"));
            // 批次号逐行随链带入采购入库行(2026-12-15:号在明细行,按该行自己的号继承;
            // 检验单头只在全单唯一时才有号,不能再拿头部那个号盖全行 —— 那会把多物料单串成同一个号)
            String rowBatch = nz(r.get("批次号"));
            if (rowBatch.isEmpty()) rowBatch = nz(h.get("批次号"));   // 老单(行上没号)退回单头号
            if (!rowBatch.isEmpty()) line.put("批次号", rowBatch);
            // 行仓库(2026-09-23 正名):检验行「仓库代码」的值(名称形)落入库行「仓库」——
            // 单据选仓库字段已全局统一叫「仓库」(migrate-wh-field-rename),参照/必填/推送兜底同列
            Object wh = r.get("仓库代码");
            if (wh != null && !String.valueOf(wh).isBlank()) line.put("仓库", wh);
            // 仓位:先吃**上游带下来的**(2026-11-13 用户口径「从采购订单生单时就开始预填仓库仓位」——
            // 采购订单生单 → 暂收 → 检验 逐站继承,检验行已有 仓位 列),没有才按
            // 「物料默认 ⇢ 仓位默认兜底」预设(2026-10-09 口径)。不能反过来:预设会盖掉用户选的值。
            Object binCarried = r.get("仓位");
            if (binCarried != null && !String.valueOf(binCarried).isBlank()) {
                line.put("仓位", binCarried);
            } else {
                Object binA = presetBinFor(str(r.get("物料编码")), str(wh));
                if (binA != null) line.put("仓位", binA);
            }
            items.add(line);
            int made = 1;
            // ★ 赠品行(2026-12-04):同一物料再落一行 —— 0 价 0 金额、采购订单行号 0、是否赠品=是。
            //   数量 = max(0, 合格 − 正常) 且不超过申报赠品(GiftSplit.pickQty);短装时赠品先被扣,
            //   所以「正常 1000 + 赠 100、合格 800」在这里落成 正常 800 + **没有赠品行**。
            if (split[1] > GiftSplit.EPS) {
                Map<String, Object> gl = new LinkedHashMap<>(line);
                gl.put("实收数量", split[1]);
                gl.put("单价", 0d);
                gl.put("金额", 0d);
                gl.put("含税单价", 0d);
                gl.put("含税金额", 0d);
                gl.put("赠品数量", split[1]);
                gl.put("是否赠品", "是");
                gl.put("采购订单行号", "0");
                items.add(gl);
                made++;
            }
            madePerPass.add(made);
        }
        // 现存量(2026-12-15 方案 A):自动生单时按 kucun.yl(金蝶现存量每 5 分钟同步)汇总回填,
        // 覆盖检验行上从采购订单沿链带下来的制单快照;物料 + 仓库合计、不分批号(与界面刷新同口径)。
        stockOnHand.fillGeneratedOnHand("PURCHASE_IN", items);
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("单据日期", LocalDate.now().toString()); // 创建当日,不继承检验单日期(2026-09-17 口径)
        head.put("供应商", h.get("供应商"));
        head.put("供应商编码", h.get("供应商代码"));
        // 采购订单号随链带入(送料暂收 → 来料检验 → 采购入库),空则不带(选单免检路径由映射带入)
        if (h.get("采购订单号") != null && !String.valueOf(h.get("采购订单号")).isBlank()) {
            head.put("采购订单号", h.get("采购订单号"));
        }
        // 单头批次号(2026-12-15 用户口径「明细行带批次号,单头不带」):**全单只有一个号**才写,
        // 多物料单留空;老单(检验行全部没号)仍退回检验单头那个号,保持历史行为。
        String headBatch = uniformBatchOf(items);
        if (headBatch.isEmpty()) headBatch = nz(h.get("批次号"));
        if (!headBatch.isEmpty()) head.put("批次号", headBatch);
        // 批次键随链带入:链路身份(按批次反查/链路终点解析用),与批次号各司其职。
        if (h.get("批次键") != null) head.put("批次键", h.get("批次键"));
        head.put("外部单据号", no);
        // 来源 / 来源单号(2026-11-11 用户口径:采购入库单表头最末尾要看得见「这批货从哪来」+ 来源单据编号)。
        // 标签按**列名反查**:采购入库单这两列的显示名是「来源」「来源单号」
        // (tools/migrate-purchase-in-source-20261111.sql),其余面板仍叫「来源单据」。
        PanelRegistry.PanelDef piDef = registry.panel("PURCHASE_IN");
        head.put(colLabel(piDef, "来源单据", "来源单据"), "来料检验单");
        head.put(colLabel(piDef, "来源单号", "来源单号"), no);
        if (reusePiNo != null) {
            // 覆盖:先放掉旧占用(否则新旧两套占用会一起算进"已生单量"),再用原单号重写。
            releaseLinksInto("PURCHASE_IN", reusePiNo);
            head.put("编号", reusePiNo);
            log.info("[检验→入库] 覆盖草稿采购入库单 {} (来源检验单 {})", reusePiNo, no);
        }
        head.put("detail", Map.of("items", items));
        Map<String, Object> saved = save(piDef, head, false);
        String piNo = String.valueOf(saved.get("编号"));
        // 行级占用 + 入库单号回填(目标行按保存顺序取 id;每行可能产出 1~2 条目标行 ⇒ 按 madePerPass 跳号)
        List<Integer> tgtIds = jdbc.queryForList(
                "SELECT id FROM bl_purchase_in WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                Integer.class, piNo);
        int tgtIdx = 0;
        for (int i = 0; i < pass.size(); i++) {
            Map<String, Object> r = pass.get(i);
            // 2026-12-09:占用数量 = 该行**实际进入库单**的数量(全收行 = 送检数量,否则合格数量),
            //   与上面实收口径同源;写合格数量会让"全收行"的占用看起来缺了不合格那部分。
            double linkedQty = inboundQtyOf(r);
            Integer tgtId = tgtIdx < tgtIds.size() ? tgtIds.get(tgtIdx) : null;
            tgtIdx += i < madePerPass.size() ? madePerPass.get(i) : 1;
            if (tgtId != null) {
                jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                                + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                                + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                                + " VALUES ('QC_INSP', ?, ?, 'PURCHASE_IN', ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)",
                        no, no + "#" + r.get("id"), piNo, piNo + "#" + tgtId, r.get("物料编码"),
                        r.get("送检数量"), linkedQty,
                        // 2026-12-15:占用链上的批号逐行落(该行自己的号;老单退回单头号)
                        nz(r.get("批次号")).isEmpty() ? headBatch : nz(r.get("批次号")), h.get("批次键"), user);
            }
            jdbc.update("UPDATE qc_insp_detail SET 入库单号 = ?, asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                    piNo, user, r.get("id"));
        }
        // 消息(2026-11-17 第二轮口径「生成单据的时候就要有消息,草稿是要他们去补充的,不是待审批」):
        // 自动生成的**草稿**入库单 → 仓库审核一条「请补充完善后再审核」;
        // ⚠ 生产销售**不发**(用户口径「只用收到暂收退料」)。
        // 草稿不进门户「待办」(只认 pending='Y'),所以这条消息是目前唯一的提醒入口。
        notifyAutoDraft("PURCHASE_IN", piNo, no, user);
    }

    /**
     * 来料检验单(QC_INSP)审核后,把 不合格数量>0 的明细行自动生成暂收退回单(QC_RETURN)草稿(2026-09-16):
     * 退货数量=不合格数量;物料编码/物料名称/规格型号/计量单位/单价/备注 ← 检验行;
     * 头带入 业务员/供应商代码/供应商/部门/部门名称 + **采购订单号**(2026-09-20 随链下传,便于退回单追溯到原订单);
     * 行带入 **采购订单行号**;单据日期=创建当日不继承(2026-09-17 口径)。
     * 行级占用写 form_flow_link(QC_INSP→QC_RETURN,source_quantity=送检数量,linked_quantity=不合格数量,
     * 与采购入库单的 合格 占用并行,余量=待检部分)。幂等:已有 ACTIVE 占用(重审)跳过;
     * 无不合格数量的行不生成(不产生空退回单)。检验明细无「退回单号」列,不做回填(入库侧回填见 inspAutoPurchaseIn)。
     * 生成的退回单留草稿由业务确认审核。
     *
     * 2026-09-20 修正三处「写了但落不了」的字段(标签与目标面板不一致/目标列缺失,保存时被静默忽略):
     *   ① 数量 → **退货数量**(QC_RETURN 行的数量字段叫退货数量,原先写「数量」→ 退货数量恒空);
     *   ② 型号 → **规格型号**(退回行字段叫规格型号);
     *   ③ 计量单位/单价:退回行原先**没有这两列**(本迁移已补),否则与 ② 同样丢弃。
     * 2026-09-30 再修正(① 的镜像事故):09-20 的「退货数量」是按旧版 qc-3docs 血统改的;rebuild 血统
     *   (本地两库及服务器全量恢复后)的退回行数量字段叫「数量」且无「退货数量」列 → 写入再次被静默丢弃,
     *   TH-2026-09-0002~0004 行数量全空。教训:生单写入的标签必须**按目标面板注册动态解析**,不能写死单侧血统
     *   的字面量——同因顺手补了 头「检验单号」(rebuild 血统缺字段行,溯源断链,配套 migrate-qcreturn-srcfix)。
     */
    /**
     * 目标明细行们的**单头批次号**(2026-12-15):只有「**整单只有一个物料、且号也只有一个**」才返回它,
     * 否则返回空串。
     *
     * <p>用途:单头「批次号」只在单物料单上写(用户口径「明细行带批次号,单头不带」)。
     * ⚠ 判据是**物料只有一个**,不是"号只有一个" —— 用户明确「不同物料可以是同一个批次号」,
     * 两张不同物料的号撞在一起时,单头照样不能带(带了就等于指着两种料说"这是同一批")。
     * 老单(检验行全部没号)由调用方再退回检验单头那个号,保持历史行为。
     */
    private static String uniformBatchOf(List<Map<String, Object>> items) {
        String found = "";
        java.util.Set<String> materials = new java.util.LinkedHashSet<>();
        for (Map<String, Object> it : items) {
            for (String k : new String[]{"物料编码", "存货编码", "产品编码", "材料编码"}) {
                String mc = nz(it.get(k));
                if (!mc.isEmpty()) { materials.add(mc); break; }
            }
            String b = nz(it.get("批次号"));
            if (b.isEmpty()) continue;
            if (found.isEmpty()) found = b;
            else if (!found.equals(b)) return "";
        }
        return materials.size() <= 1 ? found : "";
    }

    /** 目标面板明细字段标签解析:按候选顺序取第一个已注册的标签(多血统字段名兼容,如 退货数量/数量) */    private static String pickDetailLabel(PanelRegistry.PanelDef def, String... candidates) {
        java.util.Set<String> labels = new java.util.HashSet<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("detail")) labels.add(f.label());
        for (String c : candidates) if (labels.contains(c)) return c;
        return null;
    }

    /**
     * 行键 `{单号}#{行id}` → 行 id(取不到返回 null,调用方据此回落按「单号+物料」兜底查询)。
     * 形如 `PU-...-0001#12@7` 的材料码隔离行键也取 `#` 与 `@` 之间的数字(本方法只被检验/退料行键用到,
     * 那两类行不会出现 `@`)。
     */
    private static Integer idOfLineKey(String lineKey) {
        if (lineKey == null) return null;
        int i = lineKey.indexOf('#');
        if (i < 0) return null;
        String tail = lineKey.substring(i + 1);
        int at = tail.indexOf('@');
        if (at >= 0) tail = tail.substring(0, at);
        try { return Integer.valueOf(tail.trim()); } catch (NumberFormatException e) { return null; }
    }

    private void inspAutoReturn(String no, String user) {
        // ⚠ 列名口径(2026-10-15 修正):面板上数量列叫「送检数量」、不良列叫「不合格数量」——
        //   2026-09-20 改过名(PanelConfigService.java:1148),本方法当时漏改,仍在读旧列
        //   「数量」「不良数量」:这两列没有 yj_field、没有任何代码写它们(两账套实测非空值恒 0 行),
        //   numOr(NULL)=0 ⇒ 下面不良行过滤恒空 ⇒ 本方法每次都直接 return ⇒
        //   **检验单审核永远不生暂收退回单**,2026-10-04 定的「检验单→暂收退料单→特采单」第一环就断。
        //   与已修好的兄弟方法 tcInApprovedGenerate(:3400) 同款别名链,血统两侧都能落。
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 物料编码, 物料名称, ISNULL(NULLIF(规格型号, N''), 型号) AS 规格型号,"
                        + " ISNULL(NULLIF(送检数量,0), 数量) AS 送检数量,"
                        + " ISNULL(NULLIF(不合格数量,0), 不良数量) AS 不合格数量,"
                        + (hasColumn("qc_insp_detail", "是否全部入库")
                            ? " 是否全部入库," : " CAST(NULL AS nvarchar(10)) AS 是否全部入库,")
                        + " 备注, 单位, 计量单位, 单价, 采购订单行号, 采购单号, 现存量, 批次号"
                        + " FROM qc_insp_detail"
                        // 2026-12-02 客户口径:让步接收不再由系统判定 —— 客户把数量填进「合格数量」即可,
                        //   故这里只认「不合格数量」:有不合格就生成暂收退回单,没有再谈特采。
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        // 逐行筛:① 没有不合格数量 ② 已分流过(幂等) ③「是否全部入库=是」不下推退料
        //   (2026-12-09 用户口径:整批入库 ⇒ 不合格数量也进了采购入库,再退料就重复了)
        List<Map<String, Object>> defect = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            if (receiveAllOf(r)) continue;
            if (numOr(r.get("不合格数量")) <= 0.000001) continue;
            if (defectRouted(no, r.get("id"))) continue;
            defect.add(r);
        }
        if (defect.isEmpty()) return;
        // 2026-12-04 用户口径「退料单同样要能覆盖」:本检验单曾生成过、且还停在草稿的暂收退料单
        // ⇒ 复用它的单号、整单重写(与采购入库单同一个口径);已审核的那张则拒绝重复生成。
        String reuseThNo = reusableDraftNo("QC_INSP", no, "QC_RETURN");
        if (reuseThNo == null && hasAuditedDownstream("QC_INSP", no, "QC_RETURN")) {
            throw new IllegalStateException("本检验单已有一张**已审核**的暂收退料单,不能再重复生成。"
                    + "请先弃审那张退料单(或直接改它),再回来审核检验单");
        }
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 业务员, 供应商代码, 供应商, 部门, 部门名称, 采购订单号, 批次号, 批次键 FROM qc_insp"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (heads.isEmpty()) throw new IllegalStateException("检验单头不存在:" + no);
        Map<String, Object> h = heads.get(0);
        List<Map<String, Object>> items = new ArrayList<>();
        // 2026-09-30 血统兼容:退回行数量字段 rebuild 血统叫「数量」、旧版 qc-3docs 血统叫「退货数量」,
        // 此前写死「退货数量」在 rebuild 库(列都没有)被保存层静默丢弃 → 自动退回单行数量全空
        // (实证 TH-2026-09-0002~0004)。按目标面板注册的标签择一写入,两侧血统都能落。
        PanelRegistry.PanelDef thDef = registry.panel("QC_RETURN");
        String qtyLabel = pickDetailLabel(thDef, "退货数量", "数量");
        for (Map<String, Object> r : defect) {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("物料编码", r.get("物料编码"));
            line.put("物料名称", r.get("物料名称"));
            line.put("规格型号", r.get("规格型号"));   // 退回行字段=规格型号(原写「型号」落不下)
            if (qtyLabel != null) line.put(qtyLabel, r.get("不合格数量")); // 数量=检验行不合格数量(标签按目标注册二择一)
            // 送检数量(2026-10-04 用户口径):本退料单要**记录来料检验单送检数据的数量** ——
            // 退料单审批通过后点「特采」,特采单的「总数量」就取它。列存在才写(血统守卫)。
            if (thDef.byLabel("送检数量") != null) line.put("送检数量", r.get("送检数量"));
            line.put("计量单位", r.get("计量单位"));
            if (r.get("单位") != null) line.put("单位", r.get("单位")); // 退回行另有「单位」列(2026-09-21 补齐,原先只写计量单位 → 单位全空)
            line.put("单价", r.get("单价"));
            if (r.get("采购订单行号") != null) line.put("采购订单行号", r.get("采购订单行号"));
            // 行级「采购单号」(2026-11-13 合单生单):退回行也要能认出该行原属哪张采购订单
            if (r.get("采购单号") != null) line.put("采购单号", r.get("采购单号"));
            // 现存量(2026-11-12 用户口径):检验行 → 暂收退回行(隐藏字段,退料链也留痕)
            if (r.get("现存量") != null) line.put("现存量", r.get("现存量"));
            // 批次号逐行随链带入退回行(2026-12-15:号在明细行,该行自己的号;老单退回单头号)
            String rowBatchTh = nz(r.get("批次号"));
            if (rowBatchTh.isEmpty()) rowBatchTh = nz(h.get("批次号"));
            if (!rowBatchTh.isEmpty()) line.put("批次号", rowBatchTh);
            Object m = r.get("备注");
            if (m != null && !String.valueOf(m).isBlank()) line.put("备注", String.valueOf(m));
            items.add(line);
        }
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("单据日期", LocalDate.now().toString()); // 创建当日,不继承检验单日期(2026-09-17 口径)
        head.put("业务员", h.get("业务员"));
        head.put("供应商代码", h.get("供应商代码"));
        head.put("供应商", h.get("供应商"));
        head.put("部门", h.get("部门"));
        head.put("部门名称", h.get("部门名称"));
        // 采购订单号随链带入(采购订单→送料暂收→来料检验→暂收退回),空则不带
        if (h.get("采购订单号") != null && !String.valueOf(h.get("采购订单号")).isBlank()) {
            head.put("采购订单号", h.get("采购订单号"));
        }
        // 单头批次号(2026-12-15):全单唯一才写,多物料留空(见 uniformBatchOf 注释);老单退回检验单头号
        String headBatchTh = uniformBatchOf(items);
        if (headBatchTh.isEmpty()) headBatchTh = nz(h.get("批次号"));
        if (!headBatchTh.isEmpty()) head.put("批次号", headBatchTh);
        // 头「检验单号」=来源检验单(参照字段存单号)。2026-09-30:按目标注册择标签写入——
        // rebuild 血统原无该字段行(写入被静默丢弃,溯源断链),配套迁移 migrate-qcreturn-srcfix 已补;
        // 此处守卫仅为再遇血统缺字段时显式跳过,不再静默碰运气。
        if (thDef.byLabel("检验单号") != null) head.put("检验单号", no);
        if (reuseThNo != null) {
            // 覆盖:先放掉旧占用(否则新旧两套占用会一起算进"已退回量"),再用原单号重写
            releaseLinksInto("QC_RETURN", reuseThNo);
            head.put("编号", reuseThNo);
            log.info("[检验→退料] 覆盖草稿暂收退料单 {} (来源检验单 {})", reuseThNo, no);
        }
        head.put("detail", Map.of("items", items));
        Map<String, Object> saved = save(registry.panel("QC_RETURN"), head, false);
        String thNo = String.valueOf(saved.get("编号"));
        // 行级占用(目标行按保存顺序取 id,与 defect 一一对应)
        List<Integer> tgtIds = jdbc.queryForList(
                "SELECT id FROM qc_return_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                Integer.class, thNo);
        for (int i = 0; i < defect.size() && i < tgtIds.size(); i++) {
            Map<String, Object> r = defect.get(i);
            jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                            + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                            + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                            + " VALUES ('QC_INSP', ?, ?, 'QC_RETURN', ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)",
                    no, no + "#" + r.get("id"), thNo, thNo + "#" + tgtIds.get(i), r.get("物料编码"),
                    r.get("送检数量"), r.get("不合格数量"),
                    nz(r.get("批次号")).isEmpty() ? headBatchTh : nz(r.get("批次号")), h.get("批次键"), user);
        }
        // 消息(2026-11-17 第二轮同口径):自动生成的**草稿**暂收退料单 →
        // 仓库审核「请补充完善后再审核」+ 生产销售「知会」两条(生产销售只对这张单知情)
        notifyAutoDraft("QC_RETURN", thNo, no, user);
    }

    /** 来料检验单弃审联动:自动生成的采购入库单**草稿**→只释放占用(留单待覆盖,2026-12-04);
     *  暂收退回单/特采单草稿 → 作废留痕+释放;已审核则拒绝弃审(先弃审该下游单)。
     *
     * @return 保留下来的草稿下游单号(前端弹窗据此提醒"要重新生单覆盖")
     */
    private List<String> inspUnauditCascade(String panelCode, String no, String user) {
        List<String> keptDrafts = new ArrayList<>();
        if (!"QC_INSP".equals(panelCode)) return keptDrafts;
        List<String> piNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no=?"
                        + " AND target_panel_code='PURCHASE_IN' AND link_status='ACTIVE'", String.class, no);
        for (String piNo : piNos) {
            String st = String.valueOf(docStatusOf("PURCHASE_IN", piNo).get("status"));
            if ("草稿".equals(st) || "修改中".equals(st)) {
                // 2026-12-04 改口径:草稿**不再作废**,只释放链路 —— 检验单重新审核后
                // inspAutoPurchaseIn 会**复用这张草稿**(单号不变、表头明细整体重写),
                // 现场不再看到一堆"已作废"的下游单。
                releaseLinksInto("PURCHASE_IN", piNo);
                keptDrafts.add(piNo);
                log.info("[检验弃审] 释放草稿采购入库单 {} 的占用(留单待覆盖,不作废)", piNo);
            } else {
                throw new IllegalStateException("自动生成的采购入库单 " + piNo + " 已审核,请先弃审该入库单再弃审检验单");
            }
            jdbc.update("UPDATE qc_insp_detail SET 入库单号 = NULL, asp_user2 = ?, asp_time2 = GETDATE()"
                    + " WHERE 单据编号 = ? AND 入库单号 = ?", user, no, piNo);
        }
        // 暂收退回单(2026-09-16 自动生单;2026-12-04 改口径:草稿**留单待覆盖**,不再作废)
        // 检验明细无「退回单号」列,无回填可清
        List<String> thNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no=?"
                        + " AND target_panel_code='QC_RETURN' AND link_status='ACTIVE'", String.class, no);
        for (String thNo : thNos) {
            String st = String.valueOf(docStatusOf("QC_RETURN", thNo).get("status"));
            if ("草稿".equals(st) || "修改中".equals(st)) {
                // 2026-12-04 用户口径「退料单同样要能覆盖」:与入库单同一个口径 ——
                // 只释放占用、留单待覆盖;检验单重新审核时 inspAutoReturn 会复用这张单号重写。
                releaseLinksInto("QC_RETURN", thNo);
                keptDrafts.add(thNo);
                log.info("[检验弃审] 释放草稿暂收退料单 {} 的占用(留单待覆盖,不作废)", thNo);
            } else {
                throw new IllegalStateException("自动生成的暂收退回单 " + thNo + " 已审核,请先弃审该退回单再弃审检验单");
            }
        }
        // 特采单(2026-10-04 口径切换后):检验单**不再**直接产特采单,这条只剩存量老链路
        // (QC_INSP→QC_TC_IN,2026-09-22~10-04 生成的 7 张)。照旧联动:草稿作废释放,
        // 已审核(已生成入库单)则挡弃审 —— 先弃审那张入库单。新链路的特采单挂在暂收退料单下,
        // 由 returnUnauditCascade 处理(见下)。
        List<String> tcNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no=?"
                        + " AND target_panel_code='QC_TC_IN' AND link_status='ACTIVE'", String.class, no);
        for (String tcNo : tcNos) {
            String st = String.valueOf(docStatusOf("QC_TC_IN", tcNo).get("status"));
            if ("草稿".equals(st) || "修改中".equals(st)) {
                voidDoc(registry.panel("QC_TC_IN"), tcNo, user);
            } else {
                throw new IllegalStateException("不合格品处理单 " + tcNo + " 已审核(已生成采购入库单),请先弃审该入库单再弃审检验单");
            }
        }
        return keptDrafts;
    }

    /**
     * 暂收退料单弃审联动(2026-10-04 特采改经退料单):由它点「特采」生成的**特采单草稿**一并作废+释放占用;
     * 特采单已审核(已生成采购入库单)则挡弃审,提示先弃审那张入库单 —— 与检验单/特采单两处级联同构,
     * 防止「退料单被弃审了、特采链还活着」的错位。
     */
    private void returnUnauditCascade(String panelCode, String no, String user) {
        if (!"QC_RETURN".equals(panelCode)) return;
        List<String> tcNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_RETURN'"
                        + " AND source_form_no=? AND target_panel_code='QC_TC_IN' AND link_status='ACTIVE'",
                String.class, no);
        for (String tcNo : tcNos) {
            String st = String.valueOf(docStatusOf("QC_TC_IN", tcNo).get("status"));
            if ("草稿".equals(st) || "修改中".equals(st)) {
                voidDoc(registry.panel("QC_TC_IN"), tcNo, user);
            } else {
                throw new IllegalStateException("本退料单生成的不合格品处理单 " + tcNo + " 已审核(已生成采购入库单),"
                        + "请先弃审那张入库单与处理单,再弃审退料单");
            }
        }
    }

    // ==================== 来料不合格:检验数据记录 → 不合格品处理单(来料) → 特采回填 → 分流 ====================
    //
    // 用户口径(2026-11-28,原文):
    //   ①「先将特采单改为不合格品处理单（来料），放在品质的来料检验里面。」
    //   ②「现在流程不需要经过退料单了，取消暂收单的特采字段。」
    //   ③「检验数据记录里面的检验结论选择不合格，审批通过后自动生成和进入不合格处理单，
    //      并且检验结论处可以链接进入不合格处理单。」
    //   ④「进入不合格处理单（来料）都不变。审批通过后，在来料检验单会回填一个特采字段，
    //      通过这个特采字段，可以判断不合格数量是采购入库还是暂收退料。」
    //   ⑤ 追问确认:「只要不合格处理单审批通过就回填特采，没用就默认不特采。」
    //   ⇒ 特采=1 的唯一来源 = 不合格品处理单**审批通过**;其余情况(没有处理单/未通过/已弃审)= 0。
    //
    // 链路(与旧链路「暂收退料单勾特采 → 特采单」的区别:发起口前移到检验数据记录,退料单退出中间环节):
    //   送料暂收单 → 来料检验单 ┬ 合格数量 ─────────────────────────────────────────────→ 采购入库单
    //                          ├ 检验数据记录(结论=不合格) --审批通过--> 不合格品处理单(来料)草稿
    //                          │                                        --审批通过--> 来料检验单明细 特采=1
    //                          └ 不合格数量:特采=1 ⇒ 采购入库单(让步接收)
    //                                        特采=0 ⇒ 暂收退回单(退回供应商,转 ERP 采购退货)
    //
    // ⚠ 分流时机(两条触发点,靠 form_flow_link 幂等去重):
    //   · 来料检验单 审核/审批通过 → inspRouteDefects(此时特采已回填就直接走"让步接收");
    //   · 不合格品处理单 审批通过/弃审 → 回填(或清除)特采后立刻调一次 inspRouteDefects(检验单已审核时补分流)。
    //   处理单还在途(草稿/审批中)时**挂起不退料** —— 否则先退料再让步接收要来回作废,现场观感极差。

    /**
     * 检验数据记录(QC_INSP_REC)审核/审批通过 → 检验结论=不合格时自动生成**一张不合格品处理单(来料)**
     * (面板 QC_TC_IN;2026-11-28 由「特采单」正名而来),并把单号回填到本记录的「不合格品处理单号」。
     *
     * <p>粒度(用户口径):「一张不合格的检验数据记录 = 一张不合格品处理单」(沿用原特采单"一物料一单")。
     * 记录本身就是一物料一份(检验报告 YJ-QR-96),所以这里一记录一单,不汇总。
     *
     * <p>头字段来源(取得到就填,取不到留空,不阻断生单):
     * 供应商 / 采购单号 ← 来源来料检验单头(采购单号**行级优先**,合单后表头可能是多单串);
     * 产品名称 ← 记录物料名称;总数量 ← 检验行「送检数量」(无则记录「来料数量」)+ 计量单位;
     * 不合格品数量 ← 检验行「不合格数量」;不合格品比例 = 不合格/送检;
     * 不良说明 ← 记录「处理意见」(品质在报告上写的结论);检验单号 / 检验数据记录单号 / 批次号 /
     * 批次键 / 现存量 = 隐藏链路列(下游入库单/监控取数要靠它们)。
     *
     * <p>幂等:① 记录上已有活着的「不合格品处理单号」⇒ 跳过;② 已有 ACTIVE 链 QC_INSP_REC→QC_TC_IN ⇒ 跳过。
     * 重审、弃审后重审都不会生第二张。处理单留草稿,品质补 特采理由/各部门意见 后走两级审批
     * (QC_TC_IN 在 ADMIN_L2_PANELS:一级审批通过 → 二级超级管理员批准)。
     */
    private void inspRecNgGenerate(String panelCode, String no, String user) {
        if (!"QC_INSP_REC".equals(panelCode)) return;
        List<Map<String, Object>> recs = jdbc.queryForList(
                "SELECT id, ISNULL(检验结论, N'') AS 检验结论, ISNULL(物料名称, N'') AS 物料名称,"
                        + " ISNULL(物料编码, N'') AS 物料编码, ISNULL(规格型号, N'') AS 规格型号,"
                        + " ISNULL(物料批次, N'') AS 物料批次,"
                        + " ISNULL(来料检验单号, N'') AS 来料检验单号, ISNULL(来料数量, N'') AS 来料数量,"
                        + " ISNULL(计量单位, N'') AS 计量单位, ISNULL(处理意见, N'') AS 处理意见,"
                        + " ISNULL(不合格品处理单号, N'') AS 不合格品处理单号"
                        + " FROM qc_insp_rec WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (recs.isEmpty()) return;
        Map<String, Object> rec = recs.get(0);
        if (!"不合格".equals(nz(rec.get("检验结论")))) return;   // 只对「不合格」进处理单;合格/未填都不生
        String inspNo = nz(rec.get("来料检验单号"));
        String matCode = nz(rec.get("物料编码"));
        String matName = nz(rec.get("物料名称"));
        // 幂等①:记录上已有活着的处理单号
        String existed = nz(rec.get("不合格品处理单号"));
        if (!existed.isEmpty() && !"已作废".equals(String.valueOf(docStatusOf("QC_TC_IN", existed).get("status")))) return;
        // 幂等②:链路已 ACTIVE(记录列被清过也能兜住)
        Integer linked = jdbc.queryForObject(
                "SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='QC_INSP_REC' AND source_form_no=?"
                        + " AND target_panel_code='QC_TC_IN' AND link_status='ACTIVE'", Integer.class, no);
        if (linked != null && linked > 0) return;
        // ── 来源检验单头 + 检验行 ──
        Map<String, Object> ih = Map.of();
        if (!inspNo.isEmpty()) {
            List<Map<String, Object>> hs = jdbc.queryForList(
                    "SELECT 供应商代码, 供应商, 采购订单号, 批次号, 批次键 FROM qc_insp"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", inspNo);
            if (!hs.isEmpty()) ih = hs.get(0);
        }
        Map<String, Object> row = inspRowOf(inspNo, matCode, matName);
        double badQty = numOr(row.get("不合格数量"));
        double sendQty = numOr(row.get("送检数量"));
        if (sendQty <= 0.000001) sendQty = numOr(rec.get("来料数量"));
        double totQty = sendQty > 0.000001 ? sendQty : badQty;
        String unit = nz(rec.get("计量单位"));
        if (unit.isEmpty()) unit = nz(row.get("计量单位"));
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("单据日期", LocalDate.now().toString());
        if (!nz(ih.get("供应商")).isEmpty()) head.put("供应商", ih.get("供应商"));
        // 采购单号:行级优先(合单后表头可能是"订单1、订单2"的人读串,而处理单是一物料一单)
        Object poNo = row.get("采购单号");
        if (poNo == null || nz(poNo).isEmpty()) poNo = ih.get("采购订单号");
        if (poNo != null && !nz(poNo).isEmpty()) head.put("采购单号", poNo);
        head.put("产品名称", matName);
        if (!matCode.isEmpty()) head.put("物料编码", matCode);
        // 规格型号(2026-12-08 用户口径「不合格品处理单也得加上这个规格」):
        //   优先取检验数据记录上的规格(检验员可在报告上修正);老记录没有就回落来源检验行。
        String spec = nz(rec.get("规格型号"));
        if (spec.isEmpty()) spec = nz(row.get("规格型号"));
        if (!spec.isEmpty()) head.put("规格型号", spec);
        head.put("总数量", trimZero(totQty) + unit);              // 数量+单位拼合(与原特采单同口径)
        head.put("不合格品数量", badQty);
        if (totQty > 0.000001) {
            // 与来料检验明细「不合格率」同一份格式化(2026-12-09 抽成 inspNgRateText,别再各写一遍)
            head.put("不合格品比例", inspNgRateText(badQty, totQty));
        }
        String disposal = nz(rec.get("处理意见"));
        if (!disposal.isEmpty()) head.put("不良说明", disposal);   // 品质在检验报告上写的处理意见
        if (!inspNo.isEmpty()) head.put("检验单号", inspNo);
        head.put("检验数据记录单号", no);                          // 纸面「品质部意见」旁的可点链接
        if (row.get("现存量") != null) head.put("现存量", row.get("现存量"));
        if (ih.get("批次键") != null) head.put("批次键", ih.get("批次键"));
        Object batchNo = ih.get("批次号");
        if (batchNo == null || nz(batchNo).isEmpty()) batchNo = rec.get("物料批次");
        if (batchNo != null && !nz(batchNo).isEmpty()) head.put("批次号", batchNo);
        head.put("备注", "来料不合格:物料编码=" + matCode + ",规格型号=" + nz(row.get("规格型号"))
                + ";送检 " + trimZero(sendQty) + " / 不合格 " + trimZero(badQty));
        Map<String, Object> saved = save(registry.panel("QC_TC_IN"), head, false);
        String ngNo = String.valueOf(saved.get("编号"));
        // 回填记录单号:检验数据记录「检验结论」旁那条链接的锚点(前端 QcInspRecSheet.gotoNg)
        jdbc.update("UPDATE qc_insp_rec SET 不合格品处理单号 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                + " WHERE 单据编号 = ?", ngNo, user, no);
        // 链路:记录 → 处理单(行键 = 记录单号#记录行id)
        jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                        + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                        + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                        + " VALUES ('QC_INSP_REC', ?, ?, 'QC_TC_IN', ?, NULL, ?, ?, ?, ?, ?, 'ACTIVE', ?)",
                no, no + "#" + rec.get("id"), ngNo, matCode, sendQty, badQty,
                batchNo, ih.get("批次键"), user);
        notifyAutoDraft("QC_TC_IN", ngNo, no, user);
    }

    // ══════════════════════════════════════════════════════════════════════
    // 出货检验(功能/表观)审核/审批通过 → 自动生成不合格品处理单
    //   (2026-11-30 用户口径:「出货检验（功能）和出货检验（表观）也需要实现当前的审批后
    //    才产生对应的不合格处理单,实现方式模仿检验数据记录产生不合格处理单（来料）」)
    //
    // 与旧实现(2026-11-20~11-29)的区别:
    //   · 旧:检验结论选成「不合格」时前端立即 POST /api/qc/shipInsp/ng 建草稿;
    //   · 新:审核 / 审批通过后才建;前端只显示已回填的处理单链接,不再负责建单。
    //
    // 幂等(与来料那条同款):
    //   ① 检验单头「不合格品处理单号」已回填且目标单不是已作废 → 直接用;
    //   ② 已有 ACTIVE 链路 来源检验单→目标处理单 → 回填头字段后返回;
    //   ③ 已有一张按「出货检验单号」能查到的存活处理单(旧即时建单/手工建单)
    //      → 复用并补链,不再新建第二张;
    //   ④ 作废后重审会重新生成(链路 RELEASED / 头字段已清)。
    // ══════════════════════════════════════════════════════════════════════

    /** 出货检验 → 不合格品处理单的来源/目标登记(功能→QC_BHC,表观→QC_BHCP) */
    private record ShipInspNgSource(String panel, String label, String headTable, String detailTable,
                                    String ngColumn, String target, String targetTable) { }

    private static final List<ShipInspNgSource> SHIP_INSP_NG_SOURCES = List.of(
            new ShipInspNgSource("QC_PROC_INSP", "出货检验（功能）", "qc_proc_insp_head",
                    "qc_proc_insp_detail", "不良数量", "QC_BHC", "qc_bhc"),
            new ShipInspNgSource("QC_ASM_INSP", "出货检验（表观）", "qc_asm_insp_head",
                    "qc_asm_insp_detail", "不合格数量", "QC_BHCP", "qc_bhc_cp"));

    private static ShipInspNgSource shipInspNgSourceOf(String panelCode) {
        if (panelCode == null) return null;
        for (ShipInspNgSource s : SHIP_INSP_NG_SOURCES) {
            if (s.panel().equals(panelCode)) return s;
        }
        return null;
    }

    /**
     * 出货检验(功能/表观)审核/审批通过 → 总结论=不合格时自动生成对应处理单草稿。
     *
     * <p>只处理这两张面板,其余面板调用无副作用;生单失败抛错(与按钮同一事务),
     * 不让审核/审批"过了但没有处理单"。</p>
     */
    private void shipInspNgGenerate(String panelCode, String no, String user) {
        ShipInspNgSource src = shipInspNgSourceOf(panelCode);
        if (src == null) return;
        // 老库/未跑迁移:不阻断审核,只留 warn(新列是回填+前端链接的锚点)
        if (COL_LENGTH(src.headTable(), "不合格品处理单号") == 0) {
            log.warn("[SHIP_INSP_NG] {} 缺 不合格品处理单号 列(未跑迁移),本次不生成处理单", src.headTable());
            return;
        }
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT [id], ISNULL([总结论], N'') AS 总结论,"
                        + " ISNULL([工单号], N'') AS 工单号, ISNULL([客户名称], N'') AS 客户名称,"
                        + " ISNULL([产品编码], N'') AS 产品编码, ISNULL([产品名称], N'') AS 产品名称,"
                        + " ISNULL([规格型号], N'') AS 规格型号, [检验数量] AS 检验数量, [抽检总量] AS 抽检总量,"
                        + " ISNULL([工单行号], 0) AS 工单行号, ISNULL([批次号], N'') AS 批次号,"
                        + " ISNULL([报工单号], N'') AS 报工单号,"
                        + " ISNULL([不合格品处理单号], N'') AS 不合格品处理单号"
                        + " FROM dbo." + src.headTable()
                        + " WHERE [单据编号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", no);
        if (heads.isEmpty()) return;
        Map<String, Object> h = heads.get(0);
        if (!"不合格".equals(nz(h.get("总结论")))) return;   // 只对「不合格」生单;合格/未填都不生

        BigDecimal total = decimalOf(h.get("检验数量"));
        if (total == null) total = decimalOf(h.get("抽检总量"));
        BigDecimal ngQty = shipInspNgQtyOf(src, no);
        String batch = nz(h.get("批次号"));
        if (batch.isEmpty()) batch = shipInspBatchOfReport(nz(h.get("报工单号")));

        // 幂等①:头字段已回填且目标单不是已作废
        String headNo = nz(h.get("不合格品处理单号"));
        if (!headNo.isEmpty() && shipInspNgFormExists(src, headNo)
                && !"已作废".equals(shipInspNgStatusOf(src.target(), headNo))) {
            ensureShipInspNgLink(src, no, headNo, h, total, ngQty, batch, user);
            return;
        }
        // 幂等②:已有 ACTIVE 链路;目标单已作废/不存在则释放旧链,继续重生成
        String linked = shipInspNgActiveTarget(src, no);
        if (!linked.isEmpty() && shipInspNgFormExists(src, linked)) {
            if (!"已作废".equals(shipInspNgStatusOf(src.target(), linked))) {
                backfillShipInspNgNo(src, no, linked);
                return;
            }
            releaseShipInspNgLink(src, no);
        } else if (!linked.isEmpty()) {
            releaseShipInspNgLink(src, no);
        }
        // 幂等③:旧即时建单/手工建单已经在库里的,复用并补链(不重复建)
        String ngNo = shipInspNgLiveFormByShipNo(src, no);
        boolean created = false;
        if (ngNo.isEmpty()) {
            Map<String, Object> head = new LinkedHashMap<>();
            head.put("单据日期", LocalDate.now().toString());
            head.put("出货检验单号", no);
            head.put("工单号", nz(h.get("工单号")));
            int lineNo = (int) numOr(h.get("工单行号"));
            if (lineNo > 0) head.put("工单行号", lineNo);
            if (!batch.isEmpty()) head.put("批次号", batch);
            head.put("客户名称", nz(h.get("客户名称")));
            head.put("产品编码", nz(h.get("产品编码")));
            head.put("产品名称", nz(h.get("产品名称")));
            head.put("产品规格", nz(h.get("规格型号")));
            if (total != null) head.put("生产量", total);
            if (ngQty != null) {
                head.put("不合格品数量", ngQty);
                if (total != null && total.signum() > 0) {
                    head.put("不合格品比例", ngQty.multiply(BigDecimal.valueOf(100))
                            .divide(total, 1, RoundingMode.HALF_UP).toPlainString() + "%");
                }
            }
            head.put("detail", Map.of("items", List.of()));
            Map<String, Object> saved = save(registry.panel(src.target()), head, false);
            ngNo = str(saved.get("编号"));
            if (ngNo.isEmpty()) {
                throw new IllegalStateException(src.target() + " 建单失败:保存后未取到单据编号");
            }
            created = true;
        }
        backfillShipInspNgNo(src, no, ngNo);
        ensureShipInspNgLink(src, no, ngNo, h, total, ngQty, batch, user);
        if (created) notifyAutoDraft(src.target(), ngNo, no, user);
    }

    /**
     * 出货检验(功能/表观)弃审联动:它自动生成的处理单还是草稿/修改中 → 一并作废并清头字段;
     * 已审批(可能已影响产成品入库/已回填特采) → 挡弃审,提示先弃审处理单。
     */
    private void shipInspNgUnauditCascade(String panelCode, String no, String user) {
        ShipInspNgSource src = shipInspNgSourceOf(panelCode);
        if (src == null) return;
        Set<String> ngNos = new LinkedHashSet<>();
        ngNos.addAll(jdbc.queryForList(
                "SELECT target_form_no FROM dbo.form_flow_link"
                        + " WHERE source_panel_code = ? AND source_form_no = ? AND target_panel_code = ?"
                        + "   AND link_status = 'ACTIVE'", String.class, src.panel(), no, src.target()));
        ngNos.addAll(jdbc.queryForList(
                "SELECT [单据编号] FROM dbo." + src.targetTable()
                        + " WHERE [出货检验单号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", String.class, no));
        for (String ngNo : ngNos) {
            if (ngNo == null || ngNo.isBlank() || !shipInspNgFormExists(src, ngNo)) continue;
            String st = shipInspNgStatusOf(src.target(), ngNo);
            if ("草稿".equals(st) || "修改中".equals(st)) {
                voidDoc(registry.panel(src.target()), ngNo, user);
            } else if (!"已作废".equals(st) && !st.isBlank()) {
                throw new IllegalStateException("本检验单生成的不合格品处理单 " + ngNo
                        + " 已审批,请先弃审该处理单再弃审本检验单");
            }
        }
        backfillShipInspNgNo(src, no, null);
    }

    private BigDecimal shipInspNgQtyOf(ShipInspNgSource src, String no) {
        try {
            return jdbc.queryForObject(
                    "SELECT SUM(ISNULL([" + src.ngColumn() + "], 0)) FROM dbo." + src.detailTable()
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'",
                    BigDecimal.class, no);
        } catch (RuntimeException e) {
            // 老库缺列:按 0 处理,不阻断审核
            log.warn("[SHIP_INSP_NG] 取 {} 不合格数量失败(按空处理): {}", src.detailTable(), e.getMessage());
            return null;
        }
    }

    /** 报工单号 → 该笔报工的完工日(批次号 yyyyMMdd;与产成品入库自动分批同口径) */
    private String shipInspBatchOfReport(String reportNo) {
        if (reportNo == null || reportNo.isBlank()) return "";
        try {
            List<String> v = jdbc.queryForList(
                    "SELECT TOP 1 CONVERT(varchar(8), COALESCE(wgsj, sc_date), 112) FROM dbo.scjl"
                            + " WHERE ([报工单号] = ? OR sc_no = ?) AND ISNULL(asp_cancel, 'N') <> 'Y'"
                            + "   AND COALESCE(wgsj, sc_date) IS NOT NULL ORDER BY id DESC",
                    String.class, reportNo, reportNo);
            return v.isEmpty() ? "" : nz(v.get(0));
        } catch (RuntimeException e) {
            return "";
        }
    }

    private String shipInspNgActiveTarget(ShipInspNgSource src, String no) {
        List<String> nos = jdbc.queryForList(
                "SELECT target_form_no FROM dbo.form_flow_link"
                        + " WHERE source_panel_code = ? AND source_form_no = ? AND target_panel_code = ?"
                        + "   AND link_status = 'ACTIVE' ORDER BY id DESC",
                String.class, src.panel(), no, src.target());
        return nos.isEmpty() ? "" : nz(nos.get(0));
    }

    /** 同一张检验单已有一张存活的处理单(按 出货检验单号 查;排除已作废) → 复用它 */
    private String shipInspNgLiveFormByShipNo(ShipInspNgSource src, String no) {
        List<String> nos = jdbc.queryForList(
                "SELECT [单据编号] FROM dbo." + src.targetTable()
                        + " WHERE [出货检验单号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y' ORDER BY id DESC",
                String.class, no);
        for (String n : nos) {
            if (!"已作废".equals(shipInspNgStatusOf(src.target(), n))) return nz(n);
        }
        return "";
    }

    private String shipInspNgStatusOf(String panel, String no) {
        if (no == null || no.isBlank()) return "";
        try {
            return String.valueOf(docStatusOf(panel, no).get("status"));
        } catch (RuntimeException e) {
            return "";
        }
    }

    private boolean shipInspNgFormExists(ShipInspNgSource src, String ngNo) {
        if (ngNo == null || ngNo.isBlank()) return false;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo." + src.targetTable() + " WHERE [单据编号] = ?",
                Integer.class, ngNo);
        return n != null && n > 0;
    }

    private void backfillShipInspNgNo(ShipInspNgSource src, String no, String ngNo) {
        if (COL_LENGTH(src.headTable(), "不合格品处理单号") == 0) return;
        jdbc.update("UPDATE dbo." + src.headTable() + " SET [不合格品处理单号] = ?"
                + " WHERE [单据编号] = ? AND ISNULL(asp_cancel, 'N') <> 'Y'", ngNo, no);
    }

    private void releaseShipInspNgLink(ShipInspNgSource src, String no) {
        jdbc.update("UPDATE dbo.form_flow_link SET link_status = 'RELEASED', release_time = SYSDATETIME()"
                + " WHERE source_panel_code = ? AND source_form_no = ? AND target_panel_code = ?"
                + "   AND link_status = 'ACTIVE'", src.panel(), no, src.target());
    }

    /** 补链(幂等):同一来源单 + 目标面板只留一条 ACTIVE;成功返回 true */
    private boolean ensureShipInspNgLink(ShipInspNgSource src, String no, String ngNo, Map<String, Object> h,
                                         BigDecimal total, BigDecimal ngQty, String batch, String user) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.form_flow_link WHERE source_panel_code = ? AND source_form_no = ?"
                        + " AND target_panel_code = ? AND link_status = 'ACTIVE'",
                Integer.class, src.panel(), no, src.target());
        if (n != null && n > 0) return false;
        // source_line_key 是 NOT NULL:本链路是**单头级**(一张检验单对一张处理单),
        // 与既有 QC_ASM_INSP→FINISH_IN 的链路一致用空串,不编行键。
        jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                        + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                        + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                        + " VALUES (?, ?, N'', ?, ?, NULL, ?, ?, ?, ?, NULL, 'ACTIVE', ?)",
                src.panel(), no, src.target(), ngNo, nz(h.get("产品编码")),
                total, ngQty, batch.isEmpty() ? null : batch, user);
        return true;
    }

    /** 数值字段容错(前端/历史单可能是字符串) */
    private static BigDecimal decimalOf(Object o) {
        if (o == null) return null;
        if (o instanceof BigDecimal bd) return bd;
        if (o instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        String s = String.valueOf(o).trim();
        if (s.isEmpty()) return null;
        try {
            return new BigDecimal(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 取来料检验行:优先按 (检验单号, 物料编码) 精确命中;物料编码为空的历史记录按物料名称兜底。
     * 取不到返回 Map.of()(调用方按 0/空处理,不抛错 —— 处理单该生还是要生,不能因为链路列缺就卡住品质)。
     */
    private Map<String, Object> inspRowOf(String inspNo, String matCode, String matName) {
        if (inspNo == null || inspNo.isEmpty()) return Map.of();
        List<Map<String, Object>> rs = jdbc.queryForList(
                "SELECT id, 物料编码, 物料名称, ISNULL(NULLIF(规格型号, N''), 型号) AS 规格型号,"
                        + " ISNULL(NULLIF(送检数量,0), 数量) AS 送检数量,"
                        + " ISNULL(NULLIF(不合格数量,0), 不良数量) AS 不合格数量, 合格数量,"
                        + " 仓库代码, 计量单位, 单位, 单价, 采购订单行号, 采购单号, 部门名称, 生产日期, 备注, 现存量,"
                        + " ISNULL(特采, 0) AS 特采"
                        + " FROM qc_insp_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND ((? <> N'' AND 物料编码 = ?) OR (? = N'' AND ? <> N'' AND 物料名称 = ?))"
                        + " ORDER BY id", inspNo, matCode, matCode, matCode, matName, matName);
        return rs.isEmpty() ? Map.of() : rs.get(0);
    }

    /**
     * 某一检验行是否**已经分流**过(让步接收入库 / 暂收退回 任一)。
     * 判据 = form_flow_link 上该检验行键(inspNo#rowId)的 ACTIVE 占用:
     *   · target=QC_RETURN ⇒ 已生成暂收退回单;
     *   · target=PURCHASE_IN 且 备用1='特采' ⇒ 已生成"让步接收"的采购入库单
     *     (合格品入库那条也是 QC_INSP→PURCHASE_IN,靠 备用1 区分,别混)。
     * 作废下游时 voidDoc 会把链置 RELEASED ⇒ 本判据自然失效,可重新分流(与旧链路口径一致)。
     */
    private boolean defectRouted(String inspNo, Object rowId) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM form_flow_link WHERE source_line_key = ? AND link_status = 'ACTIVE'"
                        + " AND (target_panel_code = 'QC_RETURN'"
                        + "      OR (target_panel_code = 'PURCHASE_IN' AND ISNULL(备用1, N'') = N'特采'))",
                Integer.class, inspNo + "#" + rowId);
        return n != null && n > 0;
    }

    /** 面板入口(审核/审批通过钩子):只认来料检验单 */
    private void inspRouteDefects(String panelCode, String no, String user) {
        if (!"QC_INSP".equals(panelCode)) return;
        inspRouteDefects(no, user);
    }

    /**
     * **不合格数量分流**(2026-12-02 客户口径):
     *   检验单审完 ⇒ 有「不合格数量」就生成暂收退回单(退回供应商,照旧转 ERP 采购退货)。
     *   让步接收**不再由系统判定**:客户要特采,就把数量填进「合格数量」,那部分由
     *   {@link #inspAutoPurchaseIn}(合格数量 → 采购入库)自然带走 —— 系统里没有"特采入库"这条支路,
     *   也不再看 qc_insp_detail.特采(该字段 2026-12-02 已下线,物理列仅留档)。
     *
     * <p>不合格品处理单(来料)是**纯内部流程单据**:不参与分流、不拦检验单审核,
     *   品质监控只把它当节点显示(状态可见),看看内部流程走到哪一步。
     *
     * <p>靠 {@link #defectRouted} 幂等去重:已经生成过退回单的行不再重复生。
     */
    private void inspRouteDefects(String inspNo, String user) {
        if (inspNo == null || inspNo.isEmpty()) return;
        String st = String.valueOf(docStatusOf("QC_INSP", inspNo).get("status"));
        if (!"已审核".equals(st) && !"已归档".equals(st)) return;
        inspAutoReturn(inspNo, user);
    }

    /**
     * 检验数据记录弃审联动:它自动生成的不合格品处理单(草稿)一并作废+释放,并清掉记录上的处理单号;
     * 处理单已审批(已回填特采、可能已生成入库单)则挡弃审,提示先弃审处理单。
     * 与「检验单弃审 → 下游草稿作废」同一口径,防止「记录退回去了、处理单还挂着」的错位。
     */
    private void inspRecUnauditCascade(String panelCode, String no, String user) {
        if (!"QC_INSP_REC".equals(panelCode)) return;
        List<String> ngNos = jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_INSP_REC'"
                        + " AND source_form_no=? AND target_panel_code='QC_TC_IN' AND link_status='ACTIVE'",
                String.class, no);
        for (String ngNo : ngNos) {
            String st = String.valueOf(docStatusOf("QC_TC_IN", ngNo).get("status"));
            if ("草稿".equals(st) || "修改中".equals(st)) {
                voidDoc(registry.panel("QC_TC_IN"), ngNo, user);
                jdbc.update("UPDATE qc_insp_rec SET 不合格品处理单号 = NULL, asp_user2 = ?, asp_time2 = GETDATE()"
                        + " WHERE 单据编号 = ?", user, no);
            } else {
                throw new IllegalStateException("检验数据记录生成的不合格品处理单 " + ngNo
                        + " 已审批(已回填特采),请先弃审该处理单再弃审本记录");
            }
        }
    }

    /** 修改预警数量(库存状况行内编辑):空值=清空行级阈值,回退全局阈值100 */

    /**
     * 阶段完成(项目实施计划):填写指定阶段的实际完成时间(默认当天),标记该阶段完成。
     * formData: { 编号: 单据编号, 阶段序号: "1"~"10" }
     * 仅已审核/已归档单据可操作;重复调用覆盖(允许补填/修改)。
     */
    private Map<String, Object> completeStage(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_PLAN".equals(def.code())) throw new IllegalStateException("仅项目实施计划支持阶段完成");
        String no = requireNo(formData);
        String stageStr = String.valueOf(formData.getOrDefault("阶段序号", ""));
        int stage;
        try { stage = Integer.parseInt(stageStr); } catch (NumberFormatException e) { throw new IllegalArgumentException("阶段序号无效:" + stageStr); }
        if (stage < 1 || stage > 10) throw new IllegalArgumentException("阶段序号须在 1~10 之间");
        String col = "阶段" + stage + "_实际完成";
        // 单据必须已审核(有 shr)
        Map<String, Object> st = docStatusOf(def.code(), no);
        String status = String.valueOf(st.get("status"));
        if ("草稿".equals(status)) throw new IllegalStateException("草稿单据不能标记阶段完成,请先审核");
        if ("已作废".equals(status)) throw new IllegalStateException("已作废单据不能操作");
        if ("已终止".equals(status)) throw new IllegalStateException("已终止单据不能标记阶段完成");
        if (status.startsWith("终止审批中")) throw new IllegalStateException("终止审批中单据不能标记阶段完成,请等待审批完成或撤回");
        // 检查列存在
        if (COL_LENGTH("rd_plan", col) == 0) throw new IllegalStateException("阶段列不存在:" + col);
        String today = LocalDate.now().toString();
        jdbc.update("UPDATE rd_plan SET [" + col + "] = ? WHERE [单据编号] = ?", today, no);
        // 联动:阶段完成 → 刷新项目进度查询
        syncPlanToProgress(no);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", no);
        out.put("阶段", stage);
        out.put("实际完成", today);
        return out;
    }

    // ==================== 项目实施计划:申请终止(阶段处)二级审批(2026-09-11) ====================
    // 流程:申请终止(阶段N) → P1 待立项人审批 →(立项人同意)→ P2 待管理员审批 →(管理员同意)→ T 已终止(锁定单据)。
    // 驳回/撤回删行,可重新申请;留痕走 yj_form_approval(TERM_*)。状态表 yj_plan_term(一单一行)。
    // 立项人 = 本计划「文档编号」所引立项申请(rd_approval)的制单人 asp_user1(登录账号,2026-09-12 锚定);
    // 历史数据无制单人时回退「申请立项人」姓名匹配 yj_user.real_name(立项人改名/同名他人时姓名匹配会判错人)。
    // 严格口径:无账号则一级审批挂起(申请人可撤回重走),管理员不代审。

    /** 申请终止:{编号, 阶段序号, 终止原因(选填)}——仅已审核/已归档且无在途/已落实终止的单据 */
    private Map<String, Object> termRequest(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_PLAN".equals(def.code())) throw new IllegalStateException("仅项目实施计划支持申请终止");
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        int stage = parseStage(formData.get("阶段序号"));
        String reason = String.valueOf(formData.getOrDefault("终止原因", "") == null ? "" : formData.get("终止原因"));
        Map<String, Object> st = docStatusOf(def.code(), no);
        String status = String.valueOf(st.get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的实施计划可申请终止(当前:" + status + ")");
        if (termStateOf(no) != null) throw new IllegalStateException("该计划已有终止申请或已终止,不可重复申请");
        jdbc.update("DELETE FROM yj_plan_term WHERE panel_code='RD_PLAN' AND doc_no=?", no); // 清历史残留行(如驳回未净)
        jdbc.update("INSERT INTO yj_plan_term (panel_code, doc_no, stage, reason, state, req_by, req_at, asp_user1, asp_time1) "
                        + "VALUES ('RD_PLAN', ?, ?, ?, 'P1', ?, SYSDATETIME(), ?, SYSDATETIME())",
                no, stage, reason, user, user);
        recordApproval(def.code(), no, "TERM_REQUEST", "PENDING", reason);
        List<String> initiators = initiatorUsersOf(no);
        notify(() -> messageService.send(initiators, MessageService.TERM_REQUESTED, def.code(), no,
                Map.of("stage", String.valueOf(stage), "reason", reason), user));
        Map<String, Object> out = result(no, "终止审批中（立项人）");
        out.put("阶段", stage);
        return out;
    }

    /** 终止审批通过:P1(仅立项人)→ 递交管理员;P2(仅管理员)→ 落实终止(锁定单据) */
    private Map<String, Object> termApprove(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        Map<String, Object> t = termRowOf(no);
        String state = t == null ? null : String.valueOf(t.get("state")).trim();
        if (!"P1".equals(state) && !"P2".equals(state)) throw new IllegalStateException("无待审批的终止申请");
        String stage = String.valueOf(t.get("stage"));
        if ("P1".equals(state)) {
            requireInitiator(no, user);
            // 竞态守卫(2026-09-12):WHERE 带 state='P1',并发操作(两级同时批/批与撤回撞)只有一次生效
            int n = jdbc.update("UPDATE yj_plan_term SET state='P2', p1_by=?, p1_at=SYSDATETIME(), asp_user2=?, asp_time2=SYSDATETIME() "
                    + "WHERE panel_code='RD_PLAN' AND doc_no=? AND state='P1'", user, user, no);
            if (n == 0) throw new IllegalStateException("终止申请状态已变更，请刷新后重试");
            recordApproval(def.code(), no, "TERM_L1_APPROVE", "APPROVED", opinionOf(formData));
            notify(() -> messageService.sendToAdmins(def.code(), no, MessageService.TERM_TO_ADMIN,
                    Map.of("stage", stage), user));
            return result(no, "终止审批中（管理员）");
        }
        if (!isAdminUser(user)) throw new IllegalStateException("二级审批仅管理员可同意");
        int n2 = jdbc.update("UPDATE yj_plan_term SET state='T', p2_by=?, p2_at=SYSDATETIME(), asp_user2=?, asp_time2=SYSDATETIME() "
                + "WHERE panel_code='RD_PLAN' AND doc_no=? AND state='P2'", user, user, no);
        if (n2 == 0) throw new IllegalStateException("终止申请状态已变更，请刷新后重试");
        recordApproval(def.code(), no, "TERM_L2_APPROVE", "APPROVED", opinionOf(formData));
        String reqBy = String.valueOf(t.get("req_by") == null ? "" : t.get("req_by"));
        List<String> to = new ArrayList<>(initiatorUsersOf(no));
        if (!reqBy.isBlank()) to.add(reqBy);
        notify(() -> messageService.send(to, MessageService.TERM_APPROVED, def.code(), no,
                Map.of("stage", stage), user));
        return result(no, "已终止");
    }

    /** 终止审批驳回:P1=立项人驳回,P2=管理员驳回;驳回后删行可重新申请 */
    private Map<String, Object> termReject(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        Map<String, Object> t = termRowOf(no);
        String state = t == null ? null : String.valueOf(t.get("state")).trim();
        if (!"P1".equals(state) && !"P2".equals(state)) throw new IllegalStateException("无待审批的终止申请");
        if ("P1".equals(state)) requireInitiator(no, user);
        else if (!isAdminUser(user)) throw new IllegalStateException("二级审批仅管理员可驳回");
        String stage = String.valueOf(t.get("stage"));
        String reqBy = String.valueOf(t.get("req_by") == null ? "" : t.get("req_by"));
        // 竞态守卫(2026-09-12):仅删在途行;批/撤回并发时后到者无行可删即抛错,不再静默重复留痕
        int n = jdbc.update("DELETE FROM yj_plan_term WHERE panel_code='RD_PLAN' AND doc_no=? AND state IN ('P1','P2')", no);
        if (n == 0) throw new IllegalStateException("终止申请状态已变更，请刷新后重试");
        recordApproval(def.code(), no, "P1".equals(state) ? "TERM_L1_REJECT" : "TERM_L2_REJECT", "REJECTED", opinionOf(formData));
        if (!reqBy.isBlank()) notify(() -> messageService.send(List.of(reqBy), MessageService.TERM_REJECTED, def.code(), no,
                Map.of("stage", stage, "opinion", opinionOf(formData)), user));
        return result(no, "已归档");
    }

    /** 撤回终止申请:发起人本人或管理员,仅在途(P1/P2)可撤 */
    private Map<String, Object> termWithdraw(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        Map<String, Object> t = termRowOf(no);
        String state = t == null ? null : String.valueOf(t.get("state")).trim();
        if (!"P1".equals(state) && !"P2".equals(state)) throw new IllegalStateException("无在途的终止申请");
        String reqBy = String.valueOf(t.get("req_by") == null ? "" : t.get("req_by"));
        if (!user.equals(reqBy) && !isAdminUser(user)) throw new IllegalStateException("仅发起人或管理员可撤回终止申请");
        int n = jdbc.update("DELETE FROM yj_plan_term WHERE panel_code='RD_PLAN' AND doc_no=? AND state IN ('P1','P2')", no);
        if (n == 0) throw new IllegalStateException("终止申请状态已变更，请刷新后重试");
        recordApproval(def.code(), no, "TERM_WITHDRAW", "WITHDRAWN", opinionOf(formData));
        return result(no, "已归档");
    }

    /** 终止状态查询(P1/P2/T;无=null)——docStatusOf 与前端 /px/planTerm 共用。char(2) 右补空,一律 trim */
    public String termStateOf(String no) {
        List<String> rows = jdbc.queryForList(
                "SELECT state FROM yj_plan_term WHERE panel_code='RD_PLAN' AND doc_no=?", String.class, no);
        return rows.isEmpty() || rows.get(0) == null ? null : rows.get(0).trim();
    }

    // ==================== 项目进度查询 → 该项目的数据记录表单据(2026-09-11) ====================
    // 项目编号(进度明细「说明」列)= 计划文档编号 = 立项申请文档编号;数据记录表 8 面板的单据
    // 按同号「文档编号」关联 → 进度列表点项目编号即可查该项目全部数据记录表(测试/功能性等可多张)。
    private static final List<String> DATARECORD_PANELS = List.of(
            "RD_FILTER_EFF", "RD_ALKALINE", "RD_MINERAL", "RD_ANTIBACT",
            "RD_SCALE", "RD_RO_PROTECT", "RD_SOAK", "RD_DROP_PREC");

    /** 按项目编号(=立项申请文档编号)取该项目在 8 张数据记录表面板的全部单据(含状态;作废不计) */
    public List<Map<String, Object>> progressDataSheets(String code) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (code == null || code.isBlank()) return out;
        for (String pc : DATARECORD_PANELS) {
            PanelRegistry.PanelDef def;
            try { def = registry.panel(pc); } catch (Exception e) { continue; }
            String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT t.[" + def.groupCol() + "] AS no, t.[" + (def.dateCol() == null ? def.groupCol() : def.dateCol()) + "] AS d "
                            + "FROM " + table + " t WHERE t.[文档编号] = ? AND ISNULL(t.asp_cancel,'N') <> 'Y' "
                            + "AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ? AND s.doc_no = t.["
                            + def.groupCol() + "] AND ISNULL(s.canceled,'N') = 'Y') ORDER BY t.id",
                    code, pc);
            for (Map<String, Object> r : rows) {
                String no = String.valueOf(r.get("no"));
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("panelCode", pc);
                m.put("panelName", def.name());
                m.put("docNo", no);
                m.put("docDate", r.get("d") == null ? "" : String.valueOf(r.get("d")));
                m.put("status", docStatusOf(pc, no).get("status"));
                out.add(m);
            }
        }
        return out;
    }

    /** 终止单完整行(前端展示用;无=null;含立项人姓名供一级审批按钮显隐判定) */
    public Map<String, Object> termRowOf(String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT t.id, t.doc_no, t.stage, t.reason, RTRIM(t.state) AS state, t.req_by, CONVERT(varchar(19), t.req_at, 120) AS req_at, "
                        + "t.p1_by, CONVERT(varchar(19), t.p1_at, 120) AS p1_at, t.p2_by, CONVERT(varchar(19), t.p2_at, 120) AS p2_at, "
                        + "ISNULL(a.[申请立项人], N'') AS initiator "
                        + "FROM yj_plan_term t LEFT JOIN rd_plan p ON p.[单据编号] = t.doc_no "
                        + "LEFT JOIN rd_approval a ON a.[文档编号] = p.[文档编号] "
                        + "WHERE t.panel_code='RD_PLAN' AND t.doc_no=?", no);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** 立项人登录账号(2026-09-12 锚定):优先取立项申请制单人 asp_user1(存在且启用的账号);
     *  无制单人时回退「申请立项人」姓名匹配 real_name。可能零个——严格口径:零个则一级审批挂起。 */
    private List<String> initiatorUsersOf(String planNo) {
        try {
            // 1) 账号锚定:asp_user1 本就是登录账号,与 yj_user 直连校验启用——不经姓名中转
            List<String> anchored = jdbc.queryForList(
                    "SELECT RTRIM(a.asp_user1) FROM rd_plan p JOIN rd_approval a ON a.[文档编号] = p.[文档编号] "
                            + "JOIN yj_user u ON u.username = RTRIM(a.asp_user1) "
                            + "WHERE p.[单据编号] = ? AND ISNULL(u.enabled, '1') = '1'", String.class, planNo);
            if (!anchored.isEmpty()) return anchored;
            // 2) 回退:历史数据 asp_user1 为空 → 姓名匹配
            List<String> names = jdbc.queryForList(
                    "SELECT a.[申请立项人] FROM rd_plan p JOIN rd_approval a ON a.[文档编号] = p.[文档编号] "
                            + "WHERE p.[单据编号] = ?", String.class, planNo);
            if (names.isEmpty() || names.get(0) == null || names.get(0).isBlank()) return List.of();
            return jdbc.queryForList(
                    "SELECT username FROM yj_user WHERE real_name = ? AND ISNULL(enabled, '1') = '1'", String.class, names.get(0));
        } catch (Exception e) {
            return List.of();
        }
    }

    /** 一级审批权限:当前用户必须是立项人账号(严格口径,管理员不代审) */
    private void requireInitiator(String planNo, String user) {
        if (!initiatorUsersOf(planNo).contains(user))
            throw new IllegalStateException("一级审批仅立项人（申请立项人）本人可操作");
    }

    private int parseStage(Object raw) {
        int stage;
        try { stage = Integer.parseInt(String.valueOf(raw)); } catch (NumberFormatException e) {
            throw new IllegalArgumentException("阶段序号无效:" + raw);
        }
        if (stage < 1 || stage > 10) throw new IllegalArgumentException("阶段序号须在 1~10 之间");
        return stage;
    }

    /**
     * 项目实施计划 → 项目进度查询 自动同步:
     * 读取 rd_plan 的阶段数据(计划内容/实际完成),计算进度摘要,
     * 更新 rd_progress_detail 中同名项目的「状态」「预计完成日期」字段。
     * 找不到同名行则静默跳过(需先在进度查询中添加该项目)。
     */
    private static final int RES_SKIPPED = 0, RES_INSERTED = 1, RES_UPDATED = 2;

    /**
     * 确保「项目进度查询」那张汇总单存在,返回单据编号(建不出来返回 null)。
     *
     * 背景(2026-10-19 用户报障「服务器上项目实施计划保存但是不上项目进度查询面板」):
     *   RD_PROGRESS 是**单单据**面板(所有项目行都挂在一张单下),原同步逻辑要求这张单
     *   **已经存在**才往里导;服务器上它一直是 0 张 ⇒ 实施计划保存多少次都导不进去。
     *   现在没有就自动建一张,单号走号池(prefix=LXJ,与手工建单同一套 FormNoService),
     *   文档编号沿用设计固定值 YJ-XS002(与既有的 LXJ2609040100 那张同值)。
     *   幂等:已有单据直接返回,不会重复建。
     */
    private String ensureProgressDoc() {
        List<Map<String, Object>> exists = jdbc.queryForList(
                "SELECT TOP 1 [单据编号] FROM rd_progress WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY [单据编号] DESC");
        if (!exists.isEmpty()) return str(exists.get(0).get("单据编号"));
        try {
            String no = formNoService.next("LXJ", currentUserName());
            jdbc.update("INSERT INTO rd_progress ([单据编号],[单据日期],[文档编号],[项目层级],asp_user1,asp_time1)"
                            + " VALUES (?,?,?,?,?,GETDATE())",
                    no, java.time.LocalDate.now().toString(), "YJ-XS002", "一级", currentUserName());
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .info("[RD_PLAN→RD_PROGRESS] 已自动建立项目进度查询汇总单 {}", no);
            return no;
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("[RD_PLAN→RD_PROGRESS] 建立汇总单失败: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 清理孤儿进度行 —— 删除联动(2026-10-19 用户口径:
     *   「只有对应的立项申请和项目实施计划删掉,才把对应的项目进度查询的对应数据删掉」)。
     *
     * 关联键:进度行的 [说明] / [项目编号] 存的是实施计划的**文档编号**(两列同值,见 syncPlanToProgress 注释)。
     * 判定:该文档编号在「未作废的实施计划」与「未作废的立项申请」里**都**找不到 ⇒ 这行没有源单据了,标记作废。
     *   (两个源任一还在就不动它 —— 与用户"两个都删掉才删"的表述一致。)
     * 用 asp_cancel='Y' 软删,与全库口径一致,可回溯;幂等。
     */
    private int pruneProgressRows() {
        try {
            int n = jdbc.update("UPDATE rd_progress_detail SET asp_cancel = 'Y'"
                    + " WHERE ISNULL(asp_cancel,'N') <> 'Y'"
                    + " AND ("
                    // ① 源单据没了:该项目编号在未作废的「实施计划」「立项申请」里都不存在了
                    // ⚠ 2026-10-30 用户报障「服务器上把立项申请和项目实施计划删掉了,现在还出现在
                    //   项目进度查询……而且删除不了」:作废/删除只写 yj_doc_status.canceled='Y',
                    //   **不动业务表 asp_cancel** ⇒ 只按 asp_cancel 判活时作废单仍算"源还在",
                    //   进度行永远清不掉。两条子查询都补上状态表过滤。
                    // ⚠ 判据必须带「[说明] = [项目编号]」:syncPlanToProgress 两个列写同值(=文档编号),
                    //   但四级行(syncTestDocsToProgress)的 [说明] 存的是「测试背景」文本、
                    //   [项目编号] 才是单据编号 —— 不加这个条件会把四级行当成孤儿全清掉。
                    + "   ((ISNULL([说明], N'') <> '' AND ISNULL([说明], N'') = ISNULL([项目编号], N'')"
                    + "     AND [说明] NOT IN ("
                    + "       SELECT p.[文档编号] FROM rd_plan p WHERE ISNULL(p.asp_cancel,'N') <> 'Y'"
                    + "         AND ISNULL(p.[文档编号],'') <> ''"
                    + "         AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = N'RD_PLAN'"
                    + "           AND s.doc_no = p.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')"
                    + "       UNION"
                    + "       SELECT a.[文档编号] FROM rd_approval a WHERE ISNULL(a.asp_cancel,'N') <> 'Y'"
                    + "         AND ISNULL(a.[文档编号],'') <> ''"
                    + "         AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = N'RD_APPROVAL'"
                    + "           AND s.doc_no = a.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')"
                    + "   ))"
                    // ①b 四级项目行 = 测试申请单同步来的 —— 2026-10-30 用户口径:
                    //     「测试申请单不在这个项目进度查询里面显示,那个不是在测试申请单的汇总里面显示吗?」
                    //     四级分支的源头是 RD_DOM_TEST,它自己的汇总面板就够了,不再进进度查询
                    //     ⇒ 旧版 syncTestDocsToProgress 生成的行走这条一律打作废。
                    //     判据用 asp_user1='sync'(那方法 INSERT 时硬编码的落库标记),
                    //     人工建的四级行(asp_user1 不是 sync)保留,避免误伤。
                    + "   OR ([项目层级] = N'四级' AND ISNULL(asp_user1,'') = 'sync'))"
                    // ② 或:所属进度单本身已作废/不存在(换过汇总单后的旧行)
                    //     ⇒ 否则旧行会以"源单据还在"逃过 ①,变成挂在死单上的孤儿
                    //     (2026-10-19 模拟服务器空库时实测:旧单 LXJ2609040100 软删了,它的行还活着)。
                    + "   OR NOT EXISTS (SELECT 1 FROM rd_progress p"
                    + "     WHERE p.[单据编号] = rd_progress_detail.[单据编号]"
                    + "       AND ISNULL(p.asp_cancel,'N') <> 'Y')"
                    + " )");
            if (n > 0) {
                org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                        .info("[RD_PLAN→RD_PROGRESS] 清理孤儿进度行 {} 行(源单据已删 / 所属汇总单已作废)", n);
            }
            return n;
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("[RD_PLAN→RD_PROGRESS] 清理孤儿行失败(不影响同步): {}", e.getMessage());
            return 0;
        }
    }

    /**
     * 全量实时导入:把全部(非作废)项目实施计划同步进「项目进度查询」那唯一一张单据。
     * 幂等,可反复调用;每次实施计划保存/审核/阶段完成都由它兜底,保证"归档了就一定在进度查询里"。
     */
    public Map<String, Object> syncAllPlansToProgress() {
        List<String> planNos = jdbc.queryForList(
                "SELECT p.[单据编号] FROM rd_plan p WHERE ISNULL(p.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_PLAN'"
                        + " AND s.doc_no = p.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')"
                        + " ORDER BY p.[单据编号]", String.class);
        int inserted = 0, updated = 0, skipped = 0;
        for (String no : planNos) {
            int r = syncPlanToProgress(no);
            if (r == RES_INSERTED) inserted++;
            else if (r == RES_UPDATED) updated++;
            else skipped++;
        }
        org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                .info("[RD_PLAN→RD_PROGRESS] 全量同步: 实施计划 {} 张, 新增 {} 行, 更新 {} 行, 跳过 {}",
                        planNos.size(), inserted, updated, skipped);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("实施计划数", planNos.size());
        out.put("新增行", inserted);
        out.put("更新行", updated);
        out.put("跳过", skipped);
        // ⚠ 四级项目(测试申请单 RD_DOM_TEST)**不进**项目进度查询 —— 2026-10-30 用户口径:
        //   「测试申请单不在这个项目进度查询里面显示,那个不是在测试申请单的汇总里面显示吗?」
        //   2026-09-30 的 syncTestDocsToProgress 已移除(它把测试单同步成四级进度行,
        //   导致「立项申请里没有单据、进度查询却多出 DT-xxx 行」);历史同步行由下面
        //   pruneProgressRows 的 ①b 分支清理,测试单自己的汇总面板就是 RD_DOM_TEST。
        // 删除联动(2026-10-19 用户口径):源单据(实施计划/立项申请)都删掉的,
        // 对应的进度行也随这一轮同步清掉;两个源任一还在就不动。
        out.put("清理孤儿行", pruneProgressRows());
        return out;
    }

    /**
     * 把一张项目实施计划导入/刷新到「项目进度查询」里的对应子项目行。
     *
     * 归并规则(2026-09-10 与用户确认):
     *   · 以实施计划的「项目名称」归到同一个项目下(界面上同名列会合并单元格)
     *   · 同一项目名称下的**每一张实施计划 = 一个子项目**,用「项目编号」区分
     *   · 「项目编号」取实施计划的**文档编号**(与立项申请一一对应)
     *   · 「子项目/尺寸」取对应立项申请的**滤芯/炭棒规格或结构**(经 文档编号 关联)
     *   · 「状态」= 该实施计划的阶段完成情况(界面点它弹窗看各阶段)
     *   · 「里程完成」= 有实际完成取最晚实际完成,否则取最后一个有内容阶段的计划完成
     *
     * 只写"系统列"(项目层级/子项目、尺寸/说明/项目负责/里程完成/状态),
     * **人工列(内容/项目级/实施进度/测试员/谁来批准/谁来检验/未批准原因)一律不碰。**
     *
     * @return RES_SKIPPED / RES_INSERTED / RES_UPDATED
     */
    private int syncPlanToProgress(String planNo) {
        // 一次取全:头字段 + 10 个阶段的三个字段(避免 10 次查询)
        StringBuilder sel = new StringBuilder("SELECT [项目名称],[项目定级],[负责人],[文档编号]");
        for (int i = 1; i <= 10; i++) {
            sel.append(",[阶段").append(i).append("_计划内容]");
            sel.append(",[阶段").append(i).append("_实际完成]");
            sel.append(",[阶段").append(i).append("_计划完成]");
        }
        // 2026-10-09 新增:同批把**立项申请**的字段一起取回(关联键 = 文档编号)——
        //   用户口径:项目定级取立项申请的等级;项目发起人取申请立项人;立项日期取立项申请的归档日期。
        sel.append(", (SELECT TOP 1 a.[项目等级] FROM rd_approval a WHERE a.[文档编号] = p.[文档编号]"
                + " AND ISNULL(a.asp_cancel,'N') <> 'Y') AS appr_level");
        sel.append(", (SELECT TOP 1 a.[申请立项人] FROM rd_approval a WHERE a.[文档编号] = p.[文档编号]"
                + " AND ISNULL(a.asp_cancel,'N') <> 'Y') AS appr_initiator");
        sel.append(", (SELECT TOP 1 CONVERT(nvarchar(19), s2.archived_at, 120) FROM rd_approval a"
                + " JOIN yj_doc_status s2 ON s2.panel_code = 'RD_APPROVAL' AND s2.doc_no = a.[单据编号]"
                + " WHERE a.[文档编号] = p.[文档编号] AND ISNULL(a.asp_cancel,'N') <> 'Y') AS appr_archived_at");
        // 2026-11-11 用户口径:「项目负责人要显示项目实施计划的负责人,这个负责人是谁填写的
        //   项目实施计划就是谁」⇒ 计划表头那格「负责人」空着时,回落到**这张计划是谁建的**
        //   (rd_plan.asp_user1 → yj_user.real_name,取不到名字就退回账号),不让进度表留空。
        //   为什么要回落:纸面「负责人」是手填格,现场大量单据建好就归档、那一格根本没填,
        //   于是项目进度查询的「项目负责人」整列空着(用户截图)。
        sel.append(", COALESCE(NULLIF((SELECT TOP 1 u.[real_name] FROM yj_user u"
                + " WHERE u.[username] = p.[asp_user1]), N''), p.[asp_user1]) AS plan_owner_by");
        sel.append(" FROM rd_plan p WHERE p.[单据编号] = ? AND ISNULL(p.asp_cancel,'N') <> 'Y'");
        sel.append(" AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_PLAN'"
                + " AND s.doc_no = p.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')");
        List<Map<String, Object>> rows = jdbc.queryForList(sel.toString(), planNo);
        if (rows.isEmpty()) return RES_SKIPPED;
        Map<String, Object> plan = rows.get(0);
        String projectName = str(plan.get("项目名称"));
        if (projectName == null || projectName.isBlank()) return RES_SKIPPED;

        int totalStages = 0, doneStages = 0, lastDoneStage = 0;
        String latestDone = null, lastPlanDue = null;
        // 2026-10-09:10 个阶段的计划内容**拼接成一段**写进进度表的「内容」列(用户口径)
        StringBuilder contentBuf = new StringBuilder();
        for (int i = 1; i <= 10; i++) {
            String content = str(plan.get("阶段" + i + "_计划内容"));
            if (content == null) continue;                 // 空阶段框不计入
            totalStages++;
            if (contentBuf.length() > 0) contentBuf.append("；");
            contentBuf.append("阶段").append(i).append("：").append(content);
            String planDue = str(plan.get("阶段" + i + "_计划完成"));
            if (planDue != null) lastPlanDue = planDue;    // 阶段号递增:最后取到的即最晚计划完成
            String done = str(plan.get("阶段" + i + "_实际完成"));
            if (done != null) {
                doneStages++;
                lastDoneStage = i;
                if (latestDone == null || done.compareTo(latestDone) > 0) latestDone = done;
            }
        }
        String status;
        if (totalStages == 0) status = "已立项";
        else if (doneStages == 0) status = "阶段已规划(" + totalStages + "个)";
        else if (doneStages >= totalStages) status = "全部完成(" + doneStages + "/" + totalStages + ")";
        else status = "进行中(完成" + doneStages + "/" + totalStages + ",至阶段" + lastDoneStage + ")";

        // 项目进度查询是"单单据面板":永远只往那一张单据里导。
        // ⚠ 2026-10-19 修(用户报障「服务器上项目实施计划保存但是不上项目进度查询面板」):
        //   原实现在这里"没有进度单就跳过",而服务器上 rd_progress 一直是 **0 张** ⇒
        //   实施计划怎么保存都导不进去,日志只留一行 warn(粗看像同步没实现)。
        //   改成:没有就**自动建那张汇总单**(单号走号池 LXJ,文档编号沿用设计值 YJ-XS002)。
        String progressNo = ensureProgressDoc();
        if (progressNo == null) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("[RD_PLAN→RD_PROGRESS] 无法建立项目进度查询汇总单,跳过导入 项目={}", projectName);
            return RES_SKIPPED;
        }

        String planDocNo = str(plan.get("文档编号"));            // ← 项目编号(每张计划不同)
        // 2026-10-09 用户口径:项目定级取**立项申请的等级**(定级在立项上做、且定了不能改);
        //   立项里取不到才退回实施计划自己的参照带入值。
        String level = str(plan.get("appr_level"));
        if (level == null || level.isBlank()) level = str(plan.get("项目定级"));
        // 「项目负责人」= 计划的负责人;那格空着就按"谁填写的实施计划就是谁"回落制单人
        String owner = str(plan.get("负责人"));
        if (owner == null) owner = str(plan.get("plan_owner_by"));
        String due = latestDone != null ? latestDone : lastPlanDue;
        String initiator = str(plan.get("appr_initiator"));       // → 进度表「项目发起人」
        String startDate = str(plan.get("appr_archived_at"));     // → 进度表「立项日期」= 立项申请的归档日期
        String contentText = contentBuf.length() == 0 ? null : contentBuf.toString();  // → 进度表「内容」
        String spec = specFromApproval(planDocNo);               // ← 子项目/尺寸
        if (spec == null) spec = planDocNo != null ? planDocNo : projectName;
        final String projNo = planDocNo != null ? planDocNo : "";

        // 2026-09-18(Phase 2 · RD_PROGRESS 18 列重构)写入口径:
        //   · 数据键一律用**旧物理列**:[项目层级](=设计「项目定级」)/[项目负责](=设计「项目负责人」)/
        //     [里程完成](=设计「预计完成日期」)/[说明](=设计「项目编号」的匹配键)
        //     —— 前端 progressColumns.js 的 key、Excel 导入导出、ProgressControlSheet 的
        //     `K[label]` 全部指向这些旧列名(2026-09-18 决策:col_name 永不改,改则历史单据数据键全丢)。
        //   · [说明] 必须与 [项目编号] 写同值,否则 UPDATE 的 `ISNULL([说明],N'')=?` 匹配不上
        //     → 每轮都会重复 INSERT 新行(踩过)。
        //   · [实施进度] 不写:它改由手填承载「立项日期」。
        //   ⚠ 2026-09-22 更正:此前本方法的 SQL **同时**写 [项目负责人]/[预计完成日期](与上一行注释
        //     宣称的"只写新列"不符),同一事实两个物理列各存一份,COALESCE 参数为 NULL 时必然分叉;
        //     现改为只写旧列,那批无人读的新列由 migrate-rd-progress-drop-orphan-cols.sql 删除。
        int n = jdbc.update("UPDATE rd_progress_detail SET [项目层级] = COALESCE(?, [项目层级]),"
                        + " [子项目/尺寸] = ?, [项目负责] = COALESCE(?, [项目负责]),"
                        + " [里程完成] = COALESCE(?, [里程完成]), [状态] = ?,"
                        + " [内容] = COALESCE(?, [内容]), [项目级] = COALESCE(?, [项目级]),"
                        + " [实施进度] = COALESCE(?, [实施进度])"
                        + " WHERE [单据编号] = ? AND [项目名称] = ? AND ISNULL([说明], N'') = ?"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y'",
                level, spec, owner, due, status, contentText, initiator, startDate,
                progressNo, projectName, projNo);
        if (n > 0) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .info("[RD_PLAN→RD_PROGRESS] 更新 {} 行, 项目={}, 子项目={}, 状态={}", n, projectName, spec, status);
            return RES_UPDATED;
        }
        jdbc.update("INSERT INTO rd_progress_detail ([单据编号], [项目名称], [项目层级], [子项目/尺寸], [说明], [项目编号],"
                        + " [项目负责], [里程完成], [状态], [内容], [项目级], [实施进度], asp_user1, asp_time1)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE())",
                progressNo, projectName, level, spec, projNo, projNo, owner, due, status,
                contentText, initiator, startDate, currentUserName());
        org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                .info("[RD_PLAN→RD_PROGRESS] 新增 1 行, 进度单={}, 项目={}, 子项目={}, 状态={}", progressNo, projectName, spec, status);
        return RES_INSERTED;
    }

    /** 立项申请表的「滤芯/炭棒规格或结构」:作为进度查询里子项目的区分标识 */
    private String specFromApproval(String approvalDocNo) {
        if (approvalDocNo == null || approvalDocNo.isBlank()) return null;
        List<String> v = jdbc.queryForList(
                "SELECT [滤芯炭棒规格或结构] FROM rd_approval WHERE [文档编号] = ?", String.class, approvalDocNo);
        return v.isEmpty() ? null : str(v.get(0));
    }

    private static String str(Object o) {
        return o == null || String.valueOf(o).isBlank() ? null : String.valueOf(o).trim();
    }

    /**
     * 目标面板「来源单据 / 来源单号」两列的**字段标签** —— 按列名反查,不写死标签。
     * 通用保存按标签映射列,查不到标签的键会被静默丢弃:2026-11-11 起采购入库单把这两列的
     * 显示名正名为「来源」「来源单号」(tools/migrate-purchase-in-source-20261111.sql),
     * 其余面板仍叫「来源单据」,故这里不能写死。
     */
    private static String colLabel(PanelRegistry.PanelDef def, String col, String fallback) {
        if (def == null) return fallback;
        PanelRegistry.FieldDef f = def.byCol(col);
        return f == null ? fallback : f.label();
    }

    private int COL_LENGTH(String table, String col) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                Integer.class, table, col);
        return n == null ? 0 : n;
    }

    // ══════════ 库存移动加权成本 ══════════

    /** 库存三报表(都读 inv_cost_ledger 的成本),支持手工全量重算。 */
    private static final List<String> INV_COST_PANELS = List.of("STOCK_LEDGER", "STOCK_SUMMARY", "STOCK_BALANCE");

    /**
     * 出入库单据审核/弃审后重算成本。
     * 面板集合与 {@link StockLedgerService#postsStock} 同源(那 8 类正是 v_stock_movement 的来源),
     * 非库存单据不触发。全量重算而非按分区:单据可能改动了仓库/存货编码,
     * 旧分区行不会被范围 DELETE 清掉(见 InvCostService#recalc 注释)。
     */
    private void recalcInvCostIfStockDoc(String panelCode) {
        if (StockLedgerService.postsStock(panelCode)) invCost.recalcAll();
    }

    /** 「重算成本」按钮:全量重算移动加权成本物化表(审核钩子之外的兜底:金蝶同步等旁路写入不走审核动作)。 */
    private Map<String, Object> recalcInvCost(PanelRegistry.PanelDef def) {
        if (!INV_COST_PANELS.contains(def.code())) throw new IllegalStateException("该面板不支持重算成本");
        int rows = invCost.recalcAll();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("重算行数", rows);
        return out;
    }
    /** 报表弹窗联动选项(台账/库存状况):仓库/存货互相约束——选项=对应视图真实存在的组合,
     *  选了存货→仓库只列该存货有流水的仓;选了仓库→存货只列该仓有流水的存货。
     *  2026-09-21:「选项以基础资料为准」——选项再与 仓库档案(bs_wh)/存货档案(bs_inv)取交集,
     *  即 档案 ∩ 有流水。未建档的值(台账里 CK01原料仓 等)不再出现在选项里,
     *  查询弹窗据此把「当前存货在档案仓里没有流水」的仓置灰,并自动清掉换仓后无流水的存货。
     *  2026-09-28:**级联过滤改按编码匹配**(用户指正):名称会重名/改名/带尾空格,编码是稳定键——
     *  ①收窄入参优先 仓库编码/存货编码(名称兜底,兼容旧调用);②交集按编码对(bs_wh.仓库编码/
     *  bs_inv.存货编码,比名称对照更稳);③返回码名对 [{仓库编码,仓库}] 供前端按码绑定条件。
     *  补充实测:bs_inv 重名严重(「端盖」24 码 /「PP棉」18 码),按名称收窄会把同名异码整批放进
     *  候选;弹窗的 仓库/存货 参照同步改绑编码(formData 收发编码)。存货编码的 '(未填存货)'
     *  哨兵值排除;未建档仓在视图里 仓库编码 为 NULL,天然被 EXISTS 交集滤掉。
     *  参照绑定编码的**库侧**改动见 migrate-ledger-code-filter.sql(yj_field ref_field 改绑编码)。
     *  注意:内层 EXISTS 必须用外层别名限定编码列(bs_wh/bs_inv 存在同名 编码 列,否则内层遮蔽外层)。 */
    private Map<String, Object> ledgerRefOptions(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String view = switch (def.code()) {
            case "STOCK_LEDGER" -> "v_stock_ledger";
            case "STOCK_BALANCE" -> "v_stock_balance";
            default -> null;
        };
        if (view == null) throw new IllegalStateException("仅库存台账/库存状况表支持联动选项");
        String whCode = optionalText(formData, "仓库编码");
        String itemCode = optionalText(formData, "存货编码");
        String whName = optionalText(formData, "仓库");     // 名称兜底(旧前端兼容)
        String itemName = optionalText(formData, "存货");
        // 收窄谓词(作用于 EXISTS 的内层行 m,编码优先;码空才按名称,兼容旧调用。
        // 两视图 编码列覆盖率 100%,正常路径都走编码)
        String itemPred = !itemCode.isBlank() ? "m.存货编码 = N'" + itemCode.replace("'", "''") + "'"
                : (!itemName.isBlank() ? "RTRIM(m.存货) = N'" + itemName.replace("'", "''") + "'" : null);
        String whPred = !whCode.isBlank() ? "m.仓库编码 = N'" + whCode.replace("'", "''") + "'"
                : (!whName.isBlank() ? "RTRIM(m.仓库) = N'" + whName.replace("'", "''") + "'" : null);
        // RTRIM:源列可能带尾随空格(nchar/手工导入),选项须干净值回传才能精确匹配。
        // 口径:选项只来自 编码与名称都非空 的行——无编码的行没法按码绑定,无名称的行没法回显。
        List<Map<String, Object>> whs = jdbc.queryForList(
                "SELECT DISTINCT RTRIM(v.仓库编码) AS code, RTRIM(v.仓库) AS name FROM " + view + " v"
                + " WHERE v.仓库编码 IS NOT NULL AND RTRIM(v.仓库编码) <> N''"
                + " AND v.仓库 IS NOT NULL AND RTRIM(v.仓库) <> N'' AND v.仓库 NOT LIKE N'(未填%'"
                + (itemPred == null ? "" : " AND EXISTS (SELECT 1 FROM " + view + " m WHERE m.仓库编码 = v.仓库编码 AND " + itemPred + ")")
                + " AND EXISTS (SELECT 1 FROM bs_wh w WHERE RTRIM(w.仓库编码) = RTRIM(v.仓库编码)"
                + "           AND ISNULL(w.asp_cancel,'N') <> 'Y')"
                + " ORDER BY 1");
        List<Map<String, Object>> items = jdbc.queryForList(
                "SELECT DISTINCT RTRIM(v.存货编码) AS code, RTRIM(v.存货) AS name FROM " + view + " v"
                + " WHERE v.存货编码 IS NOT NULL AND RTRIM(v.存货编码) <> N''"
                + " AND v.存货 IS NOT NULL AND RTRIM(v.存货) <> N''"
                + " AND v.仓库编码 IS NOT NULL AND RTRIM(v.仓库编码) <> N''"
                + " AND v.仓库 NOT LIKE N'(未填%'"
                + (whPred == null ? "" : " AND EXISTS (SELECT 1 FROM " + view + " m WHERE m.存货编码 = v.存货编码 AND " + whPred + ")")
                + " AND EXISTS (SELECT 1 FROM bs_inv i WHERE RTRIM(i.存货编码) = RTRIM(v.存货编码)"
                + "           AND ISNULL(i.asp_cancel,'N') <> 'Y')"
                + " ORDER BY 1");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("仓库列表", whs.stream().map(r -> Map.of("仓库编码", r.get("code"), "仓库", r.get("name"))).toList());
        out.put("存货列表", items.stream().map(r -> Map.of("存货编码", r.get("code"), "存货", r.get("name"))).toList());
        return out;
    }

    /**
     * 支持转ERP 的面板 → 单据头表(**唯一真源**)。
     *
     * <p>为什么收成一张表:这三件事原先各写了一份面板清单,只要有一处漏更新,后果都是"这张单的转ERP 坏掉":
     * <ol>
     *   <li>转ERP 白名单({@link #pushToErp} / {@link #listPushableErp});</li>
     *   <li>批量转ERP 的取数表;</li>
     *   <li>**弃审时清 是否已转ERP/ERP单号/操作人/时间**({@code unaudit}) ——
     *       这一处漏了就会出现「弃审重审后点转ERP 仍被'已转'守卫挡住」,
     *       也就是用户 2026-11-12 明确要的「弃审后重新审核要可以重新转ERP(MES 改错、ERP 重新同步)」失效。</li>
     * </ol>
     * 新增转ERP 面板时**只改这一处**,三处自动跟随。
     */
    private static final Map<String, String> ERP_HEAD_TABLE = Map.of(
            "PURCHASE_IN", "bd_purchase_in",
            "SALE_OUT", "bd_sale_out",
            "PU_ORDER", "bd_pu_order",
            "MATERIAL_OUT", "bd_material_out",
            "FINISH_IN", "bd_finish_in",
            "OTHER_IN", "bd_other_in",
            "OTHER_OUT", "bd_other_out",
            // 2026-10-19《10.19 问题》第 8 条:暂收退料单接转ERP(金蝶「采购退货单」pur_ret)
            "QC_RETURN", "qc_return",
            // 2026-11-13 补齐两张金蝶有、MES 没有的退货类单据(用户口径「补齐这两个单,并且测试转erp」):
            //   销售退货单 → 金蝶「销售退货单」sal_in_bound;生产退料单 → 金蝶「生产退料单」inv_pick_ret
            "SALE_IN", "bd_sale_in",
            "MATERIAL_RET", "bd_material_ret");

    /** 支持转ERP 的面板清单(= {@link #ERP_HEAD_TABLE} 的键) */
    private static boolean supportsErp(String panelCode) {
        return ERP_HEAD_TABLE.containsKey(panelCode);
    }

    /** 转ERP 白名单文案(2026-11-13 起含销售退货单/生产退料单):只在这两处抛错时使用,避免文案与清单脱节 */
    private static final String ERP_UNSUPPORTED_MSG =
            "仅采购订单/采购入库/销售出库/材料出库/产品入库/其他入库/其他出库/暂收退料单/销售退货单/生产退料单支持转ERP";

    private Map<String, Object> listPushableErp(PanelRegistry.PanelDef def) {
        if (!supportsErp(def.code()))
            throw new IllegalStateException(ERP_UNSUPPORTED_MSG);
        String tbl = ERP_HEAD_TABLE.get(def.code());
        // 生产领料单没有 客户/供应商 列(领料是内部单据),往来单位取「领用人」
        // 产品入库单(2026-10-14 接入转ERP)是生产完工入库,同样无 客户/供应商 列,往来单位取「经手人」
        // 其他入库单=供应商往来;其他出库单=内部领用,往来单位取「经手人」
        // 暂收退料单=退给供应商,头上有「供应商」(名称)列 ⇒ 走默认「供应商」
        String partnerCol = "SALE_OUT".equals(def.code()) || "SALE_IN".equals(def.code()) ? "客户"
                : "MATERIAL_OUT".equals(def.code()) ? "领用人"
                : "FINISH_IN".equals(def.code()) || "OTHER_OUT".equals(def.code()) ? "经手人" : "供应商";
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT h.单据编号, h.单据日期, h." + partnerCol + " AS 往来单位, h." + partnerCol + " AS partner" +
                " FROM " + tbl + " h" +
                " INNER JOIN yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.单据编号 AND s.shr IS NOT NULL" +
                " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'" +
                " AND ISNULL(h.是否已转ERP, N'否') <> N'是'" +
                " ORDER BY h.单据编号 DESC", def.code());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", rows);
        out.put("count", rows.size());
        return out;
    }

    /** 转ERP:已审核+未转过的采购入库/销售出库/材料出库/产品入库/其他入库/其他出库/暂收退料单 → 推金蝶,回写ERP单号 */
    private Map<String, Object> pushToErp(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!supportsErp(def.code()))
            throw new IllegalStateException(ERP_UNSUPPORTED_MSG);
        String docNo = String.valueOf(formData.getOrDefault("编号", formData.getOrDefault("单据编号", "")));
        if (docNo.isBlank()) throw new IllegalArgumentException("缺少单据编号");
        String operator = currentUserName();
        try {
            return kingdeePush.pushDocument(def.code(), docNo, operator);
        } catch (Exception e) {
            throw new RuntimeException("转ERP失败: " + e.getMessage(), e);
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // 检验数据记录（自制）QC_SELF_INSP_REC：审批 → 产成品入库单 / 不合格品处理单(自制物料)
    //   (2026-12-04 用户口径;唯一契约 _scratch/selfmade-insp-20261204/SPEC.md §3.2/§3.3/§3.4)
    //
    // 链路:
    //   自制料制程记录(RD_SELFMADE)
    //     --保存--> 检验数据记录（自制）(QC_SELF_INSP_REC)
    //               (PxController 在 callButton **事务提交之后**调 SelfmadeInspService.ensureRecord,
    //                失败只 log.warn,绝不影响录入保存 —— 下次保存同一张单幂等补上)
    //     --审核/审批通过--> 合格数量>0        ⇒ 产成品入库单(FINISH_IN)草稿,实收数量=合格数量
    //                       检验结论=不合格    ⇒ 不合格品处理单(自制物料)(QC_BHZ)草稿
    // 两条互不影响(让步接收时两张都出)。幂等:回填单号存活 或 form_flow_link ACTIVE 即跳过,
    // 重审/二级审批都不会生第二张;下游被作废(链路 RELEASED)后可重新生成。
    //
    // ⚠ 生成的草稿一律 markSaved=false(与来料链同一口径):草稿由仓库/品质补充完善后再自己审核,
    //   本服务不替任何人审核,也不动库存。
    // ══════════════════════════════════════════════════════════════════════

    /**
     * 检验数据记录（自制）审核/审批通过 → 合格数量>0 时自动生成**一张产成品入库单(FINISH_IN)草稿**。
     *
     * <p>字段口径(用户口径 §1.7):
     * 头 = 单据日期今天 / 业务类型=其他入库 / 入库类别=自制加工入库 / 经手人=当前操作人姓名 /
     *     备注带来源(记录单号 + 自制物料 + 主批次 + 合格数量);**不写外部单据号**;
     * 行 = 产品编码/产品名称/规格型号(按物料编码查 bs_inv) / 批号=物料批次(主批次) /
     *     实收数量=合格数量 / 计量单位(记录优先,空则 bs_inv);**仓库留空**(由仓库审核时自己选)。
     *
     * <p>幂等:① 记录「入库单号」存活(且目标单不是已作废)⇒ 跳过;② 已有 ACTIVE 链
     * QC_SELF_INSP_REC→FINISH_IN ⇒ 跳过(回填列被清过也兜得住)。
     */
    private void selfmadeInspInbound(String panelCode, String no, String user) {
        if (!"QC_SELF_INSP_REC".equals(panelCode)) return;
        List<Map<String, Object>> recs = jdbc.queryForList(
                "SELECT id, ISNULL(物料名称, N'') AS 物料名称, ISNULL(物料编码, N'') AS 物料编码,"
                        + " ISNULL(主批次, N'') AS 主批次, ISNULL(物料批次, N'') AS 物料批次,"
                        + " ISNULL(计量单位, N'') AS 计量单位, 合格数量, ISNULL(入库单号, N'') AS 入库单号"
                        + " FROM qc_self_insp_rec WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (recs.isEmpty()) return;
        Map<String, Object> rec = recs.get(0);
        BigDecimal pass = decimalOf(rec.get("合格数量"));
        if (pass == null || pass.signum() <= 0) return;             // 合格数量>0 才入库(空/0 一律不生单)
        // 幂等①:记录上已有活着的入库单号
        String existed = nz(rec.get("入库单号"));
        if (!existed.isEmpty() && !"已作废".equals(String.valueOf(docStatusOf("FINISH_IN", existed).get("status")))) return;
        // 幂等②:链路已 ACTIVE(回填列被清过也能兜住)
        Integer linked = jdbc.queryForObject(
                "SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='QC_SELF_INSP_REC' AND source_form_no=?"
                        + " AND target_panel_code='FINISH_IN' AND link_status='ACTIVE'", Integer.class, no);
        if (linked != null && linked > 0) return;
        String matCode = nz(rec.get("物料编码"));
        // 物料编码为空 ⇒ 生不出入库行(产品编码是入库单的主键级字段),按可读异常挡住审批,
        // 让人回去把物料编码补上 —— 静默跳过会变成"审批过了但没有入库单",更难查。
        if (matCode.isEmpty()) {
            throw new IllegalStateException("检验数据记录（自制）" + no
                    + " 的物料编码为空，无法生成产成品入库单，请先补物料编码再审批");
        }
        String matName = nz(rec.get("物料名称"));
        String mainBatch = nz(rec.get("主批次"));
        if (mainBatch.isEmpty()) mainBatch = nz(rec.get("物料批次"));   // 物料批次 建单时=主批次,兜底
        String unit = nz(rec.get("计量单位"));
        String spec = "";
        try {
            List<Map<String, Object>> invs = jdbc.queryForList(
                    "SELECT ISNULL(规格型号, N'') AS 规格型号, ISNULL(计量单位, N'') AS 计量单位"
                            + " FROM bs_inv WHERE 存货编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", matCode);
            if (!invs.isEmpty()) {
                spec = nz(invs.get(0).get("规格型号"));
                if (unit.isEmpty()) unit = nz(invs.get(0).get("计量单位"));
            }
        } catch (RuntimeException e) {
            log.warn("[QC_SELF_INSP_REC] {} 读商品档案失败(规格型号/计量单位留空,不影响生单):{}", no, e.getMessage());
        }
        PanelRegistry.PanelDef fiDef = registry.panel("FINISH_IN");
        if (fiDef == null) throw new IllegalStateException("面板 FINISH_IN 未登记，无法生成产成品入库单");
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("单据日期", LocalDate.now().toString());
        head.put("业务类型", "其他入库");
        head.put("入库类别", "自制加工入库");
        String handler = realNameOf(user);
        if (!handler.isBlank()) head.put("经手人", handler);
        head.put("备注", "由检验数据记录（自制）" + no + " 自动生成；自制物料 " + matName
                + "；主批次 " + mainBatch + "；合格 " + trimZero(pass.doubleValue()));
        // ⚠ 不写「外部单据号」:那是金蝶同步/转ERP 的锚点,自动草稿不该占它(用户口径 §1.7)
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("产品编码", matCode);
        line.put("产品名称", matName);
        if (!spec.isEmpty()) line.put("规格型号", spec);
        // 批号列的**标签**按物理列反查(产成品入库单的标签是「批次号」,不是「批号」——
        // 与 batchLabelOf 同一口径,两账套/多血统都成立)
        String batchLabel = batchLabelOf(fiDef);
        if (batchLabel == null) {
            log.warn("[QC_SELF_INSP_REC] FINISH_IN 找不到映射到「批号」列的标签(批号/批次号)，主批次 {} 未写入", mainBatch);
        } else if (!mainBatch.isEmpty()) {
            line.put(batchLabel, mainBatch);
        }
        line.put("实收数量", pass);
        if (!unit.isEmpty()) line.put("计量单位", unit);
        // 仓库刻意留空(用户口径:草稿由仓库补充完善后再审核)
        head.put("detail", Map.of(fiDef.tabKey(), List.of(line)));
        Map<String, Object> saved = save(fiDef, head, false);
        String fiNo = String.valueOf(saved.get("编号"));
        // 回填 + 链路(行键 = 记录单号#记录行 id;目标行键 = 入库单号#入库行 id)
        List<Integer> lineIds = jdbc.queryForList(
                "SELECT id FROM bl_finish_in WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                Integer.class, fiNo);
        String targetLineKey = lineIds.isEmpty() ? null : fiNo + "#" + lineIds.get(0);
        jdbc.update("UPDATE qc_self_insp_rec SET 入库单号 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                + " WHERE 单据编号 = ?", fiNo, user, no);
        jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                        + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                        + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                        + " VALUES ('QC_SELF_INSP_REC', ?, ?, 'FINISH_IN', ?, ?, ?, ?, ?, ?, NULL, 'ACTIVE', ?)",
                no, no + "#" + rec.get("id"), fiNo, targetLineKey, matCode, pass, pass,
                mainBatch.isEmpty() ? null : mainBatch, user);
        log.info("[QC_SELF_INSP_REC] {} → 产成品入库单 {} 草稿(实收 {}, 批号 {}, 物料 {} / {})",
                no, fiNo, trimZero(pass.doubleValue()), mainBatch, matCode, matName);
        // 消息:自动生成的草稿入库单 → 仓库审核一条「请补充完善后再审核」(草稿不进门户待办)
        notifyAutoDraft("FINISH_IN", fiNo, no, user);
    }

    /**
     * 检验数据记录（自制）审核/审批通过 → 「检验结论=不合格」时自动生成**一张不合格品处理单
     * (自制物料)(QC_BHZ)草稿**。
     *
     * <p>字段口径(用户口径 §1.8):单据日期今天 / 物料名称·物料编码·物料批次(=主批次) /
     * 生产数量=送检数量(空则 合格+不合格) / 问题来源=制程 / 问题描述=处理意见(空则 检验结论) /
     * 备注=由检验数据记录（自制）<单号> 自动生成 / 检验数据记录单号=<ZZJY 单号>。
     *
     * <p>幂等:① 记录「不合格品处理单号」存活(且不是已作废)⇒ 跳过;② ACTIVE 链
     * QC_SELF_INSP_REC→QC_BHZ ⇒ 跳过。与入库互不影响(让步接收时两张都出)。
     */
    private void selfmadeInspNg(String panelCode, String no, String user) {
        if (!"QC_SELF_INSP_REC".equals(panelCode)) return;
        List<Map<String, Object>> recs = jdbc.queryForList(
                "SELECT id, ISNULL(检验结论, N'') AS 检验结论, ISNULL(物料名称, N'') AS 物料名称,"
                        + " ISNULL(物料编码, N'') AS 物料编码, ISNULL(主批次, N'') AS 主批次,"
                        + " ISNULL(物料批次, N'') AS 物料批次, ISNULL(处理意见, N'') AS 处理意见,"
                        + " 送检数量, 合格数量, 不合格数量, ISNULL(不合格品处理单号, N'') AS 不合格品处理单号"
                        + " FROM qc_self_insp_rec WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (recs.isEmpty()) return;
        Map<String, Object> rec = recs.get(0);
        if (!"不合格".equals(nz(rec.get("检验结论")))) return;       // 只对「不合格」进处理单
        // 幂等①:记录上已有活着的处理单号
        String existed = nz(rec.get("不合格品处理单号"));
        if (!existed.isEmpty() && !"已作废".equals(String.valueOf(docStatusOf("QC_BHZ", existed).get("status")))) return;
        // 幂等②:链路已 ACTIVE
        Integer linked = jdbc.queryForObject(
                "SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='QC_SELF_INSP_REC' AND source_form_no=?"
                        + " AND target_panel_code='QC_BHZ' AND link_status='ACTIVE'", Integer.class, no);
        if (linked != null && linked > 0) return;
        PanelRegistry.PanelDef bhzDef = registry.panel("QC_BHZ");
        if (bhzDef == null) throw new IllegalStateException("面板 QC_BHZ 未登记，无法生成不合格品处理单");
        String matName = nz(rec.get("物料名称"));
        String matCode = nz(rec.get("物料编码"));
        String mainBatch = nz(rec.get("主批次"));
        if (mainBatch.isEmpty()) mainBatch = nz(rec.get("物料批次"));
        BigDecimal send = decimalOf(rec.get("送检数量"));
        // 生产数量 = 送检数量;为空则 合格+不合格(两格都空 ⇒ 0)
        BigDecimal prodQty = send;
        if (prodQty == null) {
            BigDecimal p = decimalOf(rec.get("合格数量"));
            BigDecimal f = decimalOf(rec.get("不合格数量"));
            prodQty = (p == null ? BigDecimal.ZERO : p).add(f == null ? BigDecimal.ZERO : f);
        }
        String disposal = nz(rec.get("处理意见"));
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("单据日期", LocalDate.now().toString());
        head.put("物料名称", matName);
        head.put("物料编码", matCode);
        if (!mainBatch.isEmpty()) head.put("物料批次", mainBatch);
        head.put("生产数量", prodQty);
        head.put("问题来源", "制程");                                  // 自制料 = 制程问题(字典只有 制程/成品)
        head.put("问题描述", disposal.isEmpty() ? nz(rec.get("检验结论")) : disposal);
        head.put("备注", "由检验数据记录（自制）" + no + " 自动生成");
        // 检验数据记录单号 = 回填/追溯锚点(QUALITY 纸面「品质部意见」旁的可点链接)。
        // 列由 migrate-selfmade-insp-rec-20261204.sql 加;迁移没跑时只 warn 不回填,不阻断生单。
        boolean hasRecCol = bhzDef.byLabel("检验数据记录单号") != null
                && COL_LENGTH("qc_bhz", "检验数据记录单号") > 0;
        if (hasRecCol) {
            head.put("检验数据记录单号", no);
        } else {
            // AGENTS §5①:包了 try/catch / 条件跳过的写库动作,失败必须带 面板 / 单号 / 列 / 原因
            log.warn("[QC_SELF_INSP_REC] 面板 QC_BHZ 缺字段「检验数据记录单号」或 qc_bhz.检验数据记录单号 列不存在"
                    + "(迁移未跑),记录 {} 生成的处理单未回填该列", no);
        }
        Map<String, Object> saved = save(bhzDef, head, false);
        String ngNo = String.valueOf(saved.get("编号"));
        jdbc.update("UPDATE qc_self_insp_rec SET 不合格品处理单号 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                + " WHERE 单据编号 = ?", ngNo, user, no);
        BigDecimal fail = decimalOf(rec.get("不合格数量"));
        jdbc.update("INSERT INTO form_flow_link (source_panel_code, source_form_no, source_line_key,"
                        + " target_panel_code, target_form_no, target_line_key, inventory_code,"
                        + " source_quantity, linked_quantity, batch_no, batch_id, link_status, create_by)"
                        + " VALUES ('QC_SELF_INSP_REC', ?, ?, 'QC_BHZ', ?, NULL, ?, ?, ?, ?, NULL, 'ACTIVE', ?)",
                no, no + "#" + rec.get("id"), ngNo, matCode, prodQty, fail,
                mainBatch.isEmpty() ? null : mainBatch, user);
        log.info("[QC_SELF_INSP_REC] {} → 不合格品处理单(自制物料) {} 草稿(生产数量 {}, 不合格 {})",
                no, ngNo, trimZero(prodQty.doubleValue()),
                fail == null ? "0" : trimZero(fail.doubleValue()));
        notifyAutoDraft("QC_BHZ", ngNo, no, user);
    }

    /**
     * 检验数据记录（自制）弃审联动(2026-12-04):由它自动生成的产成品入库单 / 不合格品处理单(自制物料)
     * 在**草稿/修改中**时一并作废(释放占用、清回填),否则拒绝弃审并提示先弃审下游单。
     *
     * <p>与 {@link #inspRecUnauditCascade}(来料那条)同一口径:防止「记录退回去了、入库单还挂着」——
     * 那张草稿一旦被仓库审核就记了库存,再回头弃审记录就对不上了。
     */
    private void selfmadeInspUnauditCascade(String panelCode, String no, String user) {
        if (!"QC_SELF_INSP_REC".equals(panelCode)) return;
        voidSelfmadeDownstream(no, "FINISH_IN", "入库单号", "产成品入库单", user);
        voidSelfmadeDownstream(no, "QC_BHZ", "不合格品处理单号", "不合格品处理单(自制物料)", user);
    }

    /**
     * 弃审联动的单边实现:目标单在草稿/修改中 ⇒ 作废 + 清回填;已审核/审批中 ⇒ 抛错挡弃审;
     * 目标单已不存在/已作废 ⇒ 只清回填。
     *
     * @param targetPanel 下游面板编码(FINISH_IN / QC_BHZ)
     * @param backfillCol 记录上的回填列(物理列名,写死在此处两个调用点)
     */
    private void voidSelfmadeDownstream(String no, String targetPanel, String backfillCol,
                                        String label, String user) {
        PanelRegistry.PanelDef targetDef = registry.panel(targetPanel);
        if (targetDef == null) return;
        java.util.Set<String> targets = new java.util.LinkedHashSet<>(jdbc.queryForList(
                "SELECT DISTINCT target_form_no FROM form_flow_link WHERE source_panel_code='QC_SELF_INSP_REC'"
                        + " AND source_form_no=? AND target_panel_code=? AND link_status='ACTIVE'",
                String.class, no, targetPanel));
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(" + backfillCol + ", N'') AS v FROM qc_self_insp_rec WHERE 单据编号 = ?", no);
        if (!rows.isEmpty()) {
            String v = nz(rows.get(0).get("v"));
            if (!v.isEmpty()) targets.add(v);
        }
        boolean touched = false;
        for (String targetNo : targets) {
            if (targetNo == null || targetNo.isBlank()) continue;
            String headTable = targetDef.headTable();
            Integer alive = (headTable == null || headTable.isBlank()) ? 0 : jdbc.queryForObject(
                    "SELECT COUNT(*) FROM " + headTable + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Integer.class, targetNo);
            String st = String.valueOf(docStatusOf(targetPanel, targetNo).get("status"));
            if (alive == null || alive == 0 || "已作废".equals(st)) {
                touched = true;                                   // 已经不在了:清回填即可
                continue;
            }
            if ("草稿".equals(st) || "修改中".equals(st)) {
                voidDoc(targetDef, targetNo, user);
                touched = true;
            } else {
                throw new IllegalStateException("检验数据记录（自制）生成的" + label + " " + targetNo
                        + " 已" + st + "，请先弃审该单据再弃审本记录");
            }
        }
        if (touched) {
            jdbc.update("UPDATE qc_self_insp_rec SET " + backfillCol + " = NULL, asp_user2 = ?, asp_time2 = GETDATE()"
                    + " WHERE 单据编号 = ?", user, no);
        }
    }

    /** 修改预警数量(库存状况行内编辑):空值=清空行级阈值,回退全局阈值100 */
    private Map<String, Object> updateStockWarn(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"STOCK_STATUS".equals(def.code())) throw new IllegalStateException("仅库存状况面板支持修改预警数量");
        String idRaw = requiredText(formData, "id");
        int id;
        try {
            id = Integer.parseInt(idRaw);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("库存行标识无效");
        }
        String v = optionalText(formData, "预警数量");
        Double warn = null;
        if (!v.isBlank()) {
            try {
                warn = Double.parseDouble(v);
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("预警数量必须是数字");
            }
        }
        int n = jdbc.update("UPDATE kucun SET [预警数量] = ?, asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                warn, currentUserName(), id);
        if (n == 0) throw new IllegalStateException("库存行不存在");
        return result(String.valueOf(id), "已更新");
    }

    private String requiredText(Map<String, Object> formData, String key) {        Object v = formData == null ? null : formData.get(key);
        if (v == null || String.valueOf(v).isBlank()) throw new IllegalArgumentException("请填写" + key);
        return String.valueOf(v).trim();
    }

    private String optionalText(Map<String, Object> formData, String key) {
        Object v = formData == null ? null : formData.get(key);
        return v == null ? "" : String.valueOf(v).trim();
    }

    /** 当前登录用户是否就是该单据一级选定的二级审核人(前端据此显示「审批通过/驳回」) */
    public boolean isL2Approver(String no) {
        String acc = l2ApproverOf("RD_PROD_INFO", no);
        return !acc.isEmpty() && acc.equals(currentUserName());
    }

    /** 该单据一级通过时选定的二级审核人**姓名**(前端回显;无则空串) */
    public String l2ApproverName(String no) {
        String acc = l2ApproverOf("RD_PROD_INFO", no);
        if (acc.isEmpty()) return "";
        List<String> names = jdbc.queryForList("SELECT real_name FROM yj_user WHERE username = ?", String.class, acc);
        return names.isEmpty() || names.get(0) == null ? acc : names.get(0);
    }

    /**
     * 「分发责任人」按钮可用性(前端侧边栏显隐/置灰用):已归档 且 (二级审核人 ∪ 管理员)。
     * 历史单没选过二级审核人的(2026-09-20 之前的归档单)退回旧口径:有本面板编辑权即可 —— 否则存量单据无人能分发。
     */
    public boolean canAssignDev(String no) {
        try {
            String user = currentUserName();
            if (!"已归档".equals(String.valueOf(docStatusOf("RD_PROD_INFO", no).get("status")))) return false;
            if (!canEdit(user, "RD_PROD_INFO")) return false;
            String l2 = l2ApproverOf("RD_PROD_INFO", no);
            if (l2.isEmpty()) return true;
            return isAdminUser(user) || l2.equals(user);
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 项目定级(2026-09-21 用户口径):立项申请表**审核通过之后**,由审核人在系统里给项目定级。
     *
     * 口径(grill 两问):
     *   · 可点人 = 管理员 ∪ 该面板审批人(`yj_role_panel.can_approve`,即含刚通过的那位审核人);
     *   · 时机 = 单据已审核 / 已归档(没通过审核就定级无意义);
     *   · 载荷「项目等级」∈ 一级/二级/三级/四级(与下游 RD_PLAN.项目定级 同字典);
     *   · 写 `rd_approval.项目等级` + 一条审批留痕(action=GRADE,result=GRADED,意见里带新旧等级);
     *     已定级的可再改,每次留痕(不覆盖历史)。
     * 下游:实施计划按「文档编号」参照立项申请时,项目等级 → 项目定级 由 REF_SYNONYMS 自动带回;
     *   进度查询继续由 syncPlanToProgress 从计划同步(既有链路)。
     */
    private Map<String, Object> gradeProject(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_APPROVAL".equals(def.code())) throw new IllegalStateException("仅立项申请表可项目定级");
        requireApprover(def.code());
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的立项申请可项目定级(当前:" + status + ")");
        // 2026-10-09 用户口径:「项目定级只能由一开始的审批人来确定,确定之后不能变」——
        // 定级权从"有 RD_APPROVAL 审批权"收窄到**本单审批人本人**(严格口径,不给管理员兜底)。
        String approver = rdApproverOf(no);
        if (approver.isEmpty())
            throw new IllegalStateException("本单没有「审批通过」留痕,无法定级");
        if (!approver.equals(currentUserName()))
            throw new org.springframework.security.access.AccessDeniedException(
                    "项目定级只能由本单审批人确认(本单审批人:" + realNameOf(approver) + "（" + approver + "）)");
        String level = pickOf(formData, "项目等级");
        applyGrade(def.code(), no, level, currentUserName());
        return result(no, status.isEmpty() ? "已审核" : status);
    }

    /**
     * 本单「审批通过」的操作人(最近一条 APPROVE/APPROVED 留痕)。
     * 立项流程里这就是「一开始的审批人」:「审批通过即定级」那条路的 operator 天然等于他,两道门禁同源。
     * 取"最近一条"而不是"最早一条",是为了弃审重走流程后由**本轮**审批人定级,否则第二个审批人永远定不了级。
     */
    private String rdApproverOf(String no) {
        List<String> os = jdbc.queryForList(
                "SELECT TOP 1 operator FROM yj_form_approval"
                        + " WHERE panel_code = 'RD_APPROVAL' AND form_no = ? AND action = 'APPROVE' AND result = 'APPROVED'"
                        + " ORDER BY id DESC",
                String.class, no);
        return os.isEmpty() || os.get(0) == null ? "" : os.get(0).trim();
    }

    /**
     * 定级落库(「项目定级」按钮与「审批通过即定级」共用,2026-10-08 起两条路同源)。
     * 写 `rd_approval.项目等级` + asp_user2/asp_time2,并按新旧等级留一条 GRADE 审批留痕(不覆盖历史)。
     * 2026-10-09:「确定之后不能变」—— 已定级直接拒,**两条路都拦**。要改级只能先弃审
     *   (unaudit 会把项目等级一并清空),重新审批后再定。
     */
    private void applyGrade(String panelCode, String no, String level, String operator) {
        if (!PROJECT_LEVELS.contains(level))
            throw new IllegalStateException("项目等级取值不合法(应为 一级/二级/三级/四级):" + level);
        String old = "";
        List<String> cur = jdbc.queryForList(
                "SELECT TOP 1 项目等级 FROM rd_approval WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, no);
        if (!cur.isEmpty() && cur.get(0) != null) old = cur.get(0).trim();
        if (!old.isEmpty())
            throw new IllegalStateException("项目等级已确定为「" + old + "」,不能更改;要改请先弃审回草稿重新走流程");
        int n = jdbc.update("UPDATE rd_approval SET 项目等级 = ?, asp_user2 = ?, asp_time2 = SYSDATETIME()"
                + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", level, operator, no);
        if (n == 0) throw new IllegalStateException("立项申请不存在或已作废:" + no);
        recordApproval(panelCode, no, "GRADE", "GRADED", "项目定级：" + level);
    }

    /** 项目等级取值(与下游 RD_PLAN.项目定级 / RD_PROGRESS.项目定级 同字典;2026-09-21 四级统一) */
    private static final java.util.Set<String> PROJECT_LEVELS =
            java.util.Set.of("一级", "二级", "三级", "四级");

    // ══════════ 立项申请:分发对接人 → 确认项目责任人(2026-10-08 研发流程图③④)══════════
    // 用户口径(m01625 逐句):
    //   ①「销售端提出需求 —— 申请前需刘博或冯工同意」= 填立项申请(RD_APPROVAL,既有);
    //   ②「冯总审核及定级」= 对这张立项申请审批 + 定级(approveApproval 里就地定级,同一步骤两个动作);
    //   ③「定级完之后就要分发对接人,这个对接人可以自己选择是哪一个账号」= dispatchLiaison(下面);
    //   ④「分发之后对应对接人账号可以进行签核然后分发下去,就是确认责任人,也可以选择账号」= confirmProjectOwner;
    //   ⑤「确认责任人之后就可以在项目实施计划里面进行对应单据的填写」= RD_PLAN.负责人 按参照带入
    //      (PanelConfigService.REF_SYNONYMS:项目责任人 → 负责人);
    //   ⑥「填写完通过审批之后归档进入项目进度查询追踪项目进度」= 既有链路(审批归档 + syncAllPlansToProgress)。
    //
    // 落点 = rd_approval 的**备用列池**(备用1=对接人 / 备用2=项目责任人;label 登记见
    //   tools/migrate-rd-approval-liaison-owner.sql),两格都存**账号**(与 rd_dev_task.file_owner 同口径;
    //   rd_prod_info_head.责任人 存姓名是反例),前端显示拼「姓名（账号）」。
    // 字段 editable=0 + save() 对这两个键显式剥离 ⇒ 只能由这两个按钮写,前端直改无效(防自封责任人)。

    /** 立项申请头一行(项目等级 + 两个流程账号;流程门禁与出参共用) */
    /** 立项申请表头流程字段(定级/对接人/项目责任人/责任人确认/确认时间) */
    private Map<String, Object> approvalHeadOf(String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 项目等级, 备用1, 备用2, 备用3, 备用4 FROM rd_approval WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    /**
     * 责任人确认收到(2026-10-19 用户口径:流程第 4 步)。
     *
     * <p>前序:定级(审批通过) → 分发对接人 → 对接人签核并选「项目责任人」(备用2)。
     * 本步由**被选中的项目责任人本人**(∪ 管理员兜底)点一下「确认收到」——
     * 不是重新选人、也没意见栏,就一个确认动作;写 备用3 = 确认人账号、备用4 = 确认时刻,
     * 并留一条 OWNER_ACK 审批痕迹。
     *
     * <p>下游门禁:确认之后才允许在「项目实施计划 RD_PLAN」填单(见 ensurePlanOwnerAcked)。
     * 一人只能确认一次;要重来只能立项弃审(弃审会连 备用3/04 一起清空)。
     */
    private Map<String, Object> confirmOwnerReceipt(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_APPROVAL".equals(def.code())) throw new IllegalStateException("仅立项申请表可确认收到");
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的立项申请可确认收到(当前:" + status + ")");
        Map<String, Object> head = approvalHeadOf(no);
        String owner = blankSafe(head.get("备用2"));
        if (owner.isEmpty()) throw new IllegalStateException("请先由对接人确认项目责任人,再由责任人确认收到");
        if (!(user.equals(owner) && isEnabledUser(owner)) && !isAdminUser(user))
            throw new org.springframework.security.access.AccessDeniedException("仅本单项目责任人（" + realNameOf(owner) + "）或管理员可确认收到");
        String ack = blankSafe(head.get("备用3"));
        if (!ack.isEmpty())
            throw new IllegalStateException("责任人已确认收到（" + realNameOf(ack) + "，" + blankSafe(head.get("备用4"))
                    + "）;要重新走流程请先弃审");
        String at = java.time.LocalDateTime.now().withNano(0).format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        int n = jdbc.update("UPDATE rd_approval SET 备用3 = ?, 备用4 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                owner, at, no);
        if (n == 0) throw new IllegalStateException("立项申请不存在或已作废:" + no);
        recordApproval(def.code(), no, "OWNER_ACK", "CONFIRMED", "责任人确认收到：" + realNameOf(owner) + "（" + owner + "）");
        // 2026-10-19 用户口径「确认收到之后,自动新增填写相关信息到项目实施计划里面,也可以通过立项申请的编号来关联」:
        // 确认收到即按立项单号落一张 RD_PLAN 草稿(文档编号 = 立项单号),把定级/责任人/日期带过去;
        // 已有挂着的实施计划则不重复建,直接把单号回给前端。
        String planNo = "";
        try {
            planNo = ensurePlanForApproval(no);
        } catch (Exception e) {
            log.warn("[立项→实施计划] 自动建单失败 docNo={}: {}", no, e.getMessage());
        }
        Map<String, Object> r = result(no, status);
        r.put("责任人确认", owner);
        r.put("确认收到时间", at);
        if (!planNo.isEmpty()) r.put("实施计划编号", planNo);
        return r;
    }

    /**
     * 立项 → 项目实施计划的自动建单(2026-10-19)。
     * 幂等:已存在 文档编号 = 立项单号 的实施计划(未作废)直接返回它的编号;
     * 否则走现役保存通道 {@link #save} 建一张草稿(取号/状态行/默认值全走同一套)。
     */
    private String ensurePlanForApproval(String approvalNo) {
        List<Map<String, Object>> exists = jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM rd_plan WHERE ISNULL(asp_cancel,'N') <> 'Y' AND ISNULL(文档编号, N'') = ? ORDER BY 单据编号 DESC",
                approvalNo);
        if (!exists.isEmpty()) return str(exists.get(0).get("单据编号"));
        Map<String, Object> ap = jdbc.queryForList(
                "SELECT TOP 1 项目等级, 备用1, 备用2, ISNULL(机型及应用位置, N'') AS 机型, ISNULL(客户名, N'') AS 客户名,"
                        + " ISNULL(立项背景, N'') AS 立项背景 "
                        + "FROM rd_approval WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", approvalNo)
                .stream().findFirst().orElse(Map.of());
        String level = blankSafe(ap.get("项目等级"));
        String owner = blankSafe(ap.get("备用2"));
        // 🔴 2026-11-23 用户报障「带过来的内容对应错位，项目名称带成尺寸了」：
        //   原来这里写的是 `项目名称 = 机型及应用位置` —— 机型格实际填的是**尺寸**
        //   （生产实测 LXA-2026-11-0031：机型=`44.5*9.5*46±0.5mm(包布)`），于是自动建出来的
        //   实施计划项目名称显示成尺寸（LXB-2026-11-0012），再经 syncPlanToProgress 同步进
        //   项目进度查询，错值一路外泄。立项申请表**没有「项目名称」这个字段**
        //   （yj_field 实测无该 label），故不能靠参照同名带回，只能由这里按业务含义取：
        //     ① 立项背景 —— 用户写项目名/项目背景的那一格（本单是「C3项目」），最贴近"项目名称"；
        //     ② 其次 客户名 + 机型（有客户语境时才拼，避免又是裸尺寸）；
        //     ③ 都没有才回落单号，保证非空。
        String bg = blankSafe(ap.get("立项背景"));
        String model = blankSafe(ap.get("机型"));
        String custName = blankSafe(ap.get("客户名"));
        String name = bg;
        if (name.isEmpty() && !model.isEmpty()) {
            name = (custName.isEmpty() ? "" : custName + " ") + model;
        }
        if (name.isEmpty()) name = approvalNo;
        // 项目名称是纸面一格短文本，超长截断（否则整行表格被撑爆；截断不动库里的立项背景）
        if (name.length() > 50) name = name.substring(0, 50);
        String today = java.time.LocalDate.now().toString();
        Map<String, Object> form = new LinkedHashMap<>();
        form.put("单据日期", today);
        form.put("文档编号", approvalNo);
        form.put("项目名称", name);
        if (!level.isEmpty()) form.put("项目定级", level);
        // 2026-10-21 用户口径:「立项申请的责任人确认之后新建的项目实施计划的责任人应该是**显示的真实名字**」。
        // ⚠ 原来写的是 owner(rd_approval.备用2 = **登录账号**),所以实施计划的「负责人」格显示
        //   chaishanyin 这类账号而不是"柴善银"(用户报障截图为证)。这里换成 realNameOf(owner)。
        //   注意:流程判据仍只认账号(备用2/备用3),真实姓名只是**显示值**,不参与任何门禁比较。
        if (!owner.isEmpty()) form.put("负责人", realNameOf(owner));
        form.put("编制日期", today);
        Map<String, Object> saved = save(registry.panel("RD_PLAN"), form, true);
        String no = str(saved.get("编号"));
        if (no.isEmpty()) return "";
        recordApproval("RD_PLAN", no, "AUTO_PLAN", "CREATED",
                "立项申请 " + approvalNo + " 的责任人确认收到后自动建单(文档编号关联、" + (level.isEmpty() ? "未定级" : level + "、") + "负责人 " + owner + ")");
        log.info("[立项→实施计划] {} 自动建单 {}", approvalNo, no);
        return no;
    }

    /**
     * 项目实施计划的填写门禁(2026-10-19):单据头「文档编号」参照的是立项申请时,
     * 必须立项上已完成「责任人确认收到」(备用3 非空)才允许保存 ——
     * 用户口径「责任人只需要确认收到就可以开始填写项目实施计划了」。
     * 没填文档编号的老单(自由新建)不拦。
     */
    private void ensurePlanOwnerAcked(String docNo, Map<String, Object> formData) {
        String ref = blankSafe(pickOf(formData, "文档编号"));
        if (ref.isEmpty() && !docNo.isEmpty()) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(文档编号, N'') AS 文档编号 FROM rd_plan WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
            ref = rows.isEmpty() ? "" : blankSafe(rows.get(0).get("文档编号"));
        }
        if (ref.isEmpty()) return;
        List<Map<String, Object>> ap = jdbc.queryForList(
                "SELECT TOP 1 ISNULL(备用3, N'') AS ack FROM rd_approval WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", ref);
        if (ap.isEmpty()) return; // 参照的不是现存立项(老数据),不拦
        if (blankSafe(ap.get(0).get("ack")).isEmpty())
            throw new IllegalStateException("立项申请 " + ref + " 的项目责任人还没有确认收到,请先让责任人在立项申请上点「责任人确认收到」,再填写项目实施计划");
    }

    /**
     * 定级分发(2026-10-19):把原「项目定级」与「分发对接人」合成一个动作。
     * 载荷:项目等级(一/二/三/四级) + 对接人(账号)。
     * 门禁:仅审批人(∪ 管理员);仅已审核/已归档;对接人**只能分发一次**(要改只能弃审回草稿重走流程)。
     *
     * <p><b>2026-10-21 修「审批完就没法分发对接人」</b>:2026-10-08 口径「冯总审核及定级」让
     * {@link #approveApproval} 在同一步里把等级写进 rd_approval.项目等级;而 2026-10-19 把
     * 「分发对接人」按钮并进本动作时,门禁写成了「等级必须为空」,两个口径叠起来就成了死结 ——
     * 审批通过(等级已写) ⇒ 本动作永远被拒,界面上「定级分发」永久置灰,
     * 而唯一能写 备用1 的旧按钮「分发对接人」已下架 ⇒ **对接人再也发不出去**。
     * 现在:等级已存在时**沿用**(不接受改级,要改仍只能弃审),本动作只补发对接人。
     */
    private Map<String, Object> gradeAndDispatch(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_APPROVAL".equals(def.code())) throw new IllegalStateException("仅立项申请表可定级分发");
        requireApprover(def.code());
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的立项申请可定级分发(当前:" + status + ")");
        Map<String, Object> head = approvalHeadOf(no);
        // 等级已由「审批通过并定级」写入 ⇒ 沿用,不再重复定级(改级仍只能弃审,口径不变)
        String existingLevel = blankSafe(head.get("项目等级"));
        String existingLiaison = blankSafe(head.get("备用1"));
        String level = pickOf(formData, "项目等级");
        // 已定级的单:等级沿用库内值;请求若带了**不同**等级直接拒(改级必须弃审,口径不变)
        if (!existingLevel.isEmpty()) {
            if (!level.isEmpty() && !level.equals(existingLevel))
                throw new IllegalStateException("本单已定级(" + existingLevel + "),不能改级;要改请先弃审回草稿");
            level = existingLevel;
        }
        if (level.isEmpty()) throw new IllegalStateException("请选择项目等级");
        // lambda 里要用 ⇒ 取一个 final 别名(level 上面被重新赋值过,不能直接捕获)
        final String finalLevel = level;
        String liaison = pickOf(formData, "对接人");
        if (liaison.isEmpty()) throw new IllegalStateException("请选择对接人账号");
        if (!isEnabledUser(liaison)) throw new IllegalStateException("对接人账号不存在或已停用：" + liaison);
        if (existingLevel.isEmpty()) applyGrade(def.code(), no, level, user);
        // 2026-10-28 用户口径「后续也默认是这个对接人，除非进行修改」——
        // 取消 2026-10-09 那条"已分发就硬拒"的门禁:允许改人,由 assignLiaison 留痕写明原值。
        // 留痕只留一条:首次同时定级 → 记 GRADE_DISPATCH(含等级与对接人);
        // 改人 → 由 assignLiaison 记 LIAISON(写明原对接人),不再叠一条 GRADE_DISPATCH。
        if (existingLevel.isEmpty() && existingLiaison.isEmpty()) {
            jdbc.update("UPDATE rd_approval SET 备用1 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    liaison, no);
            recordApproval(def.code(), no, "GRADE_DISPATCH", "DONE",
                    "定级分发：" + level + " / 对接人 " + realNameOf(liaison) + "（" + liaison + "）");
            if (!liaison.equals(user)) {
                notify(() -> messageService.send(List.of(liaison), MessageService.LIAISON_ASSIGNED, "RD_APPROVAL", no,
                        Map.of("level", finalLevel, "actor", user), user));
            }
        } else if (!liaison.equals(existingLiaison)) {
            assignLiaison(def.code(), no, liaison, user, existingLiaison);
        }
        String name = realNameOf(liaison);
        Map<String, Object> r = result(no, status);
        r.put("项目等级", level);
        r.put("对接人", liaison);
        r.put("对接人姓名", name);
        return r;
    }

    /**
     * 立项对接人落库(2026-10-28):**三条路共用** —— ①审批通过并定级时一起分发;
     * ②侧栏「定级分发」首次分发;③侧栏「定级分发」改人(用户口径「除非进行修改」)。
     *
     * <p>为什么不各写一份:落点(rd_approval.备用1)、留痕(GRADE_DISPATCH/LIAISON)、
     * 通知(LIAISON_ASSIGNED)、以及"原对接人是谁"的措辞必须逐字一致,否则流程管控页
     * 会看到两套口径的留痕、被换掉的人也可能收不到通知。
     *
     * <p>本方法**只做落库**,不做门禁 —— 门禁由调用方按各自的入口判:
     * 审批路径已在 {@code approveApproval} 里过完审批权;侧栏路径在 {@code gradeAndDispatch} 里判。
     *
     * @param prevLiaison 原对接人账号(改人时非空,用于留痕与"换人"措辞;首次分发传空串)
     */
    private void assignLiaison(String panelCode, String no, String liaison, String operator, String prevLiaison) {
        jdbc.update("UPDATE rd_approval SET 备用1 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                liaison, no);
        String name = realNameOf(liaison);
        String prev = blankSafe(prevLiaison);
        if (prev.isEmpty()) {
            recordApproval(panelCode, no, "LIAISON", "DISPATCHED", "分发对接人：" + name + "（" + liaison + "）");
        } else {
            // 改人留痕写明"从谁改到谁" —— 用户口径允许修改,但历史必须查得到被换下的是谁
            recordApproval(panelCode, no, "LIAISON", "DISPATCHED",
                    "改派对接人：" + realNameOf(prev) + "（" + prev + "）→ " + name + "（" + liaison + "）,操作人 " + operator);
        }
        if (!liaison.equals(operator)) {
            notify(() -> messageService.send(List.of(liaison), MessageService.LIAISON_ASSIGNED, "RD_APPROVAL", no,
                    Map.of("level", blankSafe(approvalHeadOf(no).get("项目等级")), "actor", operator), operator));
        }
    }

    /** 首次分发/审批时一并分发(无原对接人) */
    private void assignLiaison(String panelCode, String no, String liaison, String operator) {
        assignLiaison(panelCode, no, liaison, operator, "");
    }

    /**
     * 测试申请单:分发**测试负责人**(2026-10-29)。
     *
     * <p>用户口径:「借鉴前面的立项申请的流程,现在也加上在审批的时候可以分发对应的负责人去测试
     * 之后填写数据记录表」—— 与立项申请「定级分发」同一范式:
     * 审批弹窗里选人 → 审批通过即落库 + 留痕 + 通知被指派人。
     *
     * <p>落的是 {@code rd_dom_test_head.测试负责人}(账号口径,与 rd_approval.备用1 同款)。
     * 分发的意义:被指派的人据此去填对应这张申请单的**数据记录表**(记录表表头的「测试申请单编号」
     * 填这张单的号 —— 见 migrate-rd-domtest-link-20261029.sql)。
     *
     * @param tester 测试负责人账号(必须存在且启用)
     */
    private void assignTestOwner(String no, String tester, String operator) {
        if (!isEnabledUser(tester)) throw new IllegalStateException("测试负责人账号不存在或已停用：" + tester);
        jdbc.update("UPDATE rd_dom_test_head SET 测试负责人 = ? WHERE 单据编号 = ?", tester, no);
        String name = realNameOf(tester);
        recordApproval("RD_DOM_TEST", no, "TEST_OWNER", "DISPATCHED",
                "分发测试负责人：" + name + "（" + tester + "）");
        if (!tester.equals(operator)) {
            notify(() -> messageService.send(List.of(tester), MessageService.LIAISON_ASSIGNED, "RD_DOM_TEST", no,
                    Map.of("actor", operator), operator));
        }
    }

    /** 分发对接人(2026-10-08 流程图③):定级完成后,由该面板**审批人**(∪ 管理员)从账号里指定一个对接人。
     * 载荷「对接人」= 账号(必须存在且启用);写 rd_approval.备用1 + 一条 LIAISON 留痕;
     * 被指定的对接人收 LIAISON_ASSIGNED 消息(操作人本人除外)。
     * 幂等:可随时改对接人(改一次留一条痕)。
     */
    private Map<String, Object> dispatchLiaison(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_APPROVAL".equals(def.code())) throw new IllegalStateException("仅立项申请表可分发对接人");
        requireApprover(def.code());
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的立项申请可分发对接人(当前:" + status + ")");
        // 「定级完之后就要分发对接人」:没定级就没有下游项目属性,先定级(顺序即流程图顺序)
        String level = blankSafe(approvalHeadOf(no).get("项目等级"));
        if (level.isEmpty()) throw new IllegalStateException("请先完成项目定级,再分发对接人");
        // 2026-10-28 用户口径「后续也默认是这个对接人，除非进行修改」——
        // 取消 2026-10-09 的「对接人不能更改」硬拒:改人走同一个 assignLiaison,留痕写明原值。
        String existingLiaison = blankSafe(approvalHeadOf(no).get("备用1"));
        String liaison = pickOf(formData, "对接人");
        if (liaison.isEmpty()) throw new IllegalStateException("请选择对接人账号");
        if (!isEnabledUser(liaison)) throw new IllegalStateException("对接人账号不存在或已停用：" + liaison);
        if (liaison.equals(existingLiaison)) {
            // 选了同一个人 = 无变化:不重复留痕、不重复通知(但也不算失败)
            Map<String, Object> same = result(no, status);
            same.put("对接人", liaison);
            same.put("对接人姓名", realNameOf(liaison));
            return same;
        }
        assignLiaison(def.code(), no, liaison, user, existingLiaison);
        Map<String, Object> r = result(no, status);
        r.put("对接人", liaison);
        r.put("对接人姓名", realNameOf(liaison));
        return r;
    }

    /**
     * 确认项目责任人(2026-10-08 流程图④):**本单对接人**签核,并从账号里指定项目责任人。
     * 载荷「项目责任人」= 账号;写 rd_approval.备用2 + 一条 OWNER 留痕;责任人收 OWNER_CONFIRMED 消息。
     * 门禁:必须先有对接人(备用1);执行人 = 对接人本人(账号仍启用时)∪ 管理员 ——
     *   对接人离职/停用后单子不能卡死,与「分发责任人」同款管理员兜底。
     * 下游:实施计划按「文档编号」参照立项申请时,项目责任人 → 负责人 由 REF_SYNONYMS 自动带回。
     */
    private Map<String, Object> confirmProjectOwner(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_APPROVAL".equals(def.code())) throw new IllegalStateException("仅立项申请表可确认责任人");
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String status = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已审核".equals(status) && !"已归档".equals(status))
            throw new IllegalStateException("仅已审核或已归档的立项申请可确认责任人(当前:" + status + ")");
        String liaison = blankSafe(approvalHeadOf(no).get("备用1"));
        if (liaison.isEmpty()) throw new IllegalStateException("请先分发对接人,再由对接人确认项目责任人");
        if (!(user.equals(liaison) && isEnabledUser(liaison)) && !isAdminUser(user))
            throw new org.springframework.security.access.AccessDeniedException("仅本单对接人或管理员可确认项目责任人");
        // 2026-10-09 用户口径:「责任人能随意更改」—— 只能确认一次,已确认的直接拒。
        String existingOwner = blankSafe(approvalHeadOf(no).get("备用2"));
        if (!existingOwner.isEmpty())
            throw new IllegalStateException("项目责任人已确认为 " + realNameOf(existingOwner) + "（" + existingOwner
                    + "）,不能更改;要换人请先弃审回草稿重新走流程");
        String owner = pickOf(formData, "项目责任人");
        if (owner.isEmpty()) throw new IllegalStateException("请选择项目责任人账号");
        if (!isEnabledUser(owner)) throw new IllegalStateException("项目责任人账号不存在或已停用：" + owner);
        int n = jdbc.update("UPDATE rd_approval SET 备用2 = ? WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", owner, no);
        if (n == 0) throw new IllegalStateException("立项申请不存在或已作废:" + no);
        String name = realNameOf(owner);
        recordApproval(def.code(), no, "OWNER", "CONFIRMED", "确认项目责任人：" + name + "（" + owner + "）");
        if (!owner.equals(user)) {
            notify(() -> messageService.send(List.of(owner), MessageService.OWNER_CONFIRMED, "RD_APPROVAL", no,
                    Map.of("actor", user, "liaison", liaison), user));
        }
        Map<String, Object> r = result(no, status);
        r.put("项目责任人", owner);
        r.put("项目责任人姓名", name);
        return r;
    }

    /**
     * 立项申请侧边栏流程状态(2026-10-08 研发流程图③④;前端两个按钮的显隐/置灰 + 弹窗回显**唯一真源**)。
     *
     * 返回:{ status, level, liaison, liaisonName, owner, ownerName, canDispatchLiaison, canConfirmOwner }。
     * 口径与两个按钮的服务端门禁逐条对齐(免得再出现"界面让点、点了被拒"):
     *   · canDispatchLiaison = 已审核/已归档 ∧ 已定级 ∧ 当前用户有审批权;
     *   · canConfirmOwner    = 已审核/已归档 ∧ 已有对接人 ∧ (对接人本人且账号启用 ∨ 管理员)。
     */
    public Map<String, Object> rdApprovalFlowState(String docNo) {
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("status", "");
        out.put("level", "");
        out.put("liaison", "");
        out.put("liaisonName", "");
        out.put("owner", "");
        out.put("ownerName", "");
        out.put("ownerAck", "");
        out.put("ownerAckAt", "");
        out.put("canDispatchLiaison", false);
        out.put("canConfirmOwner", false);
        out.put("canConfirmReceipt", false);
        try {
            String no = blankSafe(docNo);
            if (no.isEmpty()) return out;
            String user = currentUserName();
            String status = String.valueOf(docStatusOf("RD_APPROVAL", no).get("status"));
            Map<String, Object> head = approvalHeadOf(no);
            String level = blankSafe(head.get("项目等级"));
            String liaison = blankSafe(head.get("备用1"));
            String owner = blankSafe(head.get("备用2"));
            boolean settled = "已审核".equals(status) || "已归档".equals(status);
            out.put("status", status);
            out.put("level", level);
            out.put("liaison", liaison);
            out.put("liaisonName", liaison.isEmpty() ? "" : realNameOf(liaison));
            out.put("owner", owner);
            out.put("ownerName", owner.isEmpty() ? "" : realNameOf(owner));
            // 2026-10-19:流程第 4 步「责任人确认收到」(备用3 = 确认人账号,备用4 = 确认时刻)
            String ownerAck = blankSafe(head.get("备用3"));
            out.put("ownerAck", ownerAck);
            out.put("ownerAckAt", blankSafe(head.get("备用4")));
            // 2026-10-09:三条门禁与上面的服务端判定**逐条同源**(界面让点/后端拒绝的错配必须为零)
            out.put("canGradeProject", settled && level.isEmpty() && rdApproverOf(no).equals(user));
            out.put("canDispatchLiaison", settled && !level.isEmpty() && liaison.isEmpty() && canApprove(user, "RD_APPROVAL"));
            out.put("canConfirmOwner", settled && !liaison.isEmpty() && owner.isEmpty()
                    && ((user.equals(liaison) && isEnabledUser(liaison)) || isAdminUser(user)));
            // 第 4 步:责任人本人(账号仍启用)∪ 管理员
            out.put("canConfirmReceipt", settled && !owner.isEmpty() && ownerAck.isEmpty()
                    && ((user.equals(owner) && isEnabledUser(owner)) || isAdminUser(user)));
            // 2026-10-19:定级与分发对接人合并成一个动作(侧栏只露「定级分发」)
            // 2026-10-21 修:原判据带 level.isEmpty() —— 而「审批通过并定级」已经把等级写进库,
            //   合并后就没有任何入口能写 备用1(对接人),单据永久卡在"已定级、未分发"。改判据为
            //   "只要当前人是审批人" 即放行;等级已存在时由 gradeAndDispatch 沿用。
            // 2026-10-28 用户口径「后续也默认是这个对接人，除非进行修改」——
            //   再取消 liaison.isEmpty() 限制:已分发也能再点开改人(留痕写明原对接人)。
            // 🔴 2026-10-28 第二轮(同日):用户要求「把定级分发这个按钮去掉，合并到审批通过里面」
            //   ⇒ 侧栏那个按钮已删除,本字段**不再驱动任何按钮**(保留只为兼容仍在缓存的旧前端包)。
            out.put("canGradeDispatch", settled && canApprove(user, "RD_APPROVAL"));
            // 「补发对接人」补救入口(2026-10-28 第二轮):对接人在审批弹窗里是**选填**
            // (clearable),而历史单审批时压根没有这个字段 ⇒ 正式账套实测 2 张已审批无对接人
            // (LXA-2026-10-0013 / LXA-2026-10-0018,均无下游实施计划)。
            // 按钮一删,这些单就永久卡在"已审批、未分发" ⇒ 给一个**条件极窄**的补救入口:
            // 已定形 ∧ 对接人为空 ∧ 有审批权。正常单据恒 false,界面上永远看不到它。
            out.put("canRepairLiaison", settled && liaison.isEmpty() && canApprove(user, "RD_APPROVAL"));
        } catch (Exception e) {
            log.warn("[立项流程] 状态查询失败 docNo={}: {}", docNo, e.getMessage());
        }
        return out;
    }

    // ══════════ 产品变更申请单(RD_CHANGE):部门评审行 + 按部门按格编辑门禁 ══════════
    // 用户口径(2026-09-21 第③条):各部门按各自账号分工填本部门栏目,每人只能改自己填写的内容,
    //   「变更后内容」是可编辑区。部门行 = 纸面 YJ-QR-130「部门评审意见」的 7 行(开发部/成型工艺科/
    //   组装车间/销售部/品质部/计划组/仓管部);账号能填哪一行 = yj_user.dept_id → yj_change_dept
    //   (纸面部门 ↔ 系统部门映射,因为纸面部门名在 yj_dept 里并不存在,见 migrate-change-dept-map.sql)。
    // 门禁是**按格**的:本部门行只放行「变更后内容/备注」(表区/部门/签字/日期一律按库内现值还原),
    //   别的部门行整体还原;载荷省略某行不会把它软删(省略即删除=抹掉别人已填内容);
    //   新增行只允许预置部门名。管理员豁免(可代填任何行)。签字/日期由服务端盖章(防伪造签名)。

    /** 变更申请单面板编码 */
    private static final String CHANGE_PANEL = "RD_CHANGE";
    /**
     * 变更类型取值(2026-09-30 需求《产品开发系统需求汇总.xlsx》sheet「变更」底部两行原文):
     * 「严格变更 = 按上述流程」(六步 + 会签) / 「快捷变更 = 冯总审批」。
     * 本常量是**快捷变更**那一档 —— 它禁止提交会签,只需审核人单节点审批。
     * 字段登记见 tools/migrate-rd-change-kind-2026-09-30.sql。
     */
    private static final String CHANGE_KIND_FAST = "快捷变更";
    /** 部门评审行的表区值(与前端纸张配置同名) */
    private static final String CHANGE_DEPT_SECTION = "部门评审意见";
    /** 部门行里可由填写人改的列(其余列一律以库内现值为准) */
    private static final java.util.Set<String> CHANGE_EDITABLE_COLS =
            java.util.Set.of("变更后内容", "备注");

    /** 纸面部门行清单(去重,按 sort;映射表为空=不铺行,只留管理员可用) */
    private List<String> changeDeptRows() {
        return jdbc.queryForList("SELECT 部门 FROM yj_change_dept GROUP BY 部门, sort ORDER BY MIN(sort), 部门", String.class);
    }

    /** 当前账号可填的纸面部门行(按 yj_user.dept_id 命中 yj_change_dept;管理员另行豁免,不在此列) */
    private java.util.Set<String> changeDeptsOf(String user) {
        return new java.util.HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT c.部门 FROM yj_change_dept c JOIN yj_user u ON u.dept_id = c.dept_id WHERE u.username = ?",
                String.class, user));
    }

    /** 操作人姓名(签字盖章用;取不到回退账号) */
    private String realNameOf(String user) {
        List<String> names = jdbc.queryForList("SELECT real_name FROM yj_user WHERE username = ?", String.class, user);
        return names.isEmpty() || names.get(0) == null || names.get(0).isBlank() ? user : names.get(0);
    }

    /** 空值安全的字符串(去空白;null/空 → 空串) */
    private static String blankSafe(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    /**
     * 确保「本单会签人所属部门」的部门评审行存在(幂等,建单/每次保存都调)。
     *
     * <p>用户口径(2026-12-02 第 5 条):「根据会签人带入各个部门行」——
     * 纸面「三、部门评审意见」不再固定铺 {@code yj_change_dept} 的全部 7 个部门,
     * 而是按**本单会签人账号各自所属的纸面部门**铺行
     * ({@code yj_user.dept_id → yj_change_dept.dept_id → 部门},按 sort)。
     * 前端(RecordSheetPanels + changeDeptRows.js)在选人变化时同步重建同一份行集,
     * 这里是**保存侧的真源**(前端绕过去也按同一套口径落库)。</p>
     *
     * <p>三条口径(每条都对着一个"不能丢用户数据"的边界):</p>
     * <ol>
     *   <li><b>期望部门行</b>:存活行复用;被软删的行**复活**(保住 id,行号/引用不乱);都没有 → 插一行空白行。
     *       与原实现逐字相同,只是行集来源由"全部部门"换成"会签人所属部门"。</li>
     *   <li><b>会签人为空 ⇒ 回退到全部部门</b>(老单/还没选人时不铺行会让纸面空一片,
     *       而"部门评审意见"恰恰是这张单的主要填写区)。</li>
     *   <li><b>不再属于所选会签人的行</b>:只把**空行**软删({@code asp_cancel='Y'});
     *       已经填过内容(变更后内容/备注/签字/日期任一非空)的行**一律保留**并 {@code log.warn} 留痕 ——
     *       删行不能抹掉别人已写的评审意见;纸面宁可多一行,不可少一段话。</li>
     * </ol>
     *
     * <p>会签人账号全都查不到部门(如 admin、没配 dept_id 的账号)时**不动行集**,同样 log 留痕:
     * 凭空清空比多一行糟得多。</p>
     *
     * @param head 本次提交的表头(优先用它读「会签人」——表头是**保存之后**才 upsert 的,
     *             只读库会慢一拍:用户在这张单上改了会签人,这一次保存仍按旧人算部门)。
     *             传 null 时回落到读库(建单分支已插入表头行,故也能取到)。
     */
    private void ensureChangeDeptRows(PanelRegistry.PanelDef def, String no, String user,
                                      Map<String, Object> head) {
        List<String> all = changeDeptRows();
        List<String> signers = changeSignersFor(head, no);
        List<String> want = signers.isEmpty() ? all : changeDeptRowsOfSigners(signers, all);
        if (!signers.isEmpty() && want.isEmpty()) {
            // 选了人但都映射不到部门(admin / 没配 dept_id):不动行集,只留痕
            log.warn("[变更单] 会签人 {} 在 yj_change_dept 里查不到部门,部门评审行按现状保留 panel={} no={}",
                    String.join("、", signers), def.code(), no);
            want = all;
        }
        // ① 期望部门行:复活软删 / 复用存活 / 插空行(与原实现逐字一致)
        for (String dept : want) {
            List<Object> dead = jdbc.queryForList("SELECT TOP 1 id FROM " + def.lineTable()
                            + " WHERE " + def.groupCol() + " = ? AND 部门 = ? AND ISNULL(asp_cancel,'N') = 'Y' ORDER BY id",
                    Object.class, no, dept);
            if (!dead.isEmpty()) {
                jdbc.update("UPDATE " + def.lineTable() + " SET asp_cancel = 'N', 表区 = ?, asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                        CHANGE_DEPT_SECTION, user, dead.get(0));
                continue;
            }
            Integer alive = jdbc.queryForObject("SELECT COUNT(*) FROM " + def.lineTable()
                            + " WHERE " + def.groupCol() + " = ? AND 部门 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Integer.class, no, dept);
            if (alive != null && alive > 0) continue;
            Map<String, Object> cols = new LinkedHashMap<>();
            cols.put(def.groupCol(), no);
            cols.put("表区", CHANGE_DEPT_SECTION);
            cols.put("部门", dept);
            cols.put("变更后内容", "");
            insertRow(def.lineTable(), cols, user);
        }
        // ② 会签人非空:不在期望集里的**空行**软删;有内容的行保留并留痕
        if (signers.isEmpty() || all.isEmpty() || want.containsAll(all)) return;
        int removed = 0;
        List<String> kept = new ArrayList<>();
        for (String dept : all) {
            if (want.contains(dept)) continue;
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT id, 变更后内容, 备注, 签字, 日期 FROM " + def.lineTable()
                            + " WHERE " + def.groupCol() + " = ? AND 部门 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    no, dept);
            for (Map<String, Object> r : rows) {
                boolean filled = !blankSafe(r.get("变更后内容")).isEmpty() || !blankSafe(r.get("备注")).isEmpty()
                        || !blankSafe(r.get("签字")).isEmpty() || !blankSafe(r.get("日期")).isEmpty();
                if (filled) {
                    kept.add(dept);
                    continue;
                }
                jdbc.update("UPDATE " + def.lineTable()
                                + " SET asp_cancel = 'Y', asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                        user, r.get("id"));
                removed++;
            }
        }
        if (removed > 0 || !kept.isEmpty()) {
            log.info("[变更单] 按会签人收窄部门评审行 no={} 会签人={} 保留部门={} 软删空行={} 有内容未删部门={}",
                    no, String.join("、", signers), String.join("、", want), removed,
                    String.join("、", kept));
        }
    }

    /**
     * 本单会签人账号(优先取**本次提交的表头**,取不到再读库;切分口径与 {@link #signersOf} 一致)。
     *
     * <p>为什么优先取表头:saveDoc 里本方法跑在 {@code upsertHeadRow} **之前**,只读库会拿到上一版
     * 「会签人」—— 用户这张单刚改了会签人,这一次保存仍按旧人算部门,行集要等再存一次才对。</p>
     */
    private List<String> changeSignersFor(Map<String, Object> head, String no) {
        String raw = head != null && head.get("会签人") != null
                ? blankSafe(head.get("会签人")) : changeHead(no, "会签人");
        List<String> out = new ArrayList<>();
        for (String s : raw.split("[,，、;；\\s]+")) {
            String t = s.trim();
            if (!t.isEmpty() && !out.contains(t)) out.add(t);
        }
        return out;
    }

    /** 所选会签人 → 纸面部门行(去重;顺序取 {@code all} 的纸面顺序,即 yj_change_dept.sort) */
    private List<String> changeDeptRowsOfSigners(List<String> signers, List<String> all) {
        java.util.Set<String> want = new java.util.HashSet<>();
        for (String u : signers) want.addAll(changeDeptsOf(u));
        List<String> out = new ArrayList<>();
        for (String d : all) if (want.contains(d)) out.add(d);
        return out;
    }

    /**
     * 已生效/已归档状态下，是否允许"会签人填本部门那一行"（2026-11-11 用户口径 B）。
     *
     * <p>用户原话：「后续归档之后，会签人可以根据自己的所属部门在对应的部门的行框里面进行填写，
     * 保存之后该单据可见内容，打印出来也是有数据的」。同时确认会签流程**保留**
     * （审批前先会签），所以这里是"封存后的例外"，不是把归档打开。</p>
     *
     * <p>判据（四条全过才放行）：
     * ① 面板是 RD_CHANGE；
     * ② **不是管理员** —— 管理员要改已生效单请走「修改申请」，别用这个口子绕开封存契约；
     * ③ 账号在「部门↔账号」映射里有至少一个部门（changeDeptsOf）；
     * ④ 单据状态是 已生效 / 已归档。</p>
     *
     * <p>放行后真正能改到哪些格子仍由 {@link #gateChangeDetail} 兜底：非本部门的行、
     * 本部门的非 lockCols 列一律还原成库内现值。</p>
     */
    private boolean allowChangeDeptFill(PanelRegistry.PanelDef def, String no, String user) {
        if (def == null || !CHANGE_PANEL.equals(def.code())) return false;
        if (isAdminUser(user)) return false;
        if (changeDeptsOf(user).isEmpty()) return false;
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        return "已生效".equals(st) || "已归档".equals(st);
    }

    /**
     * 「会签中」是否允许该会签人填写**本部门**的部门评审意见（2026-11-19 用户口径）。
     *
     * <p>用户原话：「现在会签人只能点会签通过，但是不能填对应的部门评审意见」——
     * 此前会签人在「会签中」既不能保存（saveDoc 整体拒绝会签中单据），纸面也整体只读，
     * 只能空着意见点通过。本方法给一个**只写明细、只写本部门行**的窄口子。</p>
     *
     * <p>判据（四条全过才放行）：
     * ① 面板是 RD_CHANGE；
     * ② 单据状态是「会签中」；
     * ③ 当前账号在本单「会签人」里**且该账号还有 PENDING 待签记录**
     *    （已经签过的不能再回来改内容，否则签的和最终保存的不是一版）；
     * ④ 账号在「部门↔账号」映射里有至少一个部门（changeDeptsOf）。</p>
     *
     * <p>放行后真正能改到哪些格子仍由 {@link #gateChangeDetail} 兜底：非本部门的行、
     * 本部门的非 变更后内容/备注 列一律还原成库内现值；表头根本不写（见 saveDoc 的 deptFillOnly）。
     * 管理员**不豁免**：admin 若也是会签人，同样只能填自己部门那一行。</p>
     */
    private boolean allowChangeSignoffFill(PanelRegistry.PanelDef def, String no, String user) {
        if (def == null || !CHANGE_PANEL.equals(def.code())) return false;
        if (user == null || user.isBlank()) return false;
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"会签中".equals(st)) return false;
        if (!"PENDING".equals(signoffResults(no).get(user))) return false;
        return !changeDeptsOf(user).isEmpty();
    }

    /**
     * 按格门禁:就地改写 items(调用方随后照常 upsert)。
     * 还原口径 —— 非本部门行(或本部门的非可编辑列)= 库内现值;缺席的部门行 = 原值补回(不软删)。
     *
     * @param strictOwnOnly 会签中填意见的窄口子传 true：**连管理员也关掉"代填任何部门行"的豁免**，
     *                      严格按 yj_user.dept_id → yj_change_dept 只放本人部门行。
     *                      已生效/归档的部门补填仍按旧口径（管理员豁免）。
     */
    private void gateChangeDetail(PanelRegistry.PanelDef def, List<Map<String, Object>> items, String no, String user,
                                  boolean strictOwnOnly) {
        boolean admin = !strictOwnOnly && isAdminUser(user);
        java.util.Set<String> mine = admin ? java.util.Set.of() : changeDeptsOf(user);
        List<String> canonical = changeDeptRows();
        List<Map<String, Object>> db = jdbc.queryForList("SELECT id, 部门, 表区, 变更后内容, 签字, 日期, 备注 FROM "
                + def.lineTable() + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        Map<String, Map<String, Object>> byDept = new LinkedHashMap<>();
        for (Map<String, Object> r : db) {
            byId.put(String.valueOf(r.get("id")), r);
            byDept.putIfAbsent(blankSafe(r.get("部门")), r);
        }
        String operator = realNameOf(user);
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (Map<String, Object> it : items) {
            Object id = it.get("id");
            Map<String, Object> cur = id == null || String.valueOf(id).isBlank() ? null : byId.get(String.valueOf(id));
            if (cur == null) {
                // 新增行:只认预置部门名(否则等于自己造一行"自己的部门"绕过映射表)
                String dept = blankSafe(it.get("部门"));
                if (!canonical.contains(dept))
                    throw new IllegalStateException("部门评审只能填预置部门行（" + String.join("、", canonical)
                            + "），不能新增「" + dept + "」行");
                if (!admin && !mine.contains(dept))
                    throw new org.springframework.security.access.AccessDeniedException(
                            "只能填写本部门（" + String.join("、", mine) + "）的栏目");
                Map<String, Object> exist = byDept.get(dept);
                if (exist != null) {   // 该部门已有行(如并发插入过):按那一行改写,不另插一行
                    seen.add(String.valueOf(exist.get("id")));
                    restoreRow(exist, it, true);
                    stampSignature(it, exist, operator);
                } else {
                    it.put("表区", CHANGE_DEPT_SECTION);
                    stampSignature(it, null, operator);
                }
                continue;
            }
            seen.add(String.valueOf(cur.get("id")));
            boolean own = admin || mine.contains(blankSafe(cur.get("部门")));
            restoreRow(cur, it, own);
            if (own) stampSignature(it, cur, operator);
        }
        // 缺席行补回:部门行不因载荷省略而被软删(软删 = 抹掉别的部门已填的内容)
        for (Map.Entry<String, Map<String, Object>> e : byId.entrySet()) {
            if (seen.contains(e.getKey())) continue;
            items.add(new LinkedHashMap<>(e.getValue()));
        }
    }

    /** 还原:可编辑列保留载荷值,其余列(含 部门/表区/签字/日期/单据编号)一律写回库内现值 */
    private void restoreRow(Map<String, Object> cur, Map<String, Object> it, boolean editable) {
        for (Map.Entry<String, Object> e : cur.entrySet()) {
            String k = e.getKey();
            if ("id".equals(k)) continue;
            if (editable && CHANGE_EDITABLE_COLS.contains(k)) continue;
            it.put(k, e.getValue());
        }
        it.put("id", cur.get("id"));
    }

    /**
     * 服务端盖章:只有「变更后内容」真的变成了非空文本才动签字/日期 ——
     * 签字 = 操作人姓名、日期 = 今天;空值/没变 → 一律不动(①空串在本引擎里是"不改动"语义,
     * 见 labelsToCols 注释;②管理员只改表头时不能把各部门的签字刷成自己)。
     * 载荷自带的签字/日期已被 restoreRow 还原,伪造签名到不了这里。
     */
    private void stampSignature(Map<String, Object> it, Map<String, Object> cur, String operator) {
        String now = blankSafe(it.get("变更后内容"));
        String old = cur == null ? "" : blankSafe(cur.get("变更后内容"));
        if (now.isEmpty() || now.equals(old)) return;
        it.put("签字", operator);
        it.put("日期", LocalDate.now().toString());
    }

    // ══════════ 产品变更申请单:会签 / 审批 / 生效钩子(2026-09-21 第④⑤条) ══════════
    // 状态链:草稿 →(填写中)→ 会签中(可选)→ 审批中(admin)→ 已生效;驳回回草稿。
    // 会签不改表:会签人在 rd_change_head.会签人(账号,逗号/顿号/分号分隔),每签一行落既有
    //   yj_form_approval(action='SIGNOFF'),「会签中」= 存在 PENDING 签名(照 yj_plan_term 的做法)。
    // 生效 = 按勾选的受控文件**复制出下一版草稿**(带「变更来源单号」)+ 通知该文件责任人。

    /** 四个受控文件:显示名(勾选写入 rd_change_head.变更文件,顿号分隔)→ 面板编码 */
    private static final Map<String, String> CHANGE_FILE_PANELS = Map.of(
            "成型工艺清单", "RD_MOLD_PROC",
            "组装工艺清单", "RD_ASM_PROC",
            "规格书", "RD_SPEC_DOC",
            "出货检验计划表", "RD_INSP_PLAN");

    /** 变更单头字段取值(取不到返回空串) */
    private String changeHead(String no, String col) {
        List<String> v = jdbc.queryForList("SELECT ISNULL([" + col + "], N'') FROM rd_change_head WHERE 单据编号 = ?", String.class, no);
        return v.isEmpty() ? "" : String.valueOf(v.get(0)).trim();
    }

    /** 制单人(rd_change_head.asp_user1;查不到返回空串) */
    private String changeAuthor(String no) {
        List<String> v = jdbc.queryForList("SELECT TOP 1 ISNULL(asp_user1, N'') FROM rd_change_head WHERE 单据编号 = ?", String.class, no);
        return v.isEmpty() ? "" : String.valueOf(v.get(0)).trim();
    }

    /** 变更单的身份门禁:只有**发起人(制单人)∪ 管理员**能提交会签/提交审批/撤回会签 */
    private void requireChangeInitiator(String no, String user) {
        if (isAdminUser(user)) return;
        String author = changeAuthor(no);
        if (author.isEmpty() || !author.equals(user))
            throw new org.springframework.security.access.AccessDeniedException("只有本变更单的发起人（或管理员）可以执行该动作");
    }

    /** 会签人账号清单(rd_change_head.会签人:逗号/顿号/分号/空格分隔;去重保序) */
    private List<String> signersOf(String no) {
        String raw = changeHead(no, "会签人");
        Set<String> seen = new java.util.LinkedHashSet<>();
        for (String s : raw.split("[,，、;；\\s]+")) if (!s.isBlank()) seen.add(s.trim());
        return new ArrayList<>(seen);
    }

    /** 会签结果(会签人账号 → result);重发会签时旧行已删,故一账号一行 */
    private Map<String, String> signoffResults(String no) {
        Map<String, String> out = new LinkedHashMap<>();
        jdbc.query("SELECT operator, result FROM yj_form_approval WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF' ORDER BY id",
                (java.sql.ResultSet rs) -> {   // 块体=void → RowCallbackHandler(表达式体会被当成 ResultSetExtractor,不遍历行)
                    out.put(String.valueOf(rs.getString("operator")).trim(), String.valueOf(rs.getString("result")));
                },
                CHANGE_PANEL, no);
        return out;
    }

    /** 还等着签的会签人(「会签中」的判据) */
    private List<String> signoffPending(String no) {
        return signoffResults(no).entrySet().stream()
                .filter(e -> "PENDING".equals(e.getValue())).map(Map.Entry::getKey).toList();
    }

    /** 会签是否已全部通过(至少一人,且无 PENDING/REJECTED) */
    private boolean signoffAllApproved(String no) {
        Map<String, String> res = signoffResults(no);
        return !res.isEmpty() && res.values().stream().allMatch("APPROVED"::equals);
    }

    /**
     * 会签全部通过 → 「待批准」（2026-11-19 用户口径：「所有会签人会签通过之后，
     * 由管理员进行一个最终的审批然后归档」）。
     *
     * <p>**沿用既有状态流转，不自造状态机**：与两级审批同一条落库写法 ——
     * `yj_doc_status.pending='Y'` + `approve_node=2`；状态推导在两处（ButtonService.docStatusOf /
     * QueryService.docStatus）把它显示成 RD_CHANGE 专属的「待批准」，其余面板的 node=2 仍是
     * 「待二级审批」。没有新列、没有新表。</p>
     *
     * <p>与 {@link #doSubmitApproval} 的差异：那一步是「发起人 → 一级审批人」，会做编制落值、
     * 必填校验并按审批权通知；这里最后一位会签人通常不是发起人，也不再有"一级审批人"，
     * 只做：pending_by 记发起人（列表「提交人」显示正确）→ 通知管理员 → 留一条 SUBMIT 痕。</p>
     */
    private Map<String, Object> submitChangeFinalApproval(PanelRegistry.PanelDef def, String no, String opinion) {
        if (!CHANGE_PANEL.equals(def.code())) throw new IllegalStateException("仅产品变更申请单可提交最终批准");
        if (!signoffAllApproved(no)) throw new IllegalStateException("会签尚未全部通过，不能提交最终批准");
        String operator = currentUserName();
        String author = changeAuthor(no);
        String pendingBy = author.isBlank() ? operator : author;
        // 竞态守卫：最后一位会签人双击时只有一次能推进（signoffApprove 的 UPDATE 已限 PENDING，
        // 这里再保证不会把已生效/已归档的单重新拉回待批准）。
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET pending = 'Y', pending_by = ?, pending_at = GETDATE(), "
                        + "  shr = NULL, shsj = NULL, canceled = 'N', approve_node = 2, l2_approver = NULL, update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, pending, pending_by, pending_at, canceled, approve_node, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), 'N', 2, GETDATE());",
                def.code(), no, pendingBy, pendingBy);
        recordApproval(def.code(), no, "SUBMIT", "PENDING",
                opinion == null || opinion.isBlank() ? "会签全部通过，提交管理员批准" : opinion);
        // 管理员终审：通知 admin 账号。这里不复用 sendToApprovers —— 那套按 can_approve 找审批角色，
        // RD_CHANGE 在权限矩阵里通常没有审批角色（2026-11-19 口径：终审固定 admin）。
        notify(() -> messageService.send(messageService.admins(), MessageService.APPROVAL_SUBMITTED,
                def.code(), no, Map.of("docNo", no, "actor", operator,
                        "opinion", opinion == null ? "" : opinion, "panelName", def.name()), operator));
        return result(no, "待批准");
    }

    /** 会签留痕(operator = 会签人本人,不是当前操作者) */
    private void recordSignoff(String no, String signer, String result, String opinion) {
        jdbc.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time) "
                        + "VALUES (?,?,?,?,1,?,?,SYSDATETIME())",
                CHANGE_PANEL, no, "SIGNOFF", result, signer, opinion == null || opinion.isEmpty() ? null : opinion);
    }

    /**
     * 提交会签(发起人 ∪ 管理员):勾了「需会签=是」且填了会签人才能提交。
     * 重发会签会清掉上一轮签名(驳回后再发起=新一轮),每个会签人收 SIGNOFF_REQUESTED。
     */
    private Map<String, Object> submitSignoff(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!CHANGE_PANEL.equals(def.code())) throw new IllegalStateException("仅产品变更申请单可提交会签");
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String user = currentUserName();
        requireChangeInitiator(no, user);
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if ("会签中".equals(st)) throw new IllegalStateException("本单会签进行中，无需重复提交");
        if (!"草稿".equals(st)) throw new IllegalStateException("仅草稿状态可提交会签（当前：" + st + "）");
        if (!"是".equals(changeHead(no, "需会签"))) throw new IllegalStateException("本单未勾选「需会签」，直接提交审批即可");
        // 两种变更(2026-09-30 需求《产品开发系统需求汇总.xlsx》sheet「变更」底部两行原文):
        //   「严格变更 = 按上述流程」(六步:发起 → 填原因/上传 → 填需修改文件及处理方案
        //     → 分发给文件负责人修改 → 审核人审批 → 受控关闭;会签是这条链上的多部门确认)
        //   「快捷变更 = 冯总审批」—— 只需审核人点头,不走走会签。
        // 故:快捷变更**禁止**提交会签(勾了「需会签」也不放行),直接「提交审批」。
        // ⚠ changeHead 是按**物理列名**拼 SQL 的(见其实现 `SELECT ISNULL([col] ...)`),
        //   所以这里要传"备用1"而不是字段 label「变更类型」——该字段走备用列池,label 与列名不同名
        //   (实测传 label 会 500:列名 '变更类型' 无效)。
        if (CHANGE_KIND_FAST.equals(changeHead(no, "备用1")))
            throw new IllegalStateException("本单是「快捷变更」（冯总审批即可），无需会签；请直接「提交审批」");
        List<String> signers = signersOf(no);
        if (signers.isEmpty()) throw new IllegalStateException("请先填写会签人（账号）");
        if (signers.contains(user) && !isAdminUser(user))
            throw new IllegalStateException("发起人不能是会签人（编制与会签分离）");
        for (String s : signers)
            if (!isEnabledUser(s)) throw new IllegalStateException("会签人账号不存在或已停用：" + s);
        jdbc.update("DELETE FROM yj_form_approval WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF'", CHANGE_PANEL, no);
        for (String s : signers) recordSignoff(no, s, "PENDING", "");
        recordApproval(def.code(), no, "SIGNOFF_SUBMIT", "PENDING", "会签人：" + String.join("、", signers));
        notify(() -> messageService.send(signers, MessageService.SIGNOFF_REQUESTED, def.code(), no,
                Map.of("docNo", no, "actor", user, "panelName", def.name()), user));
        return result(no, "会签中");
    }

    /**
     * 会签通过 → 在该会签人所属部门的纸面行上盖「签字 + 日期」（2026-11-17 用户口径 A）。
     *
     * <p>用户原话：「会签人员直接会签人签名后直接显示对应部门以及签名信息到表格」+
     * 追问确认「点通过即在该部门行写"签字+日期"，内容留空（或写"/"）」。</p>
     *
     * <p>映射口径与填写门禁**同一套**（{@link #changeDeptsOf}：
     * `yj_user.dept_id → yj_change_dept.部门`），不另造规则：
     * · 一个账号可能映射到多个部门（如 9/12 都是品质部）⇒ 这些部门行**都盖**；
     * · 映射里查不到部门（账号没配 dept_id）⇒ **静默跳过**，不影响会签本身
     *   —— 会签是流程动作，盖章只是纸面留痕，不能因缺映射把人卡住；
     * · 只写 签字/日期 两列，「变更后内容」保持原样（没给意见就是空）。</p>
     *
     * <p>幂等：只更新 `签字` 为空或就是本人的行，重复签不会刷掉别人的签名。
     * 一票否决（驳回）不走这里 —— 驳回本来就不该留签名。</p>
     */
    private void stampSignoffDeptRow(PanelRegistry.PanelDef def, String no, String user) {
        try {
            java.util.Set<String> depts = changeDeptsOf(user);
            if (depts.isEmpty()) return;
            String signer = realNameOf(user);
            String today = LocalDate.now().toString();
            for (String dept : depts) {
                if (dept == null || dept.isBlank()) continue;
                jdbc.update("UPDATE " + def.lineTable() + " SET 签字 = ?, 日期 = ? "
                                + " WHERE " + def.groupCol() + " = ? AND 部门 = ? "
                                + "   AND ISNULL(表区, N'') = ? AND ISNULL(asp_cancel,'N') <> 'Y' "
                                + "   AND (ISNULL(签字, N'') = N'' OR 签字 = ?)",
                        signer, today, no, dept, CHANGE_DEPT_SECTION, signer);
            }
        } catch (Exception e) {
            // 盖章失败不得拖垮会签（会签已落库）；只在日志里留痕
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("会签部门行盖章失败 panel={} no={} user={}: {}", def.code(), no, user, e.toString());
        }
    }

    /** 会签通过(仅本单会签人):全部签完 → **自动**转「待批准」，由 admin 最终批准/驳回（2026-11-19） */
    private Map<String, Object> signoffApprove(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String user = currentUserName();
        requireSigner(no, user);
        String opinion = opinionOf(formData);
        int n = jdbc.update("UPDATE yj_form_approval SET result = 'APPROVED', opinion = ?, create_time = SYSDATETIME() "
                        + "WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF' AND result = 'PENDING' AND operator = ?",
                opinion.isEmpty() ? null : opinion, CHANGE_PANEL, no, user);
        if (n == 0) throw new IllegalStateException("会签已处理，请刷新后查看");
        // 🔴 会签即盖章（2026-11-17 用户口径 A）：
        //   「点通过即在该部门行写"签字+日期",内容留空(或写"/")」
        //   此前只有 stampSignature 那条路（**填了「变更后内容」并保存**才盖章）——
        //   会签人只点「会签通过」不填内容时，纸面「三、部门评审意见」里他那一行
        //   永远停在「/ /」（用户截图即此状）。这里补上"签了就算"的通道。
        //   ⚠ 只写 签字/日期 两列：不动「变更后内容」（用户没给意见就让它空着，
        //     尊重实际输入，也让 stampSignature 的"内容变了才盖章"口径不被污染）。
        stampSignoffDeptRow(def, no, user);
        if (signoffPending(no).isEmpty()) {
            // 全部通过：2026-11-19 用户口径改为「待管理员最终批准」——不再直接进「审批中」。
            // 注意这一步刻意不走 doSubmitApproval：最后一位会签人通常不是发起人，且没有一级审批人。
            submitChangeFinalApproval(def, no, opinion);
            notify(() -> messageService.sendToAuthor(def.headTable(), def.code(), no, MessageService.SIGNOFF_PASSED,
                    Map.of("docNo", no, "actor", user, "panelName", def.name()), user));
            return result(no, "待批准");
        }
        return result(no, "会签中");
    }

    /** 会签驳回(仅本单会签人,意见必填):回草稿,其余待签一并作废,通知发起人 */
    private Map<String, Object> signoffReject(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String user = currentUserName();
        requireSigner(no, user);
        String opinion = opinionOf(formData);
        if (opinion.isEmpty()) throw new IllegalStateException("会签驳回必须填写意见");
        int n = jdbc.update("UPDATE yj_form_approval SET result = 'REJECTED', opinion = ?, create_time = SYSDATETIME() "
                        + "WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF' AND result = 'PENDING' AND operator = ?",
                opinion, CHANGE_PANEL, no, user);
        if (n == 0) throw new IllegalStateException("会签已处理，请刷新后查看");
        // 其余待签作废(一票否决:不留"还在会签中"的假状态)
        jdbc.update("UPDATE yj_form_approval SET result = 'CANCELED', opinion = N'他人已驳回，本签作废', create_time = SYSDATETIME() "
                + "WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF' AND result = 'PENDING'", CHANGE_PANEL, no);
        recordApproval(def.code(), no, "SIGNOFF_REJECT", "REJECTED", opinion);
        notify(() -> messageService.sendToAuthor(def.headTable(), def.code(), no, MessageService.SIGNOFF_REJECTED,
                Map.of("docNo", no, "actor", user, "opinion", opinion, "panelName", def.name()), user));
        return result(no, "草稿");
    }

    /** 撤回会签(发起人 ∪ 管理员):会签中 → 草稿(卡死出口,照「撤回删除/修改申请」口径) */
    private Map<String, Object> signoffWithdraw(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String user = currentUserName();
        requireChangeInitiator(no, user);
        if (signoffPending(no).isEmpty()) throw new IllegalStateException("本单当前没有待签的会签");
        jdbc.update("UPDATE yj_form_approval SET result = 'WITHDRAWN', opinion = N'发起人撤回', create_time = SYSDATETIME() "
                + "WHERE panel_code = ? AND form_no = ? AND action = 'SIGNOFF' AND result = 'PENDING'", CHANGE_PANEL, no);
        recordApproval(def.code(), no, "SIGNOFF_WITHDRAW", "WITHDRAWN", "撤回人：" + user);
        // 不打扰会签人:撤回=这轮不算,发起人改完会重新发起会签(那时会再收到请求)
        return result(no, "草稿");
    }

    /** 会签人身份校验(管理员豁免:救急可代签,与其余动作同口径) */
    private void requireSigner(String no, String user) {
        if (isAdminUser(user)) return;
        if (!signersOf(no).contains(user))
            throw new org.springframework.security.access.AccessDeniedException(
                    "仅本单会签人（" + String.join("、", signersOf(no)) + "）可会签");
    }

    /**
     * 变更生效钩子(审批通过时执行):按 rd_change_head.变更文件 勾选的每个文件
     * **复制出下一版草稿**(带「变更来源单号」= 本变更单号)+ 通知该文件责任人(rd_dev_task.负责人;
     * 没登记责任人时兜底通知管理员,避免"生成了没人知道")。
     * 返回「显示名 新单号」清单(写进生效留痕,便于日后追)。
     */
    private String applyChangeEffect(String no, String operator) {
        List<String> names = new ArrayList<>();
        for (Map.Entry<String, String> e : CHANGE_FILE_PANELS.entrySet()) {
            if (!changeHead(no, "变更文件").contains(e.getKey())) continue;
            String panelCode = e.getValue();
            try {
                String product = changeHead(no, "产品编号");
                String newNo = cloneDocForChange(panelCode, product, no, operator);
                if (newNo == null) continue;
                names.add(e.getKey() + " " + newNo);
                String assignee = devTaskService.assignsOf(product).get(panelCode);
                final String doc = newNo, actor = operator, productName = changeHead(no, "产品名称");
                if (assignee != null && !assignee.isBlank()) {
                    notify(() -> messageService.send(List.of(assignee), MessageService.CHANGE_EFFECTIVE, panelCode, doc,
                            Map.of("docNo", doc, "changeNo", no, "actor", actor, "panelName", e.getKey()), actor));
                } else {
                    notify(() -> messageService.sendToAdmins(panelCode, doc, MessageService.CHANGE_EFFECTIVE,
                            Map.of("docNo", doc, "changeNo", no, "actor", actor, "panelName", e.getKey()), actor));
                }
            } catch (Exception ex) {
                log.warn("change-effect: 生成下一版草稿失败 panel={} change={} err={}", panelCode, no, ex.getMessage());
                names.add(e.getKey() + " 生成失败：" + ex.getMessage());
            }
        }
        return names.isEmpty() ? "（本单未勾选受控文件，未生成草稿）" : String.join("；", names);
    }

    /**
     * 为变更单复制出某受控文件的**下一版草稿**:
     * 有既有版本(该产品最新一张未作废单)→ 整单复制(头字段 + 全部明细行),新单号、`变更来源单号`=变更单号;
     * 没有既有版本 → 建一张只带产品标识与来源单号的空白草稿(受控文件本来就是新做的)。
     * 新单是**草稿**(saved='Y' 未审核),责任人按正常流程编辑→保存→重新走受控审核。
     */
    private String cloneDocForChange(String panelCode, String product, String changeNo, String operator) {
        PanelRegistry.PanelDef t = registry.panel(panelCode);
        if (t == null || !t.isDoc()) return null;
        String pkey = DevTaskService.productKeyOf(panelCode);
        String srcNo = null;
        if (product != null && !product.isBlank()) {
            List<String> src = jdbc.queryForList("SELECT TOP 1 " + t.groupCol() + " FROM " + t.headTable()
                    + " WHERE [" + pkey + "] = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", String.class, product);
            srcNo = src.isEmpty() ? null : String.valueOf(src.get(0));
        }
        String newNo = formNoService.next(t.prefix(), operator);
        Map<String, Object> headCols = new LinkedHashMap<>();
        if (srcNo != null) {
            Map<String, Object> src = jdbc.queryForMap("SELECT * FROM " + t.headTable() + " WHERE " + t.groupCol() + " = ?", srcNo);
            for (Map.Entry<String, Object> e : src.entrySet()) {
                String c = e.getKey();
                if ("id".equals(c) || t.groupCol().equals(c) || c.startsWith("asp_") || "变更来源单号".equals(c)) continue;
                headCols.put(c, e.getValue());
            }
        } else {
            if (product != null && !product.isBlank()) headCols.put(pkey, product);
        }
        if (tableCols(t.headTable()).contains("变更来源单号")) headCols.put("变更来源单号", changeNo);
        headCols.put(t.groupCol(), newNo);
        insertRow(t.headTable(), headCols, operator);
        if (srcNo != null) {
            List<Map<String, Object>> lines = jdbc.queryForList("SELECT * FROM " + t.lineTable()
                    + " WHERE " + t.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", srcNo);
            for (Map<String, Object> line : lines) {
                Map<String, Object> cols = new LinkedHashMap<>();
                for (Map.Entry<String, Object> e : line.entrySet()) {
                    String c = e.getKey();
                    if ("id".equals(c) || t.groupCol().equals(c) || c.startsWith("asp_")) continue;
                    cols.put(c, e.getValue());
                }
                cols.keySet().retainAll(tableCols(t.lineTable()));
                cols.put(t.groupCol(), newNo);
                insertRow(t.lineTable(), cols, operator);
            }
        }
        markDocSaved(panelCode, newNo, true);
        return newNo;
    }

    // ══════════════════════════════════════════════════════════════════════════════════
    // 复制单据(2026-11-23 用户口径)
    //
    // 用户原话:「给立项申请表、产品信息表、外部开发、非开发样品申请单,这 4 个单据都需要一个单据
    //   复制功能,就是复制单据内容为一个新的草稿,因为很多单据可能是一个客户需要的产品内容,但是
    //   可能就是改了一点点,所以重新全部填写很麻烦……当然那些自动生成的单据编号这些就还是按新的
    //   单据规则来生成,而不是把这些也照搬过来」。
    //
    // 契约(逐条对应需求,改这里前先读):
    //   ① 源单 = 当前选中那张(formData 的「编号」/「单据编号」),必须存在且未作废;
    //      **任何状态都可复制**(已归档是主要场景 —— 用户要复用的正是定稿内容)。
    //   ② 新单号走 nextDocNoFor(def, user):RD_SAMPLE_EXT 的「账号-日期-序号」由它内部处理,
    //      绝不照搬源单号。
    //   ③ 表头逐列拷贝,但按 COPY_DOC_SKIP_LABELS 的**标签**解析成列后清空(不写死物理列名);
    //      结构列(id/分组列/asp_*)与状态列(单据状态/编号/saved)按列名判。
    //   ④ 明细:该单全部未作废行,跳 id/分组列/asp_*/行序,落新单号。
    //   ⑤ 新单 = 草稿(markDocSaved false),不进审批;返回 {编号: newNo}。
    //   ⑥ 权限:复用「新增」口径(PanelPermissionService.hasAnyPerm add/modify,管理员恒过),
    //      与「保存」这条建单路径同一把闸门,不自造第二套。
    // ══════════════════════════════════════════════════════════════════════════════════

    /**
     * 可复制单据的面板(白名单,与 PanelConfigService 的按钮注入同源)。
     *
     * <p>为什么要有白名单:这颗按钮的语义是「整单另存为新草稿」,对每张单据都放开等于给所有面板
     * 多一条绕过「新增 + 必填」的建单入口。用户只要这 4 张。</p>
     */
    public static final java.util.Set<String> COPY_DOC_PANELS = java.util.Set.of(
            "RD_APPROVAL", "RD_PROD_INFO", "RD_SAMPLE_EXT", "RD_SAMPLE_ND");

    /**
     * 复制时**必须清空**的表头标签(签核/审批留痕 + 唯一/自动派生键)。
     *
     * <p>分三类,来源都是用户口径与库里的既有事实:</p>
     * <ol>
     *   <li><b>签核留痕</b>:新单必须空白,审批动作才会回填(取值见 ButtonService 各
     *       writeSampleSign / applyGrade / 审批回填)—— 照搬会让新单"出生就带着别人的签字";</li>
     *   <li><b>唯一键</b>:{@code RD_PROD_INFO.产品编号} 有唯一性校验(ensureProductCodeUnique),
     *       {@code RD_APPROVAL.文档编号} 也做重复校验且由「客户编码 + 日期」自动派生
     *       (DocSheet.applyApprovalDocNo),复制后必须重算;</li>
     *   <li><b>附件</b>:附件锚点是「面板 + 单号 + 字段」(AttachmentService 类注释),旧文件不该
     *       挂到新单上 —— 由 {@link #isAttachField} 按 data_type='附件' 动态判,不写死标签。</li>
     * </ol>
     *
     * <p>⚠ 只按**标签**清,取不到的标签自然跳过(yj_field 没有那一格就不存在物理列)——
     * 这是需求里「能取到列就清空,取不到跳过」的落地方式。</p>
     */
    private static final java.util.Set<String> COPY_DOC_SKIP_LABELS = new java.util.LinkedHashSet<>(java.util.List.of(
            // ── a/b. 状态与编号(按标签,与按列名判的那几条互为兜底) ──
            //   「saved」是 yj_doc_status 的保存标记,不在业务表里;这里列出来是为了让
            //   「状态/编号不得照搬」这条口径一处可读(物理上按列名判,见 copyDocToDraft)。
            "单据状态", "编号", "单据编号", "saved",
            // ── c. 签核/审批留痕(新单必须空白,审批后才填) ──
            "申请立项人", "申请立项日期",
            "审核人", "确认人",
            "申请", "审核", "确认",
            "批准人", "批准签字", "批准日期",
            "审核人（一级审批人）", "审核人（二级审批人）",
            "产品负责人", "表单审核人",
            "编写人", "编辑人", "一级审核人", "二级审核人", "责任人",
            // ── d. 唯一/自动派生键 ──
            //   产品编号:RD_PROD_INFO 有唯一约束(ensureProductCodeUnique),必须让用户填新的;
            //   文档编号:RD_APPROVAL = 客户编码 + 日期自动生成(DocSheet.applyApprovalDocNo),
            //     且保存时做重复校验(ensureDocNoUnique),复制后应重算 —— 清空即可。
            "产品编号", "文档编号",
            // ── e. 立项流程三格(备用1/2/3/4:对接人/项目责任人/责任人确认/确认时间)──
            //   它们由定级分发 → 确认责任人两步按钮写入;新单还没走流程,留着就是伪造流程状态。
            //   ⚠ 用**标签**而不是物理列名:这几格在 yj_field 里 label 是「对接人/项目责任人/
            //     责任人确认/确认收到时间」,物理列才是 备用1..4(AGENTS §5① label ≠ 物理列名)。
            "对接人", "项目责任人", "责任人确认", "确认收到时间", "项目等级"));

    /** 该 label 对应的 yj_field 是不是附件列(data_type='附件')—— 附件锚点按单号,不能带过去 */
    private boolean isAttachField(PanelRegistry.PanelDef def, String label) {
        PanelRegistry.FieldDef f = def.byLabel(label);
        return f != null && f.dataType() != null && "附件".equals(f.dataType().trim());
    }

    /**
     * 项目进度查询「项目定级原则」的保存（2026-11-23 用户口径，窄通道）。
     *
     * <p>RD_PROGRESS 是只读汇总面板（服务端拦掉全部写按钮），这张纸只有这一格需要可编辑，
     * 故单独给一条只改一列的更新语句 —— 不经过 save()，不会顺手改动任何其它字段/状态。</p>
     *
     * <p>目标行 = 该面板当前唯一那张未作废的单（单单据面板，按 id 倒序取最新一张；
     * 一张都没有时插入一行只含该列的表头，保证第一次编辑就能落库）。</p>
     */
    @Transactional
    public Map<String, Object> saveProgressPrinciple(String text) {
        String val = text == null ? "" : text.trim();
        if (val.length() > 1000) val = val.substring(0, 1000);
        PanelRegistry.PanelDef def = registry.panel("RD_PROGRESS");
        String table = def == null ? "rd_progress" : def.headTable();
        List<String> nos = jdbc.queryForList(
                "SELECT TOP 1 [" + def.groupCol() + "] FROM " + table
                        + " WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", String.class);
        if (nos.isEmpty()) {
            throw new IllegalStateException("项目进度单还不存在：请先点「同步进度」生成进度单，再编辑该说明");
        }
        String no = nos.get(0);
        jdbc.update("UPDATE " + table + " SET [项目定级原则] = ? WHERE [" + def.groupCol() + "] = ?", val, no);
        log.info("[项目定级原则] {} 已保存(长度 {})", no, val.length());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", no);
        out.put("项目定级原则", val);
        return out;
    }

    // Take the same transaction lock before touching either a draft row or the system document-number pool.
    // Otherwise two already-created drafts can each lock their own row then deadlock scanning for MAX.
    private void lockRdNumbers(String panel) {
        // 面板缓存命中时这是首条 SQL。先读面板定义启动 JDBC 隐式事务，不能提前锁草稿或另开嵌套事务。
        Integer rc = jdbc.queryForObject("DECLARE @rc int;"
                + " IF @@TRANCOUNT=0 SELECT @rc=COUNT(*) FROM dbo.yj_panel WHERE panel_code=N'RD_APPROVAL';"
                + " IF @@TRANCOUNT=0 SET @rc=-999;"
                + " ELSE EXEC @rc=sys.sp_getapplock @Resource=?,"
                + " @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000;"
                + " SELECT @rc;", Integer.class, "YINJIA." + panel + ".Number");
        if (rc == null || rc < 0) {
            log.warn("{} 编号事务锁获取失败 rc={}", panel, rc);
            throw new IllegalStateException("编号分配繁忙，请重试");
        }
    }

    private String allocateApprovalNumber(String customer) {
        if (customer == null || customer.isBlank()) return "";
        String prefix = customer + LocalDate.now().format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        // 现场兼容级别 100 不识别 TRY_CONVERT。与系统号池一样使用 TRY_CAST，保留原范围锁。
        Integer last = jdbc.queryForObject("SELECT ISNULL(MAX(TRY_CAST(RIGHT(RTRIM(文档编号),2) AS int)),0)"
                + " FROM rd_approval WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE LEFT(文档编号,LEN(?))=? AND LEN(文档编号)=LEN(?)+2"
                + " AND RIGHT(RTRIM(文档编号),2) LIKE '[0-9][0-9]'", Integer.class, prefix, prefix, prefix);
        int next = last == null ? 1 : last + 1;
        if (next > 99) throw new IllegalStateException("该客户当日立项编号已用完（99张）");
        return prefix + String.format(java.util.Locale.ROOT, "%02d", next);
    }

    /**
     * 复制单据 → 新草稿(按钮「复制单据」的唯一实现)。
     *
     * @param def      当前面板(必须 ∈ {@link #COPY_DOC_PANELS})
     * @param formData 前端载荷,只用里面的「编号」/「单据编号」
     * @return {@code {编号: 新单号, 源单据编号: 源单号, 单据状态: "草稿", 明细行数: n}}
     */
    private Map<String, Object> copyDocToDraft(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!COPY_DOC_PANELS.contains(def.code()))
            throw new IllegalStateException("该面板不支持复制单据：" + def.name());
        String user = currentUserName();
        // 权限:「新增」口径(add/modify 词,管理员恒过)。与 save() 建单同一把闸门 ——
        // 复制出来的就是一张新单,能建单的人才能复制,不能建单的人复制等于绕过权限建单。
        if (!panelPermissionService.hasAnyPerm(def.code(), "add", "modify"))
            throw new org.springframework.security.access.AccessDeniedException(
                    "当前角色没有该面板的「新增保存/申请修改」权限，无法复制单据");
        if ("RD_APPROVAL".equals(def.code())) lockRdNumbers(def.code());
        String srcNo = requireCopySourceNo(formData);
        String headTable = def.hasHeadTable() ? def.headTable() : def.lineTable();
        if (headTable == null || headTable.isBlank())
            throw new IllegalStateException("该面板没有单据表，无法复制单据：" + def.name());
        // 源单必须存在且未作废(任何状态都可以复制,包括已归档 —— 那正是主要场景)
        Map<String, Object> srcHead;
        try {
            srcHead = jdbc.queryForMap("SELECT * FROM " + headTable + " WHERE " + def.groupCol() + " = ?"
                    + " AND ISNULL(asp_cancel,'N') <> 'Y'", srcNo);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new IllegalStateException("源单据不存在或已作废：" + srcNo);
        }
        String srcStatus = String.valueOf(docStatusOf(def.code(), srcNo).get("status"));
        String newNo = nextDocNoFor(def, user);
        // 号池刚发出的号若与残留状态行撞上(历史脏数据),清掉陈旧状态,免得新单继承旧归档标记
        clearStaleDocStatus(def, newNo);
        // ── 表头 ──
        Map<String, Object> headCols = new LinkedHashMap<>();
        Map<String, String> labelOfCol = new java.util.HashMap<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("header")) labelOfCol.putIfAbsent(f.col(), f.label());
        java.util.Set<String> headPhysical = tableCols(headTable);
        for (Map.Entry<String, Object> e : srcHead.entrySet()) {
            String col = e.getKey();
            if (isCopyStructuralCol(def, col)) continue;
            // 状态/编号列按列名兜底判(元数据里「单据状态」没有对应物理列,只有 group/code 列)
            if ("单据状态".equals(col) || "saved".equals(col)) continue;
            String label = labelOfCol.get(col);
            if (label != null && COPY_DOC_SKIP_LABELS.contains(label)) continue;
            if (label != null && isAttachField(def, label)) continue;
            if (!headPhysical.isEmpty() && !headPhysical.contains(col)) continue;
            Object v = e.getValue();
            if (v == null) continue;
            headCols.put(col, v);
        }
        // 新单号落分组列(与 code_col 同值时也写一次,与 save() 的空草稿分支同口径)
        headCols.put(def.groupCol(), newNo);
        if (def.codeCol() != null && !def.codeCol().isBlank()
                && !def.codeCol().equals(def.groupCol())
                && (headPhysical.isEmpty() || headPhysical.contains(def.codeCol()))) {
            headCols.put(def.codeCol(), newNo);
        }
        // 立项申请:文档编号是 NOT NULL 且「客户编码 + 日期」自动派生 ⇒ 复制后按新日期重算,
        //   客户编码取不到就写空串(保存时仍可通过,必填校验只在提交口径生效)。
        //   落点按 yj_field 的 label→col 解析,不写死列名。
        PanelRegistry.FieldDef docNoF = def.byLabel("文档编号");
        if (docNoF != null && (headPhysical.isEmpty() || headPhysical.contains(docNoF.col()))) {
            // 客户编码同样走 label→col(立项申请的「客户编号」物理列就是 客户编号,但别写死)
            PanelRegistry.FieldDef custF = def.byLabel("客户编号");
            String custCode = custF == null ? null : str(headCols.get(custF.col()));
            // 🔴 2026-11-23 用户报障「复制过来内容不全」的可见症状之一：立项申请的右上角
            //   「项目编号」复制后**永久空白**。根因是本段只从 客户编号 取前缀，源单客户编号为空
            //   （实测 LXA-2026-11-0012 的 客户编号 本就是空）⇒ 拼出来是空串。
            //   补两条兜底：① 从「客户名」里抠编码（与前端 approvalCustomerCode.resolveCustomerCode
            //   同口径：客户名里常直接带 A-60 这种号）；② 仍没有就按客户名回查客户档案取 dm。
            if (custCode == null || custCode.isBlank()) {
                PanelRegistry.FieldDef nameF = def.byLabel("客户名");
                String custName = nameF == null ? null : str(headCols.get(nameF.col()));
                custCode = customerCodeFrom(custName);
            }
            String ymd = LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd"));
            headCols.put(docNoF.col(), "RD_APPROVAL".equals(def.code()) ? allocateApprovalNumber(custCode)
                    : custCode == null ? "" : custCode + ymd);
        }
        // ⚠ 单据日期**照抄源单**,不改成今天 —— 需求是"逐列拷贝,只跳过列出的那几类":
        //   复制出来的是一份可改的草稿,日期该由用户按实际情况改,不该由系统悄悄替换。
        insertRow(headTable, headCols, user);
        // ── 明细 ──
        int lineCount = 0;
        String lineTable = def.lineTable();
        if (lineTable != null && !lineTable.isBlank()) {
            List<Map<String, Object>> lines = jdbc.queryForList("SELECT * FROM " + lineTable
                    + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY "
                    + SpecDetailOrder.orderBy(def.code(), ""), srcNo);
            java.util.Set<String> linePhysical = tableCols(lineTable);
            // 2026-11-23 修正:原注释称「行序让 insertRow 侧重排」,而 insertRow 实际**不重排**
            //   ⇒ 复制出来的明细保留源单的行号(中间断号、或从中间开始)。这里显式从 1 连续编号,
            //   并对「行序 / 序号」两个既有语义各写一次(面板用哪个就命中哪个)。
            String seqCol = lineSeqColOf(def);
            int seq = 1;
            for (Map<String, Object> line : lines) {
                Map<String, Object> cols = new LinkedHashMap<>();
                for (Map.Entry<String, Object> e : line.entrySet()) {
                    String col = e.getKey();
                    if (isCopyStructuralCol(def, col)) continue;
                    if (isLineSeqCol(def, col)) continue;          // 行序由下面统一重排
                    if (!linePhysical.isEmpty() && !linePhysical.contains(col)) continue;
                    if (e.getValue() == null) continue;
                    cols.put(col, e.getValue());
                }
                cols.put(def.groupCol(), newNo);
                if (seqCol != null) cols.put(seqCol, seq);          // 新单从 1 开始连续
                insertRow(lineTable, cols, user);
                seq++;
                lineCount++;
            }
        }
        // ── 尾账:新单=草稿(不进审批) ──
        markDocSaved(def.code(), newNo, false);
        log.info("[复制单据] {} {} → {} (源状态 {}、表头 {} 列、明细 {} 行)",
                def.code(), srcNo, newNo, srcStatus, headCols.size(), lineCount);
        Map<String, Object> out = result(newNo, "草稿");
        out.put("源单据编号", srcNo);
        out.put("源单据状态", srcStatus);
        out.put("明细行数", lineCount);
        return out;
    }

    /**
     * 客户名 → 客户编码（复制单据时拼「文档编号」用）。
     *
     * <p>与前端 {@code core/views/approvalCustomerCode.resolveCustomerCode} 同口径，分两步：</p>
     * <ol>
     *   <li>客户名里直接写着编码的（如「B-85-06 青岛伊可普」）⇒ 用正则抠出来，不发 SQL；</li>
     *   <li>否则按客户名回查客户档案（{@code KHDA} 面板的头表 {@code bd_khda} 的 dm/mc）——
     *       表名/列名取不到就放弃（返回 null），绝不因为一个前缀把复制整个搞挂。</li>
     * </ol>
     */
    private String customerCodeFrom(String custName) {
        String name = custName == null ? "" : custName.trim();
        if (name.isEmpty()) return null;
        // ① 名字里带的编码：字母段(1-4) + '-' + 数字开头（A-60 / B-85-06 / C-112），与前端同一形态
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("[A-Za-z]{1,4}-[0-9][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*").matcher(name);
        if (m.find()) return m.group();
        // ② 回查客户档案（面板编码 KHDA；表/列缺失一律当取不到）
        try {
            PanelRegistry.PanelDef kh = registry.panel("KHDA");
            if (kh == null) return null;
            // ⚠ 客户档案是**档案(flat)面板**：生产实测 yj_panel 里 KHDA 的 head_table 为空、
            //   数据在 line_table(= dm_kh)。首版只认 headTable ⇒ 直接 return null，
            //   于是「客户编号为空时按客户名回查」这条兜底整个失效（复制件项目编号仍空白，2026-11-23 实测）。
            String khTable = (kh.headTable() != null && !kh.headTable().isBlank()) ? kh.headTable() : kh.lineTable();
            if (khTable == null || khTable.isBlank()) return null;
            java.util.Set<String> cols = tableCols(khTable);
            String codeCol = cols.contains("dm") ? "dm" : (cols.contains("客户编码") ? "客户编码" : null);
            String nameCol = cols.contains("mc") ? "mc" : (cols.contains("客户名称") ? "客户名称" : null);
            if (codeCol == null || nameCol == null) return null;
            List<String> hit = jdbc.queryForList(
                    "SELECT TOP 1 [" + codeCol + "] FROM " + khTable
                            + " WHERE ISNULL([" + nameCol + "],N'') = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    String.class, name);
            return hit.isEmpty() ? null : str(hit.get(0));
        } catch (Exception e) {
            log.warn("[复制单据] 按客户名回查客户编码失败(不影响复制): {}", e.getMessage());
            return null;
        }
    }

    /** 源单号:前端 formData 的「编号」/「单据编号」(面板不同键不同,与 requireNo 同口径但更宽) */
    private String requireCopySourceNo(Map<String, Object> formData) {
        if (formData == null) throw new IllegalStateException("请先选择一张要复制的单据");
        String no = str(formData.get("编号"));
        if (no == null) no = str(formData.get("单据编号"));
        if (no == null) throw new IllegalStateException("请先选择一张要复制的单据");
        return no;
    }

    /**
     * 复制时要跳过的**结构列**(与业务字段无关的库内建列):
     * 自增 id / 分组列 / 审计四列 / 作废标记。
     *
     * <p>刻意不在这里列业务列 —— 业务列按 yj_field 的 label 判(见 COPY_DOC_SKIP_LABELS 与
     * isAttachField),避免「物理列名写死」的老毛病(AGENTS §5①)。</p>
     */
    /** 明细表的「行序」物理列名(面板用 行序 或 序号 两种叫法;都没有返回 null) */
    private String lineSeqColOf(PanelRegistry.PanelDef def) {
        for (String label : new String[]{"行序", "序号"}) {
            PanelRegistry.FieldDef f = def.byLabel(label);
            if (f != null && f.col() != null && !f.col().isBlank()) return f.col();
        }
        return null;
    }

    private boolean isCopyStructuralCol(PanelRegistry.PanelDef def, String col) {
        if (col == null) return true;
        if ("id".equalsIgnoreCase(col)) return true;
        if (def.groupCol() != null && def.groupCol().equals(col)) return true;
        if (def.pkCol() != null && def.pkCol().equals(col)) return true;
        return col.toLowerCase(java.util.Locale.ROOT).startsWith("asp_");
    }

    /** 明细「行序」列(登记了 行序 字段且物理列存在):复制时跳过,让新单自己从 1 排 */
    private boolean isLineSeqCol(PanelRegistry.PanelDef def, String col) {
        PanelRegistry.FieldDef seq = def.byLabel("行序");
        if (seq == null) return false;
        return seq.col().equals(col);
    }

    /** 变更单审批驳回:通知发起人与**已填写部门**(部门行的签字人 → 账号),让他们知道要重新填 */
    private void notifyChangeRejected(PanelRegistry.PanelDef def, String no, String actor, String opinion) {
        Set<String> targets = new java.util.LinkedHashSet<>();
        String author = changeAuthor(no);
        if (!author.isBlank()) targets.add(author);
        jdbc.query("SELECT DISTINCT 签字 FROM rd_change_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' "
                        + "AND ISNULL(签字, N'') <> N''", (java.sql.ResultSet rs) -> {
                    String name = String.valueOf(rs.getString(1)).trim();
                    if (!name.isEmpty()) targets.add(name);
                }, no);
        if (targets.isEmpty()) return;
        // 签字存的是姓名:能对上账号的按账号通知,对不上的落管理员(不静默丢)
        List<String> users = new ArrayList<>();
        for (String t : targets) {
            String u = devTaskService.resolveUsername(t);
            if (u != null && !u.isBlank() && isEnabledUser(u)) users.add(u);
        }
        final String op = opinion;
        if (users.isEmpty()) {
            notify(() -> messageService.sendToAdmins(def.code(), no, MessageService.CHANGE_REJECTED,
                    Map.of("docNo", no, "actor", actor, "opinion", op, "panelName", def.name()), actor));
            return;
        }
        notify(() -> messageService.send(users, MessageService.CHANGE_REJECTED, def.code(), no,
                Map.of("docNo", no, "actor", actor, "opinion", op, "panelName", def.name()), actor));
    }

    /**
     * 分发责任人(2026-09-20;按钮名沿用「产品开发」兼容,新名「分发责任人」)。
     *
     * 口径(grill 六问):仅产品信息表、仅**已归档**;执行人 = **一级通过时选定的二级审核人 ∪ 管理员**
     *   (历史单没选过二级审核人的,退回旧口径:有本面板编辑权即可,避免存量卡死);
     * 载荷「分发责任人」= { 面板编码: 账号 } —— 四个下游文件**各自**指定一个责任人;
     *   不传该键时按旧口径用「产品负责人」解析出的账号兜底(可为空 = 任务挂起)。
     * 幂等:已分发过的产品可**随时改人**(改写 rd_dev_task.负责人),不再是"发过一次就锁死";
     * 每个责任人收到 TASK_ASSIGNED 消息(操作人自己除外)。
     */
    private Map<String, Object> dispatchDev(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_PROD_INFO".equals(def.code())) throw new IllegalStateException("仅产品信息表可分发责任人");
        String user = currentUserName();
        if (!canEdit(user, def.code()))
            throw new org.springframework.security.access.AccessDeniedException("当前角色无该面板编辑权限");
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已归档".equals(st)) throw new IllegalStateException("仅已归档的产品信息表可分发责任人");
        String l2 = l2ApproverOf(def.code(), no);
        if (!l2.isEmpty() && !isAdminUser(user) && !l2.equals(user))
            throw new org.springframework.security.access.AccessDeniedException("仅二级审核人或管理员可分发责任人");
        Map<String, Object> head = jdbc.queryForMap(
                "SELECT TOP 1 产品编号, 产品名称, 责任人 FROM rd_prod_info_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        String productCode = head.get("产品编号") == null ? "" : String.valueOf(head.get("产品编号")).trim();
        String productName = head.get("产品名称") == null ? "" : String.valueOf(head.get("产品名称")).trim();
        if (productCode.isEmpty()) throw new IllegalStateException("产品信息表的「产品编号」为空,无法分发责任人");
        String respName = head.get("责任人") == null ? "" : String.valueOf(head.get("责任人")).trim();
        String supervisor = devTaskService.resolveUsername(respName);
        // 分工:载荷「分发责任人」= { 面板: 账号 };只认四个下游面板,账号必须存在且启用
        Map<String, String> picks = new java.util.LinkedHashMap<>();
        Object raw = formData == null ? null : formData.get("分发责任人");
        if (raw instanceof Map<?, ?> m) {
            for (Map.Entry<?, ?> e : m.entrySet()) {
                String panel = String.valueOf(e.getKey());
                String acc = e.getValue() == null ? "" : String.valueOf(e.getValue()).trim();
                if (!DevTaskService.devPanelCodes().contains(panel)) continue;
                if (acc.isEmpty()) continue;
                if (!isEnabledUser(acc)) throw new IllegalStateException("责任人账号不存在或已停用：" + acc);
                picks.put(panel, acc);
            }
        }
        Map<String, Object> out = devTaskService.dispatch(productCode, productName, no, user, supervisor, picks);
        // 规格书草稿自动建单(2026-10-16 用户口径):分发完责任人,立刻按产品信息表把规格书第一页
        // **真实写出来**当草稿,责任人接着补 —— 见 createSpecDraftFromProduct 的三条口径。
        // 建不出来(已有规格书单/来源缺字段/异常)只回空串,不让整个分发失败。
        String specDraftNo = createSpecDraftFromProduct(no, productCode, user);
        // 每个新指定的责任人(≠操作人)收 TASK_ASSIGNED 消息
        @SuppressWarnings("unchecked")
        Map<String, String> assigns = (Map<String, String>) out.getOrDefault("assigns", Map.of());
        Set<String> fresh = new java.util.LinkedHashSet<>();
        for (Map.Entry<String, String> e : assigns.entrySet()) {
            if (e.getValue() != null && !e.getValue().isBlank() && !e.getValue().equals(user)) fresh.add(e.getValue());
        }
        if (!fresh.isEmpty()) {
            final List<String> to = new ArrayList<>(fresh);
            notify(() -> messageService.send(to, MessageService.TASK_ASSIGNED, "RD_PROD_INFO", no,
                    Map.of("productCode", productCode, "productName", productName), user));
        }
        // 旧口径消息:首次分发且总负责人落实时,提醒他安排规格书(二级审核人 ≠ 总负责人时才有意义)
        boolean firstTime = !Boolean.TRUE.equals(out.get("already"));
        if (firstTime && supervisor != null && !supervisor.equals(user) && !fresh.contains(supervisor)) {
            final String sup = supervisor;
            notify(() -> messageService.send(List.of(sup), MessageService.SPEC_DISPATCHED, "RD_PROD_INFO", no,
                    Map.of("productCode", productCode, "productName", productName), user));
        }
        Map<String, Object> r = result(no, "已下发");
        r.put("already", out.get("already"));
        r.put("productCode", productCode);
        r.put("panels", out.get("panels"));
        r.put("assigns", assigns);
        r.put("supervisor", out.get("supervisor"));
        r.put("supervisorName", out.get("supervisorName"));
        r.put("supervisorResolved", out.get("supervisorResolved"));
        // 前端据此提示「已自动生成规格书草稿 SD-xxx（可继续补充）」
        r.put("specDraftNo", specDraftNo);
        return r;
    }

    /**
     * 产品信息表**分发责任人之后,自动建一张该产品的规格书草稿**(2026-10-16 用户口径)。
     *
     * <p>用户原话:「现在规格书的第一页没有自动引用产品信息表的数据,现在写一个规则,当产品信息表分发
     * 对应单据责任人之后,自动创建一张对应产品信息表的规格书,数据自动对应填写,保存为草稿,
     * 可继续对应补充完整,是真实填写过来而不是引用显示,导致其他的成型工艺清单等单据出现引用数据错误等」。
     *
     * <p>三条口径:
     * <ol>
     *   <li><b>幂等</b>:该产品**已有规格书单**(任何未作废的单,含草稿)就不再建 ——
     *       改责任人反复分发不会攒出第二张;</li>
     *   <li><b>真实写入</b>:值经与「保存为草稿」**同一条引擎路径**({@link #saveDoc} markSaved=false)
     *       落到 {@code rd_spec_doc_head},不是参照显示 —— 下游(成型/组装工艺清单、出货检验计划表)
     *       按 [产品编号] 找规格书取数,第一页空着它们就取不到东西;</li>
     *   <li><b>只带对应得上的字段**(逐条显式列举,不做全表同名自动搬运):
     *       <pre>
     *       产品编号     ← 产品编号        (关联键,下游按它认产品)
     *       名称         ← 产品名称        (规格书封面那一格)
     *       产品类别     ← 产品功能类别     (回落 产品类别;2026-12-10)
     *       客户项目名称 ← 客户项目名称，空时由 saveDoc 用同单客户名称补齐
     *       客户料号     ← 客户料号
     *       客户编码     ← 客户编码        (源表没填则按客户名称回查 KHDA;2026-12-10)
     *       产品主要性能 ← 主要性能描述    (列名 特殊性能描述,数据键永不改)
     *       整体规格参数 ← 产品整体尺寸(整体外径/整体内径/整体长度)
     *       </pre>
     *       不带 备注/责任人/审核人/日期 —— 那些是各自单据自己的口径,搬过去只会错。</li>
     * </ol>
     *
     * <p>2026-12-10 用户口径：「规格书中产品类别带入的就是当前的产品信息表中的产品功能类别的信息，
     *   同样当前客户名称能带入的时候顺带把客户编码也带入了」。规格书没有「产品功能类别」这个字段，
     *   落到封面那格叫「产品类别」；产品信息表真填的是「产品功能类别」（生产库 `产品类别` 42 行全空），
     *   故先取前者、空才回落同名列 —— 与前端 {@code RD_SPEC_DOC.prodPick.map} 的口径保持一致
     *   （手工引用产品编号时那份 map 早就按这个顺序取，只有本自动建草稿的分支漏了）。
     *   客户编码同理：先取产品信息表同名列；老数据只有客户名称、编码列没落值时按名称回查客户档案。</p>
     *
     * @return 新建的规格书单据编号;未建(已存在 / 无来源 / 异常)一律回空串 ——
     *         建不出来不该让"分发责任人"整个失败(消息与任务照常发)。
     */
    private String createSpecDraftFromProduct(String prodInfoNo, String productCode, String user) {
        if (productCode == null || productCode.isBlank()) return "";
        PanelRegistry.PanelDef specDef = registry.panel("RD_SPEC_DOC");
        if (specDef == null) return "";
        try {
            Integer exist = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM rd_spec_doc_head h"
                            + " LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SPEC_DOC' AND s.doc_no = h.[单据编号]"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'"
                            + " AND h.[产品编号] = ?", Integer.class, productCode);
            if (exist != null && exist > 0) return "";
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 * FROM rd_prod_info_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    prodInfoNo);
            if (rows.isEmpty()) return "";
            Map<String, Object> src = rows.get(0);
            Map<String, Object> draft = new LinkedHashMap<>();
            putIfVal(draft, "产品编号", src.get("产品编号"));
            putIfVal(draft, "名称", src.get("产品名称"));
            // 2026-12-10 用户口径：规格书「产品类别」= 产品信息表「产品功能类别」。
            //   规格书没有「产品功能类别」字段（yj_field 里没有），封面那格叫「产品类别」；
            //   生产库实测产品信息表 产品类别 42 行全空、真填的是 产品功能类别 ⇒ 先取后者，空才回落同名。
            //   与前端 RD_SPEC_DOC.prodPick.map 的 `from:['产品功能类别','产品类别']` 逐字同序。
            putIfVal(draft, "产品类别", firstNonBlank(src.get("产品功能类别"), src.get("产品类别")));
            putIfVal(draft, "客户项目名称", src.get("客户项目名称"));
            putIfVal(draft, "客户料号", src.get("客户料号"));
            // 2026-12-10 用户口径：「客户名称能带入的时候顺带把客户编码也带入了」。
            //   先取产品信息表同名列；老数据里只有客户名称、编码列没落值（该列 2026-11-06 才加），
            //   这时按客户名称回查客户档案(KHDA/dm_kh)，查不到就不写（空值不覆盖，规则同 putIfVal）。
            putIfVal(draft, "客户编码", src.get("客户编码"));
            if (!draft.containsKey("客户编码")) {
                String custCode = customerCodeOf(nz(src.get("客户名称")));
                if (!custCode.isEmpty()) draft.put("客户编码", custCode);
            }
            // 2026-10-30 用户报障「应用场景没有导过来，看看还有没有没有导过来的字段」：
            //   产品信息表 → 规格书这张草稿的映射原先只覆盖 7 个字段，漏了两个**两边都有**的：
            //     · 应用场景（规格书 RD_SPEC_DOC.应用场景 / col=应用场景）—— 实测 PI-2026-10-0064 该格有值「台面机」却没带；
            //     · 客户名称（规格书 label=客户名称，**物理列叫 客户名**）—— 靠 labelsToCols 按 label→col 落库，draft 键写 label。
            //   其余对不上的都不是"漏"：项目名称/项目编号/产品功能类别/产品形态/产品管控等级 规格书没有对应字段；
            //   适用范围/炭棒处理要求/包装方式/出货检验报告/运输要求/存储环境 是规格书独有，产品信息表没有。
            putIfVal(draft, "应用场景", src.get("应用场景"));
            putIfVal(draft, "客户名称", src.get("客户名称"));
            putIfVal(draft, "产品主要性能", src.get("特殊性能描述"));
            putIfVal(draft, "整体规格参数", specSizeText(src));
            if (draft.isEmpty()) return "";
            Map<String, Object> r = saveDoc(specDef, draft, new ArrayList<>(), null, user, false, true);
            return nz(r.get("编号"));
        } catch (Exception e) {
            log.warn("自动建规格书草稿失败(product={}): {}", productCode, e.getMessage());
            return "";
        }
    }

    /** 同规格书封面手动引用。三格都空才读旧版整体尺寸，缺项不拿炭棒尺寸补。 */
    private static String specSizeText(Map<String, Object> src) {
        List<String> parts = new ArrayList<>();
        for (String name : List.of("外径", "内径", "长度")) {
            String value = nz(src.get("整体" + name));
            if (!value.isEmpty()) parts.add(name + " " + value);
        }
        return parts.isEmpty() ? nz(src.get("产品整体尺寸")) : "产品整体尺寸：" + String.join(" / ", parts);
    }

    /** 只在值非空时放入(空串/null 不进 head:与"用户没填"同义,别把空串写进库) */
    private static void putIfVal(Map<String, Object> m, String key, Object v) {
        if (v == null) return;
        String s = String.valueOf(v).trim();
        if (!s.isEmpty()) m.put(key, s);
    }

    /**
     * 按顺序取第一个非空白值（2026-12-10 产品信息表 → 规格书草稿的「产品类别」用）：
     * 「产品功能类别」是真填的那一列，为空才回落同名列「产品类别」。
     */
    private static Object firstNonBlank(Object... values) {
        if (values != null) {
            for (Object v : values) {
                if (v != null && !String.valueOf(v).trim().isEmpty()) return v;
            }
        }
        return null;
    }

    /**
     * 客户名称 → 客户编码（客户档案 KHDA / dm_kh）。
     * <p>为什么需要回查：产品信息表的「客户编码」列 2026-11-06 才加，之前的老单只有「客户名称」；
     * 自动建规格书草稿要把它一起带过去，不能因为源列是空的就丢掉。</p>
     * <p>查不到/档案表异常一律回空串（不带该键），不让"客户档案里没有这个人"拖垮建草稿。</p>
     */
    private String customerCodeOf(String customerName) {
        String name = nz(customerName);
        if (name.isEmpty()) return "";
        try {
            List<String> codes = jdbc.queryForList(
                    "SELECT TOP 1 dm FROM dm_kh WHERE mc = ? AND ISNULL(dm,'') <> ''", String.class, name);
            return codes.isEmpty() ? "" : nz(codes.get(0));
        } catch (Exception e) {
            log.warn("[自动建规格书草稿] 按客户名称回查客户编码失败 name={}: {}", name, e.getMessage());
            return "";
        }
    }

    /**
     * 四个下游文件的编辑门禁(2026-09-20 用户口径:未分发禁编;分发后只放该文件责任人 ∪ 管理员;
     * 四文件并行、无串行依赖)。服务端强制(前端仍保留提示)。
     *
     * 三条豁免/放宽:
     *   · 管理员恒可;
     *   · 单据**产品编号为空**(历史单/未关联产品的旧单)不拦 —— 否则 22 张既有成型工艺清单被锁死;
     *   · 规格书额外放「该单已分配的责任人 / 产品总负责人」:沿用 2026-09-12 的两级分发口径,
     *     不让既有 rd_spec_assign 分配白做(新口径的责任人在分发时会被设为 rd_dev_task.负责人,两套一致)。
     */
    private void ensureDevFileEditable(PanelRegistry.PanelDef def, String no, Map<String, Object> head, String user) {
        DevFileEdit v = devFileEditVerdict(def, no, head, user);
        if (!v.ok()) throw v.denied() == 1
                ? new IllegalStateException(v.reason())
                : new org.springframework.security.access.AccessDeniedException(v.reason());
    }

    /**
     * 四文件能不能编的**判定**(单一真源):保存门禁 {@link #ensureDevFileEditable} 与前端置灰用的
     * 接口 {@link #devFileEditState} 都走这里 —— 两边口径必须逐字一致,否则又会出现
     * "界面让改、保存被拒"(2026-09-21 走查发现的 UX 缺口)。
     *
     * @param denied 拒绝类型:1 = 未分发给 IllegalStateException(业务态,提示去分发),
     *               2 = 非责任人给 AccessDeniedException(权限态)
     */
    private record DevFileEdit(boolean applicable, boolean ok, String reason, String productCode,
                               String owner, String ownerName, int denied) {
        static DevFileEdit notApplicable() { return new DevFileEdit(false, true, "", "", "", "", 0); }
    }

    /** 责任人姓名(空账号回空串;用于前端提示"本文件责任人是谁") */
    private String ownerNameOf(String username) {
        return username == null || username.isBlank() ? "" : realNameOf(username);
    }

    private DevFileEdit devFileEditVerdict(PanelRegistry.PanelDef def, String no, Map<String, Object> head, String user) {
        // 2026-10-30：改用 isDevFilePanel —— 同族模板(X烧结)虽不在 DEV_PANELS 这个分发/矩阵清单里，
        //   但它属于「烧结工艺清单」这份文件，责任人门禁必须同样生效；
        //   原先用 devPanelCodes().contains 判断会让 X烧结 落到 notApplicable ⇒ **任何人都能改**。
        if (!DevTaskService.isDevFilePanel(def.code())) return DevFileEdit.notApplicable();
        if (isAdminUser(user)) return new DevFileEdit(true, true, "", "", "", "", 0);
        String key = DevTaskService.productKeyOf(def.code());
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String productCode = "";
        // ① 先看**本次载荷**:新建/首次填产品编号时库里还没有这一格,只看库会漏拦(实测漏过)
        //    ⚠ 规格书例外:save() 把载荷「编号」当单据标识取走,产品编号只能从库读(由规格书分发盖章)
        if (head != null && !"RD_SPEC_DOC".equals(def.code())) {
            Object v = head.get(key);
            if (v == null) v = head.get("产品编号");
            if (v != null && !String.valueOf(v).isBlank()) productCode = String.valueOf(v).trim();
        }
        // ② 再看库里已存值
        if (productCode.isEmpty() && no != null && !no.isBlank()) {
            try {
                List<String> rows = jdbc.queryForList("SELECT TOP 1 [" + key + "] FROM " + table
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, no);
                if (!rows.isEmpty() && rows.get(0) != null) productCode = rows.get(0).trim();
            } catch (Exception e) {
                return DevFileEdit.notApplicable(); // 取不到产品键(缺列等)⇒ 不拦,避免误伤
            }
        }
        if (productCode.isEmpty()) return DevFileEdit.notApplicable();   // 历史单(无产品编号)豁免
        String owner = null, ownerName = "";
        Map<String, String> assigns = devTaskService.assignsOf(productCode);
        if (assigns.isEmpty())
            return new DevFileEdit(true, false,
                    "该产品(" + productCode + ")尚未分发责任人，请先在产品信息表点「分发责任人」",
                    productCode, "", "", 1);
        // 责任人按**主文件面板码**取：X烧结沿用烧结工艺清单分发的那个责任人（同一份文件、同一批人）
        owner = assigns.get(DevTaskService.fileOwnerPanelOf(def.code()));
        if (user.equals(owner)) return new DevFileEdit(true, true, "", productCode, owner, ownerNameOf(owner), 0);
        if ("RD_SPEC_DOC".equals(def.code())) {
            // 兼容既有规格书两级分发:已分配的责任人 / 产品总负责人照样可编辑
            Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM rd_spec_assign WHERE 单据编号 = ? AND 责任人 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    Integer.class, no, user);
            if (n != null && n > 0) return new DevFileEdit(true, true, "", productCode, owner, ownerNameOf(owner), 0);
            if (user.equals(devTaskService.supervisorOf(productCode)))
                return new DevFileEdit(true, true, "", productCode, owner, ownerNameOf(owner), 0);
        }
        return new DevFileEdit(true, false, "只有该文件的责任人（或管理员）可以编辑", productCode,
                owner == null ? "" : owner, ownerNameOf(owner), 2);
    }

    /**
     * 前端置灰用:当下登录账号对「某面板某单据」有没有编辑权(四文件门禁)。
     * 返回 { applicable, canEdit, reason, productCode, owner, ownerName };applicable=false = 该面板不受此门禁约束。
     */
    public Map<String, Object> devFileEditState(String panelCode, String docNo) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        Map<String, Object> out = new LinkedHashMap<>();
        if (def == null) {
            out.put("applicable", false);
            out.put("canEdit", true);
            return out;
        }
        DevFileEdit v = devFileEditVerdict(def, docNo, null, currentUserName());
        out.put("applicable", v.applicable());
        out.put("canEdit", v.ok());
        out.put("reason", v.reason());
        out.put("productCode", v.productCode());
        out.put("owner", v.owner());
        out.put("ownerName", v.ownerName());
        return out;
    }

    /**
     * 引用规格书的三个面板(成型工艺清单/组装工艺清单/出货检验计划表)—— 漂移提示只对它们有意义。
     * 规格书本身(RD_SPEC_DOC)与被引用方向相反,不入本集合。
     */
    private static final java.util.Set<String> SPEC_REF_PANELS = java.util.Set.of("RD_MOLD_PROC", "RD_X_SINTER", "RD_ASM_PROC", "RD_INSP_PLAN");

    /**
     * 「本单引用的规格书变了吗」判定(2026-10-16 用户口径):前端在单据靠上位置挂一条黄条提示。
     *
     * 用户原话:「有一些单据是引用的规格书的数据,要是规格书申请修改数据了,但是其他的引用数据的单据是
     *   归档状态……应该有一个提示,提示说单据对应的规格书申请修改了数据,请及时核对,这些单据也可以
     *   对应的反审核然后重新引用数据」。选定口径:①规格书**正在改**(修改申请中/修改中/被弃审回草稿)
     *   → 提示;②规格书**改完且比本单新** → 也提示。
     *
     * 实现要点:
     *   · 取数复用 {@link DevTaskService#specByProduct(String)}(它已经做了「产品编号 → 规格书单」解析
     *     与「未审批完不给数据」的门禁):拿得到 ⇒ 规格书是定稿态,只需比时间;拿不到但 reason=not_approved
     *     ⇒ 规格书存在但正处在非定稿态(修改申请中/修改中/草稿…),这正是用户说的第一种情况;
     *   · 「比本单新」用 **yj_doc_status.update_at**(最后状态变动时间)比:
     *     ⚠ 不能用 archived_at —— 那个是「**仅首次归档**写入」的口径(CASE 保首次,见 markArchived),
     *     改完重新归档不会刷新它,拿它比时间永远比不出来(踩过这个口径)。
     *   · 只读判定,不产生任何写副作用;取不到就返回 needCheck=false(宁可不提示,也不要假告警)。
     */
    public Map<String, Object> specDriftState(String panelCode, String docNo) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("applicable", SPEC_REF_PANELS.contains(panelCode));
        out.put("needCheck", false);
        out.put("specNo", "");
        out.put("specStatus", "");
        out.put("specChangedAt", "");
        out.put("docChangedAt", "");
        out.put("reason", "");
        if (!SPEC_REF_PANELS.contains(panelCode) || docNo == null || docNo.isBlank()) return out;
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) { out.put("applicable", false); return out; }
        String key = DevTaskService.productKeyOf(panelCode);
        if (key == null) return out;
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String productCode = "";
        try {
            List<String> rows = jdbc.queryForList("SELECT TOP 1 [" + key + "] FROM " + table
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, docNo);
            if (!rows.isEmpty() && rows.get(0) != null) productCode = rows.get(0).trim();
        } catch (Exception e) {
            return out;   // 取不到产品键(缺列等)⇒ 不提示,避免误伤
        }
        if (productCode.isEmpty()) return out;   // 历史单(无产品编号)豁免
        Map<String, Object> spec;
        try {
            spec = devTaskService.specByProduct(productCode, null);
        } catch (Exception e) {
            return out;
        }
        String specNo = nz(spec.get("单据编号"));
        String specStatus = nz(spec.get("状态"));
        if (specNo.isEmpty()) {
            // 没挑到定稿规格书:只有"存在但未定稿"才算漂移(修改申请中/修改中/被弃审回草稿…)
            String blocked = nz(spec.get("规格书编号"));
            String blockedStatus = nz(spec.get("规格书状态"));
            if (!blocked.isEmpty() && "not_approved".equals(nz(spec.get("reason")))) {
                out.put("needCheck", true);
                out.put("specNo", blocked);
                out.put("specStatus", blockedStatus);
                out.put("reason", "spec_in_flux");
                out.put("specChangedAt", statusUpdateAt("RD_SPEC_DOC", blocked));
                out.put("docChangedAt", statusUpdateAt(panelCode, docNo));
            }
            return out;
        }
        String specAt = statusUpdateAt("RD_SPEC_DOC", specNo);
        String docAt = statusUpdateAt(panelCode, docNo);
        out.put("specNo", specNo);
        out.put("specStatus", specStatus);
        out.put("specChangedAt", specAt);
        out.put("docChangedAt", docAt);
        // 规格书定稿态:比"最后状态变动时间"——规格书比本单新 ⇒ 本单引用的可能已是旧数据
        if (!specAt.isEmpty() && !docAt.isEmpty() && specAt.compareTo(docAt) > 0) {
            out.put("needCheck", true);
            out.put("reason", "spec_newer");
        }
        return out;
    }

    /** 单据状态行的最后变动时间(格式化 yyyy-MM-dd HH:mm:ss;取不到回空串) */
    private String statusUpdateAt(String panelCode, String docNo) {
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 CONVERT(nvarchar(19), update_at, 120) FROM yj_doc_status"
                            + " WHERE panel_code = ? AND doc_no = ?", String.class, panelCode, docNo);
            return rows.isEmpty() || rows.get(0) == null ? "" : rows.get(0);
        } catch (Exception e) {
            return "";
        }
    }

    /** {@link #str(Object)} 的空串版本(str() 对 空/空白 返回 null,拼串/判空前先过这一层) */
    private static String nz(Object o) {
        String s = str(o);
        return s == null ? "" : s;
    }

    // ══════════ 产品信息表漂移:引用它的四文件该不该提示核对 ══════════

    /**
     * 引用**产品信息表**的四个面板(按 [产品编号] 关联)。产品信息表自身不入本集合(被引用方向相反)。
     * 与 {@link #SPEC_REF_PANELS} 并列:那是"规格书变了",这是"产品信息表变了"。
     */
    private static final java.util.Set<String> PRODINFO_REF_PANELS = java.util.Set.of(
            "RD_SPEC_DOC", "RD_MOLD_PROC", "RD_X_SINTER", "RD_ASM_PROC", "RD_INSP_PLAN");

    /**
     * 「本单引用的产品信息表变了吗」判定(2026-10-16 用户口径:「产品信息表要是申请修改怎么办,
     *   那些引用产品信息表的怎么办?应该也做一个提示通知」)。
     *
     * <p>与规格书漂移 {@link #specDriftState} 同构,只是被引用方换成产品信息表:
     * <ul>
     *   <li>产品信息表**正在改**(修改申请中/修改中) → 提示核对(reason=prod_in_flux);</li>
     *   <li>产品信息表**被弃审退回草稿**(有 UNAUDIT 留痕) → 提示核对(prod_reaudited)——它已不是定稿态;</li>
     *   <li>产品信息表**改完重新归档且比本单新** → 提示核对(prod_newer)。比的是
     *       yj_doc_status.update_at(**不是** archived_at —— 那个只在首次归档写入,见 specDriftState 同款踩坑注)。</li>
     * </ul>
     * 只读判定、无写副作用;取不到(无产品编号/未分发/表缺列)一律 needCheck=false:宁可不提示,也不假告警。
     */
    public Map<String, Object> prodInfoDriftState(String panelCode, String docNo) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("applicable", PRODINFO_REF_PANELS.contains(panelCode));
        out.put("needCheck", false);
        out.put("prodNo", "");
        out.put("prodStatus", "");
        out.put("productCode", "");
        out.put("prodChangedAt", "");
        out.put("docChangedAt", "");
        out.put("reason", "");
        if (!PRODINFO_REF_PANELS.contains(panelCode) || docNo == null || docNo.isBlank()) return out;
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def == null) { out.put("applicable", false); return out; }
        String key = DevTaskService.productKeyOf(panelCode);
        if (key == null) return out;
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String productCode = "";
        try {
            List<String> rows = jdbc.queryForList("SELECT TOP 1 [" + key + "] FROM " + table
                    + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, docNo);
            if (!rows.isEmpty() && rows.get(0) != null) productCode = rows.get(0).trim();
        } catch (Exception e) {
            return out;   // 取不到产品键(缺列等)⇒ 不提示,避免误伤
        }
        if (productCode.isEmpty()) return out;   // 历史单(无产品编号)豁免
        String prodNo = prodInfoNoOf(productCode);
        if (prodNo.isEmpty()) return out;
        String st = String.valueOf(docStatusOf("RD_PROD_INFO", prodNo).get("status"));
        out.put("prodNo", prodNo);
        out.put("prodStatus", st);
        out.put("productCode", productCode);
        out.put("prodChangedAt", statusUpdateAt("RD_PROD_INFO", prodNo));
        out.put("docChangedAt", statusUpdateAt(panelCode, docNo));
        if ("修改申请中".equals(st) || "修改中".equals(st)) {
            out.put("needCheck", true);
            out.put("reason", "prod_in_flux");
            return out;
        }
        // 弃审回草稿:纸面还在、但已不是审核过的定稿(靠 UNAUDIT 留痕区分"新建的草稿"与"退回来的草稿")
        if ("草稿".equals(st) && hasUnauditTrace("RD_PROD_INFO", prodNo)) {
            out.put("needCheck", true);
            out.put("reason", "prod_reaudited");
            return out;
        }
        String pa = nz(out.get("prodChangedAt"));
        String da = nz(out.get("docChangedAt"));
        if (!pa.isEmpty() && !da.isEmpty() && pa.compareTo(da) > 0) {
            out.put("needCheck", true);
            out.put("reason", "prod_newer");
        }
        return out;
    }

    /** 某产品编号对应的产品信息表单据号(未作废/未作废单,取最新一张);取不到回空串 */
    private String prodInfoNoOf(String productCode) {
        // ⚠ 入参可能来自烧结工艺清单单据(A-54-12-tb),而产品信息表存原始编号 ⇒ 先还原,
        //   否则「产品信息表变了请核对」这条黄条对烧结工艺清单永远不出现(静默失效)
        String code = DevTaskService.baseProductCode(productCode);
        if (code.isEmpty()) return "";
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 h.[单据编号] FROM rd_prod_info_head h"
                            + " LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_PROD_INFO' AND s.doc_no = h.[单据编号]"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'"
                            + " AND h.[产品编号] = ? ORDER BY h.id DESC", String.class, code);
            return rows.isEmpty() || rows.get(0) == null ? "" : rows.get(0).trim();
        } catch (Exception e) {
            return "";
        }
    }

    /** 该单是否有弃审留痕(⚠ 列名是 form_no,不是 doc_no —— 写错会被 catch 吞掉,标记恒 false) */
    private boolean hasUnauditTrace(String panelCode, String docNo) {
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_form_approval WHERE panel_code = ? AND form_no = ? AND action = 'UNAUDIT'",
                    Integer.class, panelCode, docNo);
            return n != null && n > 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 产品信息表进入「会被改」的两个状态时,**通知引用它的四文件责任人**核对数据
     * (2026-10-16 用户口径「那些引用产品信息表的怎么办?应该也做一个提示通知」)。
     *
     * <p>收件人 = rd_dev_task 里该产品编号四个文件的负责人(排除操作人自己);
     * 没分发过(查不到负责人)= 没人可通知,静默跳过 —— 不发空消息。
     * 与页面上的黄条是**同一件事的两个层次**:黄条给"打开这张单的人",消息给"该管的这个人"。
     */
    private void notifyProdInfoChanged(String prodNo, String actor, String why) {
        try {
            List<String> codes = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL([产品编号],N'') FROM rd_prod_info_head WHERE 单据编号 = ?", String.class, prodNo);
            String code = codes.isEmpty() ? "" : nz(codes.get(0));
            if (code.isEmpty()) return;
            List<String> owners = jdbc.queryForList(
                    "SELECT DISTINCT [负责人] FROM rd_dev_task WHERE [产品编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " AND ISNULL([负责人],N'') <> N''", String.class, code);
            List<String> targets = new java.util.ArrayList<>();
            for (String o : owners) {
                String t = nz(o);
                if (!t.isEmpty() && !t.equals(actor) && !targets.contains(t)) targets.add(t);
            }
            if (targets.isEmpty()) return;
            messageService.send(targets, MessageService.PRODINFO_CHANGED, "RD_PROD_INFO", prodNo,
                    Map.of("docNo", prodNo, "actor", nz(actor), "productCode", code, "why", nz(why)), actor);
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(ButtonService.class)
                    .warn("prodinfo changed notify failed: {}", e.getMessage());
        }
    }

    /**
     * 规格书分发(2026-09-12 两级分发第二级,当日改口径:不按种类建单,分发=把已有单据分给人)。
     * formData = {编号: 产品信息表单据编号, assigns: [{编号: 规格书单据编号, 责任人: 账号}]}。
     * 产品编号/名称/负责人一律服务端自查(不信客户端);分配后仅 责任人∪总负责人∪管理员 可编辑
     * (ensureSpecAssignEditable 在 保存/申请修改/删除 三个入口强制)。
     * 绑定:单据须存活、未分配过(一单一条活分配,分发过的不再重复分发)、产品编号为空或属本产品;
     * 绑定时 rd_spec_doc_head.产品编号 盖产品编号章(正常运行时唯一写入方,进度匹配依据)。多张同一事务全成或全无。
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> specAssign(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        if (!"RD_PROD_INFO".equals(def.code())) throw new IllegalStateException("仅产品信息表可执行规格书分发");
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        Map<String, Object> head = jdbc.queryForMap(
                "SELECT TOP 1 产品编号, 产品名称 FROM rd_prod_info_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        String productCode = head.get("产品编号") == null ? "" : String.valueOf(head.get("产品编号")).trim();
        String productName = head.get("产品名称") == null ? "" : String.valueOf(head.get("产品名称")).trim();
        if (productCode.isEmpty()) throw new IllegalStateException("产品信息表的「产品编号」为空,无法分发");
        if (!devTaskService.dispatched(productCode))
            throw new IllegalStateException("该产品未下发产品开发，请先下发");
        if (!devTaskService.isSupervisorOrAdmin(productCode, user))
            throw new org.springframework.security.access.AccessDeniedException("该产品已下发，仅总负责人或管理员可执行规格书分发");
        // 解析 assigns 并整体校验(全成或全无)。2026-09-12 用户口径:分发=把已有规格书单分给人,
        // 不再按种类建单——条目 = {编号: 规格书单据编号, 责任人: 账号}
        Object raw = formData.get("assigns");
        List<Map<String, Object>> assigns = raw instanceof List<?> l
                ? l.stream().filter(x -> x instanceof Map).map(x -> (Map<String, Object>) x).toList() : List.of();
        if (assigns.isEmpty()) throw new IllegalArgumentException("请至少填写一条分发(规格书单据 + 责任人)");
        Set<String> seenDoc = new HashSet<>();
        for (Map<String, Object> a : assigns) {
            String docNo = a.get("编号") == null ? "" : String.valueOf(a.get("编号")).trim();
            String owner = a.get("责任人") == null ? "" : String.valueOf(a.get("责任人")).trim();
            if (docNo.isEmpty()) throw new IllegalArgumentException("分发条目缺少「规格书单据」");
            if (owner.isEmpty()) throw new IllegalArgumentException("分发条目「" + docNo + "」缺少责任人");
            if (!seenDoc.add(docNo)) throw new IllegalArgumentException("同一请求内规格书单据重复：" + docNo);
            Integer enabled = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_user WHERE username = ? AND ISNULL(enabled,'1') = '1'", Integer.class, owner);
            if (enabled == null || enabled == 0)
                throw new IllegalArgumentException("责任人账号不存在或已停用：" + owner);
        }
        String supervisor = devTaskService.supervisorOf(productCode);
        String supervisorSnapshot = supervisor == null ? user : supervisor; // 挂起产品快照操作人(admin)
        // 绑定 + 写分配(同一事务):单据须存活、未分配过(分发过的不再重复分发)、
        // 且 产品编号为空(普通保存从不写该列)或已属于本产品;绑定时给单据盖上产品编号(进度匹配依据)
        // ⚠ 列名 2026-09-30 由「编号」改「产品编号」:旧键名与引擎的**单据标识键**同名,值会被
        //   QueryService.loadDocs 的单据号覆盖(见 migrate-rd-specdoc-prodno-2026-09-30.sql)。
        List<Map<String, Object>> assigned = new ArrayList<>();
        for (Map<String, Object> a : assigns) {
            String docNo = String.valueOf(a.get("编号")).trim();
            String owner = String.valueOf(a.get("责任人")).trim();
            List<Map<String, Object>> docs = jdbc.queryForList(
                    "SELECT h.产品编号, h.规格书种类, ISNULL(s.deleting,'N') AS deleting, ISNULL(s.stopped,'N') AS stopped"
                            + " FROM rd_spec_doc_head h LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SPEC_DOC'"
                            + " AND s.doc_no = h.单据编号"
                            + " WHERE h.单据编号 = ? AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'", docNo);
            if (docs.isEmpty()) throw new IllegalArgumentException("规格书单据不存在或已作废：" + docNo);
            // 删除申请中/已中止单据不可分发(2026-09-12「删除的就不再显示选择」:与候选列表排除口径一致)
            if ("Y".equals(String.valueOf(docs.get(0).get("deleting"))))
                throw new IllegalArgumentException("规格书单据正在删除审批中，不可分发：" + docNo);
            if ("Y".equals(String.valueOf(docs.get(0).get("stopped"))))
                throw new IllegalArgumentException("规格书单据已中止，不可分发：" + docNo);
            String docProduct = docs.get(0).get("产品编号") == null ? "" : String.valueOf(docs.get(0).get("产品编号")).trim();
            if (!docProduct.isEmpty() && !docProduct.equals(productCode))
                throw new IllegalArgumentException("规格书单据「" + docNo + "」已属于其他产品（" + docProduct + "）");
            List<Map<String, Object>> prev = jdbc.queryForList(
                    "SELECT TOP 1 责任人 FROM rd_spec_assign WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
            if (!prev.isEmpty())
                throw new IllegalArgumentException("该规格书已分发：" + docNo + "（责任人 " + prev.get(0).get("责任人") + "），请勿重复分发");
            String kind = docs.get(0).get("规格书种类") == null ? "" : String.valueOf(docs.get(0).get("规格书种类")).trim();
            // 盖章:产品编号列(正常保存路径从不写,分发是运行时唯一写入方)+ 操作人留痕
            jdbc.update("UPDATE rd_spec_doc_head SET 产品编号 = ?, asp_user2 = ?, asp_time2 = GETDATE() WHERE 单据编号 = ?",
                    productCode, user, docNo);
            Map<String, Object> asg = new LinkedHashMap<>();
            asg.put("产品编号", productCode);
            asg.put("单据编号", docNo);
            asg.put("规格书种类", kind); // 单据自带种类的快照,仅展示用
            asg.put("负责人", supervisorSnapshot);
            asg.put("责任人", owner);
            insertRow("rd_spec_assign", asg, user);
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("单据编号", docNo);
            c.put("规格书种类", kind);
            c.put("责任人", owner);
            assigned.add(c);
            notify(() -> messageService.send(List.of(owner), MessageService.SPEC_ASSIGNED, "RD_SPEC_DOC", docNo,
                    Map.of("kind", kind, "productCode", productCode, "productName", productName), user));
        }
        // 产品负责人回填(2026-10-29 用户口径):
        //   「产品负责人是对接人签核分发的规格书的负责人,在对接人签核分发规格书的负责人之后
        //    自动回填到这个产品信息表里面,但是不修改产品信息表的状态,
        //    就是可以在产品信息表处于归档状态的情况下回填产品负责人」。
        // 取**规格书(分发到 RD_SPEC_DOC 那个责任人)**当产品负责人 —— 不是操作人、不是总负责人。
        // ⚠ 只 UPDATE 责任人列,绝不碰 yj_doc_status / archived / pending
        //   (单据此时通常已归档,碰状态会把它从归档打回草稿 —— 用户明确要求"不改状态")。
        String specOwner = "";
        for (Map<String, Object> a : assigned) {
            Object o = a.get("责任人");
            if (o != null) specOwner = String.valueOf(o).trim();
        }
        backfillProdOwner(no, specOwner);

        Map<String, Object> r = result(no, "已分发");
        r.put("productCode", productCode);
        r.put("assigned", assigned);
        return r;
    }

    /**
     * 把「规格书责任人」回填到产品信息表的「产品负责人」(列名 责任人)。
     *
     * <p>用户口径(2026-10-29):「产品负责人是对接人签核分发的规格书的负责人…自动回填到
     * 这个产品信息表里面,**但是不修改产品信息表的状态**,就是可以在产品信息表处于
     * 归档状态的情况下回填产品负责人」。
     *
     * <p>所以这里**只发一条 UPDATE 到 rd_prod_info_head**:
     * <ul>
     *   <li>只写 [责任人] 一列(值 = 责任人账号转**真实姓名**,与界面上其它人名列同口径);</li>
     *   <li>不碰 yj_doc_status,不改 archived / pending / canceled —— 单据保持原状态;</li>
     *   <li>不写 asp_user2/asp_time2 之外的审计列,避免把"回填"误记成一次编辑;</li>
     *   <li>取不到账号/账号不存在时安静跳过(不阻断分发主流程)。</li>
     * </ul>
     *
     * @param prodDocNo 产品信息表**单据编号**(不是产品编号)
     * @param specOwnerAccount 规格书责任人账号(cp / liulei / chaishanyin / fengmin …)
     */
    private void backfillProdOwner(String prodDocNo, String specOwnerAccount) {
        try {
            if (prodDocNo == null || prodDocNo.isBlank()) return;
            if (specOwnerAccount == null || specOwnerAccount.isBlank()) return;
            String realName = realNameOf(specOwnerAccount);
            String val = (realName == null || realName.isBlank()) ? specOwnerAccount : realName;
            int n = jdbc.update(
                    "UPDATE rd_prod_info_head SET 责任人 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    val, currentUserName(), prodDocNo);
            log.info("[产品负责人回填] 产品信息表 {} ← 规格书责任人 {} ({}):更新 {} 行,单据状态未改动",
                    prodDocNo, specOwnerAccount, val, n);
        } catch (Exception e) {
            // 不抛:回填是附带动作,不能让它把分发主流程搞失败
            log.warn("[产品负责人回填] 产品信息表 {} 回填失败(分发已成功):{}", prodDocNo, e.getMessage());
        }
    }

    /** 已分配规格书单的编辑封锁:仅 责任人∪总负责人(活值)∪管理员 可保存/申请修改/删除;
     *  未分配的历史单不受限(直接放行)。 */
    private void ensureSpecAssignEditable(PanelRegistry.PanelDef def, String no, String user) {
        if (!"RD_SPEC_DOC".equals(def.code())) return;
        if (isAdminUser(user)) return;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 产品编号, 责任人 FROM rd_spec_assign WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (rows.isEmpty()) return;
        String owner = String.valueOf(rows.get(0).get("责任人"));
        if (user.equals(owner)) return;
        if (devTaskService.isSupervisorOrAdmin(String.valueOf(rows.get(0).get("产品编号")), user)) return;
        throw new org.springframework.security.access.AccessDeniedException("该规格书已分发：仅责任人、总负责人或管理员可保存/申请修改/删除");
    }

    /** 建单防绕过:保存载荷的「编号」是单据编号——若该号不是已有单据、却命中已下发产品的产品编号,
     *  说明有人以产品码为单号手工建规格书单,要求总负责人/admin。
     *  ⚠ 2026-09-30 后封面右上角那一格绑的是**产品编号字段**(不再占用单据标识键「编号」),
     *    所以界面上的常规输入已不构成这条向量;本条拦的是**直连接口**把「编号」当单号传进来的情形
     *    (仍是有效防线,故保留)。
     *  空白 directAdd 草稿编号=NULL 不参与产品匹配,天然无法绕过分发。 */
    private void ensureSpecCreateAllowed(PanelRegistry.PanelDef def, String no, String user) {
        if (!"RD_SPEC_DOC".equals(def.code())) return;
        if (no == null || no.isBlank() || isAdminUser(user)) return;
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rd_spec_doc_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                Integer.class, no);
        if (existing != null && existing > 0) return; // 改既有单,走 ensureSpecAssignEditable
        if (!devTaskService.dispatched(no)) return;   // 未下发产品,维持自由建单
        if (!devTaskService.isSupervisorOrAdmin(no, user))
            throw new org.springframework.security.access.AccessDeniedException("该产品已下发产品开发，规格书单据须由总负责人在「规格书分发」中创建");
    }

    /** 编辑权:管理员恒可;普通用户角色对该面板勾了 add 或 modify */
    private boolean canEdit(String user, String panelCode) {
        if (isAdminUser(user)) return true;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT rp.perms FROM yj_user u JOIN yj_role_panel rp ON rp.role_id = u.role_id"
                        + " WHERE u.username = ? AND rp.panel_code = ?", user, panelCode);
        for (Map<String, Object> row : rows) {
            String perms = row.get("perms") == null ? "" : String.valueOf(row.get("perms"));
            for (String p : perms.split(",")) {
                String t = p.trim();
                if ("add".equals(t) || "modify".equals(t)) return true;
            }
        }
        return false;
    }

    /** 申请修改:已归档/已审核 → 修改申请中(待管理员审批) */
    /**
     * 一级审批「回填」明细字段(2026-11-06 用户口径)。
     *
     * 背景:「配方及工艺要求」这类字段是**一级审批人**在审批时才定的,不是在申请人录单时填的。
     * 用户口径:「一级审批的时候有一个回填弹窗就是写这个配方及工艺要求的，审批通过填写这个字段内容回填进去，
     *  进入二级审批」。
     *
     * 载荷:{@code 明细回填 = [{id, 配方及工艺要求, 组装要求, 性能要求}]},只更新**白名单列**且只更非空值
     * (空串表示"本次没改",不许把已填内容清掉)。仅对 RD_SAMPLE_EXT 生效 —— 别的面板没有这个动作语义,
     * 多一条入口就是多一条误写数据的路。
     */
    private void applySampleBackfill(PanelRegistry.PanelDef def, String no, Map<String, Object> formData, int node) {
        if (!"RD_SAMPLE_EXT".equals(def.code()) || formData == null) return;
        Object raw = formData.get("明细回填");
        if (!(raw instanceof List<?> rows) || rows.isEmpty()) return;
        Map<String, String> l2c = def.labelToCol();
        java.util.Set<String> allowed = java.util.Set.of("配方及工艺要求", "组装要求", "性能要求");
        // 用户 2026-11-11 明确要求「留」原值→新值的 diff ⇒ 写之前先把旧值读出来。
        // 只在**值真变了**的时候记一条,不是"提交了就记",否则审批留痕会被空改动灌满。
        List<String> diffs = new ArrayList<>();
        int hit = 0;
        for (Object o : rows) {
            if (!(o instanceof Map<?, ?> m)) continue;
            Object id = m.get("id");
            if (id == null || String.valueOf(id).isBlank()) continue;
            // 旧值(限定本单号,防止跨单读到别人的行)
            Map<String, Object> old = null;
            try {
                List<Map<String, Object>> found = jdbc.queryForList(
                        "SELECT * FROM " + def.lineTable() + " WHERE " + def.pkCol() + " = ? AND " + def.groupCol() + " = ?"
                                + " AND ISNULL(asp_cancel,'N') <> 'Y'", id, no);
                if (!found.isEmpty()) old = found.get(0);
            } catch (RuntimeException ignore) {
                // 读旧值失败不阻断回填（留痕降级为"值已写入"），但下面按无旧值处理
            }
            StringBuilder set = new StringBuilder();
            List<Object> args = new ArrayList<>();
            for (String label : allowed) {
                Object v = m.get(label);
                if (v == null) continue;
                String col = l2c.get(label);
                if (col == null || col.isBlank()) continue;
                String newV = String.valueOf(v);
                String oldV = old == null || old.get(col) == null ? "" : String.valueOf(old.get(col));
                if (!newV.equals(oldV)) {
                    diffs.add(label + " 行" + id + "：「" + oldV + "」→「" + newV + "」");
                }
                set.append(set.length() == 0 ? "" : ", ").append("[").append(col).append("] = ?");
                args.add(newV);
            }
            if (set.length() == 0) continue;
            args.add(id);
            // ⚠ 必须同时按**本单号**限定:只按行 id 更新,一条载荷里的 id 打错(或跨单拼错)就会改到
            //   别的单据的明细行(2026-11-06 点验时确实打成了他单的行 id,当场抓到)。
            args.add(no);
            hit += jdbc.update("UPDATE " + def.lineTable() + " SET " + set
                    + " WHERE " + def.pkCol() + " = ? AND " + def.groupCol() + " = ?"
                    + " AND ISNULL(asp_cancel,'N') <> 'Y'", args.toArray());
        }
        if (hit > 0 || !diffs.isEmpty()) {
            String nodeName = node == 2 ? "二级" : "一级";
            String word = node == 2 ? "L2_BACKFILL" : "L1_BACKFILL";
            // 留痕正文带原值→新值(用户 2026-11-11 明确要 diff)。空 diff(值没变)时如实说明,
            // 避免"审批人以为改了、其实内容一致"被误读成一次真实修改。
            String detail = diffs.isEmpty()
                    ? nodeName + "审批回填配方及工艺要求（" + hit + " 行，值无变化）"
                    : nodeName + "审批回填配方及工艺要求（" + hit + " 行）：" + String.join("；", diffs);
            recordApproval(def.code(), no, word, "FILLED", detail);
        }
    }

    /** 归档单据的「一级审批人 ∪ 管理员」直改权:管理员恒有;其余按**本单一级审批留痕**认人
     *  (yj_form_approval node_no=1 的审批动作操作者),取不到再退回纸面「审核」格署名。 */
    private boolean canDirectModify(PanelRegistry.PanelDef def, String no, String actor) {
        if (isAdminUser(actor)) return true;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_form_approval WHERE panel_code = ? AND form_no = ?"
                            + " AND ISNULL(node_no,1) = 1 AND operator = ?"
                            + " AND action IN ('APPROVE', 'APPROVE_L1')",
                    Integer.class, def.code(), no, actor);
            if (n != null && n > 0) return true;
        } catch (Exception ignore) {
            // 留痕表缺失/列缺失时退回纸面署名判断,不让直改能力整体失效
        }
        Map<String, String> head = headLabelSnapshot(def, no);
        String sign = head.getOrDefault("审核", "");
        String who = sign.contains("/") ? sign.substring(0, sign.indexOf('/')).trim() : sign.trim();
        return !who.isEmpty() && who.equals(realNameOf(actor));
    }

    /** 「修改单据」:归档态 → 免申请进入修改态(记一条修改记录,申请＝审批＝本人,便于查"谁什么时候改的") */
    private Map<String, Object> openDirectModify(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String actor = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已归档".equals(st) && !"已审核".equals(st)) throw new IllegalStateException("仅已归档单据可修改");
        if (!canDirectModify(def, no, actor))
            throw new org.springframework.security.access.AccessDeniedException("只有管理员或本单一级审批人可以修改归档单据");
        boolean open = !jdbc.queryForList(
                "SELECT id FROM yj_doc_modify_log WHERE panel_code=? AND doc_no=? AND rearchive_by IS NULL",
                def.code(), no).isEmpty();
        if (!open) {
            jdbc.update("INSERT INTO yj_doc_modify_log (panel_code, doc_no, apply_by, apply_at, approve_by, approve_at, snapshot_head, snapshot_rows, modify_reason) "
                            + "VALUES (?,?,?,?,?,?,?,?,?)",
                    def.code(), no, actor, LocalDateTime.now(), actor, LocalDateTime.now(),
                    toJson(headLabelSnapshot(def, no)), toJson(rowSnapshots(def, no)),
                    "一级审批人/管理员直接修改（免申请）");
        }
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET modify_state='Y', modify_appr_by=?, modify_appr_at=GETDATE(), archived='N', update_at=GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, modify_state, modify_appr_by, modify_appr_at, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, 'Y', ?, GETDATE(), GETDATE());",
                def.code(), no, actor, actor);
        recordApproval(def.code(), no, "MODIFY_DIRECT", "MODIFYING", "一级审批人/管理员直接修改（免申请）");
        return result(no, "修改中");
    }

    /** 「保存修改」:落库 → 修改记录 diff 收尾 → 回归归档态(状态不再走审批) */
    private Map<String, Object> saveDirectModify(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String actor = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        if (!canDirectModify(def, no, actor))
            throw new org.springframework.security.access.AccessDeniedException("只有管理员或本单一级审批人可以修改归档单据");
        Map<String, Object> out = save(def, formData, true, null);
        // 收尾:refreshModifyDiff + rearchive_by/at 盖章 + modify_state 归位 + archived='Y'
        boolean closed = finalizeOpenModify(def, no, actor);
        if (!closed) {
            jdbc.update("UPDATE yj_doc_status SET modify_state=NULL, archived='Y', pending='N', update_at=GETDATE()"
                    + " WHERE panel_code=? AND doc_no=?", def.code(), no);
        }
        // 时间戳一致化:申请/审批两格用的是 LocalDateTime.now()(JVM 本地时区),而 finalizeOpenModify
        // 里写的 rearchive_at 是 DB 的 GETDATE()(本机 SQL 容器跑 UTC,实测差 8 小时)⇒ 同一条修改记录里
        // 「申请 18:07 / 再归档 10:08」对不上。这里把再归档时间改回同一个时钟。
        try {
            jdbc.update("UPDATE yj_doc_modify_log SET rearchive_at = ? WHERE id = (SELECT MAX(id) FROM yj_doc_modify_log"
                    + " WHERE panel_code = ? AND doc_no = ?)", LocalDateTime.now(), def.code(), no);
        } catch (Exception ignore) {
            // 时间戳美化失败不影响业务结果
        }
        recordApproval(def.code(), no, "MODIFY_SAVE", "ARCHIVED", "直接修改并保存（回归归档）");
        out.put("编号", no);
        out.put("单据状态", "已归档");
        return out;
    }

    private Map<String, Object> modifyRequest(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        String no = requireNo(formData);
        ensureDocExists(def, no);
        ensureSpecAssignEditable(def, no, user); // 已分配规格书:申请修改同样仅 责任人∪总负责人∪管理员
        if (DevTaskService.isDevFilePanel(def.code())) ensureDevFileEditable(def, no, null, user); // 四文件门禁同口径
        String st = String.valueOf(docStatusOf(def.code(), no).get("status"));
        if (!"已归档".equals(st) && !"已审核".equals(st)) throw new IllegalStateException("仅已归档单据可申请修改");
        // 修改原因**必填**(2026-09-30 需求:「修改:只需填写修改原因」)—— 空则拒绝,理由同所有必填:
        // 不留原因的修改等于无从追溯,而这条闭环的全部新增信息就是这一句原因。
        String reason = modifyReasonOf(formData);
        if (reason.isEmpty()) throw new IllegalArgumentException("请填写修改原因");
        if (reason.length() > 500) throw new IllegalArgumentException("修改原因过长（≤500 字）");
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?, ?)) AS s(panel_code, doc_no) "
                        + "ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no "
                        + "WHEN MATCHED THEN UPDATE SET modify_state = 'R', modify_req_by = ?, modify_req_at = GETDATE(), modify_reason = ?, update_at = GETDATE() "
                        + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, modify_state, modify_req_by, modify_req_at, modify_reason, update_at) "
                        + "VALUES (s.panel_code, s.doc_no, 'R', ?, GETDATE(), ?, GETDATE());",
                def.code(), no, user, reason, user, reason);
        recordApproval(def.code(), no, "MODIFY_REQ", "PENDING", reason);
        // 消息:申请修改 → 管理员(把原因一并带上,管理员不用打开单据就知道要改什么)
        notify(() -> messageService.sendToAdmins(def.code(), no, MessageService.MODIFY_REQUESTED,
                Map.of("docNo", no, "actor", user, "opinion", reason), user));
        // 2026-10-16 用户口径「产品信息表要是申请修改,那些引用产品信息表的怎么办?应该也做一个提示通知」:
        // 产品信息表是四文件的**数据源头**(产品编号/尺寸/客户项目名称…),它一进修改流程,
        // 已经归档的四文件里那份数据就可能过期 ⇒ 通知四个文件的责任人回来核对(页面另有黄条同源提示)。
        if ("RD_PROD_INFO".equals(def.code())) notifyProdInfoChanged(no, user, reason);
        return result(no, "修改申请中");
    }

    /** 修改审批通过(仅管理员):快照入库 → 修改态(可编辑,保存不再自动归档) */
    private Map<String, Object> modifyApprove(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (!canApprove(user, def.code())) throw new IllegalStateException("当前角色无该面板的修改审批权限");
        String no = requireNo(formData);
        Map<String, Object> st = docStatusOf(def.code(), no);
        if (!"修改申请中".equals(st.get("status"))) throw new IllegalStateException("无待审批的修改申请");
        Map<String, Object> row = st.get("row") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        String applyBy = row == null || row.get("modify_req_by") == null ? user : String.valueOf(row.get("modify_req_by"));
        Object applyAt = row == null ? null : row.get("modify_req_at");
        // 修改原因随本次修改一起归档(2026-09-30):申请时暂存在 yj_doc_status.modify_reason,
        // 这里复制进 log 长期可见 —— log 是历史快照,只读状态行的当前值会让历次修改的原因互相覆盖。
        String reason = row == null || row.get("modify_reason") == null ? "" : String.valueOf(row.get("modify_reason"));
        jdbc.update("INSERT INTO yj_doc_modify_log (panel_code, doc_no, apply_by, apply_at, approve_by, approve_at, snapshot_head, snapshot_rows, modify_reason) "
                        + "VALUES (?,?,?,?,?,?,?,?,?)",
                def.code(), no, applyBy, applyAt, user, LocalDateTime.now(),
                toJson(headLabelSnapshot(def, no)), toJson(rowSnapshots(def, no)), reason);
        int n = jdbc.update("UPDATE yj_doc_status SET modify_state='Y', modify_appr_by=?, modify_appr_at=GETDATE(), archived='N', update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND modify_state='R'", user, def.code(), no);
        if (n == 0) throw new IllegalStateException("无待审批的修改申请");
        recordApproval(def.code(), no, "MODIFY_APPROVE", "MODIFYING", opinionOf(formData));
        // 消息:修改申请已同意 → 申请人(2026-09-12 补齐,申请人此前只在提交时收到过消息,结果无感知)
        if (!applyBy.isBlank()) notify(() -> messageService.send(List.of(applyBy), MessageService.MODIFY_APPROVED, def.code(), no,
                Map.of("docNo", no, "actor", user, "opinion", opinionOf(formData)), user));
        return result(no, "修改中");
    }

    /** 修改审批驳回(仅管理员):恢复已归档 */
    private Map<String, Object> modifyReject(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String user = currentUserName();
        if (!canApprove(user, def.code())) throw new IllegalStateException("当前角色无该面板的修改审批权限");
        String no = requireNo(formData);
        String reqBy = requestByOf(def.code(), no, "modify_req_by");
        String opinion = opinionOf(formData);
        int n = jdbc.update("UPDATE yj_doc_status SET modify_state=NULL, update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=? AND modify_state='R'", def.code(), no);
        if (n == 0) throw new IllegalStateException("无待审批的修改申请");
        recordApproval(def.code(), no, "MODIFY_REJECT", "ARCHIVED", opinion);
        // 消息:修改申请被驳回 → 申请人
        if (!reqBy.isBlank()) notify(() -> messageService.send(List.of(reqBy), MessageService.MODIFY_REJECTED, def.code(), no,
                Map.of("docNo", no, "actor", user, "opinion", opinion), user));
        return result(no, String.valueOf(docStatusOf(def.code(), no).get("status")));
    }

    // ══════════ 档案式面板「修改记录」(2026-09-22):每次存档留痕 ══════════
    // 档案式面板(QC_INSP_REQ 来料检验要求等)是整表 upsert 的全局资料,没有「申请修改/审批/再归档」闭环,
    // 故另立一张 yj_archive_change_log:每次保存比对「保存前快照 vs 提交内容」,记一条
    // (谁/何时/新增·删除·修改了几行/字段级 原值→新值)。库内全量保留,展示只取最近 3 条。

    /** 存档前快照:存活行 (行id -> 字段label -> 文本值),供保存后比对 */
    private Map<Object, Map<String, String>> archiveRowSnapshot(PanelRegistry.PanelDef def) {
        return archiveRowSnapshot(def, null);
    }

    /** 存档前快照(同上);{@code onlyIds} 非空时只快照这些行 —— 改动行提交只需比对本次涉及的行,
     *  不必对几千行的大档案做全表 × 全字段扫描(2026-10-03 商品档案改动行提交配套优化)。
     *
     *  <p>2026-10-18:源表可能**没有 asp_cancel 列**(数据建模·字段管理 FIELDMGR 的数据源就是 yj_field 本身),
     *  以前这里硬写 ISNULL(asp_cancel,'N') ⇒ 一保存就「列名 'asp_cancel' 无效」;
     *  同方法里的字段列表也只取**表上真实存在的列**(派生列如「面板名称」不是物理列)。 */
    private Map<Object, Map<String, String>> archiveRowSnapshot(PanelRegistry.PanelDef def, Collection<Object> onlyIds) {
        Map<Object, Map<String, String>> out = new LinkedHashMap<>();
        if (def.isDoc() || def.lineTable() == null || def.fields().isEmpty()) return out;
        if (onlyIds != null && onlyIds.isEmpty()) return out;
        Set<String> physical = tableCols(def.lineTable());
        LinkedHashSet<String> cols = new LinkedHashSet<>();
        for (PanelRegistry.FieldDef f : def.fields()) {
            if (f.col() != null && (physical.isEmpty() || physical.contains(f.col()))) cols.add(f.col());
        }
        StringBuilder sql = new StringBuilder("SELECT ").append(def.pkCol());
        for (String c : cols) sql.append(", [").append(c).append("]");
        sql.append(" FROM ").append(def.lineTable());
        if (physical.contains("asp_cancel")) sql.append(" WHERE ISNULL(asp_cancel,'N')<>'Y'");
        List<Object> args = List.of();
        if (onlyIds != null) {
            List<Object> ids = onlyIds.stream().filter(java.util.Objects::nonNull).toList();
            if (ids.isEmpty()) return out;
            sql.append(physical.contains("asp_cancel") ? " AND " : " WHERE ").append(def.pkCol()).append(" IN (")
                    .append(String.join(",", java.util.Collections.nCopies(ids.size(), "?"))).append(")");
            args = ids;
        }
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            Object id = pickCol(r, def.pkCol());
            if (id == null) continue;
            Map<String, String> vals = new LinkedHashMap<>();
            for (PanelRegistry.FieldDef f : def.fields()) vals.put(f.label(), nv(pickCol(r, f.col())));
            out.put(id, vals);
        }
        return out;
    }

    /** 存档后写一条修改记录(无变化不写;字段级变化最多 80 条,超出置 truncated)。
     *  {@code removedIds} = **本次真的被软删**的行 id(改动行提交取自「作废行id」,整档提交取缺席行);
     *  快照里既未提交也未删除的行只记 {@code skippedRemovedRows},避免"留痕说删了 3873 行、库里其实还在"的错账。 */
    private void recordArchiveChange(PanelRegistry.PanelDef def, Map<Object, Map<String, String>> before,
                                     List<Map<String, Object>> items, Set<Object> liveIds, String user,
                                     Set<Object> removedIds) {
        if (def.isDoc() || def.lineTable() == null) return;
        List<Map<String, Object>> changes = new ArrayList<>();
        List<String> addedSamples = new ArrayList<>(), changedSamples = new ArrayList<>(), removedSamples = new ArrayList<>();
        int addedRows = 0, changedRows = 0, removedRows = 0, skippedRows = 0;
        boolean truncated = false;
        for (Map<String, Object> item : items) {
            Object id = item.get("id");
            String sample = archiveRowSample(def, item);
            if (id == null || String.valueOf(id).isBlank()) { // 无 id = 新增行
                addedRows++;
                if (addedSamples.size() < 5) addedSamples.add(sample);
                continue;
            }
            Map<String, String> old = before.get(id);
            if (old == null) { // 库里原无此行(软删后复活):记行级变更,不做字段比对
                changedRows++;
                if (changedSamples.size() < 5) changedSamples.add(sample);
                continue;
            }
            boolean touched = false;
            for (PanelRegistry.FieldDef f : def.fields()) {
                String o = old.getOrDefault(f.label(), "");
                String n = nv(item.get(f.label()));
                if (o.equals(n)) continue;
                touched = true;
                if (changes.size() < 80) {
                    Map<String, Object> c = new LinkedHashMap<>();
                    c.put("label", sample + " · " + f.label());
                    c.put("kind", o.isEmpty() ? "补充" : (n.isEmpty() ? "清空" : "变化"));
                    c.put("old", o);
                    c.put("new", n);
                    changes.add(c);
                } else {
                    truncated = true;
                }
            }
            if (touched) {
                changedRows++;
                if (changedSamples.size() < 5) changedSamples.add(sample);
            }
        }
        // 删除留痕:只统计**真的被软删**的行(改动行提交=作废行id;整档提交=缺席行);
        // 其余"快照里有、本次既未提交也未删除"的行一律记 skippedRemovedRows,不谎报 removedRows
        Set<String> liveKeys = liveIds.stream().map(String::valueOf).collect(java.util.stream.Collectors.toSet());
        Set<String> removedKeys = removedIds.stream().map(String::valueOf).collect(java.util.stream.Collectors.toSet());
        for (Map.Entry<Object, Map<String, String>> e : before.entrySet()) {
            String key = String.valueOf(e.getKey());
            if (removedKeys.contains(key)) {
                removedRows++;
                if (removedSamples.size() < 5) removedSamples.add(archiveRowSample(def, e.getValue()));
            } else if (!liveKeys.contains(key)) {
                skippedRows++;
            }
        }
        if (addedRows + changedRows + removedRows == 0) return; // 空存不留痕
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("addedRows", addedRows);
        meta.put("removedRows", removedRows);
        if (skippedRows > 0) meta.put("skippedRemovedRows", skippedRows);
        meta.put("changedRows", changedRows);
        meta.put("addedSamples", addedSamples);
        meta.put("removedSamples", removedSamples);
        meta.put("changedSamples", changedSamples);
        if (truncated) meta.put("truncated", true);
        jdbc.update("INSERT INTO yj_archive_change_log (panel_code, doc_no, user_name, saved_at, change_meta, changes)"
                        + " VALUES (?,?,?,GETDATE(),?,?)",
                def.code(), def.name(), user, toJson(meta), toJson(changes));
    }

    /** 行的可读标识:优先「编号/名称/类别」类字段取前两个非空值(如「折叠棉 YJ-YCYX-006」),退回首列值 */
    private String archiveRowSample(PanelRegistry.PanelDef def, Map<String, ?> row) {
        List<String> picks = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fields()) {
            String label = f.label() == null ? "" : f.label();
            if (!(label.contains("编号") || label.contains("名称") || label.contains("类别"))) continue;
            String v = nv(row.get(label));
            if (v.isEmpty()) continue;
            picks.add(v);
            if (picks.size() >= 2) break;
        }
        if (picks.isEmpty()) {
            for (PanelRegistry.FieldDef f : def.fields()) {
                String v = nv(row.get(f.label()));
                if (!v.isEmpty()) { picks.add(v); break; }
            }
        }
        return picks.isEmpty() ? "(空行)" : String.join(" ", picks);
    }

    /** 档案式面板修改记录:近 3 条存档留痕(库内全量保留不删) */
    private Map<String, Object> archiveChangeHistory(PanelRegistry.PanelDef def) {
        List<Map<String, Object>> records = jdbc.queryForList(
                "SELECT TOP 3 user_name, saved_at, changes, change_meta FROM yj_archive_change_log"
                        + " WHERE panel_code=? ORDER BY id DESC", def.code());
        List<Map<String, Object>> list = new ArrayList<>();
        for (Map<String, Object> r : records) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("applyBy", pickCol(r, "user_name"));
            m.put("applyAt", fmtTime(pickCol(r, "saved_at")));
            m.put("changes", pickCol(r, "changes"));
            m.put("changeMeta", pickCol(r, "change_meta"));
            list.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", def.name());
        out.put("records", list);
        return out;
    }

    /** 结果集取值:列名大小写/别名兜底(驱动回传的键名不一定与 SQL 字面一致) */
    private static Object pickCol(Map<String, Object> row, String key) {
        if (row == null || key == null) return null;
        if (row.containsKey(key)) return row.get(key);
        for (Map.Entry<String, Object> e : row.entrySet())
            if (e.getKey() != null && e.getKey().equalsIgnoreCase(key)) return e.getValue();
        return null;
    }

    /** 留痕用文本:null/空 -> "" */
    private static String nv(Object o) {
        String s = str(o);
        return s == null ? "" : s;
    }

    /** 修改记录:展示最近3条(库内全量留痕不删,2026-09-12);打开即刷新未收尾记录的 diff */
    private Map<String, Object> modifyHistory(PanelRegistry.PanelDef def, Map<String, Object> formData) {
        String no = requireNo(formData);
        // 修改中/审批中随时打开可见当前已改内容(快照 vs 当前实时 diff)
        refreshModifyDiff(def, no);
        List<Map<String, Object>> records = jdbc.queryForList(
                "SELECT TOP 3 apply_by, apply_at, approve_by, approve_at, rearchive_by, rearchive_at, changes, change_meta, modify_reason"
                        + " FROM yj_doc_modify_log WHERE panel_code=? AND doc_no=? ORDER BY id DESC", def.code(), no);
        List<Map<String, Object>> list = new ArrayList<>();
        for (Map<String, Object> r : records) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("applyBy", r.get("apply_by"));
            m.put("applyAt", fmtTime(r.get("apply_at")));
            m.put("approveBy", r.get("approve_by"));
            m.put("approveAt", fmtTime(r.get("approve_at")));
            m.put("rearchiveBy", r.get("rearchive_by"));
            m.put("rearchiveAt", fmtTime(r.get("rearchive_at")));
            // 修改原因(2026-09-30):申请时必填的那句话,在「修改记录」弹窗里逐条展示
            m.put("reason", r.get("modify_reason") == null ? "" : String.valueOf(r.get("modify_reason")));
            m.put("changes", r.get("changes"));
            m.put("changeMeta", r.get("change_meta"));
            list.add(m);
        }
        Map<String, Object> out = new HashMap<>();
        out.put("编号", no);
        out.put("records", list);
        return out;
    }

    /** 刷新修改记录 diff:未收尾记录的快照 vs 当前(头字段 变化/补充/清空 + 明细行摘要);返回是否存在未收尾记录 */
    private boolean refreshModifyDiff(PanelRegistry.PanelDef def, String no) {
        List<Map<String, Object>> open = jdbc.queryForList(
                "SELECT TOP 1 id, snapshot_head, snapshot_rows FROM yj_doc_modify_log"
                        + " WHERE panel_code=? AND doc_no=? AND rearchive_by IS NULL ORDER BY id DESC", def.code(), no);
        if (open.isEmpty()) return false;
        Map<String, String> oldHead = fromJsonMap(open.get(0).get("snapshot_head"));
        Map<String, String> curHead = headLabelSnapshot(def, no);
        List<Map<String, Object>> changes = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
            String oldV = oldHead.getOrDefault(f.label(), "");
            String newV = curHead.getOrDefault(f.label(), "");
            if (oldV.equals(newV)) continue;
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("label", f.label());
            c.put("kind", oldV.isEmpty() ? "补充" : (newV.isEmpty() ? "清空" : "变化"));
            c.put("old", oldV);
            c.put("new", newV);
            changes.add(c);
        }
        Map<String, Object> meta = rowDiffMeta(fromJsonList(open.get(0).get("snapshot_rows")), rowSnapshots(def, no));
        jdbc.update("UPDATE yj_doc_modify_log SET changes=?, change_meta=? WHERE id=?",
                toJson(changes), toJson(meta), open.get(0).get("id"));
        return true;
    }

    /** 再归档收尾:存在未收尾修改记录(申请修改闭环,或弃审后再编辑——2026-09-12 泛化,不再只认修改态)
     *  时:刷新 diff → 盖章再归档留痕 → 修改态归位。修改记录全量保留,不再物理删到只剩3条
     *  (审计要求:删掉的旧改动无法追溯;展示侧 modifyHistory 仍只列最近3条)。 */
    private boolean finalizeOpenModify(PanelRegistry.PanelDef def, String no, String user) {
        List<Map<String, Object>> open = jdbc.queryForList(
                "SELECT TOP 1 id FROM yj_doc_modify_log WHERE panel_code=? AND doc_no=? AND rearchive_by IS NULL ORDER BY id DESC",
                def.code(), no);
        if (open.isEmpty()) return false;
        refreshModifyDiff(def, no);
        jdbc.update("UPDATE yj_doc_modify_log SET rearchive_by=?, rearchive_at=GETDATE()"
                        + " WHERE panel_code=? AND doc_no=? AND rearchive_by IS NULL",
                user, def.code(), no);
        jdbc.update("UPDATE yj_doc_status SET modify_state=NULL, archived='Y', pending='N', update_at=GETDATE()"
                + " WHERE panel_code=? AND doc_no=?", def.code(), no);
        return true;
    }

    /** 弃审快照:无未收尾修改记录时插一条(apply/approve 记弃审人;快照=弃审前数据) */
    private void snapshotOnUnaudit(PanelRegistry.PanelDef def, String no, String user) {
        List<Map<String, Object>> open = jdbc.queryForList(
                "SELECT id FROM yj_doc_modify_log WHERE panel_code=? AND doc_no=? AND rearchive_by IS NULL",
                def.code(), no);
        if (!open.isEmpty()) return;
        jdbc.update("INSERT INTO yj_doc_modify_log (panel_code, doc_no, apply_by, apply_at, approve_by, approve_at, snapshot_head, snapshot_rows) "
                        + "VALUES (?,?,?,?,?,?,?,?)",
                def.code(), no, user, LocalDateTime.now(), user, LocalDateTime.now(),
                toJson(headLabelSnapshot(def, no)), toJson(rowSnapshots(def, no)));
    }

    /** 明细行变化摘要:新增/删除/修改行数 + 各取至多5个行标签样例 */
    private Map<String, Object> rowDiffMeta(List<Map<String, Object>> oldRows, List<Map<String, Object>> curRows) {
        Map<String, Map<String, Object>> oldById = new LinkedHashMap<>();
        for (Map<String, Object> r : oldRows) oldById.put(String.valueOf(r.get("id")), r);
        Map<String, Map<String, Object>> curById = new LinkedHashMap<>();
        for (Map<String, Object> r : curRows) curById.put(String.valueOf(r.get("id")), r);
        List<String> added = new ArrayList<>();
        List<String> removed = new ArrayList<>();
        int changed = 0;
        for (Map.Entry<String, Map<String, Object>> e : curById.entrySet()) {
            Map<String, Object> old = oldById.get(e.getKey());
            if (old == null) added.add(String.valueOf(e.getValue().getOrDefault("label", e.getKey())));
            else if (!String.valueOf(old.get("hash")).equals(String.valueOf(e.getValue().get("hash")))) changed++;
        }
        for (Map.Entry<String, Map<String, Object>> e : oldById.entrySet()) {
            if (!curById.containsKey(e.getKey())) removed.add(String.valueOf(e.getValue().getOrDefault("label", e.getKey())));
        }
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("addedRows", added.size());
        meta.put("removedRows", removed.size());
        meta.put("changedRows", changed);
        meta.put("addedSamples", added.subList(0, Math.min(5, added.size())));
        meta.put("removedSamples", removed.subList(0, Math.min(5, removed.size())));
        return meta;
    }

    private String modifyStateOf(String panelCode, String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT modify_state FROM yj_doc_status WHERE panel_code=? AND doc_no=?", panelCode, no);
        return rows.isEmpty() || rows.get(0).get("modify_state") == null ? "" : String.valueOf(rows.get(0).get("modify_state"));
    }

    /** 头字段快照:头表当前行 → 标签→字符串值(去空白) */
    private Map<String, String> headLabelSnapshot(PanelRegistry.PanelDef def, String no) {
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM " + table + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N')<>'Y'", no);
        Map<String, String> out = new LinkedHashMap<>();
        if (rows.isEmpty()) return out;
        Map<String, Object> row = rows.get(0);
        for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
            Object v = row.get(f.col());
            out.put(f.label(), v == null ? "" : String.valueOf(v).trim());
        }
        return out;
    }

    /** 明细行快照:行主键/指纹(全部字段值拼接)/业务标签(首个非空文本字段值) */
    private List<Map<String, Object>> rowSnapshots(PanelRegistry.PanelDef def, String no) {
        if (!def.hasHeadTable() || def.lineTable() == null || def.lineTable().equals(def.headTable())) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM " + def.lineTable() + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY " + def.pkCol(), no);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            StringBuilder hash = new StringBuilder();
            String label = "";
            for (PanelRegistry.FieldDef f : def.fields()) {
                Object v = row.get(f.col());
                String s = v == null ? "" : String.valueOf(v);
                hash.append(f.col()).append('=').append(s).append(';');
                String colName = String.valueOf(f.col()).toLowerCase();
                if (label.isEmpty() && !s.isEmpty() && !colName.equals("id") && !colName.equals(String.valueOf(def.pkCol()).toLowerCase())) label = s;
            }
            Object id = row.get(def.pkCol()) != null ? row.get(def.pkCol()) : row.get("id");
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("hash", hash.toString());
            m.put("label", label);
            out.add(m);
        }
        return out;
    }

    private static final ObjectMapper MODIFY_JSON = new ObjectMapper();

    private String toJson(Object o) {
        try {
            return MODIFY_JSON.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException("修改记录序列化失败", e);
        }
    }

    private Map<String, String> fromJsonMap(Object json) {
        try {
            return json == null ? Map.of() : MODIFY_JSON.readValue(String.valueOf(json),
                    new com.fasterxml.jackson.core.type.TypeReference<Map<String, String>>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private List<Map<String, Object>> fromJsonList(Object json) {
        try {
            return json == null ? List.of() : MODIFY_JSON.readValue(String.valueOf(json),
                    new com.fasterxml.jackson.core.type.TypeReference<List<Map<String, Object>>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private String fmtTime(Object t) {
        if (t == null) return "";
        if (t instanceof java.sql.Timestamp ts) return ts.toLocalDateTime()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        return String.valueOf(t);
    }

    private boolean isAdminUser(String user) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT is_admin FROM yj_user WHERE username=?", user);
        return !rows.isEmpty() && "Y".equals(String.valueOf(rows.get(0).get("is_admin")));
    }

    /** 单据制单人(头行式取头表、单表式取首行 asp_user1):编制审核分离用 */
    private String authorOfDoc(PanelRegistry.PanelDef def, String no) {
        try {
            String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 asp_user1 FROM " + table + " WHERE " + def.groupCol() + " = ?", String.class, no);
            return rows.isEmpty() || rows.get(0) == null ? "" : String.valueOf(rows.get(0));
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * 取号规则为「**账号小写-yyyy-MM-dd-NN**」的面板（2026-11-18 用户口径，Excel #7）。
     *
     * <p>用户原话：「编号规则按照 建表用户名称小写 + 年 + 月 + 日 + 序号，
     * 例 liulei-2026-11-18-01、xieqin-2026-11-18-01」。**只对外部开发样品单**
     * （RD_SAMPLE_EXT）生效 —— 内部开发/非开发样品单仍用全局 `前缀-年月-四位` 规则。</p>
     *
     * <p>按面板码判断而不是加元数据列：本文件已有 170 处同类分支，加列要动
     * PanelDef/PanelRegistry 的构造与全量面板查询，收益不抵风险。</p>
     */
    private static final java.util.Set<String> USER_DAY_SEQ_PANELS = java.util.Set.of("RD_SAMPLE_EXT");

    /** 新建取号：登记在 USER_DAY_SEQ_PANELS 的面板走「账号-日期-序号」，其余走原全局规则 */
    private String nextDocNoFor(PanelRegistry.PanelDef def, String user) {
        return USER_DAY_SEQ_PANELS.contains(def.code())
                ? formNoService.nextUserDay(def.prefix(), user)
                : formNoService.next(def.prefix(), user);
    }

    /** 新建表单「单据编号」预览（供 PanelFacade.getNewFormPermMatrix） */
    public String previewDocNo(PanelRegistry.PanelDef def) {
        String user = currentUserName();
        return USER_DAY_SEQ_PANELS.contains(def.code())
                ? formNoService.previewUserDay(def.prefix(), user)
                : formNoService.preview(def.prefix());
    }

    // ============ 工具 ============

    private String requireNo(Map<String, Object> formData) {
        Object no = formData == null ? null : formData.get("编号");
        if (no == null || String.valueOf(no).isBlank()) throw new IllegalArgumentException("缺少表单编号");
        return String.valueOf(no);
    }

    private void ensureDocExists(PanelRegistry.PanelDef def, String no) {
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        Integer c = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + table + " WHERE " + def.groupCol() + " = ? AND ISNULL(asp_cancel,'N')<>'Y'",
                Integer.class, no);
        if (c == null || c == 0) throw new IllegalArgumentException("表单数据不存在：" + no);
    }

    /** 单据时间戳统一格式(创建时间列 nvarchar,与金蝶同步口径一致) */
    private static final java.time.format.DateTimeFormatter TS_FMT =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 文件类面板(文书式):保存即归档,退出草稿状态机;后续新增文件类面板在此登记(SysAdminController 权限动作集引用) */
    public static final java.util.Set<String> DOC_ARCHIVE_PANELS = java.util.Set.of(
            "RD_APPROVAL", "RD_PLAN", "RD_FILTER_EFF",
            "RD_ALKALINE", "RD_MINERAL", "RD_ANTIBACT", "RD_SCALE", "RD_RO_PROTECT", "RD_SOAK", "RD_DROP_PREC",
            "RD_SPIKE_WATER", "RD_DOM_TEST", "RD_EQUIP_USE", "RD_INSTR_USE",
            // ⚠ 样品编号表(RD_SAMPLE_NO)2026-09-30 **下架**,已从本集合移除 —— 用户口径「样品编号表删掉」
            //   (tools/migrate-drop-sample-no-panel-2026-09-30.sql:面板元数据/字段/权限已清、两张数据表留档)。
            //   当年登记理由是"发号台账,改样品编号=改追溯锚点,必须防篡改";面板下架后无从归档,故一并撤登记。
            // ⚠ RD_PROD_DOCLIST(产品文件列表)**刻意不入本集合**:它是**只读派生视图**
            //   (4 文件×状态矩阵由 DevTaskService 实时推导,面板本身没有可归档的"纸"),
            //   没有「新增」入口、永远没有单据可归档;登记进来只会让归档/修改闭环指向空集合。
            //   与 RD_PROGRESS(单单据、永远草稿、刻意排除)同一类处置 —— 见 CONTEXT「文书归档面板」。
            // 来料品质·检验数据记录(QC_INSP_REC,2026-09-22 用户口径)同样**不入本集合**:
            //   走**普通审批流**(保存=草稿/提交审批=审批中/审批通过=已审核)而非"保存即归档"
            //   —— 管理员保存即归档会让"提交审批"看起来直接归档,用户口径不认(曾登记后移出)。
            // ⚠ 2026-09-24 下拉生产域时**刻意不采纳**远端把 RD_PROGRESS 登记进来的改动(研发域用户自有,
            //   本地优先级最高):本地口径维持"项目进度查询单独据、永远草稿、刻意排除"。
            "RD_MOLD_PROC", "RD_X_SINTER", "RD_MOLD_FORMULA", "RD_ASM_BOM", "RD_ASM_PROC", "RD_SPEC_DOC", "RD_INSP_PLAN", "RD_PROD_INFO",
            // 物料清单(WLBOM,2026-10-21 登记,2026-10-29 复归):保存即归档是**对的**
            //   (用户口径「肯定是要能保存归档的」),它属于基础数据:填完保存就定稿归档。
            //   修改路径不用文书那一套「申请修改→管理员审批→修改中」——
            //   WLBOM ∈ SELF_MAINTAINED_PANELS ⇒ 走 {@link #selfModify} 的「修改」按钮:
            //   点一下直接退回草稿、改完再保存即重新归档,全程无审批。
            //   ⚠ 曾经的问题不是"归档"本身,而是**归档后没有退路**(前端 draftEditable 不认已归档)
            //     ⇒ 2026-10-29 用户报障「保存之后不能修改」。修法是补「修改」按钮,不是取消归档。
            "WLBOM");
    /**
     * **自助维护型**面板(2026-10-21):保存即归档,**任何用户都不走审批**。
     *
     * <p>用户口径(物料清单):「填写保存不需要审批,修改也不需要审批」。
     *
     * <p>与 {@link #DOC_ARCHIVE_PANELS} 的区别:那张表里的面板是「管理员保存即归档、
     * 普通用户保存=送审」;这里登记的面板连审批都没有(工具栏也没有审批组),
     * 谁保存都直接置为已归档 —— 它是**基础数据**,不是要签核的文书。
     *
     * <p>本集合的面板**保存即归档**(基础数据填完即定稿),但归档后要能回来改 ——
     *   入口是本集合专属的「修改」按钮({@link #selfModify}),点一下直接退回草稿,
     *   不走文书那套「申请修改→管理员审批→修改中」。
     *
     * <p>2026-10-29 用户口径:「我现在想的是肯定是要能保存归档的,但是加上一个修改按钮,
     *   点击之后就退回草稿状态,然后就可以继续修改了,修改完再保存就行了」。
     *
     * <p>配套:
     * <ul>
     *   <li>{@code PanelConfigService} 对这里的面板把「审批」组换成「修改」组;</li>
     *   <li>保存分支见 {@code saveDoc} 里的 SELF_MAINTAINED 判断。</li>
     * </ul>
     */
    public static final java.util.Set<String> SELF_MAINTAINED_PANELS = java.util.Set.of("WLBOM");

    /** 文件类面板(有文档编号列):保存校验文档编号唯一(不允许重复)。
     *  ⚠ RD_INSP_PLAN(出货检验计划表)**刻意不入本集合**(2026-09-20 用户口径):
     *   它的文档编号不是"单据号"而是**表单固定值** —— 前端 recordSheetConfigs.js 的
     *   docNoDefault='YJ-RD001' 与 DB 默认约束 DF_insp_docno DEFAULT N'YJ-RD001'
     *   (tools/migrate-rd-prod-sheets.sql)双双把它钉死;留在集合里 ⇒ 第二张计划一保存就被
     *   "文档编号不允许重复：YJ-RD001" 挡下,面板实际只能存在一张单(已稳定复现)。
     *   一个产品一份检验计划应能共存 ⇒ 移出集合。 */
    private static final java.util.Set<String> DOC_NO_PANELS = java.util.Set.of(
            "RD_APPROVAL", "RD_PLAN", "RD_PROGRESS", "RD_FILTER_EFF",
            "RD_ALKALINE", "RD_MINERAL", "RD_ANTIBACT", "RD_SCALE", "RD_RO_PROTECT", "RD_SOAK", "RD_DROP_PREC",
            "RD_DOM_TEST");

    /** 单据状态查询(供生单等领域动作校验来源单状态) */
    public Map<String, Object> docStatus(String panelCode, String no) {
        return docStatusOf(panelCode, no);
    }

    /** 状态推导:已作废 > 已中止(含金蝶手动关闭) > 金蝶已删除/已作废 > 删除申请中 > 修改申请中 > 待二级审批/审批中 > 修改中 > 已生效 > 已归档 > 已完成(金蝶自动关单) > 已审核 > 草稿
     *  (2026-09-20 两级审批:待一级=「审批中」,一级通过后=「待二级审批」—— 两处推导必须同改,
     *   另一处在 QueryService.docStatus,管列表行状态) */
    private Map<String, Object> docStatusOf(String panelCode, String no) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT shr, canceled, stopped, pending, pending_by, pending_at, archived, deleting, modify_state, modify_req_by, modify_req_at, modify_appr_by, modify_appr_at, modify_reason, approve_node, l2_approver, effective, erp_close_state FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                panelCode, no);
        Map<String, Object> out = new HashMap<>();
        Map<String, Object> r = rows.isEmpty() ? null : rows.get(0);
        // 项目实施计划:终止二级审批状态(2026-09-11)——已终止 > 终止审批中,排在删除申请中之后
        String ts = "RD_PLAN".equals(panelCode) && r != null ? termStateOf(no) : null;
        if (r == null) {
            out.put("status", "草稿");
        } else if ("Y".equals(r.get("canceled"))) {
            out.put("status", "已作废");
        } else if ("Y".equals(r.get("stopped"))) {
            out.put("status", "已中止");
        } else if ("H".equals(r.get("erp_close_state"))) {
            // 金蝶「手动关闭」= 人工终止(方案 A,2026-09-20):与 MES 中止同义
            out.put("status", "已中止");
        } else if ("D".equals(r.get("erp_close_state"))) {
            // 金蝶侧已删除(2026-11-16 在册核对 deploy/sync-presence.mjs 写入):
            // 单子从金蝶消失了,MES 不能再当"已审核"用 —— 状态不满足「已审核」⇒ 生单/分批送料自动被拒
            out.put("status", "金蝶已删除");
        } else if ("Z".equals(r.get("erp_close_state"))) {
            // 金蝶侧已作废 / 已反审核回草稿(同上):同样不再算「已审核」
            out.put("status", "金蝶已作废");
        } else if ("Y".equals(r.get("deleting"))) {
            out.put("status", "删除申请中");
        } else if ("T".equals(ts)) {
            out.put("status", "已终止");
        } else if ("P2".equals(ts)) {
            out.put("status", "终止审批中（管理员）");
        } else if ("P1".equals(ts)) {
            out.put("status", "终止审批中（立项人）");
        } else if ("R".equals(r.get("modify_state"))) {
            out.put("status", "修改申请中");
        } else if (CHANGE_PANEL.equals(panelCode) && !signoffPending(no).isEmpty()) {
            // 产品变更申请单:有 PENDING 签名 = 会签中(排在审批中之前;会签全通过时会自动转审批)
            out.put("status", "会签中");
        } else if ("Y".equals(r.get("pending"))) {
            // 产品变更申请表(2026-11-19):会签全过后的 node=2 是**管理员终审**，显示「待批准」；
            // 其余面板的 node=2 仍是质量单据的「待二级审批」。两处状态推导必须同改
            // （另一处在 QueryService.docStatus，管列表行状态）。
            out.put("status", PendingApproval.nodeOf(r) == 2
                    ? (CHANGE_PANEL.equals(panelCode) ? "待批准" : "待二级审批")
                    : "审批中");
        } else if ("Y".equals(r.get("modify_state"))) {
            out.put("status", "修改中");
        } else if ("Y".equals(r.get("effective"))) {
            // 产品变更申请单:审批通过即生效(终态,不再叫「已审核」)
            out.put("status", "已生效");
        } else if ("Y".equals(r.get("archived"))) {
            out.put("status", "已归档");
        } else if ("S".equals(r.get("erp_close_state"))) {
            // 金蝶「已关闭」= 下游全执行完系统自动关单 → 业务语义"做完了"(方案 A,2026-09-20)
            out.put("status", "已完成");
        } else if (r.get("shr") != null) {
            out.put("status", "已审核");
        } else {
            out.put("status", "草稿");
        }
        if (r != null) out.put("row", r);
        return out;
    }

    private Map<String, Object> result(String no, String status) {
        Map<String, Object> out = new HashMap<>();
        out.put("编号", no);
        out.put("单据状态", status);
        return out;
    }

    // ============ 库存口径提示(2026-11-10 用户口径「以金蝶库存数量为准」) ============
    /**
     * 会改库存、且**能**推金蝶的 6 类单据(与 {@link #listPushableErp} 白名单同源;
     * 采购订单/暂收退料单不记账,故不在此列)。
     */
    private static final Set<String> STOCK_ERP_PUSHABLE = Set.of(
            "PURCHASE_IN", "SALE_OUT", "MATERIAL_OUT", "FINISH_IN", "OTHER_IN", "OTHER_OUT");
    /** 会改库存但**推不了金蝶**的两类 ⇒ 审核后那笔库存一定会被下一轮同步抹平。 */
    private static final Set<String> STOCK_LOCAL_ONLY = Set.of("TRANSFER", "STOCKTAKE");

    /**
     * 审核 / 审批通过 的返回体,附带「库存提示」码(前端据此追加一句说明)。
     *
     * <p>为什么必须提示(用户 2026-11-10 口径「以金蝶库存数量为准」,选了严格 A 口径):库存的唯一真源是
     * 金蝶现存量(`deploy/sync-stock.mjs` 每 5 分钟覆盖 `kucun.yl`),而 MES 审核**仍会当场记账** ——
     * 那笔改动只是临时值:单据没转ERP、或转了过去但金蝶没审核,下一轮同步就把它抹平。
     * 不提示的话,业务会觉得"审核了库存就该减",然后在库存页看到数字又回去了。
     *
     * <p>码值(前端映射成多语言文案,不要在返回体里写整句中文):
     * <ul>
     *   <li>{@code 待转ERP} —— 本单需「转ERP + 金蝶审核」后才真正改变库存;</li>
     *   <li>{@code 不推送金蝶} —— 调拨/盘点没有转ERP,审核不改变库存(只留流水)。</li>
     * </ul>
     */
    private Map<String, Object> result(PanelRegistry.PanelDef def, String no, String status) {
        Map<String, Object> out = result(no, status);
        if (StockLedgerService.postsStock(def.code())) {
            out.put("库存提示", STOCK_LOCAL_ONLY.contains(def.code()) ? "不推送金蝶" : "待转ERP");
        }
        return out;
    }

    private String currentUserName() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : "system";
    }

    /** 支持「库存月结」三按钮的面板(与 PanelConfigService.MONTH_CLOSE_PANELS 同集合) */
    private static final List<String> MONTH_CLOSE_PANELS = List.of("STOCK_DETAIL");

    /**
     * 库存月结两按钮(库存明细面板)。
     *
     * <p>期间口径(用户 2026-10-15):
     * <ul>
     *   <li><b>上月月结</b> —— 期间恒为**上月**(完整月);服务端还会再校验一次,本月/历史月都不给结;</li>
     *   <li><b>取消月结</b> —— 不带参数,服务端取**最近一次已月结的期间**去取消(正常就是上月),
     *       避免按钮名里出现"上月"却点到别的期间。</li>
     * </ul>
     */
    private Map<String, Object> monthClose(PanelRegistry.PanelDef def, String mode, Map<String, Object> buttonParam) {
        if (!MONTH_CLOSE_PANELS.contains(def.code())) throw new IllegalStateException("该面板不支持库存月结");
        String user = currentUserName();
        Map<String, Object> res;
        if ("cancel".equals(mode)) {
            res = monthCloseService.cancel(null, user);          // 取消:服务端解析「最近已月结期间」
        } else {
            Object raw = buttonParam == null ? null : buttonParam.get("period");
            String period = raw == null || String.valueOf(raw).isBlank()
                    ? StockMonthCloseService.prevPeriod(java.time.LocalDate.now())
                    : StockMonthCloseService.normPeriod(String.valueOf(raw));
            res = monthCloseService.close(period, user);
        }
        Map<String, Object> out = new LinkedHashMap<>(res);
        out.put("动作", "cancel".equals(mode) ? "取消月结" : "上月月结");
        return out;
    }
}



