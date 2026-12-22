package com.yinjia.mes.controller;

import com.yinjia.mes.config.ApiLogFilter;
import com.yinjia.mes.config.DiagnosticLog;
import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.panel.PanelRuntimeService;
import com.yinjia.mes.service.ButtonService;
import com.yinjia.mes.service.DevTaskService;
import com.yinjia.mes.service.InvOptionRank;
import com.yinjia.mes.service.PanelConfigService;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.PanelRegistry;
import com.yinjia.mes.service.ReportColumnSettingsService;
import com.yinjia.mes.service.UsageLogService;
import com.yinjia.mes.service.VoucherFlowService;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.LinkedHashMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

/** 通用面板接口(对齐 light-mes:仅依赖 PanelRuntimeService 契约) */
@RestController
@RequestMapping("/api/px")
public class PxController {

    private final PanelRuntimeService service;
    private final PanelConfigService configService;
    private final ReportColumnSettingsService reportColumnSettingsService;
    private final VoucherFlowService voucherFlowService;
    private final PanelRegistry registry;
    private final UsageLogService usageLog;
    private final DevTaskService devTaskService;
    private final ButtonService buttons;
    /** 产品开发概览(项目进度 ↔ 产品信息表 关联视图,2026-10-16) */
    private final com.yinjia.mes.service.RdDevProductService rdDevProducts;
    private final PanelPermissionService perm;
    private final com.yinjia.mes.panel.PushGenerateHandler pushGenerateHandler;
    private final com.yinjia.mes.service.BatchService batchService;
    private final com.yinjia.mes.service.PuLabelService puLabel;
    /** 采购订单**报表打印记录**(2026-11-07):有金额/无金额两个报表的打印快照 + 重打/作废 */
    private final com.yinjia.mes.service.PuPrintService puPrint;
    /** 条码标签打印留痕(材料/半成品/成品条码面板,2026-10-18) */
    private final com.yinjia.mes.service.BarcodeLabelService barcodeLabel;
    /**
     * 查询服务(2026-10-25):只为「供应商会话逐单归属核对」而注入 ——
     * 单张单据详情接口(getFormDescriptor)不走列表过滤,必须调用
     * {@link com.yinjia.mes.service.QueryService#supplierMayReadDoc} 核对这张单是不是当前供应商的。
     */
    private final com.yinjia.mes.service.QueryService queryService;
    /** 研发「项目流程管控」只读取数(2026-10-20) */
    private final com.yinjia.mes.service.RdProjectFlowService rdFlow;
    /** 工单扫码领料取数(2026-10-21)已随页面下架(2026-11-18),由「扫码混料」MixScanController 接替 */
    /**
     * 统一生单对话框里"自己算行"的那个动作(2026-10-31):
     * 送料暂收单按商品档案分流({@link com.yinjia.mes.panel.QcRecvGenerateHandler}),见 generateByAction。
     */
    private final com.yinjia.mes.panel.QcRecvGenerateHandler qcRecvGenerate;
    /** 角色字段视图(2026-11-13):同一面板各角色看到不同字段,只存显隐,不碰 yj_field */
    private final com.yinjia.mes.service.PanelFieldViewService fieldView;
    /** 采购入库单「一行拆多个仓库」(2026-11-17 客户口径):只在草稿、未转ERP 时可用 */
    private final com.yinjia.mes.service.PurInSplitService purInSplit;
    /** 测试申请汇总表只读取数(2026-11-19):按申请人汇总测试申请单(内部委托 / 销售端两个页签) */
    private final com.yinjia.mes.service.TestApplySummaryService testApplySummaryService;
    /**
     * 工艺清单归档 → 基础数据清单的同步(2026-11-18):组装工艺清单→组装物料清单、
     * 烧结/X烧结工艺清单→混料物料清单。同步主体挂在归档入口(ButtonService.markArchived),
     * 这里只为**存量回填**暴露一个管理员端点(见 {@link #resyncProcBom()})。
     */
    private final com.yinjia.mes.service.ProcBomArchiveSyncService procBomSync;

    /**
     * 自制料制程记录 → 检验数据记录（自制）的出单(2026-12-04)。
     *
     * <p>为什么注入在**控制器**而不是 ButtonService:保存链路 {@code ButtonService.callButton}
     * 是 {@code @Transactional},在它内部调出单会跟着录入一起回滚、失败还会把录入搞挂;
     * 而用户口径是「生成失败不影响录入,下次保存幂等补上」⇒ 必须等事务**提交之后**再调,
     * 控制器这一层正好是提交点(见 {@link #callButton})。
     * 该类只依赖 JdbcTemplate + FormNoService,不反向依赖 ButtonService,没有循环依赖。
     */
    private final com.yinjia.mes.service.SelfmadeInspService selfmadeInsp;

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(PxController.class);

    public PxController(PanelRuntimeService service, PanelConfigService configService,
                        ReportColumnSettingsService reportColumnSettingsService,
                        VoucherFlowService voucherFlowService,
                        PanelRegistry registry, UsageLogService usageLog,
                        DevTaskService devTaskService, ButtonService buttons,
                        com.yinjia.mes.service.RdDevProductService rdDevProducts,
                        PanelPermissionService perm,
                        com.yinjia.mes.panel.PushGenerateHandler pushGenerateHandler,
                        com.yinjia.mes.service.BatchService batchService,
                        com.yinjia.mes.service.PuLabelService puLabel,
                        com.yinjia.mes.service.PuPrintService puPrint,
                        com.yinjia.mes.service.BarcodeLabelService barcodeLabel,
                        com.yinjia.mes.service.QueryService queryService,
                        com.yinjia.mes.service.RdProjectFlowService rdFlow,
                        com.yinjia.mes.panel.QcRecvGenerateHandler qcRecvGenerate,
                        com.yinjia.mes.service.PanelFieldViewService fieldView,
                        com.yinjia.mes.service.PurInSplitService purInSplit,
                        com.yinjia.mes.service.ProcBomArchiveSyncService procBomSync,
                        com.yinjia.mes.service.TestApplySummaryService testApplySummaryService,
                        com.yinjia.mes.service.SelfmadeInspService selfmadeInsp) {
        this.service = service;
        this.configService = configService;
        this.reportColumnSettingsService = reportColumnSettingsService;
        this.voucherFlowService = voucherFlowService;
        this.registry = registry;
        this.usageLog = usageLog;
        this.devTaskService = devTaskService;
        this.buttons = buttons;
        this.rdDevProducts = rdDevProducts;
        this.perm = perm;
        this.pushGenerateHandler = pushGenerateHandler;
        this.batchService = batchService;
        this.puLabel = puLabel;
        this.puPrint = puPrint;
        this.barcodeLabel = barcodeLabel;
        this.queryService = queryService;
        this.rdFlow = rdFlow;
        this.qcRecvGenerate = qcRecvGenerate;
        this.fieldView = fieldView;
        this.purInSplit = purInSplit;
        this.procBomSync = procBomSync;
        this.testApplySummaryService = testApplySummaryService;
        this.selfmadeInsp = selfmadeInsp;
    }

    // 2026-11-18:原「工单扫码领料」的四个端点(/woPick/lines|bom|scanLog|attachDoc|scanLogs)已随页面下架，
    //   取数与留痕改由「手机扫码 → 扫码混料」承担(见 MixScanController + MixScanService)。

    // ============ 条码标签打印留痕(材料 / 半成品 / 成品条码面板,2026-10-18) ============
    /**
     * 打印标签:前端本地出纸(二维码 + 卡面,内容全在列表行里),本端点只落**留痕**
     * —— 谁、什么时候、打了哪个码、哪张单据。重打会再记一行(只增不改,便于对账)。
     *
     * <p>权限:按目标面板的「打印」词(三个条码面板的权限行照库存台账复制,含 print)。
     * <p>面板白名单在 {@link com.yinjia.mes.service.BarcodeLabelService#PANELS},与迁移脚本的 yj_panel 一致。
     */
    @PostMapping("/barcode/print")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> barcodePrint(@RequestBody Map<String, Object> body) {
        String panel = body.get("panelCode") == null ? "" : String.valueOf(body.get("panelCode")).trim();
        if (!com.yinjia.mes.service.BarcodeLabelService.PANELS.contains(panel)) {
            return ApiResult.fail(400, "该面板不支持打印标签: " + panel);
        }
        perm.requireButton(panel, "打印");
        Object raw = body.getOrDefault("items", List.of());
        List<Map<String, Object>> items = raw instanceof List ? (List<Map<String, Object>>) raw : List.of();
        String user = SecurityContextHolder.getContext().getAuthentication() == null ? null
                : SecurityContextHolder.getContext().getAuthentication().getName();
        try {
            return ApiResult.ok(barcodeLabel.log(panel, items, user));
        } catch (IllegalArgumentException e) {
            return ApiResult.fail(400, e.getMessage());
        }
    }

    // ============ 采购订单材料码打印(供应商自行打码,2026-10-04) ============
    // 口径:批次号在**打印时**登记并预约该行数量;生单只消费预约,不再按公式重算。
    // 方案:docs/plans/2026-10-04-采购订单材料码批次号方案.md。**不建面板**(用户明确不要),
    // 故三个端点直接挂既有 /px 运行时,权限按「采购订单」面板的查看/修改权把关。

    /**
     * 打印弹窗取数:订单行(含可打印量)+ 预填批次号 + 本订单已有打印记录。
     *
     * <p>2026-10-29:供应商会话也要能用(用户报障「供应商登录打印材料码时,直接就显示打印成功了,
     * 没有和采购订单一样有弹窗」)。供应商没有 PU_ORDER 的面板权(它只有 SUPPLIER_PU_ORDER 的只读权),
     * 故:内部账号照旧按 PU_ORDER 的面板权把关;供应商会话改按**逐单归属**把关
     * ({@link com.yinjia.mes.service.QueryService#supplierMayReadDoc} —— 只能操作自己供应商的订单)。
     */
    @GetMapping("/puLabel/dialog")
    public ApiResult<Map<String, Object>> puLabelDialog(@RequestParam String orderNo) {
        requireMaterialLabelAccess(orderNo);
        return ApiResult.ok(puLabel.dialog(orderNo));
    }

    /**
     * 材料码打印的权限闸门(2026-10-29 抽出)。
     *
     * <p>内部账号:仍按「采购订单」面板的查看权(取数)/修改权(登记)。
     * <p>供应商账号:它只有 `SUPPLIER_PU_ORDER` 的 view/query/print,没有 PU_ORDER 的修改权,
     * 而这套「打自己的材料码」正是供应商门户的唯一作业(用户 2026-10-04 口径「供应商自己打码」),
     * 故改为**逐单核对归属**:单据必须属于登录态供应商,别人的单一律 403。
     * 写库范围由 {@code PuLabelService} 自己限定在那一张单,不会越界。
     */
    private void requireMaterialLabelAccess(String orderNo) {
        String supplierCode = queryService.sessionSupplierCode();
        if (supplierCode == null) {
            // 内部账号:保持原口径(查看 + 修改,与 saveButton 一致)
            perm.requirePanelView("PU_ORDER");
            return;
        }
        // 供应商账号:只认自己的单(停用账号 supplierCode 为 "" ⇒ 直接拒)
        if (supplierCode.isEmpty()
                || !queryService.supplierMayReadDoc(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE, orderNo)) {
            throw new org.springframework.security.access.AccessDeniedException("该采购订单不属于当前供应商:" + orderNo);
        }
    }

    /**
     * 按**打印单号**做归属核对(重打 / 作废用,2026-10-29)。
     *
     * <p>供应商弹窗的「已打印记录」表格里就有「重打」「作废」两颗按钮 —— 客户自己打的码,
     * 自然要能自己重打/作废(作废=预约量释放回余量)。但这两个接口收的是**打印单号**
     * (`bd_pu_label.单据编号`,如 MQ-2026-10-0024),不是采购订单号,故先反查它属于哪张采购订单,
     * 再走同一套闸门:
     * <ul>
     *   <li>内部账号:按 PU_ORDER 的修改权;</li>
     *   <li>供应商账号:该打印单的采购订单必须属于登录态供应商,别人的一律 403
     *       (否则供应商可以拿别人的 MQ 单号作废掉别人的量)。</li>
     * </ul>
     */
    private void requireMaterialLabelAccessByLabelDoc(String labelDocNo) {
        String no = labelDocNo == null ? "" : labelDocNo.trim();
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印单号");
        String supplierCode = queryService.sessionSupplierCode();
        if (supplierCode == null) {
            // 内部账号:保持原口径(与界面「重打/作废」一致,要修改权)
            perm.requireButton("PU_ORDER", "修改");
            return;
        }
        if (supplierCode.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用");
        }
        // 反查这张打印单对应的采购订单号,再核对归属
        String orderNo = queryService.supplierOrderOfLabelDoc(no);
        if (orderNo.isEmpty()
                || !queryService.supplierMayReadDoc(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE, orderNo)) {
            throw new org.springframework.security.access.AccessDeniedException("该打印单不属于当前供应商:" + no);
        }
    }

    /**
     * 登记打印(2026-10-04 口径:**一次可勾多行,但每行各出一张打印单**;服务端按行取号建头)。
     * 2026-10-23 增 prodDate(生产日期,可空):批次号旁边填,登记在单头、印到材料码卡面。
     */
    @PostMapping("/puLabel/print")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> puLabelPrint(@RequestBody Map<String, Object> body) {
        String orderNo = String.valueOf(body.getOrDefault("orderNo", ""));
        // 供应商会话走逐单归属核对(它没有 PU_ORDER 的修改权,见 requireMaterialLabelAccess)
        requireMaterialLabelAccess(orderNo);
        String batchNo = body.get("batchNo") == null ? "" : String.valueOf(body.get("batchNo"));
        String prodDate = body.get("prodDate") == null ? "" : String.valueOf(body.get("prodDate"));
        // 来源打印记录(2026-11-09):按某张「有金额」采购订单打印记录打码时带上,服务端据此防重复
        String sourcePrintNo = body.get("sourcePrintNo") == null ? "" : String.valueOf(body.get("sourcePrintNo"));
        List<Map<String, Object>> lines = new java.util.ArrayList<>();
        if (body.get("lines") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) lines.add(new LinkedHashMap<>((Map<String, Object>) m));
        }
        return ApiResult.ok(puLabel.print(orderNo, batchNo, prodDate, sourcePrintNo, lines, currentUser()));
    }

    /** 重打/补打:同一张打印单原样再打 copies 份(默认 1;只累加打印次数,不新增预约) */
    @PostMapping("/puLabel/reprint")
    public ApiResult<Map<String, Object>> puLabelReprint(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        // 2026-10-29:供应商弹窗里就有「重打」按钮,故与 dialog/print 同一套闸门
        // (内部按 PU_ORDER 的修改权;供应商按**打印单归属**,只能动自己订单下的打印记录)
        requireMaterialLabelAccessByLabelDoc(docNo);
        int copies = 1;
        Object raw = body.get("copies");
        if (raw != null && !String.valueOf(raw).isBlank()) {
            try {
                copies = Integer.parseInt(String.valueOf(raw).trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("补打份数格式不正确");
            }
            if (copies < 1 || copies > 50) throw new IllegalArgumentException("补打份数应在 1~50 之间");
        }
        return ApiResult.ok(puLabel.reprint(docNo, currentUser(), copies));
    }

    /**
     * 该单据的批次号是否因"来自材料码打印明细"而**不可修改**(用户口径:凡有关打印明细生成的单据
     * 都不可以改批次号)—— 前端打开单据时问一次,是则把单头「批次号」当只读渲染(草稿态也不给改)。
     */
    @GetMapping("/puLabel/batchLock")
    public ApiResult<Map<String, Object>> puLabelBatchLock(@RequestParam String panelCode, @RequestParam String docNo) {
        return ApiResult.ok(puLabel.batchLock(panelCode, docNo));
    }

    /** 作废打印记录(软删,预约量立即释放回余量) */
    @PostMapping("/puLabel/void")
    public ApiResult<Map<String, Object>> puLabelVoid(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        // 同上:供应商可作废自己打出来的码(预约量释放回余量)
        requireMaterialLabelAccessByLabelDoc(docNo);
        return ApiResult.ok(puLabel.voidDoc(docNo, currentUser()));
    }

    // ============ 采购入库单:一行明细拆成多个仓库存放(2026-11-17 客户口径) ============
    /**
     * 把**一行**采购入库明细按仓库拆成多行(每行一个仓库 + 各仓数量,合计 = 该行实收数量)。
     *
     * <p>为什么单独一个端点而不是走通用保存:拆行要**同时**做三件事(复制物理行、按占比分摊金额、
     * 把占用链 {@code form_flow_link} 一起拆),通用保存只管行本身,做不了后两件;
     * 而且必须是**一个事务**里做完 —— 半张单(行拆了、链没拆)会让「已入库量」永久对不上。
     *
     * <p>守卫(服务端):只有草稿、未转ERP 的单据可拆;仓库必须存在于 bs_wh;各仓数量合计必须等于
     * 该行实收数量。前端只负责收集分配清单,口径以这里为准。
     */
    @PostMapping("/purIn/split")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> purInSplit(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        long lineId = body.get("lineId") instanceof Number n ? n.longValue() : 0L;
        List<Map<String, Object>> allocs = new java.util.ArrayList<>();
        if (body.get("allocs") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) allocs.add(new LinkedHashMap<>((Map<String, Object>) m));
        }
        // 与「修改」同一把权限词(拆行就是改这张单的明细)
        perm.requireButton("PURCHASE_IN", "修改");
        return ApiResult.ok(purInSplit.split(docNo, lineId, allocs, currentUser()));
    }

    /**
     * 这张采购入库单每行的拆分组锚点([{id, 源行id}])。
     * 弹窗靠它把"从同一行分出来的几行"缩进到一起;源行id 是内部标记、不是面板字段,故单独给一条只读查询。
     */
    @GetMapping("/purIn/groups")
    public ApiResult<List<Map<String, Object>>> purInGroups(@RequestParam String docNo) {
        perm.requirePanelView("PURCHASE_IN");
        return ApiResult.ok(purInSplit.groups(docNo));
    }

    /**
     * 「多仓库入库」弹窗一次提交多行(2026-11-17 用户口径:工具栏一颗按钮 → 和生单一样的界面,
     * 每行可下拉展开成多个仓库子行,各子行合计不超过该行可入库数量)。
     *
     * <p>一个事务包住全部行:任一行不合法整批回滚,不会出现"前两行改了、第三行报错"的半成品。
     * 每条只带 **1 个仓库** = 合并回一行(回退);带 2 个以上 = 拆分/改分配。
     */
    @PostMapping("/purIn/multiWh")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> purInMultiWh(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        List<Map<String, Object>> lines = new java.util.ArrayList<>();
        if (body.get("lines") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) lines.add(new LinkedHashMap<>((Map<String, Object>) m));
        }
        perm.requireButton("PURCHASE_IN", "修改");
        return ApiResult.ok(purInSplit.splitMulti(docNo, lines, currentUser()));
    }

    // ============ 采购订单报表打印记录(2026-11-07) ============
    // 用户口径:有金额/无金额两个报表打印时要能勾选行/填数量,并且要像材料码那样**留下打印记录**,
    // 可重打(原样再出纸、次数+1)、可作废(只作废这张纸)。与材料码的差别只有一处:
    // 报表打印**不占用订单量**,所以作废没有预约要释放(只软删记录)。
    // **不建面板**:四个端点挂既有 /px 运行时;权限内部按 PU_ORDER、供应商按**逐单归属**。

    /** 某张采购订单的打印记录(弹窗底部「已打印记录」) */
    @GetMapping("/puPrint/records")
    public ApiResult<List<Map<String, Object>>> puPrintRecords(@RequestParam String orderNo) {
        requirePrintRecordAccess(orderNo);
        return ApiResult.ok(puPrint.records(orderNo));
    }

    /**
     * 登记一次打印(**先落库再出纸**)。
     *
     * <p>返回体就是**纸面内容**:前端拿它出纸,保证「记录 = 纸」永远同源
     * (改过数量的行小计=单价×数量,没改的沿用订单原金额,由服务端重算)。
     */
    @PostMapping("/puPrint/print")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> puPrintPrint(@RequestBody Map<String, Object> body) {
        String orderNo = String.valueOf(body.getOrDefault("orderNo", ""));
        requirePrintRecordAccess(orderNo);
        String format = body.get("format") == null ? "" : String.valueOf(body.get("format"));
        List<Map<String, Object>> lines = new java.util.ArrayList<>();
        if (body.get("lines") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) lines.add(new LinkedHashMap<>((Map<String, Object>) m));
        }
        return ApiResult.ok(puPrint.print(orderNo, format, lines, currentUser(), body));
    }

    /**
     * 合单送货单(2026-12-07 用户口径「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,
     * 也需要考虑赠品数量」):一次勾多张**同一供应商**的采购订单 → 各落一份「无金额」记录、出一张合并送货单。
     *
     * <p>body = {@code { orders: [{ orderNo, lines: [{采购订单行id, 打印数量, 赠品数量}] }] }}。
     * 权限与单张打印同源:逐单 requirePrintRecordAccess(供应商只能合自己供应商的订单)。
     */
    /**
     * 合单生单 → 送料暂收单:『选择送货单』的候选列表(2026-12-15)。
     * 默认只列**打过材料码**、且**没有生成过送料暂收单**的送货单。
     */
    @GetMapping("/puPrint/deliverySources")
    public ApiResult<Map<String, Object>> deliverySources(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String supplier,
            @RequestParam(required = false) String dateFrom,
            @RequestParam(required = false) String dateTo,
            @RequestParam(defaultValue = "true") boolean hideOrdered,
            @RequestParam(defaultValue = "true") boolean hideUnlabeled,
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "20") int pageSize) {
        // 只读取数(按钮只出现在『合单生单』弹窗里,面板权限已由入口把关)
        return ApiResult.ok(puPrint.deliverySources(keyword, supplier, dateFrom, dateTo,
                hideOrdered, hideUnlabeled, pageNo, pageSize));
    }

    @PostMapping("/puPrint/merge")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> puPrintMerge(@RequestBody Map<String, Object> body) {
        List<Map<String, Object>> orders = new java.util.ArrayList<>();
        if (body != null && body.get("orders") instanceof List<?> l) {
            for (Object o : l) {
                if (o instanceof Map<?, ?> m) orders.add(new LinkedHashMap<>((Map<String, Object>) m));
            }
        }
        if (orders.isEmpty()) throw new IllegalArgumentException("请至少选择一张采购订单");
        for (String no : puPrint.orderNosOf(orders)) requirePrintRecordAccess(no);
        return ApiResult.ok(puPrint.printMerged(orders, currentUser(), body));
    }

    /**
     * 对着另一版式打印(2026-11-09 用户口径「可以相互对着打印」):
     * 按这张现有记录的行/数量,用**另一个打印版式**再出一张(有金额 ↔ 无金额),两张纸互写 对应单号。
     */
    @PostMapping("/puPrint/twin")
    public ApiResult<Map<String, Object>> puPrintTwin(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        requirePrintRecordAccessByPrintDoc(docNo);
        return ApiResult.ok(puPrint.twinPrint(docNo, currentUser(), body));
    }

    /** 重打/补打:同一张打印记录原样再打 copies 份(默认 1;只累加打印次数,不新增记录) */
    @PostMapping("/puPrint/reprint")
    public ApiResult<Map<String, Object>> puPrintReprint(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        requirePrintRecordAccessByPrintDoc(docNo);
        int copies = 1;
        Object raw = body.get("copies");
        if (raw != null && !String.valueOf(raw).isBlank()) {
            try {
                copies = Integer.parseInt(String.valueOf(raw).trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("补打份数格式不正确");
            }
            if (copies < 1 || copies > 50) throw new IllegalArgumentException("补打份数应在 1~50 之间");
        }
        return ApiResult.ok(puPrint.reprint(docNo, currentUser(), copies));
    }

    /** 作废打印记录(软删;报表打印不占用订单量,没有预约要释放) */
    @PostMapping("/puPrint/void")
    public ApiResult<Map<String, Object>> puPrintVoid(@RequestBody Map<String, Object> body) {
        String docNo = String.valueOf(body.getOrDefault("docNo", ""));
        requirePrintRecordAccessByPrintDoc(docNo);
        return ApiResult.ok(puPrint.voidPrint(docNo, currentUser()));
    }

    /**
     * 打印记录明细(2026-11-09 用户口径「这一行我想要点击可以看到明细」):
     * 弹窗里点「已打印记录」任一行 → 看这次打印具体打了哪几行、每行多少。**只读**。
     */
    @GetMapping("/puPrint/lines")
    public ApiResult<Map<String, Object>> puPrintLines(@RequestParam String docNo) {
        requirePrintRecordRead(docNo);
        return ApiResult.ok(puPrint.detail(docNo));
    }

    // ---- 需方联系人候选(2026-11-11 用户口径「需方的联系人和联系方式改为打印前先弹窗。
    //      下拉选择名字和联系方式。可以新增」):存在 yj_app_setting,不建表/不建面板,内部账号按采购订单的查看权 ----

    /** 需方联系人候选名单(打印弹窗里的下拉选项) */
    @GetMapping("/puPrint/buyerContacts")
    public ApiResult<List<Map<String, Object>>> puPrintBuyerContacts() {
        perm.requirePanelView("PU_ORDER");
        return ApiResult.ok(puPrint.buyerContacts());
    }

    /** 新增一条需方联系人候选(姓名 + 联系方式;同一条重复提交不重复存) */
    @PostMapping("/puPrint/buyerContacts")
    public ApiResult<List<Map<String, Object>>> puPrintBuyerContactAdd(@RequestBody Map<String, Object> body) {
        // 往公司级的候选名单里写东西 —— 要「修改」权,不能靠"能看订单"就改
        perm.requireButton("PU_ORDER", "修改");
        String name = body.get("姓名") == null ? "" : String.valueOf(body.get("姓名"));
        String phone = body.get("联系方式") == null ? "" : String.valueOf(body.get("联系方式"));
        return ApiResult.ok(puPrint.addBuyerContact(name, phone, currentUser()));
    }

    /**
     * 整份保存需方联系人候选(2026-11-11 用户口径「没有删除按钮吗,输错了怎么办」):
     * 管理弹窗里改名/删掉/新增后一次提交,服务端清洗(去空/去重/上限)后覆盖参数。
     */
    @PutMapping("/puPrint/buyerContacts")
    @SuppressWarnings("unchecked")
    public ApiResult<List<Map<String, Object>>> puPrintBuyerContactSave(@RequestBody Map<String, Object> body) {
        // 与新增同一权限口径:改的是公司级名单,要「修改」权
        perm.requireButton("PU_ORDER", "修改");
        Object raw = body == null ? null : body.get("contacts");
        List<Map<String, Object>> items = new java.util.ArrayList<>();
        if (raw instanceof List<?> l) {
            for (Object o : l) {
                if (!(o instanceof Map<?, ?> m)) continue;
                Map<String, Object> mm = new LinkedHashMap<>();
                mm.put("姓名", m.get("姓名"));
                mm.put("联系方式", m.get("联系方式"));
                items.add(mm);
            }
        }
        return ApiResult.ok(puPrint.saveBuyerContacts(items, currentUser()));
    }

    /**
     * 打印额度(2026-11-09 用户口径「打印的时候没有和材料码一样考虑到超送问题」):
     * 每行「剩余可打」= 订单数量 ×(1 + 超送比例) − 已送 + 已退回 − 已打印,
     * 并且**按打印版式隔离**(有金额/无金额各打各的额度,互不吃对方的已打印)。
     *
     * @param format 有金额 / 无金额;不传 = 不按版式隔离(汇总)
     */
    @GetMapping("/puPrint/quotas")
    public ApiResult<Map<String, Object>> puPrintQuotas(@RequestParam String orderNo,
                                                        @RequestParam(required = false) String format) {
        requirePrintRecordAccess(orderNo);
        return ApiResult.ok(puPrint.quotas(orderNo, format));
    }

    /**
     * 打印记录的取数/登记权限(与材料码弹窗同一口径):
     * 内部账号按「采购订单」的查看权;供应商账号按**逐单归属**(只能动自己供应商的订单)。
     */
    private void requirePrintRecordAccess(String orderNo) {
        String supplierCode = queryService.sessionSupplierCode();
        if (supplierCode == null) {
            perm.requirePanelView("PU_ORDER");
            return;
        }
        if (supplierCode.isEmpty()
                || !queryService.supplierMayReadDoc(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE, orderNo)) {
            throw new org.springframework.security.access.AccessDeniedException("该采购订单不属于当前供应商:" + orderNo);
        }
    }

    /**
     * 重打/作废的权限:收到的是**打印记录单号**(MP-…),先反查它属于哪张采购订单,再核对归属。
     * 内部账号按 PU_ORDER 的修改权(作废是破坏性动作);供应商只能动自己订单下的记录。
     */
    private void requirePrintRecordAccessByPrintDoc(String printDocNo) {
        String no = printDocNo == null ? "" : printDocNo.trim();
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        String supplierCode = queryService.sessionSupplierCode();
        if (supplierCode == null) {
            perm.requireButton("PU_ORDER", "修改");
            return;
        }
        if (supplierCode.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用");
        }
        String orderNo = puPrint.orderNoOf(no);
        if (orderNo.isEmpty()
                || !queryService.supplierMayReadDoc(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE, orderNo)) {
            throw new org.springframework.security.access.AccessDeniedException("该打印记录不属于当前供应商:" + no);
        }
    }

    /**
     * 记录明细(只读)的权限:内部账号按 PU_ORDER 的**查看权**(不是修改权 —— 看明细不改任何东西),
     * 供应商账号仍按逐单归属(只能看自己订单下的打印记录)。
     */
    private void requirePrintRecordRead(String printDocNo) {
        String no = printDocNo == null ? "" : printDocNo.trim();
        if (no.isEmpty()) throw new IllegalArgumentException("缺少打印记录单号");
        String supplierCode = queryService.sessionSupplierCode();
        if (supplierCode == null) {
            perm.requirePanelView("PU_ORDER");
            return;
        }
        if (supplierCode.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用");
        }
        String orderNo = puPrint.orderNoOf(no);
        if (orderNo.isEmpty()
                || !queryService.supplierMayReadDoc(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE, orderNo)) {
            throw new org.springframework.security.access.AccessDeniedException("该打印记录不属于当前供应商:" + no);
        }
    }

    /** 当前操作人(与 batchFlow 各端点同口径:无认证上下文时记 system) */
    private static String currentUser() {
        return SecurityContextHolder.getContext().getAuthentication() == null ? "system"
                : SecurityContextHolder.getContext().getAuthentication().getName();
    }

    /** 产品开发:下游面板元数据(矩阵列头) */
    @GetMapping("/rdDev/meta")
    public ApiResult<List<Map<String, String>>> rdDevMeta() {
        perm.requirePanelView("RD_PROD_INFO");
        return ApiResult.ok(DevTaskService.devPanelMeta());
    }

    /** 产品开发:产品信息表侧边栏按钮状态(是否已下发 / 能否分发责任人 / 二级审核人) */
    @GetMapping("/rdDev/buttonState")
    public ApiResult<Map<String, Object>> rdDevButtonState(@RequestParam String docNo) {
        perm.requirePanelView("RD_PROD_INFO");
        String productCode = productCodeOf(docNo);
        Map<String, Object> out = new LinkedHashMap<>(devTaskService.buttonState(productCode));
        // 2026-09-20 两级审批:分发责任人是**二级审核人的动作**,前端据此置灰/显示
        out.put("canAssign", buttons.canAssignDev(docNo));
        out.put("l2Approver", buttons.l2ApproverName(docNo));
        out.put("isL2Approver", buttons.isL2Approver(docNo));
        out.put("assigns", devTaskService.assignsOf(productCode));
        return ApiResult.ok(out);
    }

    /** 产品开发:四文件分工状态(分发责任人弹窗回显) */
    @GetMapping("/rdDev/assignState")
    public ApiResult<Map<String, Object>> rdDevAssignState(@RequestParam String docNo) {
        perm.requirePanelView("RD_PROD_INFO");
        Map<String, Object> out = new LinkedHashMap<>(devTaskService.assignState(productCodeOf(docNo)));
        out.put("docNo", docNo);
        out.put("canAssign", buttons.canAssignDev(docNo));
        out.put("l2Approver", buttons.l2ApproverName(docNo));
        return ApiResult.ok(out);
    }

    /** 产品开发:启用账号清单(一级通过选二级审核人 / 分发责任人选人;非管理员也可读 ⇒ 不能复用管理端接口) */
    @GetMapping("/rdDev/users")
    public ApiResult<List<Map<String, Object>>> rdDevUsers() {
        perm.requirePanelView("RD_PROD_INFO");
        return ApiResult.ok(devTaskService.enabledUsers());
    }

    /**
     * 立项申请:流程状态(2026-10-08 研发流程图③④)——前端侧栏「分发对接人 / 确认责任人」两按钮
     * 的显隐与置灰**唯一真源**(口径在 ButtonService.rdApprovalFlowState,与按钮的服务端门禁逐条对齐)。
     */
    @GetMapping("/rdFlow/state")
    public ApiResult<Map<String, Object>> rdFlowState(@RequestParam String docNo) {
        perm.requirePanelView("RD_APPROVAL");
        return ApiResult.ok(buttons.rdApprovalFlowState(docNo));
    }

    /**
     * 立项申请:启用账号清单(分发对接人 / 确认责任人两个弹窗的选人下拉)。
     * ⚠ **不复用 `/rdDev/users`** —— 那个端点挂 `requirePanelView("RD_PROD_INFO")`,
     *   立项线的销售/对接人没有产品信息表的查看权,会被 403 挡掉(与 DevTaskService 注释同款理由)。
     */
    @GetMapping("/rdFlow/users")
    public ApiResult<List<Map<String, Object>>> rdFlowUsers() {
        perm.requirePanelView("RD_APPROVAL");
        return ApiResult.ok(devTaskService.enabledUsers());
    }

    /**
     * 产品变更申请单:启用账号清单(会签人选人下拉,2026-11-11 用户口径
     * 「会签人字段改为下拉勾选对应的账号，就是人员姓名」)。
     *
     * <p>⚠ **不复用 `/rdDev/users` 或 `/rdFlow/users`** —— 那两个分别挂 RD_PROD_INFO / RD_APPROVAL
     * 的查看权;填变更单的人不必有产品信息表或立项申请的权限,复用会 403(同 DevTaskService 注释口径)。</p>
     *
     * <p>返回 {username, realName}:前端 label 用 realName(人员姓名)、value 用 username(账号)——
     * 落库仍是账号,`ButtonService.signersOf` 按账号校验启用状态、发通知、写 yj_form_approval.operator。</p>
     */
    @GetMapping("/rdChange/users")
    public ApiResult<List<Map<String, Object>>> rdChangeUsers() {
        perm.requirePanelView("RD_CHANGE");
        return ApiResult.ok(devTaskService.enabledUsers());
    }

    /**
     * 产品变更申请单:启用账号 → 各自所属的**纸面部门行**(2026-12-02 用户口径第 5 条
     * 「根据会签人带入各个部门行」)。
     *
     * <p>前端在「会签人」多选变化时调用,按所选账号的 {@code depts} 重建「三、部门评审意见」的行:
     * 保留已填内容、补缺、移除不再属于所选会签人的部门行。只读,不写库。</p>
     *
     * <p>返回 {@code { depts:[…], users:[{username, realName, depts:[…]}] }} ——
     * {@code depts} 是纸面部门行全量(按 sort),多账号合并时用它定序。</p>
     *
     * <p>映射口径与保存侧 {@code ButtonService.changeDeptsOf} 同源
     * （{@code yj_user.dept_id → yj_change_dept}）;权限同 {@code /rdChange/users}。</p>
     */
    @GetMapping("/rdChange/userDepts")
    public ApiResult<Map<String, Object>> rdChangeUserDepts() {
        perm.requirePanelView("RD_CHANGE");
        return ApiResult.ok(devTaskService.changeUserDepts());
    }

    /**
     * 四个受控文件「我能不能编这张单」(2026-09-21):前端据此把非责任人的纸张置灰 + 提示责任人是谁。
     * 口径与保存门禁**同一真源**(ButtonService.devFileEditState → devFileEditVerdict),
     * 免得再出现"界面让改、保存被拒"。
     */
    @GetMapping("/rdDev/fileEdit")
    public ApiResult<Map<String, Object>> rdDevFileEdit(@RequestParam String panelCode, @RequestParam String docNo) {
        perm.requirePanelView(panelCode);
        return ApiResult.ok(buttons.devFileEditState(panelCode, docNo));
    }

    /**
     * 引用单据上的「本单引用的规格书变了」提示(2026-10-16 用户口径)。
     *
     * <p>用户原话:「有一些单据是引用的规格书的数据,要是规格书申请修改数据了,但是其他的引用数据的
     * 单据是归档状态……应该有一个提示,提示说单据对应的规格书申请修改了数据,请及时核对,这些单据
     * 也可以对应的反审核然后重新引用数据」。只对引用方(成型工艺清单/组装工艺清单/出货检验计划表)适用;
     * 判定与取数全在 {@link com.yinjia.mes.service.ButtonService#specDriftState}(纯只读,无写副作用)。
     */
    @GetMapping("/rdDev/specDrift")
    public ApiResult<Map<String, Object>> rdDevSpecDrift(@RequestParam String panelCode, @RequestParam String docNo) {
        perm.requirePanelView(panelCode);
        return ApiResult.ok(buttons.specDriftState(panelCode, docNo));
    }

    /** 单据编号 → 产品编号(产品信息表侧边栏用;查不到返回空串) —— 数据在 DevTaskService */
    private String productCodeOf(String docNo) {
        return devTaskService.productCodeOfDocNo(docNo);
    }

    /**
     * 引用单据上的「本单引用的产品信息表变了」提示(2026-10-16 用户口径)。
     *
     * <p>用户原话:「产品信息表要是申请修改怎么办,那些引用产品信息表的怎么办?应该也做一个提示通知」。
     * 只对四个引用方(规格书/成型工艺清单/组装工艺清单/出货检验计划表)适用,按 [产品编号] 关联;
     * 判定与取数全在 {@link com.yinjia.mes.service.ButtonService#prodInfoDriftState}(纯只读,无写副作用)。
     */
    @GetMapping("/rdDev/prodInfoDrift")
    public ApiResult<Map<String, Object>> rdDevProdInfoDrift(@RequestParam String panelCode, @RequestParam String docNo) {
        perm.requirePanelView(panelCode);
        return ApiResult.ok(buttons.prodInfoDriftState(panelCode, docNo));
    }

    /** 产品开发:已下发产品的开发矩阵 */
    @GetMapping("/rdDev/board")
    public ApiResult<List<Map<String, Object>>> rdDevBoard() {
        perm.requirePanelView("RD_PROD_INFO");
        return ApiResult.ok(devTaskService.board());
    }

    /**
     * 某人在某文件面板下的「待开发单据」清单(2026-10-13 用户需求)。
     *
     * <p>用户要的交互:4 类下游面板(规格书 / 成型工艺清单 / 组装工艺清单 / 出货检验计划表)
     * 的侧边有一个「待开发单据」入口 —— **只有被分发给该文件的人**看得到;点开弹出对应的
     * 产品信息表编号,逐条标 未开发 / 已开发;按钮右上角红点数字 = 未开发张数(0 则不显示)。
     *
     * <p>判定口径由用户拍板:**审批通过(已审核/已归档)才算「已开发」**。
     * 取数与判定全在 {@link com.yinjia.mes.service.DevTaskService#pendingDocsFor};本端点只
     * 收参 → 校验面板可见 → 组响应(分层规矩:Controller 不直写 jdbc)。
     */
    @GetMapping("/rdDev/pendingDocs")
    public ApiResult<Map<String, Object>> rdDevPendingDocs(@RequestParam String panelCode) {
        perm.requirePanelView(panelCode);
        List<Map<String, Object>> rows = devTaskService.pendingDocsFor(panelCode, currentUser());
        long pending = rows.stream().filter((r) -> "未开发".equals(String.valueOf(r.get("状态")))).count();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("panelCode", panelCode);
        out.put("pendingCount", pending);
        out.put("rows", rows);
        return ApiResult.ok(out);
    }

    /**
     * 产品文件列表(RD_PROD_DOCLIST)—— 设计《产品开发系统需求汇总》sheet「文件汇总表」那张表。
     *
     * 【不新建业务逻辑】列头与状态推导**直接复用** DevTaskService:
     *   · 4 个文件列 = DEV_PANELS 的 4 个下游面板(成型工艺清单/组装工艺清单/规格书/出货检验计划表)
     *   · 每格状态 = statusOf(产品编号, 面板) ⇒ 未开发/开发中/开发审核中/开发完毕
     * 本端点只做**只读拼装**:为每行补上「是否受控 / 受控日期」
     *   —— 设计流程图 5.1/5.2/5.3/5.4 尾部都是「保存/提交 → 提交后审批 → **审批后自动受控**」,
     *      故受控是**派生值**:该产品的 4 张文件**全部已归档**即为受控,受控日期取最后一份的归档时点。
     *
     * 状态存储查询:4 个面板的产品键字段不同(规格书是「编号」,其余是「产品编号」),
     * 用 DevTaskService.productKeyOf(panel) 取,避免写死。
     */
    @GetMapping("/prodDocList")
    public ApiResult<Map<String, Object>> prodDocList() {
        perm.requirePanelView("RD_PROD_DOCLIST");

        // 列头(顺序即矩阵列顺序):面板编码 + 显示名
        List<Map<String, String>> columns = DevTaskService.devPanelMeta();

        List<Map<String, Object>> rows = devTaskService.board();

        // 线上的受控推导(含 2026-09-30 口径与缺失降级)已随 SQL 一起下沉到 DevTaskService.controlledAt()
        Map<String, Map<String, String>> controlledAt = devTaskService.controlledAt();

        for (Map<String, Object> row : rows) {
            String productCode = String.valueOf(row.get("产品编号"));
            @SuppressWarnings("unchecked")
            Map<String, String> cells = (Map<String, String>) row.get("cells");
            // 四个文件**各自**受控(见上面口径);整产品"是否受控"仍按"四份都开发完毕"判定,
            // 受控日期取四者中最后一个受控时点 —— 列表只有一组受控列,逐文件的受控值在各文件面板自身。
            boolean allDone = cells != null && !cells.isEmpty()
                    && cells.values().stream().allMatch(DevTaskService.STATUS_DONE::equals);
            String lastAt = "";
            for (String panel : DevTaskService.devPanelCodes()) {
                String at = controlledAt.getOrDefault(panel, Map.of()).get(productCode);
                if (at != null && at.compareTo(lastAt) > 0) lastAt = at;
            }
            row.put("是否受控", allDone ? "是" : "否");
            row.put("受控日期", allDone ? lastAt : "");
            row.put("产品负责人", row.get("产品负责人") == null ? "" : row.get("产品负责人"));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columns", columns);
        out.put("rows", rows);
        return ApiResult.ok(out);
    }

    /**
     * 产品文件列表 · 规格书「批准」（2026-11-06 用户口径）：
     *   「在产品文件列表里面的规格书的状态的已开发的右边加上一个批准按钮，谁点击了批准按钮
     *     （给这个面板加上一个批准的单独权限，可以在组织架构里面的角色权限找到并进行配置，
     *      管理员默认拥有）就回填进批准这一栏，也是账号名加日期」。
     *
     * 真闸门 = PanelPermissionService 的 specapprove 词（requireAnyPerm 内含管理员恒放行）。
     * 落款写 rd_spec_doc_head.批准日期（单列合写「姓名/yyyy.M.d」，与制订/审核同格式）。
     * 幂等：已批准的再点只刷新落款人，不报错（用户可能只是看错点第二次）。
     */
    @PostMapping("/specApprove")
    public ApiResult<Map<String, Object>> specApprove(@RequestBody Map<String, Object> body) {
        // 2026-12-01 用户报障：「批准功能只有管理员能看到，组织架构权限里找不到配置项」。
        // 实测：矩阵里「规格书批准」列挂在**规格书**(RD_SPEC_DOC)行，但用户在**产品文件列表**
        // (RD_PROD_DOCLIST)行找并勾选 ⇒ 只认 RD_SPEC_DOC 时勾了也不生效。
        // 现两个面板认同一词：任一行勾上 specapprove 即可（前端 ProdDocListSheet.canApprove 同步）。
        if (!perm.hasAnyPerm("RD_SPEC_DOC", "specapprove") && !perm.hasAnyPerm("RD_PROD_DOCLIST", "specapprove")) {
            throw new org.springframework.security.access.AccessDeniedException("仅该面板「规格书批准」权限的指定人员可操作");
        }
        String no = body.get("docNo") == null ? "" : String.valueOf(body.get("docNo")).trim();
        if (no.isEmpty()) throw new IllegalArgumentException("缺少单据编号");
        return ApiResult.ok(devTaskService.specApprove(no));
    }

    /** 产品开发:参照标注(某面板下,这批产品是 未开发 / 已开发) */
    @PostMapping("/rdDev/annotate")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, String>> rdDevAnnotate(@RequestBody Map<String, Object> body) {
        perm.requirePanelView("RD_PROD_INFO");
        String panelCode = body.get("panelCode") == null ? "" : String.valueOf(body.get("panelCode"));
        Object codes = body.get("productCodes");
        List<String> list = codes instanceof List<?> l
                ? l.stream().map(v -> v == null ? "" : String.valueOf(v)).toList()
                : List.of();
        return ApiResult.ok(devTaskService.annotateBatch(panelCode, list));
    }

    /** 规格书两级分发:某产品的分配总览(总负责人弹窗用;docs=可分配候选单,2026-09-12 改为绑定已有单据) */
    @GetMapping("/specAssign")
    public ApiResult<Map<String, Object>> specAssignState(@RequestParam String code) {
        perm.requirePanelView("RD_PROD_INFO");
        return ApiResult.ok(devTaskService.specAssignState(code));
    }

    /** 规格书两级分发:单张规格书单的分配(编辑闸门/侧栏展示用;hasAssign=false 不受封锁约束) */
    @GetMapping("/specAssign/doc")
    public ApiResult<Map<String, Object>> specAssignDoc(@RequestParam String no) {
        perm.requirePanelView("RD_SPEC_DOC");
        return ApiResult.ok(devTaskService.specAssignOfDoc(no));
    }

    /**
     * 「自动填充规格书」数据源:按产品编号取对应规格书的表头 + 检验要求明细行。
     *
     * <p>【为什么要专门开一个端点】规格书的产品键在通用查询链路里**看不见**——
     * QueryService.loadDocs 对每个 doc 面板都会执行 doc.put("编号", 单据编号)。该字段原先就叫
     * 「编号」,于是真值被覆盖成单据号(2026-09-30 用户报障「封面右上角显示的不是产品编号」);
     * 现在字段已改名「产品编号」(migrate-rd-specdoc-prodno-2026-09-30.sql),与单据标识键分家,
     * 但通用链路是**按面板动态出列**的、且列里没有「产品编号」的兜底,故本端点仍直接读 head 表。
     *
     * <p>【产品编号 → 规格书单 的解析顺序】
     * <ol>
     *   <li>rd_spec_assign(产品编号=?)—— 分发写下的正式映射,带 责任人/负责人,是权威源;</li>
     *   <li>rd_spec_doc_head.产品编号 = ? —— 分发时盖在产品键列上的章(ButtonService 分发路径写)。</li>
     * </ol>
     * 两条都按 id 倒序取最新。同一产品可能分发了多张规格书(不同规格书种类),
     * 故用 matched 回报命中数,前端提示「按哪一张填的」,不让用户猜。
     *
     * 取数整体在 DevTaskService.specByProduct(code)(含 ProductCode→单号解析与审批门禁),
     * 这里只保留端点契约:校验 RD_INSP_PLAN 查看权 + 原样返回。
     *
     * <p>{@code sheetArea} 是**可选**的新参数(2026-10-13):不传 = 出货检验计划表原口径
     * (规格书「检验要求」表区),传了才换表区。本端点的权限、返回结构、缺省取数均不变。
     */
    @GetMapping("/specByProduct")
    public ApiResult<Map<String, Object>> specByProduct(@RequestParam String code,
                                                       @RequestParam(required = false) String sheetArea) {
        perm.requirePanelView("RD_INSP_PLAN");
        return ApiResult.ok(devTaskService.specByProduct(code, sheetArea));
    }

    /**
     * 「自动填充规格书」数据源 · 组装工艺清单版:按产品编号取规格书「1.关键物料列表」的物料行。
     *
     * <p>【为什么另开一个端点而不是复用上面那个】取数逻辑**完全共用**(同一个
     * DevTaskService.specByProduct(code, sheetArea)),差别只在**权限**:这张表长在组装工艺清单
     * (RD_ASM_PROC)的「组装BOM表」页上,能看这张表的人未必有出货检验计划表(RD_INSP_PLAN)的查看权;
     * 复用就得以别人的面板权限放行,反之也会把 RD_ASM_PROC 的查看者挡在门外。
     * 审批门禁在服务层(未审批 ⇒ reason=not_approved,一个格都不带回)。
     *
     * <p>{@code sheetArea} 缺省 = '物料清单'(本端点的语义就是取关键物料列表);
     * 显式传别的表区也允许,便于以后再加别的落点。
     */
    @GetMapping("/specByProductForAsm")
    public ApiResult<Map<String, Object>> specByProductForAsm(@RequestParam String code,
                                                             @RequestParam(required = false) String sheetArea) {
        perm.requirePanelView("RD_ASM_PROC");
        String area = sheetArea == null || sheetArea.isBlank()
                ? DevTaskService.SPEC_SHEET_AREA_MATERIAL : sheetArea;
        return ApiResult.ok(devTaskService.specByProduct(code, area));
    }

    /**
     * 「自动填充规格书」数据源 · 成型工艺清单版:按产品编号取规格书「检验要求」明细行
     * (表头那几格:跌落要求/强度要求kgf/压降标准kpa + 尺寸四格)。
     *
     * <p>【为什么要这个端点】与上面那个同款理由:权限按**承载面板**校验 —— 这张表长在成型工艺
     * 清单(RD_MOLD_PROC)的「检验要求」区上,复用 RD_INSP_PLAN / RD_ASM_PROC 的端点会以别人的
     * 面板权限放行,反之也会把本面板的查看者挡在 403 外。
     *
     * <p>【2026-10-15 口径变更,端点瘦身】原服务方法 {@code DevTaskService.specByProductForMold}
     * 是"一个端点回两个表区":检验要求 + 物料清单(页 2 配方表 ← 规格书物料行,后端按 bs_inv
     * 补派生列 所属类别)。用户改口:「这个需要改一下成型工艺清单的配方表的数据是在配方计算器里面
     * 填写数据然后填入单据的,**而不是带入的规格书的**」⇒ 配方表那条链连同该服务方法与派生列一并
     * **撤掉**,本端点只按本面板权限取「检验要求」表区(取数与门禁仍走同一套
     * {@link DevTaskService#specByProduct(String, String)},未审批 ⇒ reason=not_approved)。
     */
    @GetMapping("/specByProductForMold")
    public ApiResult<Map<String, Object>> specByProductForMold(@RequestParam String code) {
        perm.requirePanelView("RD_MOLD_PROC");
        return ApiResult.ok(devTaskService.specByProduct(code, DevTaskService.SPEC_SHEET_AREA_INSPECT));
    }

    /**
     * X烧结工艺清单（RD_X_SINTER）的规格书取数 —— 与上面那条**同一套服务、同一个表区**，
     * 只是权限按本面板校验。
     *
     * <p>用户口径（2026-10-30）：「这个新增的面板和之前的成型面板一样是可以关联规格书的数据的，
     * 就是通过产品编号进行关联，带入规格书的对应数据」。
     *
     * <p>为什么要单开一条而不复用上面那条：{@code requirePanelView} 是**按面板**校验的，
     * 两张面板的角色授权各自独立（yj_role_panel 里 RD_X_SINTER 与 RD_MOLD_PROC 是两组行），
     * 借别人的端点会出现「有 X烧结权限、没成型工艺清单权限 ⇒ 一带规格书就 403」。
     */
    @GetMapping("/specByProductForXSinter")
    public ApiResult<Map<String, Object>> specByProductForXSinter(@RequestParam String code) {
        perm.requirePanelView("RD_X_SINTER");
        return ApiResult.ok(devTaskService.specByProduct(code, DevTaskService.SPEC_SHEET_AREA_INSPECT));
    }

    /**
     * **存量回填**:把当前**已归档**的工艺清单各同步一次到基础数据清单(2026-11-18)。
     *
     * <p>用户口径(2026-11-18):「只要已归档状态的内容即可。参照产品信息表和物料清单的实现模式。」
     * 同步主体挂在唯一归档入口({@code ButtonService.markArchived} → {@link
     * com.yinjia.mes.service.ProcBomArchiveSyncService}):
     * <pre>
     *   组装工艺清单 RD_ASM_PROC 归档 → 组装物料清单 ASM_BOM(bs_asm_bom)
     *   烧结工艺清单 RD_MOLD_PROC / X烧结工艺清单 RD_X_SINTER 归档 → 混料物料清单 MIX_BOM(bs_mix_bom)
     * </pre>
     * 但**功能上线前已经归档**的单据不会自动补 —— 那些单的归档发生在代码上线之前,归档入口没跑过
     * 新逻辑。本端点就是给它们补一次;也可在怀疑数据不一致时重跑。
     *
     * <p>幂等:组装按 产品编号、混料按 产品编号 覆盖同一张清单(一个产品只有一张,2026-12-04 口径),
     * 重复调用不会增生单据。混料侧**每产品只回填最新那张已归档配方**
     * (按 {@code yj_doc_status.update_at} 倒序取),见 {@code ProcBomArchiveSyncService#backfillArchived}。
     * 权限 = 管理员(写的是**基础数据**,不是调用者自己的单据;普通用户重放会改别人的取料口径)。
     */
    @PostMapping("/procBom/resync")
    public ApiResult<Map<String, Object>> resyncProcBom() {
        perm.requireAdmin();
        String user = SecurityContextHolder.getContext().getAuthentication() == null ? null
                : SecurityContextHolder.getContext().getAuthentication().getName();
        return ApiResult.ok(procBomSync.backfillArchived(user));
    }

    /**
     * **配方计算器的物料候选**（2026-10-30）。
     *
     * <p>用户报障：「服务器上使用刘磊这个账号，在烧结面板的两个配方计算器，都不能引用物料，
     * 但是管理员可以」。根因不是前端：候选走的是 {@code /px/queryFormDataList(panelCode=INV)}，
     * 那个端点按 **INV（商品档案）面板自己的权限**校验，而「文件负责人」「研发审核」这类研发角色
     * 对 INV 一行授权都没有（实测 yj_role_panel 里为空）⇒ 403 ⇒ 下拉全空；管理员有 view/query ⇒ 正常。
     *
     * <p>为什么不直接把 INV 的 view 授给研发角色：那会让「商品」出现在工艺员的菜单里 ——
     * 他们需要的只是"录配方时从物料档案里选一条"，不是浏览商品档案。
     *
     * <p>⇒ 本端点按**调用方自己的面板**校验权限（能看 RD_MOLD_PROC / RD_X_SINTER 就能查物料候选），
     * 语义上与 {@code /specByProductForMold} 同一处理（按使用方面板而非数据源面板授权）。
     *
     * @param panelCode 调用方面板码（RD_MOLD_PROC / RD_X_SINTER …），需有查看权
     * @param kind      商品档案「所属类别」收窄（炭粉 / 胶粉 / 功能料-粉末 / 功能料-颗粒）；空 = 不收窄
     * @param keyword   编码/名称模糊；空 = 该类别全部
     */
    @GetMapping("/invOptions")
    public ApiResult<Map<String, Object>> invOptions(@RequestParam String panelCode,
                                                     @RequestParam(required = false) String kind,
                                                     @RequestParam(required = false) String keyword) {
        perm.requirePanelView(panelCode);
        Map<String, Object> cond = new LinkedHashMap<>();
        if (kind != null && !kind.isBlank()) cond.put("所属类别", kind.trim());
        // 档案模式(INV 是档案面板)会忽略 pageSize 全量返回 ⇒ 靠 condition 收窄到一个类别,
        // 与前端原调用(queryFormDataList + condition{所属类别})行为完全一致。
        Map<String, Object> raw = queryService.queryFormDataList("INV", keyword, cond, 1, 5000);
        // 范围筛选 + 命中优先级排序(2026-11-13 用户口径「模糊搜索要做一个范围筛选,符合输入的数字的在前面」):
        // 上面那条查询对 INV 的**全部 75 列**做 %kw% OR、排序只有 t.id DESC ⇒ 规格型号含 123 的
        // Y-S-T(硫酸氧钛 123334-00-9)会排到编码/名称含 123 的 SP00013 前面(用户截图)。
        // 规则在 service(见 {@link InvOptionRank}),这里只转发;响应形状原样保留({totalSize, list[…]})。
        // keyword 为空 ⇒ 不筛不排不截断(配方计算器「该类别全部物料」的既有行为不变)。
        return ApiResult.ok(InvOptionRank.rankResult(raw, keyword));
    }

    /** 选单来源查询(已审核 + 占用过滤,对齐 T+ SelectVoucher)。
     *  权限按目标面板校验(选单是为了在目标面板生单,来源数据是选单必需的参照)。
     *  body.keyword(可选):关键字模糊搜索,直通 queryFormDataList 的 broad-OR —— 单号/供应商/物料名都能搜。 */
    @PostMapping("/voucherFlow/sources")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> voucherFlowSources(@RequestBody Map<String, Object> body) {
        String sourcePanel = String.valueOf(body.getOrDefault("sourcePanel", ""));
        String targetPanel = String.valueOf(body.getOrDefault("targetPanel", ""));
        if (!targetPanel.isBlank()) perm.requirePanelView(targetPanel);
        Map<String, Object> condition = (Map<String, Object>) body.getOrDefault("condition", Map.of());
        int pageNo = body.get("pageNo") == null ? 1 : Integer.parseInt(String.valueOf(body.get("pageNo")));
        int pageSize = body.get("pageSize") == null ? 20 : Integer.parseInt(String.valueOf(body.get("pageSize")));
        String keyword = body.get("keyword") == null ? null : String.valueOf(body.get("keyword"));
        // 「不过滤」开关(2026-12-04):false = 剔除「全部完成」的单据(合单生单选单默认);
        // 缺省 **true** ⇒ 其它选单入口行为一字不变(只有显式传 false 才过滤)。
        boolean includeDone = !"false".equalsIgnoreCase(
                String.valueOf(body.getOrDefault("includeDone", "true")).trim());
        return ApiResult.ok(voucherFlowService.sources(sourcePanel, targetPanel, condition, pageNo, pageSize,
                keyword, includeDone));
    }

    /** 选单生单后写占用(来源行不再出现在选单列表;删除下游草稿自动释放) */
    @PostMapping("/voucherFlow/link")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> voucherFlowLink(@RequestBody Map<String, Object> body) {
        String targetPanel = String.valueOf(body.getOrDefault("targetPanel", ""));
        if (!targetPanel.isBlank()) perm.requireButton(targetPanel, "保存");
        voucherFlowService.link(
                String.valueOf(body.getOrDefault("sourcePanel", "")),
                String.valueOf(body.getOrDefault("sourceNo", "")),
                String.valueOf(body.getOrDefault("sourceKey", "items")),
                String.valueOf(body.getOrDefault("targetPanel", "")),
                String.valueOf(body.getOrDefault("targetNo", "")),
                String.valueOf(body.getOrDefault("targetKey", "items")),
                body.get("targetOffset") == null ? 0 : Integer.parseInt(String.valueOf(body.get("targetOffset"))),
                String.valueOf(body.getOrDefault("businessType", "")));
        return ApiResult.ok(null);
    }

    /** 分批送料:行状态(订单量/已送/已退回/剩余/可送上限)+ 下一批次号 + 已有批次清单(采购订单→送料暂收单) */
    @PostMapping("/batchFlow/lines")
    public ApiResult<Map<String, Object>> batchFlowLines(@RequestBody Map<String, Object> body) {
        String sourcePanel = String.valueOf(body.getOrDefault("sourcePanel", ""));
        String targetPanel = String.valueOf(body.getOrDefault("targetPanel", ""));
        String sourceNo = String.valueOf(body.getOrDefault("sourceNo", ""));
        perm.requirePanelView(sourcePanel);
        return ApiResult.ok(pushGenerateHandler.batchLines(sourcePanel, targetPanel, sourceNo));
    }

    /**
     * 保存「收料超送比例」(生单对话框里改动即自动保存,用户 2026-10-04 口径)。
     *
     * 存的是**系统参数** `yj_app_setting.receive_over_ratio`(与批量校验、材料码打印上限同一个参数),
     * 所以改一次之后:下次打开生单对话框按新比例预填、后端校验与打印上限也按新比例算。
     * body.overRatio 传 **0~1 的小数**(前端把输入框的百分数 ÷100);超 50% 服务端夹到 0.5。
     */
    @PostMapping("/batchFlow/overRatio")
    public ApiResult<Map<String, Object>> batchFlowSaveOverRatio(@RequestBody Map<String, Object> body) {
        perm.requireButton("PU_ORDER", "修改");
        double v = body.get("overRatio") instanceof Number n ? n.doubleValue() : 0d;
        double saved = batchService.saveOverRatio(v, currentUser());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("overRatio", saved);
        out.put("超送比例", Math.round(saved * 100));
        return ApiResult.ok(out);
    }

    /**
     * 分批送料:按行「本次送料数量」生成一张下游草稿(生单即取批次号 + 按量占用 + 写批次台账)。
     * body.batchNo = **生单对话框里人工填/改的批次号**(可选;2026-10-04 用户口径「在生单时批次号就可以修改」)
     * —— 只在链路头一跳(采购订单→送料暂收单,此时来源单还没有号)生效,留空则按
     * 「**当天 yyyyMMdd**」自动取号(2026-10-19 用户口径:批次号改回纯日期,不再拼供应商编码);
     * 下游各跳一律继承上游的号,忽略该值。
     */
    @PostMapping("/batchFlow/generate")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> batchFlowGenerate(@RequestBody Map<String, Object> body) {
        String sourcePanel = String.valueOf(body.getOrDefault("sourcePanel", ""));
        String targetPanel = String.valueOf(body.getOrDefault("targetPanel", ""));
        String sourceNo = String.valueOf(body.getOrDefault("sourceNo", ""));
        if (!targetPanel.isBlank()) perm.requireButton(targetPanel, "保存");
        Map<String, Double> qtyByLine = null;
        Map<String, Map<String, Object>> whBinByLine = new java.util.LinkedHashMap<>();
        // 行级「赠品数量」(2026-12-04 用户口径「生单上加入赠品数量」):与本次数量同一条明细里传,
        //   缺省 = 没有赠品 ⇒ 行为与改动前完全一致。
        Map<String, Double> giftByLine = new java.util.LinkedHashMap<>();
        Object raw = body.get("lines");
        if (raw instanceof List<?> list && !list.isEmpty()) {
            qtyByLine = new java.util.LinkedHashMap<>();
            for (Object o : list) {
                if (!(o instanceof Map<?, ?> m)) continue;
                Object key = m.get("lineKey");
                Object qty = m.get("qty");
                if (key == null) continue;
                qtyByLine.put(String.valueOf(key), qty == null ? 0d : Double.parseDouble(String.valueOf(qty)));
                Object gift = m.get("giftQty");
                if (gift != null && !String.valueOf(gift).isBlank()) {
                    double g = Double.parseDouble(String.valueOf(gift));
                    if (g > 0) giftByLine.put(String.valueOf(key), g);
                }
                Map<String, Object> wb = whBinOfLine(m);
                if (!wb.isEmpty()) whBinByLine.put(String.valueOf(key), wb);
            }
        }
        // 材料码隔离行(行键 `...#行id@打印行id`)的批次号由后端按行自取(标签上的号),前端不另传;
        // 未打印量用对话框里预填/改过的 batchNo(只对这一部分生效,见 PushGenerateHandler.batchNoOfGroup)。
        Map<String, Object> res = pushGenerateHandler.generateBatch(sourcePanel, targetPanel, sourceNo,
                currentUser(),
                qtyByLine,
                requestedOverRatio(body),
                body.get("batchNo") == null ? null : String.valueOf(body.get("batchNo")),
                whBinByLine.isEmpty() ? null : whBinByLine,
                giftByLine.isEmpty() ? null : giftByLine);
        return ApiResult.ok(res);
    }

    private static Double requestedOverRatio(Map<String, Object> body) {
        Object value = body.get("overRatio");
        if (value == null || value.toString().isBlank()) return null;
        double ratio = Double.parseDouble(value.toString());
        if (!Double.isFinite(ratio)) throw new IllegalArgumentException("超送比例无效");
        return ratio;
    }

    /** 某批次号的台账与下游单据(按批次反查:暂收/检验/入库/退回) */
    @GetMapping("/batchFlow/batch")
    public ApiResult<Map<String, Object>> batchFlowBatch(@RequestParam String batchNo) {
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("batch", batchService.batchOf(batchNo));
        out.put("links", batchService.linksOfBatch(batchNo));
        return ApiResult.ok(out);
    }

    // ==================== 统一生单对话框(2026-10-31 用户口径) ====================
    /**
     * 生单预览:勾选的来源单据(**一张 = 原「生单」,多张 = 新「批量生单」**)各自的明细行,
     * 带 数量/已生单/剩余/可生单上限 + (分批链路)批次号预告。
     *
     * 用户口径:「非定制化的生单只要可以勾选和选择数量就可以」;「批量生单」= 左栏勾多张单 →
     * 打开一个界面列出这些单据的明细行 → 再挑行/填量 → 转单。
     * 分批链路(采购订单→送料暂收单)与普通推式生单在这里返回同一份行契约,前端一套表渲染。
     */
    @PostMapping("/push/lines")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> pushLines(@RequestBody Map<String, Object> body) {
        String sourcePanel = String.valueOf(body.getOrDefault("panelCode", ""));
        String action = String.valueOf(body.getOrDefault("action", ""));
        perm.requirePanelView(sourcePanel);
        return ApiResult.ok(pushGenerateHandler.pushPreview(sourcePanel, action, strList(body.get("sourceNos"))));
    }

    /**
     * 生单:按「勾选的行 + 本次数量」生成目标草稿(单张/多张同一入口)。
     *
     * 逐张按**独立事务**生成(见 {@code PushGenerateHandler.generateOne}),某张失败不回滚已成功的那几张 ——
     * 返回 {生成:[{sourceNo,编号,面板,批次号}], 失败:[{sourceNo,原因}]},界面据此逐条说明。
     */
    @PostMapping("/push/generate")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> pushGenerate(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String sourcePanel = String.valueOf(body.getOrDefault("panelCode", ""));
        String action = String.valueOf(body.getOrDefault("action", ""));
        String target = configService.pushTarget(sourcePanel, action);
        if (target == null) throw new IllegalArgumentException("该动作没有可用的生单目标:" + action);
        perm.requirePanelView(sourcePanel);
        perm.requireButton(target, "保存");   // 与 /batchFlow/generate 同一道门(目标面板保存权)
        String user = SecurityContextHolder.getContext().getAuthentication() == null
                ? "system" : SecurityContextHolder.getContext().getAuthentication().getName();
        List<Map<String, Object>> made = new java.util.ArrayList<>();
        List<Map<String, Object>> failed = new java.util.ArrayList<>();
        Double overRatio = requestedOverRatio(body);
        Object rawDocs = body.get("docs");
        if (rawDocs instanceof List<?> docList) {
            for (Object o : docList) {
                if (!(o instanceof Map<?, ?> m)) continue;
                String sourceNo = String.valueOf(m.get("sourceNo") == null ? "" : m.get("sourceNo"));
                if (sourceNo.isBlank()) continue;
                Map<String, Double> qtyByLine = new java.util.LinkedHashMap<>();
                // 行级「仓库 / 仓位」预填(2026-11-13 用户口径「生单可以选仓库和仓位,可以每行不一样」)
                Map<String, Map<String, Object>> whBinByLine = new java.util.LinkedHashMap<>();
                // 行级赠品数量(2026-12-04):与本次数量同一条明细;缺省 = 无赠品
                Map<String, Double> giftByLine = new java.util.LinkedHashMap<>();
                Object rawLines = m.get("lines");
                if (rawLines instanceof List<?> lineList) {
                    for (Object lo : lineList) {
                        if (!(lo instanceof Map<?, ?> lm)) continue;
                        Object key = lm.get("lineKey");
                        if (key == null) continue;
                        qtyByLine.put(String.valueOf(key), lm.get("qty") == null ? 0d
                                : Double.parseDouble(String.valueOf(lm.get("qty"))));
                        Object gq = lm.get("giftQty");
                        if (gq != null && !String.valueOf(gq).isBlank()) {
                            double gv = Double.parseDouble(String.valueOf(gq));
                            if (gv > 0) giftByLine.put(String.valueOf(key), gv);
                        }
                        Map<String, Object> wb = whBinOfLine(lm);
                        if (!wb.isEmpty()) whBinByLine.put(String.valueOf(key), wb);
                    }
                }
                Map<String, Object> row = new java.util.LinkedHashMap<>();
                row.put("sourceNo", sourceNo);
                try {
                    Map<String, Object> res = generateByAction(sourcePanel, action, sourceNo, user,
                            qtyByLine.isEmpty() ? null : qtyByLine,
                            m.get("batchNo") == null ? null : String.valueOf(m.get("batchNo")),
                            whBinByLine.isEmpty() ? null : whBinByLine,
                            giftByLine.isEmpty() ? null : giftByLine, overRatio);
                    row.put("编号", res.get("编号"));
                    row.put("面板", res.getOrDefault("gotoPanel", target));
                    row.put("批次号", res.get("批次号"));
                    // 一条动作两个去向的生单(暂收单 → 检验/入库):把「生成清单」原样带给界面,
                    // 否则用户只看到一张单的号,以为另一张漏了(见 QcRecvGenerateHandler)
                    if (res.get("生成清单") instanceof List<?> made2) row.put("生成清单", made2);
                    if (res.get("未登记商品") instanceof List<?> missing) row.put("未登记商品", missing);
                    if (res.get("编号清单") instanceof List<?> nos) row.put("编号清单", nos);
                    if (res.get("提示") instanceof List<?> tips) row.put("提示", tips);
                    made.add(row);
                } catch (Exception e) {
                    row.put("原因", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                    failed.add(row);
                }
            }
        }
        if (made.isEmpty() && failed.isEmpty()) throw new IllegalArgumentException("没有要生单的来源单据");
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("targetPanel", target);
        out.put("生成", made);
        out.put("失败", failed);
        // 使用记录:整批记一笔(单据号 = 生成清单的编号)
        recordUsage(sourcePanel, action,
                made.stream().map(r -> String.valueOf(r.get("编号"))).collect(java.util.stream.Collectors.joining(",")),
                request);
        return ApiResult.ok(out);
    }

    /**
     * **合单生单**(2026-11-13 用户口径):多张**同一供应商**的采购订单 → **一张**送料暂收单。
     *
     * <p>请求体:{@code {panelCode, action, batchNo?, overRatio?, docs:[{sourceNo, lines:[{lineKey, qty, 仓库/仓位...}]}]}}
     * —— docs 结构与 {@code /push/generate} 完全一致(前端复用同一份行契约与仓库/仓位预填),
     * 区别只在于后端把**所有 docs 的行并进同一张目标单**,而不是逐张各出一张。
     *
     * <p>行号语义见 {@code PushGenerateHandler.generateMerged} 的类注释:行级「采购单号」= 合单**前**的订单号,
     * 「采购订单行号」= 合单**前**的订单行号;占用/反查用的 source_line_key 是合单**后**的暂收行 id。
     */
    @PostMapping("/push/merge")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> pushMerge(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String sourcePanel = String.valueOf(body.getOrDefault("panelCode", ""));
        String action = String.valueOf(body.getOrDefault("action", ""));
        String target = configService.pushTarget(sourcePanel, action);
        if (target == null) throw new IllegalArgumentException("该动作没有可用的生单目标:" + action);
        perm.requirePanelView(sourcePanel);
        perm.requireButton(target, "保存");
        String user = SecurityContextHolder.getContext().getAuthentication() == null
                ? "system" : SecurityContextHolder.getContext().getAuthentication().getName();
        List<Map<String, Object>> docs = new java.util.ArrayList<>();
        Object rawDocs = body.get("docs");
        if (rawDocs instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> m) docs.add((Map<String, Object>) m);
            }
        }
        Map<String, Object> res = pushGenerateHandler.generateMerged(sourcePanel, action, docs,
                body.get("batchNo") == null ? null : String.valueOf(body.get("batchNo")), user, requestedOverRatio(body));
        Map<String, Object> out = new java.util.LinkedHashMap<>(res);
        out.put("targetPanel", target);
        recordUsage(sourcePanel, action, String.valueOf(res.get("编号")), request);
        return ApiResult.ok(out);
    }

    /** 请求体里的字符串数组(容忍 null / 逗号串 / 单值) */
    private static List<String> strList(Object raw) {
        List<String> out = new java.util.ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object o : list) if (o != null && !String.valueOf(o).isBlank()) out.add(String.valueOf(o).trim());
        } else if (raw != null) {
            for (String s : String.valueOf(raw).split("[,，]")) if (!s.isBlank()) out.add(s.trim());
        }
        return out;
    }

    /**
     * 按动作分派「一张来源单的生单」。
     *
     * <p>绝大多数动作走通用处理器({@link PushGenerateHandler#generateOne},内部再分分批/普通两条);
     * 只有**送料暂收单 → 检验或入库单**这一个由自己算行(与 {@link PushGenerateHandler} 的
     * CUSTOM_OWNED 同一份清单):它要按商品档案「来料检验」把行**分成两组各出一张**
     * ({@link com.yinjia.mes.panel.QcRecvGenerateHandler#generateSelected})。
     *
     * <p>销售订单 → 生产工单**不经过这里**:用户口径(2026-10-31)「销售订单 → 生产工单、
     * 生产工单 → 产成品入库单这两个保持原来的不变」⇒ 它仍走原来的 callButton → ManuScheduleHandler,
     * 不进统一生单对话框;生产工单 → 产成品入库单同样保持原来的一键整单(generateBatch)。
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> generateByAction(String sourcePanel, String action, String sourceNo, String user,
                                                 Map<String, Double> qtyByLine, String batchNo,
                                                 Map<String, Map<String, Object>> whBinByLine,
                                                 Map<String, Double> giftByLine, Double overRatio) {
        if (com.yinjia.mes.panel.QcRecvGenerateHandler.PANEL.equals(sourcePanel)
                && com.yinjia.mes.panel.QcRecvGenerateHandler.ACTION.equals(action)) {
            return qcRecvGenerate.generateSelected(sourceNo, user, qtyByLine);
        }
        return pushGenerateHandler.generateOne(sourcePanel, action, sourceNo, user, qtyByLine, batchNo, whBinByLine,
                giftByLine, overRatio);
    }

    /**
     * 生单请求里某一行的「仓库 / 仓位」预填(2026-11-13 用户口径:生单时就能按行选仓库仓位)。
     *
     * <p>键与 {@code PushGenerateHandler.WHBIN_KEYS} 同口径;空值不进 map(避免把"没选"当成"清空")。
     */
    private static Map<String, Object> whBinOfLine(Map<?, ?> line) {
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        for (String k : new String[]{"仓库", "仓库编码", "仓库id", "仓库启用仓位管理", "仓位", "仓位id", "仓位名称"}) {
            Object v = line.get(k);
            if (v == null) continue;
            String s = String.valueOf(v).trim();
            if (s.isEmpty()) continue;
            out.put(k, s);
        }
        return out;
    }

    /** 报表栏目设置读取(报表表头筛选与排序补丁) */    @GetMapping("/reportColumnSettings")
    public ApiResult<Map<String, Object>> getReportColumnSettings(@RequestParam String panelCode) {
        perm.requirePanelView(panelCode);
        return ApiResult.ok(reportColumnSettingsService.load(panelCode));
    }

    /** 报表栏目设置保存(报表表头筛选与排序补丁) */
    @PostMapping("/reportColumnSettings")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> saveReportColumnSettings(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelView(panelCode);
        Map<String, Object> settings = (Map<String, Object>) body.getOrDefault("settings", Map.of());
        reportColumnSettingsService.save(panelCode, settings);
        return ApiResult.ok(null);
    }

    @GetMapping("/getPanelConfig")
    public ApiResult<Map<String, Object>> getPanelConfig(@RequestParam String panelCode,
                                                        @RequestParam(required = false) String view) {
        // 面板元数据(字段/参照绑定)不是人人可取:按读放行集合(可见 ∪ 参照目标 ∪ 同模块)校验,2026-09-22 补
        perm.requirePanelRead(panelCode);
        // view=system ⇒ 不叠角色字段视图(界面设置"字段视图=系统整体"时用);缺省=本角色(2026-11-13)
        boolean roleView = !"system".equalsIgnoreCase(view);
        return ApiResult.ok(configService.getPanelConfig(panelCode, roleView));
    }

    @GetMapping("/getPermMatrix")
    public ApiResult<Map<String, Object>> getPermMatrix(@RequestParam String panelCode) {
        perm.requirePanelRead(panelCode);
        return ApiResult.ok(service.getPermMatrix(panelCode));
    }

    @GetMapping("/getNewFormPermMatrix")
    public ApiResult<Map<String, Object>> getNewFormPermMatrix(@RequestParam String panelCode,
                                                               @RequestParam(required = false) String operationName) {
        perm.requirePanelRead(panelCode);
        return ApiResult.ok(service.getNewFormPermMatrix(panelCode, operationName));
    }

    @GetMapping("/getFormDescriptor")
    public ApiResult<Map<String, Object>> getFormDescriptor(@RequestParam String panelCode,
                                                            @RequestParam String code) {
        perm.requirePanelView(panelCode);
        // 供应商会话(2026-10-25「只有打印按钮和查询」):供应商端要用这条取「头+行」出纸质单,
        // 但本接口不走列表过滤 ⇒ 必须逐单核对归属:别人的单据一律 403(服务端权威,不信前端)。
        if (!queryService.supplierMayReadDoc(panelCode, code)) {
            throw new org.springframework.security.access.AccessDeniedException("该单据不属于当前供应商:" + code);
        }
        return ApiResult.ok(service.getFormDescriptor(panelCode, code));
    }

    /** 项目实施计划:终止审批状态查询(申请终止/审批按钮渲染依据;无终止单则 data=null) */
    @GetMapping("/planTerm")
    public ApiResult<Map<String, Object>> planTerm(@RequestParam String code) {
        perm.requirePanelView("RD_PLAN");
        return ApiResult.ok(buttons.termRowOf(code));
    }

    /**
     * 项目进度查询：「项目定级原则」说明段的保存（2026-11-23 用户口径）。
     *
     * <p>用户原话：「标红的项目控制列表的这个题头位置的内容改为可以自己编辑」。</p>
     *
     * <p>⚠ 为什么单独开一个端点，而不走「保存」按钮：RD_PROGRESS 自 2026-10-19 用户口径起是
     * 只读汇总面板（服务端 READONLY_PANELS 拦掉全部写按钮），纸面 editable 恒 false。
     * 要把这一格改成可编辑、又不把整张面板变成可编辑，只能给这一格一条窄通道 ——
     * 只允许改 rd_progress 的「项目定级原则」一列，其余字段一个都碰不到。</p>
     *
     * <p>权限：与读取同源（该面板的「可见」词），不额外要求编辑权 —— 它就是一段说明文字。</p>
     */
    @PostMapping("/progressPrinciple")
    public ApiResult<Map<String, Object>> progressPrinciple(@RequestBody Map<String, Object> body) {
        perm.requirePanelView("RD_PROGRESS");
        String text = body == null || body.get("text") == null ? "" : String.valueOf(body.get("text"));
        return ApiResult.ok(buttons.saveProgressPrinciple(text));
    }

    /** 项目进度查询:按项目编号(=立项申请文档编号)取该项目全部数据记录表单据(8 面板,含状态) */
    @GetMapping("/progress/dataSheets")
    public ApiResult<List<Map<String, Object>>> progressDataSheets(@RequestParam String code) {
        perm.requirePanelView("RD_PROGRESS");
        return ApiResult.ok(buttons.progressDataSheets(code));
    }

    /**
     * 研发「项目流程管控」(2026-10-20 用户口径):按立项申请单号查这条项目走到哪一步。
     * 入参 keyword = 立项单号(可只输片段;空 = 全部在册立项),出参见
     * {@link com.yinjia.mes.service.RdProjectFlowService#query}——环节判定在前端
     * {@code core/rd/flowStages.js} 里做(纯函数,单测钉边界)。
     * 权限:页面级虚拟面板 PROJECT_FLOW 的「可见」词。
     */
    @GetMapping("/rdFlow")
    public ApiResult<Map<String, Object>> rdFlow(@RequestParam(required = false) String keyword) {
        perm.requirePanelView("PROJECT_FLOW");
        return ApiResult.ok(rdFlowService().query(keyword));
    }

    /** 项目流程管控取数服务(直接注入字段,便于本类构造器保持短) */
    private com.yinjia.mes.service.RdProjectFlowService rdFlowService() {
        return rdFlow;
    }

    /**
     * 产品开发概览(2026-10-16):项目进度查询列表的「开发产品」按钮/状态 + 流程结构弹窗共用一份数据。
     * 返回 { plans: {立项文档编号: {单据编号,状态}}, products: [{产品编号,产品名称,立项文档编号,状态,
     * nodes:[{panel,label,docNo,状态,done,reaudited}],doneCount,allDone}] }。
     */
    @GetMapping("/rdDevOverview")
    public ApiResult<Map<String, Object>> rdDevOverview() {
        perm.requirePanelView("RD_PROGRESS");
        return ApiResult.ok(rdDevProducts.overview());
    }

    /**
     * 样品单「进度描述」就地更新(2026-11-11 用户口径)。
     *
     * <p>原话:「那个只是像图片的一样加一个进度描述的字段列，由提交人实时去更新状态，
     * <b>这个字段不受归档约束</b>，但是也是<b>只能谁提交的谁来修改</b>」;
     * 追问「归档后连 edit_others 也不能改？」→ 答「<b>只锁申请人</b>」。</p>
     *
     * <p>为什么单开一个端点而不是走 callButton/保存:常规保存的闸门是 draftEditable（草稿/修改中），
     * 而本字段明确"不受归档约束"。这条端点只改这一列，不触发审批流、不动其它字段。
     * 归属校验在 {@link ButtonService#updateSampleProgress}（外部单看头表创建人/申请署名，
     * 内部单看该明细行的申请人）。</p>
     *
     * @param body {panelCode, docNo, rowId(内部单必填), text}
     * @return 落库后的进度描述
     */
    @PostMapping("/sampleProgress")
    public ApiResult<Map<String, Object>> sampleProgress(@RequestBody Map<String, Object> body) {
        String panelCode = body.get("panelCode") == null ? "" : String.valueOf(body.get("panelCode"));
        String docNo = body.get("docNo") == null ? "" : String.valueOf(body.get("docNo"));
        perm.requirePanelView(panelCode);
        Object rowId = body.get("rowId");
        String text = body.get("text") == null ? "" : String.valueOf(body.get("text"));
        String saved = buttons.updateSampleProgress(panelCode, docNo, rowId, text);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("编号", docNo);
        out.put("进度描述", saved);
        return ApiResult.ok(out);
    }

    /**
     * 样品进度跟踪（2026-11-18 用户口径，Excel #9）—— 只读一屏，一行 = 一张外部开发样品单。
     * 权限沿用 RD_SAMPLE_EXT 的查看权（这份数据就是那张单的数据，没有查看权也不该看这个跟踪表）。
     */
    /**
     * 手填客户建档（2026-11-18 用户口径，Excel #10）：只在填了客户编号时真正建档；
     * 编号留空由前端直接写单上、不调本接口（返回 no_code 兜底）。
     */
    @PostMapping("/khdaUpsert")
    public ApiResult<Map<String, Object>> khdaUpsert(@RequestBody Map<String, Object> body) {
        perm.requirePanelView("RD_SAMPLE_EXT");
        String name = body.get("name") == null ? "" : String.valueOf(body.get("name"));
        String code = body.get("code") == null ? "" : String.valueOf(body.get("code"));
        String contact = body.get("contact") == null ? "" : String.valueOf(body.get("contact"));
        String state = queryService.upsertCustomer(name, code, contact);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("result", state);
        out.put("客户名称", name);
        out.put("客户编号", code);
        return ApiResult.ok(out);
    }

    /** 自制料制程记录查询（2026-11-19）：材料名 + 批次起止；只读。 */
    @GetMapping("/selfmadeQuery")
    public ApiResult<List<Map<String, Object>>> selfmadeQuery(
            @org.springframework.web.bind.annotation.RequestParam(required = false) String name,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String batchFrom,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String batchTo,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String field,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String keyword) {
        perm.requirePanelView("RD_SELFMADE");
        return ApiResult.ok(queryService.selfmadeRows(name, batchFrom, batchTo, field, keyword));
    }

    /**
     * 样品进度跟踪（2026-11-18 Excel #9；2026-11-20 扩为双外部面板）。
     *
     * <p>用户口径：「样品追踪应该是追踪外部的两个样品面板，现在只是一个，
     * 加上在这个界面可以切换分别追踪这两个外部的单据」。</p>
     *
     * <p>{@code panel} 只认 {@code RD_SAMPLE_EXT}（默认，兼容旧调用）与 {@code RD_SAMPLE_ND}；
     * 权限**按所选面板**校验（看非开发单要非开发单的查看权，不能借开发单的权越看）。</p>
     */
    @GetMapping("/sampleFlow")
    public ApiResult<List<Map<String, Object>>> sampleFlow(@RequestParam(required = false) String panel) {
        String code = com.yinjia.mes.service.QueryService.normalizeSampleFlowPanel(panel);
        perm.requirePanelView(code);
        return ApiResult.ok(queryService.sampleFlowRows(code));
    }

    @PostMapping("/queryFormDataList")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> queryFormDataList(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        ApiLogFilter.panel(panelCode, "查询");
        perm.requirePanelView(panelCode);
        String keyword = body.get("keyword") == null ? null : String.valueOf(body.get("keyword"));
        int pageNo = body.get("pageNo") == null ? 1 : Integer.parseInt(String.valueOf(body.get("pageNo")));
        int pageSize = body.get("pageSize") == null ? 20 : Integer.parseInt(String.valueOf(body.get("pageSize")));
        Map<String, Object> condition = (Map<String, Object>) body.getOrDefault("condition", Map.of());
        // 查询弹窗「高级筛选」条件行:[{field:字段标签, op:算子, value}]。只在报表(平表)面板生效。
        // 只取 field/op/value 三个键并限行数,避免把任意结构透进 SQL 构造层。
        List<Map<String, Object>> advFilters = new java.util.ArrayList<>();
        Object advRaw = body.get("advFilters");
        if (advRaw instanceof List<?> rawList) {
            for (Object o : rawList) {
                if (advFilters.size() >= 30) break; // 弹窗实际行数远小于此,纯防呆上限
                if (!(o instanceof Map<?, ?> m)) continue;
                Map<String, Object> row = new java.util.LinkedHashMap<>();
                row.put("field", m.get("field") == null ? "" : String.valueOf(m.get("field")));
                row.put("op", m.get("op") == null ? "" : String.valueOf(m.get("op")));
                row.put("value", m.get("value") == null ? "" : String.valueOf(m.get("value")));
                advFilters.add(row);
            }
        }
        return ApiResult.ok(service.queryFormDataList(panelCode, keyword, condition, pageNo, pageSize, advFilters,
                Boolean.parseBoolean(String.valueOf(body.getOrDefault("countOnly", "false"))),
                // 列表排序方式(2026-12-03):time(缺省)/pending(未处理优先)。
                // 只对带 是否已转ERP 列的单据面板生效,其余面板后端直接忽略 ⇒ 老调用零影响。
                body.get("sortMode") == null ? null : String.valueOf(body.get("sortMode"))));
    }

    // 2026-11-20:「实验室仪器使用记录汇总」端点随仪器使用记录表面板内的「使用记录汇总」页签一并撤除
    // (用户口径「不要这个页签」)。汇总改为独立页面 —— 见 InstrSummaryController
    // (/api/px/instrSummary/summary|export,页面级虚拟面板 INSTR_SUMMARY)。

    @GetMapping("/getApprovalHistory")
    public ApiResult<List<Map<String, Object>>> getApprovalHistory(@RequestParam String panelCode,
                                                                   @RequestParam String code) {
        perm.requirePanelView(panelCode);
        return ApiResult.ok(service.getApprovalHistory(panelCode, code));
    }

    /**
     * 某张**测试申请单**关联了哪些「数据记录表」(2026-10-29)。
     *
     * <p>用户口径:「测试申请单的汇总也能看到有哪些数据记录表关联了测试申请单,
     * 然后点击可以弹窗显示对应的数据记录表的数据」。
     *
     * <p>关联靠的是 8 张数据记录表表头新增的「测试申请单编号」列(迁移
     * {@code migrate-rd-domtest-link-20261029.sql})—— 登记式关联,不是隐式推导:
     * 记录表上填了哪张申请单,这里就能查到哪张。
     *
     * @param domNo 测试申请单的单据编号(DT-…)
     */
    @GetMapping("/linkedRecordSheets")
    public ApiResult<List<Map<String, Object>>> linkedRecordSheets(@RequestParam String domNo) {
        perm.requirePanelView("RD_DOM_TEST");
        return ApiResult.ok(configService.linkedRecordSheets(domNo));
    }

    /**
     * 测试申请汇总表(2026-11-19,只读)—— 按**申请人**汇总「内部委托-测试申请单」与
     * 「销售端-测试/检测申请表」,并给出每张单的明细(前端展开 + 点单号跳转用)。
     *
     * <p>用户口径(原话):「做一个类似于样品检验汇总单一样的按照人员进行一个汇总分类的有关测试申请单的
     * 测试申请汇总面板,还可以点击跳转到对应的测试申请单」;补充确认:「内部和销售端放在同一张表里查询,
     * 按申请人分组,列按你拟的」。两张申请表其实是同一张 {@code RD_DOM_TEST} 的两个页签
     * (共用 {@code rd_dom_test_detail},按 {@code [表区]} 分块),故一条 SQL 合并取数。
     *
     * <p>权限:复用测试申请单的**查看权**({@code requirePanelView("RD_DOM_TEST")})——
     * 不新造页面级虚拟面板码:能看到这张单的人才看得到它的汇总;也不新增
     * {@code yj_role_panel} 授权行(权限矩阵里已经勾过这张单)。
     *
     * @param from      日期起 YYYY-MM-DD(缺省 = 今天)
     * @param to        日期止 YYYY-MM-DD(缺省 = 日期起)
     * @param applicant 申请人模糊匹配(申请人口径见 {@link com.yinjia.mes.service.TestApplySummaryService})
     * @param status    草稿/审批中/已审核/已作废/已中止;空或「全部」= 全部(排除已作废/已中止)
     * @param keyword   单据编号 / 申请人 / 样品 / 检测项目 / 备注
     */
    @GetMapping("/testApplySummary")
    public ApiResult<Map<String, Object>> testApplySummary(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String applicant,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword) {
        perm.requirePanelView("RD_DOM_TEST");
        return ApiResult.ok(testApplySummaryService.summary(from, to, applicant, status, keyword));
    }

    @PostMapping("/callButton")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> callButton(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        String buttonName = String.valueOf(body.getOrDefault("buttonName", ""));
        ApiLogFilter.panel(panelCode, buttonName);
        // 服务端按钮权限(2026-09-12):按 yj_role_panel.perms 词表映射校验,管理员恒过;
        // 此前仅审批类动作在 ButtonService 内校验,保存/删除/提交等对任何登录用户开放
        // 2026-09-20 例外:产品信息表的二级节点——被一级选定的二级审核人即使没有 audit 词
        //   (如 cp 这类普通账号)也可「审批通过/审批驳回」,否则两级审批第二级无人能点。
        Map<String, Object> formData0 = (Map<String, Object>) body.getOrDefault("formData", Map.of());
        // 2026-11-06:首参改成**当前面板码**（原写死 "RD_PROD_INFO"）。isL2ApproverOf 内部本就按
        //   `panelCode.equals(targetPanel)` 判等 —— 写死会让外部开发样品申请单（一级选人、二级确认）
        //   的确认人在「待二级审批」节点被前门 403。改成 panelCode 后对其它面板零影响。
        if (!perm.isL2ApproverOf(panelCode, panelCode, buttonName, formData0)) {
            perm.requireButton(panelCode, buttonName);
        }
        Map<String, Object> formData = formData0;
        Map<String, Object> buttonParam = (Map<String, Object>) body.getOrDefault("buttonParam", Map.of());
        Map<String, Object> data = service.callButton(panelCode, buttonName, formData, buttonParam);
        ApiResult<Map<String, Object>> result = ApiResult.ok(data);
        // 自制料录入保存 → 自动生成检验数据记录（自制）(2026-12-04)。
        // ⚠ 必须在 service.callButton 返回**之后**：callButton 是 @Transactional，到这里事务已提交，
        //   出错也不会把录入一起回滚（用户口径「生成失败不允许影响自制料录入」）；
        //   方法内部 try/catch，异常只 log.warn，绝不抛给前端。
        ensureSelfmadeInspRecord(panelCode, buttonName, data);
        // 使用记录:业务按钮动作(成功后才记;表单类动作附单据号)
        recordUsage(panelCode, buttonName, docNoOf(panelCode, formData), request);
        return result;
    }

    /** 触发「保存」类按钮(空表单「新增」只是开空白草稿，也顺带补一次 —— 幂等，不出单就跳过) */
    private static final java.util.Set<String> SELFMADE_SAVE_BUTTONS =
            java.util.Set.of("保存", "保存新增", "保存为草稿", "新增流程", "新增");

    /**
     * 自制料制程记录(RD_SELFMADE)保存后 → 检验数据记录（自制）(2026-12-04)。
     *
     * <p>口径(契约 {@code _scratch/selfmade-insp-20261204/SPEC.md} §3.1):
     * 保存即自动产生**一张**(主批次一张，不按子批次拆)；失败只 {@code log.warn}，
     * <b>绝不影响录入保存</b>；下次保存同一张单按「来源单号」幂等补上。
     *
     * <p>这里刻意吞掉**所有** RuntimeException(含 SQL 异常):出单是"顺手多一张纸"，
     * 不能因为它把用户刚填的制程记录退回。日志带单号与异常，便于后台补。
     */
    private void ensureSelfmadeInspRecord(String panelCode, String buttonName, Map<String, Object> data) {
        if (!"RD_SELFMADE".equals(panelCode)) return;
        if (buttonName == null || !SELFMADE_SAVE_BUTTONS.contains(buttonName)) return;
        try {
            Object no = data == null ? null : data.get("编号");
            if (no == null || String.valueOf(no).isBlank()) return;
            Map<String, Object> out = selfmadeInsp.ensureRecord(String.valueOf(no), currentUser());
            log.info("[RD_SELFMADE] 制程记录 {} → 检验数据记录（自制）:{}", no, out);
        } catch (RuntimeException e) {
            log.warn("[RD_SELFMADE] 自动生成检验数据记录（自制）失败，不影响录入保存：{}", e.getMessage(), e);
        }
    }

    @PostMapping("/deleteForms")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> deleteForms(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        ApiLogFilter.panel(panelCode, "删除");
        perm.requireButton(panelCode, "删除");
        List<String> rowCodes = (List<String>) body.getOrDefault("rowCodes", List.of());
        service.deleteForms(panelCode, rowCodes);
        // 使用记录:删除动作(单据号为删除清单)
        recordUsage(panelCode, "删除", String.join(",", rowCodes), request);
        return ApiResult.ok(null);
    }

    /** 纯视图类按钮(查询/刷新等),不算「权限使用」,不记录。 */
    private static final java.util.Set<String> VIEW_ONLY_BUTTONS = java.util.Set.of("刷新", "查找");

    /** 使用记录埋点:面板名 + 按钮名 + 单据号 + 当前账号 + IP(查询/刷新类纯浏览动作不记)。 */
    private void recordUsage(String panelCode, String buttonName, String docNo, HttpServletRequest request) {
        try {
            if (buttonName == null || VIEW_ONLY_BUTTONS.contains(buttonName)) return;
            String username = SecurityContextHolder.getContext().getAuthentication() == null ? null
                    : SecurityContextHolder.getContext().getAuthentication().getName();
            if (username == null) return;
            String realName = usageLog.realNameOf(username, username);
            String panelName = panelCode;
            try {
                PanelRegistry.PanelDef def = registry.panel(panelCode);
                if (def != null) panelName = def.name();
            } catch (Exception ignored) { /* 面板名取不到时回退 panelCode */ }
            usageLog.recordAction(username, realName, panelName, buttonName, docNo, clientIp(request));
        } catch (Exception e) {
            log.warn("收集使用记录失败 panel={} doc={} table=yj_usage_log {}", panelCode, docNo, DiagnosticLog.trace(e));
        }
    }

    /** 单据号:优先前端审批动作传的「编号」键,其次面板单号字段(自动编号列)在当前表单数据中的值;取不到返回 null。 */
    private String docNoOf(String panelCode, Map<String, Object> formData) {
        if (formData == null || formData.isEmpty()) return null;
        // 前端提交审批/审批通过/审批驳回的 formData 只带 {编号, 审批意见}(见 PanelxList/PanelxForm)
        for (String key : List.of("编号", "单据编号", "记录编号")) {
            Object v = formData.get(key);
            if (v != null && !String.valueOf(v).isBlank()) return String.valueOf(v);
        }
        try {
            PanelRegistry.PanelDef def = registry.panel(panelCode);
            if (def != null) {
                PanelRegistry.FieldDef g = def.byCol(def.groupCol());
                String label = g == null ? "单据编号" : g.label();
                Object v = formData.get(label);
                if (v != null && !String.valueOf(v).isBlank()) return String.valueOf(v);
            }
        } catch (Exception e) {
            // 面板名取不到时忽略
        }
        return null;
    }

    /** 客户端 IP(同 AuthController;带代理时取 X-Forwarded-For 首段)。 */
    private static String clientIp(HttpServletRequest request) {
        String fwd = request.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return request.getRemoteAddr();
    }

    /**
     * 下拉字段「选项库」自动增项(2026-11-11 用户口径:处理意见「选择库可自动增加处理意见」)。
     *
     * <p>前端纸面把「处理意见」做成 el-select(allow-create)后,用户手输一个新意见时调本接口,
     * 把新值追加进该字段的选项库(`yj_field.dict_sql`),以后所有人在下拉里都能直接选。
     * 只做加法、只认 VALUES 字面量形态的 dict_sql(判据与实现见
     * {@link com.yinjia.mes.service.PanelConfigService#appendDropdownOption})。
     * 返回值 false = 不需要/不允许追加(例如已存在、字段不是下拉框),前端静默即可。
     */
    @PostMapping("/appendFieldOption")
    public ApiResult<Boolean> appendFieldOption(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        String label = String.valueOf(body.getOrDefault("label", ""));
        String option = String.valueOf(body.getOrDefault("option", ""));
        perm.requirePanelRead(panelCode);
        return ApiResult.ok(configService.appendDropdownOption(panelCode, label, option));
    }

    /**
     * 下拉字段「选项库」**整体维护**(2026-11-11 用户口径:「能不能增加按钮或者弹窗?弹窗形式更好维护」)。
     *
     * <p>纸面「⚙ 维护选项」弹窗提交整份清单(可增/删/改名/排序),写回该字段的 `yj_field.dict_sql`。
     * 边界/校验见 {@link com.yinjia.mes.service.PanelConfigService#saveDropdownOptions}。
     * 权限:要求该面板的「自定义字段」权(与管理字段选项同源,`perm.requireFieldConfig`)——
     * 选项库是全系统共用的,不能谁都能改。
     *
     * @return true = 已保存;false = 拒绝(无 VALUES 形态 / 清单不合法)
     */
    @PostMapping("/saveFieldOptions")
    @SuppressWarnings("unchecked")
    public ApiResult<Boolean> saveFieldOptions(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        String label = String.valueOf(body.getOrDefault("label", ""));
        perm.requireFieldConfig(panelCode);
        List<String> options = new java.util.ArrayList<>();
        Object raw = body.get("options");
        if (raw instanceof List<?> list) {
            for (Object o : list) options.add(o == null ? null : String.valueOf(o));
        }
        return ApiResult.ok(configService.saveDropdownOptions(panelCode, label, options));
    }

    /** 表格列自定义:保存排序/栏名/显隐 */
    @PostMapping("/saveColumnPrefs")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> saveColumnPrefs(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        List<Map<String, Object>> columns = (List<Map<String, Object>>) body.getOrDefault("columns", List.of());
        configService.saveColumnPrefs(panelCode, columns);
        return ApiResult.ok(null);
    }

    /** 表头调整:保存表头字段的排序/栏名/显隐(hidden+visible 同开同关) */
    @PostMapping("/saveHeaderPrefs")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> saveHeaderPrefs(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        List<Map<String, Object>> columns = (List<Map<String, Object>>) body.getOrDefault("columns", List.of());
        configService.saveHeaderPrefs(panelCode, columns);
        return ApiResult.ok(null);
    }

    // ---------- 角色字段视图(2026-11-13,两层:系统整体 → 角色) ----------
    // 口径:原「表格调整/表头调整」照旧写 yj_field(系统整体,功能不变);
    // 这里只在其上盖一层"本角色显示/隐藏",同一角色所有账号看到的一样,不细分个人。
    // 三态:行存在=本角色显式设定,行不存在=跟随系统整体。

    /** 对话框回显:本角色在该面板的表头/明细逐行"显示或隐藏" + 本角色一共定制过几个面板 */
    @GetMapping("/fieldView")
    public ApiResult<Map<String, Object>> fieldView(@RequestParam String panelCode) {
        perm.requirePanelRead(panelCode);
        return ApiResult.ok(fieldView.dialogOf(panelCode));
    }

    /** 保存角色视图(只存显隐;与系统整体相同的项自动恢复继承;必填字段跳过并回报) */
    @PostMapping("/saveRoleFieldView")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> saveRoleFieldView(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        String place = String.valueOf(body.getOrDefault("place", ""));
        List<Map<String, Object>> columns = (List<Map<String, Object>>) body.getOrDefault("columns", List.of());
        return ApiResult.ok(fieldView.saveRoleView(panelCode, place, columns));
    }

    /** 恢复继承:清掉本角色在该面板(panelCode 为空 = 全部面板)的显隐/序号覆盖 */
    @PostMapping("/resetRoleFieldView")
    public ApiResult<Map<String, Object>> resetRoleFieldView(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        if (!panelCode.isBlank()) perm.requirePanelRead(panelCode);
        int removed = fieldView.resetRoleView(panelCode);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("removed", removed);
        out.put("panelCount", fieldView.rolePanelCount(fieldView.currentRoleCode()));
        return ApiResult.ok(out);
    }

    /** 角色模板 · 从系统整体一键复制到本角色(或管理员指定的角色) */
    @PostMapping("/copyRoleFieldViewFromSystem")
    public ApiResult<Map<String, Object>> copyRoleFieldViewFromSystem(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        String targetRole = String.valueOf(body.getOrDefault("roleCode", ""));
        return ApiResult.ok(fieldView.copyFromSystem(panelCode, targetRole));
    }

    /** 角色模板 · 把本角色的视图套用到另一个角色(仅管理员) */
    @PostMapping("/copyRoleFieldViewToRole")
    public ApiResult<Map<String, Object>> copyRoleFieldViewToRole(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        String toRole = String.valueOf(body.getOrDefault("roleCode", ""));
        return ApiResult.ok(fieldView.copyToRole(panelCode, toRole));
    }

    /** 可套用的角色清单(套用弹窗的下拉) */
    @GetMapping("/fieldViewRoles")
    public ApiResult<List<Map<String, Object>>> fieldViewRoles(@RequestParam String panelCode) {
        perm.requirePanelRead(panelCode);
        return ApiResult.ok(fieldView.roleList());
    }

    /**
     * 「原水水质条件」块的行标题/指标列显示名(2026-10-29)。
     * 只改显示名(落 yj_panel.config 的 rowLabels),数据键与物理列不动;
     * 加指标列仍走「自定义字段」(extField/add)绑备用列,再在此改名。
     */
    @PostMapping("/saveRowLabels")
    @SuppressWarnings("unchecked")
    public ApiResult<Void> saveRowLabels(@RequestBody Map<String, Object> body) {
        String panelCode = String.valueOf(body.getOrDefault("panelCode", ""));
        perm.requirePanelRead(panelCode);
        String rowLabel = String.valueOf(body.getOrDefault("rowLabel", ""));
        List<Map<String, Object>> cols = (List<Map<String, Object>>) body.getOrDefault("cols", List.of());
        if (cols.stream().anyMatch(c -> String.valueOf(c.get("key")).trim().startsWith("父表头："))) {
            perm.requireFieldConfig(panelCode);
        }
        configService.saveRowLabels(panelCode, rowLabel, cols);
        return ApiResult.ok(null);
    }

    // ---------- 动态字段(备用列池;规格 docs/design/动态字段扩展-备用列池-V1.0.md) ----------

    /** 字段管理总览:现有动态字段 + 备用列池占用/脏行 */
    @GetMapping("/extFields")
    public ApiResult<Map<String, Object>> extFields(@RequestParam String panel) {
        perm.requirePanelRead(panel);
        return ApiResult.ok(configService.extFieldOverview(panel));
    }

    /** 绑定新字段到空闲备用列(守卫 G1-G4;权限 = 该面板「自定义字段」,管理员恒过) */
    @PostMapping("/extField/add")
    public ApiResult<Map<String, Object>> extFieldAdd(@RequestBody Map<String, Object> body) {
        // 2026-10-09:原先 requireAdmin(只有超管能配自定义字段)→ 改为按面板授权,
        // 口径见 PanelPermissionService.requireFieldConfig(组织架构 →「角色与面板权限」勾「自定义字段」)
        perm.requireFieldConfig(String.valueOf(body.getOrDefault("panel", "")));
        return ApiResult.ok(configService.addExtField(body));
    }

    /** 退绑(数据保留,永不 DROP;守卫 G6;权限同绑定 = 该面板「自定义字段」) */
    @PostMapping("/extField/retire")
    public ApiResult<Void> extFieldRetire(@RequestBody Map<String, Object> body) {
        String panel = String.valueOf(body.getOrDefault("panel", ""));
        perm.requireFieldConfig(panel);
        int fieldId;
        try {
            fieldId = Integer.parseInt(String.valueOf(body.getOrDefault("fieldId", "0")));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("fieldId 必须是数字");
        }
        configService.retireExtField(panel, fieldId);
        return ApiResult.ok(null);
    }
}
