package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.MixScanService;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 手机扫码 · **扫码混料**的接口(2026-11-18;第四轮改成与「生产领料」同一套两页结构)。
 *
 * <h3>用户口径(原话)</h3>
 * 「然后在手机扫码里面加一个扫码混料的面版。逻辑:扫工单码,带出一级BOM(就是物料清单,
 *  之前生产领料的是组装物料清单),逐项扫物料码,自动获取电子秤的数量……提交保存一笔,
 *  全部扫完,整单保存。保存后自动打印,并且保留单据,重新扫码后进入可以补打印。」
 *
 * <p>第四轮(2026-11-18):「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,
 * 解锁对应的物料码,然后根据连接电子秤的取数,点击确认。再扫其他的物料解锁,根据电子秤再确认。
 * 全部物料确认完毕后,才可以提交。设计要和生产领料一致。」</p>
 *
 * <h3>端点一览(★ = 第四轮新增,与 {@code /api/px/mobilePick/*} 一一对应)</h3>
 * <pre>
 *   GET  /api/px/mix/lines       扫工单码 → 工单行(plang)          〔列表页定位〕
 *   GET  /api/px/mix/open    ★   未完成:已确认料、还没提交的工单行 〔列表页「未完成」组〕
 *   GET  /api/px/mix/docs        已完成:已保存的混料单(可按关键字) 〔列表页「已完成」组 / 补打印〕
 *   GET  /api/px/mix/task    ★   单据明细页取数(抬头 + 明细应投/实投) 〔对应 /mobilePick/doc〕
 *   POST /api/px/mix/scanMaterial ★ 扫物料码**解锁**(只校验不落库)  〔对应 /mobilePick/scanMaterial〕
 *   POST /api/px/mix/scan        确认:把秤值**写入**该物料行        〔对应 /mobilePick/setQty〕
 *   POST /api/px/mix/undo        撤回本人对未提交物料的最后一秤
 *   POST /api/px/mix/save        提交(全部确认后才允许)→ 取混料单号〔对应 /mobilePick/submit〕
 *   GET  /api/px/mix/doc         一张混料单的抬头 + 明细(纸面 / 只读明细页)
 *   POST /api/px/mix/printed     记一次打印(补打印也算)
 *   GET  /api/px/mix/bom         一级BOM(物料清单)原样行〔老客户端兼容,明细页已由 /task 承接〕
 *   GET  /api/px/mix/draft       本工单行未提交的已确认料〔老客户端兼容〕
 * </pre>
 *
 * <h3>权限</h3>
 * 页面级虚拟面板 {@link PagePanelRegistry#MIX_SCAN}:
 * 读接口要 {@code view}({@code requirePanelView}),写接口要 {@code save}/{@code print} 词
 * ({@code requireAnyPerm}) —— 与 {@code MOBILE_PICK} 的 view/pick/submit/print 同一套做法,
 * 让现场可以按岗位只给"能扫"或"能打印"。
 *
 * <p>为什么不用通用面板引擎:混料记录({@code wo_mixing_list})是报表型 flat 表,
 * 没有单据头/审批链,{@code /px/callButton} 那套(保存 = 提交流程)套不上去;
 * 而扫码是"一笔一笔即时落库"的作业流,需要自己的窄接口。
 */
@RestController
@RequestMapping("/api/px/mix")
public class MixScanController {

    /** 写操作权限词(与 PagePanelRegistry.MIX_SCAN 的动作集一致) */
    private static final String PERM_SAVE = "save";
    private static final String PERM_PRINT = "print";
    /**
     * 混料记录面板({@code yj_panel.panel_code})——**单据式列表**的读权限挂这张面板上。
     *
     * <p>为什么不是 {@link PagePanelRegistry#MIX_SCAN}:那一页是「手机扫码 → 扫码混料」的作业入口
     * (写=扫料/提交),现场有岗位只让看记录不让扫料。混料记录本来就登记在 {@code yj_panel}
     * (台账面板,角色授权早就按它发过) ⇒ 直接沿用它的 view 词,不新增面板、不重发权限。
     */
    private static final String PANEL = "WO_MIXING_LIST";

    private final MixScanService mix;
    private final PanelPermissionService perm;

    public MixScanController(MixScanService mix, PanelPermissionService perm) {
        this.mix = mix;
        this.perm = perm;
    }

    /**
     * 列表页「**未完成**」组:已经确认过料、还没提交的工单行(草稿行标记 N)。
     *
     * <p>对应「生产领料」的 {@code GET /px/mobilePick/list} 的 open 组 —— 混料单号要等提交才生成,
     * 所以这里的身份是「工单号 + 工单行号」,页面上显示「未生成」。
     *
     * @param keyword 可选:工单号 / 产品编码 / 产品名称 / 物料编号的片段
     */
    @GetMapping("/open")
    public Map<String, Object> open(@RequestParam(required = false) String keyword) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        List<Map<String, Object>> list = mix.openDocs(keyword);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    /**
     * **单据明细页**取数:工单行 + 物料清单(应投)+ 已确认的实投,一次给齐。
     *
     * <p>与 {@code GET /px/mobilePick/doc?id=} 同位:页面拿这一份就能画抬头、解锁区与明细。
     *
     * @param orderNo   工单号
     * @param lineNo    工单行号
     * @param maxWeight 页面上的最大混料重量(kg;只用于现算本批应投,**不落库**)
     */
    @GetMapping("/task")
    public ApiResult<Map<String, Object>> task(@RequestParam String orderNo,
                                               @RequestParam(required = false, defaultValue = "0") int lineNo,
                                               @RequestParam(required = false, defaultValue = "0") double maxWeight) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        return ApiResult.ok(mix.taskOf(orderNo, lineNo, maxWeight));
    }

    /**
     * 扫物料码 → **解锁该项**(只校验、不落库)。
     *
     * <p>与 {@code POST /px/mobilePick/scanMaterial} 同位:命中才把数量框放出来,
     * 数量默认填电子秤读数,点「确认」才走 {@code /scan} 落库。
     *
     * @param body {工单号, 工单行号, 物料编号(实物), 原物料编号?(指定配方行), 最大混料重量?}
     */
    @PostMapping("/scanMaterial")
    public ApiResult<Map<String, Object>> scanMaterial(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        String woNo = body.get("工单号") == null ? "" : String.valueOf(body.get("工单号"));
        Object rawLine = body.get("工单行号");
        int lineNo = rawLine instanceof Number n ? n.intValue() : 0;
        String code = body.get("物料编号") == null ? "" : String.valueOf(body.get("物料编号"));
        // 最大混料重量只是页面上的输入值(不落库):带上来现算本批应投
        Object rawWeight = body.get("最大混料重量");
        double maxWeight = 0d;
        if (rawWeight != null) {
            try {
                maxWeight = Double.parseDouble(String.valueOf(rawWeight).trim());
            } catch (NumberFormatException ignored) {
                maxWeight = 0d;
            }
        }
        String batch = java.util.Objects.toString(body.get("物料批次"), "");
        String original = java.util.Objects.toString(body.get("原物料编号"), "");
        return ApiResult.ok(mix.scanMaterial(woNo, lineNo, code, maxWeight, batch, original));
    }

    /**
     * 扫工单码 → 工单行(工单号 + 行号;行号不传 = 整单全部行,页面取第一行)。
     *
     * @param orderNo 工单号(必填)
     * @param lineNo  工单行号(可选;{@code plang.pl_xc})
     */
    @GetMapping("/lines")
    public Map<String, Object> lines(@RequestParam String orderNo,
                                     @RequestParam(required = false) Integer lineNo) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", mix.workOrderLines(orderNo, lineNo == null ? 0 : lineNo));
        return out;
    }

    /**
     * 按产品编码取**一级BOM(物料清单)** —— 该工单该投哪些料、各投多少。
     *
     * @param productCode 产品编码
     */
    @GetMapping("/bom")
    public Map<String, Object> bom(@RequestParam String productCode) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", mix.bomOf(productCode));
        return out;
    }

    /**
     * 重进页面时恢复「扫了一半」的清单(标记 N 的行)。
     *
     * @param orderNo 工单号
     * @param lineNo  工单行号
     */
    @GetMapping("/draft")
    public Map<String, Object> draft(@RequestParam String orderNo,
                                     @RequestParam(required = false, defaultValue = "0") int lineNo) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", mix.draftRows(orderNo, lineNo));
        return out;
    }

    /**
     * 重新扫同一张工单码 / 查关键字后,列出**已保存**的混料单(列表页「已完成」组 + 补打印入口)。
     *
     * @param orderNo 工单号(可选;不传 = 不限工单)
     * @param lineNo  工单行号(可选;不传 = 该工单全部行)
     * @param keyword 可选:单据编号 / 工单号 / 产品编码 / 产品名称的片段
     */
    @GetMapping("/docs")
    public Map<String, Object> docs(@RequestParam(required = false) String orderNo,
                                    @RequestParam(required = false, defaultValue = "0") int lineNo,
                                    @RequestParam(required = false) String keyword) {
        perm.requirePanelView(PagePanelRegistry.MIX_SCAN);
        List<Map<String, Object>> list = mix.docsOf(orderNo, lineNo, keyword);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    /**
     * **混料记录 · 单据式列表**(2026-12-02 用户口径,页面 {@code core/views/MixRecordList.vue})。
     *
     * <p>用户原话:「混料记录修改一下,改成单据的记录形式,和合单生单的界面一样。单据作为父行号,
     * 每个物料单独为子行,主要是对投料数量做记录。」⇒ 服务端按**单据**分页,一张单一个组,
     * 组内一行一个物料(投料数量 = 实际用量)。分组/合计口径见
     * {@link MixScanService#recordDocs}。
     *
     * <p>为什么不用通用报表接口 {@code /px/queryFormDataList}:那是按**物料行**分页的平表,
     * 一张单会被页边界劈开、也没有单据级合计;本页要的是"单据为父行"的合并单元格形态。
     *
     * @param keyword  可选:单据编号 / 工单号 / 产品编码 / 产品名称 / 物料编号 / 物料名称
     * @param dateFrom 可选开始日期, @param dateTo 可选结束日期(含当天)
     * @param pageNo   页码(从 1 起), @param pageSize 每页单据数
     */
    @GetMapping("/records")
    public Map<String, Object> records(@RequestParam(required = false) String keyword,
                                       @RequestParam(required = false) String dateFrom,
                                       @RequestParam(required = false) String dateTo,
                                       @RequestParam(required = false, defaultValue = "1") int pageNo,
                                       @RequestParam(required = false, defaultValue = "20") int pageSize) {
        perm.requirePanelView(PANEL);
        return mix.recordDocs(keyword, dateFrom, dateTo, pageNo, pageSize);
    }

    /**
     * **混料完成确认 · 待确认清单**(2026-12-07 用户口径:「手机端加一个混料完成确认面版,
     * 进入这个界面可以看到混料记录里面未确认的已经完成秤重确认并打印的混料单据」)。
     *
     * <p>口径 = 已提交 + 确认人为空;每行带半成品标识卡的打印情况(件数/已打/未打),
     * 现场据此判断"这锅是不是已经打完标了"。
     *
     * @param keyword 可选:混料单号 / 工单号 / 产品编码 / 产品名称 片段
     */
    @GetMapping("/unconfirmed")
    public Map<String, Object> unconfirmed(@RequestParam(required = false) String keyword) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_MIX_CONFIRM);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_MIX_CONFIRM, "查询", "query");
        List<Map<String, Object>> list = mix.unconfirmedDocs(keyword, 100);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    /**
     * **确认一张混料单** —— 把「确认人」写成当前账号(用户口径「点击确认后,列表里面的对应的单据就消失,
     * 电脑端的确认人就填入」)。
     *
     * <p>权限 = 混料完成确认面板的「确认」权限(确认会写库,不能只给查看权);幂等:只从空态写。
     *
     * @param body {单据编号}
     */
    @PostMapping("/confirm")
    public ApiResult<Map<String, Object>> confirm(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_MIX_CONFIRM);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_MIX_CONFIRM, "混料确认", PERM_SAVE);
        String no = body.get("单据编号") == null ? "" : String.valueOf(body.get("单据编号")).trim();
        return ApiResult.ok(mix.confirmDoc(no, currentUser()));
    }

    /**
     * **扫半成品标识卡 → 反查混料记录**(2026-12-07 用户口径:「手机端再加一个混料记录扫码面版,
     * 通过扫半成品的二维码查询物料编码和物料批次号,显示混料记录的详细信息」)。
     *
     * <p>旧标签按编码和批次查询。带袋号的新标签须同时传完整二维码。
     *
     * @param code  物料编码
     * @param batch 物料批次号(可空;为空时按编码找)
     */
    @GetMapping("/bySemi")
    public ApiResult<Map<String, Object>> bySemi(@RequestParam String code,
                                                 @RequestParam(required = false) String batch,
                                                 @RequestParam(required = false) String qr) {
        perm.requirePanelView(PagePanelRegistry.MOBILE_MIX_QUERY);
        perm.requireAnyPerm(PagePanelRegistry.MOBILE_MIX_QUERY, "查询", "query");
        return ApiResult.ok(mix.semiLookup(code, batch, qr));
    }

    /**
     * 一张混料单的抬头 + 明细(打印代理 / 手机明细页 / 电脑端「混料记录」纸面 共用)。
     *
     * <p>权限:扫码作业页({@code MIX_SCAN})与混料记录面板({@code WO_MIXING_LIST})**任一个**可见即可 ——
     * 2026-12-06 起电脑端「混料记录」也按这张纸面呈现(左侧单据选择 + 右侧 17 列),
     * 只有记录查看权、没有扫码作业权的岗位同样要能看这一张。
     *
     * @param docNo 混料单号(PL…)
     */
    @GetMapping("/doc")
    public ApiResult<Map<String, Object>> doc(@RequestParam String docNo) {
        perm.requirePanelViewAny(PANEL, PagePanelRegistry.MIX_SCAN);
        return ApiResult.ok(mix.docRows(docNo));
    }

    /**
     * **提交保存一笔**:电子秤净重写称量流水，并更新本锅物料草稿行。
     *
     * @param body {工单号, 工单行id?, 工单行号?, 物料编号, 物料名称?, 计划用量?, 实际用量}
     */
    @PostMapping("/scan")
    public ApiResult<Map<String, Object>> scan(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.MIX_SCAN, "扫码保存", PERM_SAVE);
        return ApiResult.ok(mix.saveScan(body, currentUser()));
    }

    /**
     * 按称量 id 撤回本人最后一秤。最后一笔撤销后取消该草稿行。
     *
     * @param body {行id}
     */
    @PostMapping("/undo")
    public ApiResult<Map<String, Object>> undo(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.MIX_SCAN, "扫码保存", PERM_SAVE);
        Object raw = body.get("行id");
        long id = raw instanceof Number n ? n.longValue() : 0L;
        if (id <= 0) throw new IllegalArgumentException("请提供要撤回的记录行");
        Map<String, Object> out = new LinkedHashMap<>();
        long expected = body.get("称量id") instanceof Number n ? n.longValue() : 0L;
        out.put("删除行数", mix.undoScan(id, expected, currentUser()));
        return ApiResult.ok(out);
    }

    /**
     * 提交本锅。生成 PL 记录号并关联工单行的混料主单。
     *
     * @param body {工单号, 工单行号}
     */
    @PostMapping("/save")
    public ApiResult<Map<String, Object>> save(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.MIX_SCAN, "扫码保存", PERM_SAVE);
        return ApiResult.ok(mix.saveDoc(body, currentUser()));
    }

    /**
     * 记一次打印(保存后自动打印 / 补打印 / 电脑端「混料记录」点打印都走这里):{@code asp_print + 1}。
     *
     * <p>权限与 {@code GET /doc} 对齐(2026-12-07 用户口径「混料记录不是要导出,而是要打印」):
     * 电脑端「混料记录」选一张单按「打印」,打的是同一张《成型配料记录》——
     * 能看这张纸({@code WO_MIXING_LIST} view)**或**能打混料单({@code MIX_SCAN} print)任一个即可。
     * 只有记录查看权、没有扫码作业权的岗位,不该因为缺 {@code print} 词让「打印次数」永远停在 0。
     *
     * @param body {单据编号}
     */
    @PostMapping("/printed")
    public ApiResult<Map<String, Object>> printed(@RequestBody Map<String, Object> body) {
        if (!perm.hasAnyPerm(PANEL, "view") && !perm.hasAnyPerm(PagePanelRegistry.MIX_SCAN, PERM_PRINT))
            throw new org.springframework.security.access.AccessDeniedException("仅该面板「打印」权限的指定人员可操作");
        Object raw = body.get("单据编号");
        String no = raw == null ? "" : String.valueOf(raw).trim();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        out.put("打印次数", mix.markPrinted(no));
        return ApiResult.ok(out);
    }

    private static String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "" : auth.getName();
    }
}
