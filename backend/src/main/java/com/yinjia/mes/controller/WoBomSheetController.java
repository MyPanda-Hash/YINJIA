package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PagePanelRegistry;
import com.yinjia.mes.service.PanelPermissionService;
import com.yinjia.mes.service.WoBomSheetService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
import java.util.concurrent.ConcurrentHashMap;

/**
 * 工单物料表(组装 / 混料)的只读查询 + 打印入口(2026-12-11)。
 *
 * <p>方案:`docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md`;
 * 实现契约(接口/纸面载荷/数量口径):`docs/development/工单物料表扫码与打印-20261211.md`。
 *
 * <h3>这个 Controller 只做四件事</h3>
 * <ol>
 *   <li>{@code GET /lines} —— 按工单号(+可选行号)列出**有效**工单行(手机多行时让人选);</li>
 *   <li>{@code GET /preview} —— 出一张物料表的预览:{@code 纸面}(标题/抬头/列定义) + {@code 明细}
 *       + {@code 预览标识}(取数全在 {@link WoBomSheetService},这里不拼任何 SQL);</li>
 *   <li>{@code POST /print} —— <b>手机</b>:入打印站点队列({@code 目标=station});
 *       <b>电脑</b>:回经校验的纸面,由浏览器本机出纸({@code 目标=local});</li>
 *   <li>打印前**校验预览标识**(方案 §3「打印时校验当前预览标识」)。</li>
 * </ol>
 *
 * <h3>权限(方案 §3)</h3>
 * <ul>
 *   <li>页面级虚拟面板 {@link PagePanelRegistry#WO_BOM_SHEET}:读 = {@code view},打印 = {@code print};</li>
 *   <li>「打印入口按请求来源在服务端验权」⇒ 本页<a>不</a>借 {@code PRINT_STATION} 的查看权:
 *       手机只被授了物料表的角色也能打;站点的开关/类型/纸型仍在 {@code /px/print/station} 上按
 *       {@code PRINT_STATION} 的 config 词管理。</li>
 * </ul>
 *
 * <h3>写什么库</h3>
 * 只写**打印任务**(入队走 {@code PrintStationController.enqueueFor} → {@code yj_print_task})。
 * 不碰工单、不碰清单、不碰领料单据与库存 —— 验收口径要求打印前后领料单/号池/库存流水零增量。
 */
@RestController
@RequestMapping("/api/px/woBomSheet")
public class WoBomSheetController {

    private static final Logger log = LoggerFactory.getLogger(WoBomSheetController.class);
    private static final String PANEL = PagePanelRegistry.WO_BOM_SHEET;
    /** 站点订阅键:组装物料表 / 混料物料表(与 {@code PrintStationController.PRINT_TYPES} 逐字一致) */
    private static final String TYPE_ASM = "WO_ASM_BOM_SHEET";
    private static final String TYPE_MIX = "WO_MIX_BOM_SHEET";

    /**
     * 重复点击保护窗口(毫秒)。方案 §4:「重复点击时保持同一次请求」——
     * 同一账号在 6 秒内对同一工单行/同一清单类型/同一份清单点两次「打印」,
     * 第二次直接回第一次的结果,不再入队(否则现场连点就出两张纸,而任务队列本身并不去重)。
     */
    private static final long DEDUPE_MS = 6_000L;
    /** 去重表上限(到量就整表清空 —— 只值几秒,不需要精细回收) */
    private static final int DEDUPE_MAX = 512;

    /** key = 账号|工单号|行号|类型|半成品|预览标识 → 上一次的入队结果 */
    private record Hit(Map<String, Object> result, long at) { }

    private final ConcurrentHashMap<String, Hit> recent = new ConcurrentHashMap<>();

    private final WoBomSheetService service;
    private final PrintStationController printStation;
    private final PanelPermissionService perm;

    public WoBomSheetController(WoBomSheetService service, PrintStationController printStation,
                                PanelPermissionService perm) {
        this.service = service;
        this.printStation = printStation;
        this.perm = perm;
    }

    // ═══════════════════════════ 查询 ═══════════════════════════

    /**
     * 按工单号(+可选行号)取有效工单行。
     *
     * @param orderNo 工单号(手机扫工单码解析出来的 pl_no / 电脑页输入)
     * @param lineNo  工单行号;不传/0 = 全部行(手机据此列出行选择,电脑页也可以整单列)
     * @return {@code { list: [{行id, 工单号, 工单行号, 产品编码, 产品名称, 产品规格, 排产数量}] }}
     */
    @GetMapping("/lines")
    public ApiResult<Map<String, Object>> lines(@RequestParam(required = false) String orderNo,
                                                @RequestParam(required = false) Integer lineNo) {
        perm.requirePanelView(PANEL);
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> rows = service.lineViews(orderNo, lineNo == null ? 0 : lineNo);
        out.put("list", rows);
        // 给页面一句人话(空列表时直接显示,不必前端再拼一遍)
        out.put("说明", rows.isEmpty() ? "没有找到这张工单的有效行(可能已作废,请核对二维码)" : "");
        return ApiResult.ok(out);
    }

    /**
     * 预览一张物料表(= 即将出纸的内容)。
     *
     * @param orderNo  工单号
     * @param lineNo   工单行号(0 = 本单只有一行时自动用它;多行则要求先选,不会替你猜)
     * @param kind     {@code 组装} / {@code 混料}(空 = 组装,与页面默认页签一致)
     * @param semiCode 混料表要打的半成品编码(空 = 本行只有一个半成品时自动)
     * @return 见实现文件 §二 的契约;{@code 可打印=false} 时 {@code 提示} 是给人看的原因
     */
    @GetMapping("/preview")
    public ApiResult<Map<String, Object>> preview(@RequestParam(required = false) String orderNo,
                                                  @RequestParam(required = false) Integer lineNo,
                                                  @RequestParam(required = false) String kind,
                                                  @RequestParam(required = false) String semiCode) {
        perm.requirePanelView(PANEL);
        WoBomSheetService.Line line = service.lineOf(orderNo, lineNo == null ? 0 : lineNo);
        return ApiResult.ok(service.preview(line, kind, semiCode));
    }

    // ═══════════════════════════ 打印 ═══════════════════════════

    /**
     * 打印(方案 §4 的三条通道里的两条)。
     *
     * <p>为什么不复用 {@code /px/print/enqueue}:那条要求「自动打印」({@code PRINT_STATION})的查看权,
     * 而车间账号只需要物料表的权。这里验自己的 {@code print} 词,再调
     * {@link PrintStationController#enqueueFor} 走**同一套**派单/缓存/回执。
     *
     * @param body {工单号, 工单行号, 清单类型?, 半成品编码?, 预览标识?, 目标?:station|local}
     *             {@code 目标}缺省 = station(手机);电脑端传 local 拿纸面自己打。
     * @return station = 入队结果(与 {@code /px/print/enqueue} 同构);
     *         local = {@code {标题, 纸面, 明细, 工单, 清单类型, 预览标识}}(交给 printChannel 出纸)
     */
    @PostMapping("/print")
    public ApiResult<Map<String, Object>> print(@RequestBody Map<String, Object> body) {
        perm.requirePanelView(PANEL);
        perm.requireAnyPerm(PANEL, "打印", "print");

        String woNo = str(body.get("工单号"));
        int lineNo = toInt(body.get("工单行号"));
        String kind = str(body.get("清单类型"));
        String semiCode = str(body.get("半成品编码"));
        String token = str(body.get("预览标识"));
        boolean local = "local".equalsIgnoreCase(str(body.get("目标")));

        WoBomSheetService.Line line = service.lineOf(woNo, lineNo);
        // 🔴 服务端**重算**一遍再比:现场预览到点打印之间清单可能被改了(混料清单重新归档 /
        //   组装 BOM 换版本 / 排产数量调整)⇒ 打出去的纸必须与刚确认的那一张一致。
        //   顺带也保证"客户端传上来的纸面"不被信任 —— 入队用的永远是服务端这一份。
        Map<String, Object> now = service.preview(line, kind, semiCode);
        if (!Boolean.TRUE.equals(now.get("可打印"))) {
            throw new IllegalStateException(str(now.get("提示")).isEmpty()
                    ? "当前没有可打印的物料表" : str(now.get("提示")));
        }
        if (!token.isEmpty() && !token.equals(str(now.get("预览标识")))) {
            throw new IllegalStateException("物料清单在预览之后有变更,请重新预览确认后再打印");
        }

        Map<String, Object> sheet = asMap(now.get("纸面"));
        String type = isMix(kind) ? TYPE_MIX : TYPE_ASM;

        if (local) {
            // 电脑端本机打印:回纸面给浏览器,由 core/panel/printChannel 出纸(不进队列、不占打印电脑)
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("标题", str(sheet.get("标题")).isEmpty() ? "物料表" : str(sheet.get("标题")));
            out.put("清单类型", isMix(kind) ? WoBomSheetService.KIND_MIX : WoBomSheetService.KIND_ASM);
            out.put("纸面", sheet);
            out.put("明细", now.get("明细"));
            out.put("工单", now.get("工单"));
            out.put("预览标识", str(now.get("预览标识")));
            return ApiResult.ok(out);
        }

        String key = currentUserName() + "|" + line.woNo() + "|" + line.lineNo() + "|" + type
                + "|" + str(asMap(now.get("半成品")).get("编码")) + "|" + str(now.get("预览标识"));
        long nowMs = System.currentTimeMillis();
        Hit prev = recent.get(key);
        if (prev != null && nowMs - prev.at() < DEDUPE_MS) {
            // 连点 / 断网重试:回上一次那张任务(「保持同一次请求」),不再入队
            Map<String, Object> again = new LinkedHashMap<>(prev.result());
            again.put("重复请求", true);
            return ApiResult.ok(again);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("类型", type);
        payload.put("标题", str(sheet.get("标题")));
        payload.put("工单号", line.woNo());
        payload.put("工单行号", line.lineNo());
        payload.put("产品名称", line.productName());
        payload.put("规格型号", line.spec());
        payload.put("纸面", sheet);
        payload.put("明细", now.get("明细"));
        payload.put("来源", "woBomSheet");

        Map<String, Object> result = printStation.enqueueFor(payload);
        if (Boolean.TRUE.equals(result.get("queued"))) {
            if (recent.size() > DEDUPE_MAX) recent.clear();
            recent.put(key, new Hit(new LinkedHashMap<>(result), nowMs));
            log.info("工单物料表入队 {}-{} {} task={}", line.woNo(), line.lineNo(),
                    isMix(kind) ? "混料" : "组装", result.get("taskId"));
        }
        return ApiResult.ok(result);
    }

    // ═══════════════════════════ 小工具 ═══════════════════════════

    private static boolean isMix(String kind) {
        String k = str(kind);
        return WoBomSheetService.KIND_MIX.equals(k) || "MIX".equalsIgnoreCase(k);
    }

    /** 宽松取 Map(空/类型不符 → 空 Map,免得到处判空炸 NPE) */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object v) {
        if (v instanceof Map<?, ?> m) {
            Map<String, Object> out = new LinkedHashMap<>();
            for (Map.Entry<?, ?> e : m.entrySet()) out.put(String.valueOf(e.getKey()), e.getValue());
            return out;
        }
        return new LinkedHashMap<>();
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static int toInt(Object v) {
        if (v instanceof Number n) return n.intValue();
        try {
            return v == null ? 0 : Integer.parseInt(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private String currentUserName() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : "system";
    }
}
