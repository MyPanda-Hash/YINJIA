package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.SemiPickService;
import com.yinjia.mes.service.SemiPrintService;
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
 * 手机扫码 · **半成品打印**与**半成品领料**的接口(2026-12-05,新增)。
 *
 * <h3>用户口径(原话)</h3>
 * 「① 半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
 *   也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。
 *   ② 半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
 *   就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」
 *
 * <h3>端点一览</h3>
 * <pre>
 *  半成品打印(页面码 SEMI_PRINT;写词 weigh / print)
 *   GET  /api/px/semi/print/open     未打印:还没称重 / 还有件没打标签
 *   GET  /api/px/semi/print/docs     已打印:有件且每件都打过
 *   GET  /api/px/semi/print/doc      一张单:混料抬头 + 已称的件
 *   POST /api/px/semi/print/append   追加一秤净重
 *   POST /api/px/semi/print/undoLast 撤回未提交的最后一秤
 *   POST /api/px/semi/print/weigh    称重提交(这一单唯一一件成品;第二件拒绝)
 *   POST /api/px/semi/print/undo     撤回一件(未领走的才允许)
 *   POST /api/px/semi/print/printed  记一次标签打印(件 asp_print + 1)
 *  半成品领料(页面码 SEMI_PICK;写词 pick)
 *   POST /api/px/semi/pick/scan      扫标签 → 这一件的身份(匹配不到也不拦)
 *   POST /api/px/semi/pick/submit    提交领走 → 生成一张领料记录(BLL…)
 *   GET  /api/px/semi/pick/today     今天的领料记录
 * </pre>
 *
 * <p>⚠ 两个页面码都在 {@link PagePanelRegistry} 里,读接口要 {@code view}、写接口要各自的动作词
 * ({@code weigh}/{@code print}/{@code pick})—— 现场可以"只让称重不让打纸",也可以"只让领不让称"。
 */
@RestController
@RequestMapping("/api/px/semi")
public class SemiController {

    private static final String PERM_WEIGH = "weigh";
    private static final String PERM_PRINT = "print";
    private static final String PERM_PICK = "pick";

    private final SemiPrintService print;
    private final SemiPickService pick;
    private final PanelPermissionService perm;

    public SemiController(SemiPrintService print, SemiPickService pick, PanelPermissionService perm) {
        this.print = print;
        this.pick = pick;
        this.perm = perm;
    }

    // ══════════════════ 半成品打印 ══════════════════

    /**
     * **未打印**组:还没称过一件,或者有件没打标签的混料单。
     *
     * @param keyword 可选:混料单号 / 工单号 / 产品编码 / 产品名称
     * @param days    可选:只看最近多少天(默认 30)
     */
    @GetMapping("/print/open")
    public Map<String, Object> printOpen(@RequestParam(required = false) String keyword,
                                         @RequestParam(required = false, defaultValue = "30") int days) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        List<Map<String, Object>> list = print.openDocs(keyword, days);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    /** **已打印**组:有件且每件都打过标签(补打印也从这一组点进去) */
    @GetMapping("/print/docs")
    public Map<String, Object> printDone(@RequestParam(required = false) String keyword,
                                         @RequestParam(required = false, defaultValue = "30") int days) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        List<Map<String, Object>> list = print.doneDocs(keyword, days);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    /**
     * 一张单:混料单抬头 + 已称的件(混料提交后自动跳进来的就是这一页)。
     *
     * @param docNo 混料单号(PL…)
     */
    @GetMapping("/print/doc")
    public ApiResult<Map<String, Object>> printDoc(@RequestParam String docNo) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PRINT);
        return ApiResult.ok(print.docOf(docNo));
    }

    @PostMapping("/print/append")
    public ApiResult<Map<String, Object>> append(@RequestBody Map<String,Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT, "称重", PERM_WEIGH);
        return ApiResult.ok(print.append(body, currentUser()));
    }

    @PostMapping("/print/undoLast")
    public ApiResult<Map<String, Object>> undoLast(@RequestBody Map<String,Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT, "称重", PERM_WEIGH);
        return ApiResult.ok(print.undoLast(body, currentUser()));
    }

    /** 校验末秤并累计本锅，最终只生成一件。 */
    @PostMapping("/print/weigh")
    public ApiResult<Map<String, Object>> weigh(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT, "称重", PERM_WEIGH);
        return ApiResult.ok(print.weigh(body, currentUser()));
    }

    /**
     * 重新过秤(称错重量):只删**还没被半成品领料领走**的那一件。
     *
     * @param body {行id}
     */
    @PostMapping("/print/undo")
    public ApiResult<Map<String, Object>> undoPiece(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT, "称重", PERM_WEIGH);
        Object raw = body.get("行id");
        long id = raw instanceof Number n ? n.longValue() : 0L;
        if (id <= 0) throw new IllegalArgumentException("请提供要撤回的那一件");
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("删除行数", print.undoPiece(id, currentUser()));
        return ApiResult.ok(out);
    }

    /**
     * 记一次标签打印(补打印也算):该件 {@code asp_print + 1}。
     *
     * @param body {行id}
     */
    @PostMapping("/print/printed")
    public ApiResult<Map<String, Object>> printed(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PRINT, "打印标签", PERM_PRINT);
        Object raw = body.get("行id");
        long id = raw instanceof Number n ? n.longValue() : 0L;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", id);
        out.put("打印次数", print.markPrinted(id));
        return ApiResult.ok(out);
    }

    // ══════════════════ 半成品领料 ══════════════════

    /**
     * 扫半成品标签 → 这一件的身份(重量/混料单号从半成品打印记录里带过来)。
     *
     * <p>码里带的第 3 段数值(数量或重量)会用于**精确挑那一件**:同一批次打了多件时,
     * 扫哪张标签就领哪一件;第 3 段没有/对不上则退回"同批次最早未领"。
     *
     * <p>匹配不到**不拦**:仍然回一份"可提交"的行,只是 `匹配=false`,由页面黄条提示。
     *
     * @param body {编码, 批次号?, 重量?, 二维码内容?}  重量 = 码里第 3 段的数值
     */
    @PostMapping("/pick/scan")
    public ApiResult<Map<String, Object>> pickScan(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PICK);
        String code = body.get("编码") == null ? "" : String.valueOf(body.get("编码"));
        String batch = body.get("批次号") == null ? "" : String.valueOf(body.get("批次号"));
        String raw = body.get("二维码内容") == null ? "" : String.valueOf(body.get("二维码内容"));
        Object w = body.get("重量");
        double weight = w instanceof Number n ? n.doubleValue()
                : (w == null || String.valueOf(w).isBlank() ? 0d : parseDouble(String.valueOf(w)));
        return ApiResult.ok(pick.scan(code, batch, weight, raw));
    }

    private static double parseDouble(String s) {
        try {
            return Double.parseDouble(s.replaceAll("[^\\d.\\-]", "").trim());
        } catch (RuntimeException e) {
            return 0d;
        }
    }

    /**
     * **提交领走**:生成一张半成品领料记录并回填件上的领料单号(不做库存过账)。
     *
     * @param body {明细:[{打印记录id?, 半成品编码, 半成品名称?, 规格型号?, 计量单位?, 批次号?, 重量?, 二维码内容?}]}
     */
    @PostMapping("/pick/submit")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> pickSubmit(@RequestBody Map<String, Object> body) {
        perm.requireAnyPerm(PagePanelRegistry.SEMI_PICK, "扫码领走", PERM_PICK);
        Object raw = body.get("明细");
        List<Map<String, Object>> lines = raw instanceof List<?> list
                ? (List<Map<String, Object>>) list : List.of();
        return ApiResult.ok(pick.submit(lines, currentUser()));
    }

    /**
     * 今天(或指定日期)已提交的领料记录 —— 提交后现场核对"刚才领了什么"。
     *
     * @param date yyyy-MM-dd(空 = 今天)
     */
    @GetMapping("/pick/today")
    public Map<String, Object> pickToday(@RequestParam(required = false) String date) {
        perm.requirePanelView(PagePanelRegistry.SEMI_PICK);
        List<Map<String, Object>> list = pick.todayDocs(date);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("条数", list.size());
        return out;
    }

    private static String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "" : auth.getName();
    }
}
