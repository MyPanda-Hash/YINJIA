package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.SupplierPortalService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 供应商门户接口(2026-10-24)。
 *
 * <pre>
 *  供应商端(只认"当前登录账号绑定的是哪个供应商",前端传的供应商编码一律不采信):
 *    GET  /portal/me                       → { supplierCode, supplierName, userName, realName, factory }
 *    GET  /portal/orders                   → 采购订单清单(分页/关键词/日期/只看未关闭)
 *    GET  /portal/order?docNo=…            → 单张订单(头 + 明细行;按 单据号+供应商编码 双过滤)
 *    POST /portal/print                    → 打印留痕(同样先核归属)
 *  管理端(管理员 ∪ 组织架构授权了「配置供应商账号」的账号,统一走 requireAccountConfig):
 *    GET  /accounts/permission           → { canConfig } 前端入口显隐
 *    GET  /accounts                      → 供应商账号列表
 *    GET  /accounts/overview               → 顶部统计
 *    GET  /suppliers?keyword=              → 供应商档案下拉
 *    POST /accounts/save                   → 新建/修改(同事务写 yj_supplier_account + yj_user)
 *    DELETE /accounts/{id}                 → 删除
 * </pre>
 *
 * <p>鉴权三层同源:① {@code SupplierPortalGuardFilter} —— 供应商会话的 /api 请求只放行本控制器
 * (其余全部 403,这是"没有别的权限"的硬闸门);② 各方法内的 {@code requireSupplier()}/requireAdmin;
 * ③ SQL 里的 {@code 供应商编码 = ?}(数据隔离)。
 */
@RestController
@RequestMapping("/api/supplier/portal")
public class SupplierPortalController {

    private final SupplierPortalService portal;
    /** 内部账号看「历史送货单打印」页要面板查看权(与菜单入口同源,2026-12-15) */
    private final com.yinjia.mes.service.PanelPermissionService perm;
    /** 按送货单打材料码:登记逻辑在 PuLabelService(与「打印材料码」同一个服务) */
    private final com.yinjia.mes.service.PuLabelService puLabel;
    /** 历史送货单页面「补打送货单」:原样重打无金额打印记录(PuPrintService) */
    private final com.yinjia.mes.service.PuPrintService puPrint;

    public SupplierPortalController(SupplierPortalService portal,
                                    com.yinjia.mes.service.PanelPermissionService perm,
                                    com.yinjia.mes.service.PuLabelService puLabel,
                                    com.yinjia.mes.service.PuPrintService puPrint) {
        this.portal = portal;
        this.perm = perm;
        this.puLabel = puLabel;
        this.puPrint = puPrint;
    }

    // ============ 供应商端 ============

    /** 我是谁(供应商端首屏用来显示"供应商编码 + 名称") */
    @GetMapping("/me")
    public ApiResult<Map<String, Object>> me() {
        String code = portal.currentSupplierCode();
        if (code == null || code.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("当前账号不是供应商账号,无法使用供应商门户");
        }
        String user = SecurityContextHolder.getContext().getAuthentication() == null ? ""
                : SecurityContextHolder.getContext().getAuthentication().getName();
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("supplierCode", code);
        out.put("supplierName", portal.supplierName(code));
        out.put("userName", user);
        out.put("realName", user);
        out.put("factory", com.yinjia.mes.config.DataSourceRouter.current());
        return ApiResult.ok(out);
    }

    /** 采购订单清单(只出本供应商的) */
    @GetMapping("/orders")
    public ApiResult<Map<String, Object>> orders(@RequestParam(required = false) String keyword,
                                                 @RequestParam(required = false) String start,
                                                 @RequestParam(required = false) String end,
                                                 @RequestParam(defaultValue = "false") boolean onlyOpen,
                                                 @RequestParam(defaultValue = "1") int pageNo,
                                                 @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResult.ok(portal.orders(keyword, start, end, onlyOpen, pageNo, pageSize));
    }

    /** 单张订单(头 + 明细) */
    @GetMapping("/order")
    public ApiResult<Map<String, Object>> order(@RequestParam String docNo) {
        return ApiResult.ok(portal.orderDetail(docNo));
    }

    // ============ 历史送货单打印(2026-12-15) ============
    // 用户口径:「供应商打印的时候,对应有个历史送货单打印……根据对应的送货单查找历史的送货单,
    //   然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单页面
    //   可以加一个勾选已打印材料码的过滤。」
    //   · GET  /deliveryNotes        送货单清单(供应商只出自己的;内部账号看全部,要 SUPPLIER_PU_ORDER 查看权)
    //   · GET  /deliveryNote?docNo=  一张送货单(头 + 行 + 已打材料码记录;canPrint = 还没打过)
    //   · POST /deliveryNote/labels  按这张送货单打材料码(**只能打一次**,每行填每箱数量)

    /** 历史送货单清单(onlyUnlabeled = 只看还没打过材料码的) */
    @GetMapping("/deliveryNotes")
    public ApiResult<Map<String, Object>> deliveryNotes(@RequestParam(required = false) String keyword,
                                                        @RequestParam(required = false) String start,
                                                        @RequestParam(required = false) String end,
                                                        @RequestParam(defaultValue = "false") boolean onlyUnlabeled,
                                                        @RequestParam(defaultValue = "1") int pageNo,
                                                        @RequestParam(defaultValue = "20") int pageSize) {
        requireDeliveryNoteView();
        return ApiResult.ok(portal.deliveries(keyword, start, end, onlyUnlabeled, pageNo, pageSize));
    }

    /** 一张历史送货单(头 + 行 + 已打材料码记录) */
    @GetMapping("/deliveryNote")
    public ApiResult<Map<String, Object>> deliveryNote(@RequestParam String docNo) {
        requireDeliveryNoteView();
        return ApiResult.ok(portal.deliveryDetail(docNo));
    }

    /**
     * 按这张送货单打材料码(2026-12-15 用户口径「只能打印一次,填写每箱数量后就能打印出来,
     * 并且可以正常作废。在打印材料码那里也有占位记录」)。
     * body = { docNo, prodDate?, lines: [{采购订单行id, 每箱数量}] }
     */
    @PostMapping("/deliveryNote/labels")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> deliveryNoteLabels(@RequestBody Map<String, Object> body) {
        requireDeliveryNoteView();
        // 2026-12-15 第二轮:支持**整批**(合单送货单一次落 N 张 MP 记录)—— docNos 数组优先,兼容单个 docNo
        List<String> docNos = new java.util.ArrayList<>();
        if (body.get("docNos") instanceof List<?> l) {
            for (Object o : l) if (o != null) docNos.add(String.valueOf(o).trim());
        }
        String single = body.get("docNo") == null ? "" : String.valueOf(body.get("docNo")).trim();
        if (docNos.isEmpty() && !single.isEmpty()) docNos.add(single);
        if (docNos.isEmpty()) throw new IllegalArgumentException("缺少送货单号");
        String prodDate = body.get("prodDate") == null ? "" : String.valueOf(body.get("prodDate"));
        List<Map<String, Object>> lines = new java.util.ArrayList<>();
        if (body.get("lines") instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) lines.add(new java.util.LinkedHashMap<>((Map<String, Object>) m));
        }
        return ApiResult.ok(puLabel.printFromDeliveries(docNos, prodDate, lines,
                SupplierPortalService.currentUserName()));
    }

    /**
     * 历史送货单打印页「补打送货单」(2026-12-26 用户口径):
     * 按选中的一张送货单(合并送货单 = 同一合并批次的 N 张 MP)原样重打,只累加打印次数。
     * body = { docNos:[...], copies?:1~50 }
     */
    @PostMapping("/deliveryNote/reprint")
    @SuppressWarnings("unchecked")
    public ApiResult<Map<String, Object>> deliveryNoteReprint(@RequestBody(required = false) Map<String, Object> body) {
        requireDeliveryNoteView();
        Map<String, Object> b = body == null ? Map.of() : body;
        List<String> docNos = new java.util.ArrayList<>();
        if (b.get("docNos") instanceof List<?> l) {
            for (Object o : l) if (o != null) docNos.add(String.valueOf(o).trim());
        }
        String single = b.get("docNo") == null ? "" : String.valueOf(b.get("docNo")).trim();
        if (docNos.isEmpty() && !single.isEmpty()) docNos.add(single);
        if (docNos.isEmpty()) throw new IllegalArgumentException("缺少送货单号");
        int copies = 1;
        Object raw = b.get("copies");
        if (raw != null && !String.valueOf(raw).isBlank()) {
            try {
                copies = Integer.parseInt(String.valueOf(raw).trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("补打份数格式不正确");
            }
            if (copies < 1 || copies > 50) throw new IllegalArgumentException("补打份数应在 1~50 之间");
        }
        return ApiResult.ok(puPrint.reprintDeliveryNote(docNos,
                SupplierPortalService.currentUserName(), copies, portal.currentSupplierCode()));
    }

    /**
     * 历史送货单打印页的查看/打码闸门(2026-12-15):
     * <ul>
     *   <li>供应商会话:数据范围由 {@link SupplierPortalService} 按登录态编码强制过滤(猜别人的单号也取不到);</li>
     *   <li>内部账号:要「供应商采购打印」面板的查看权(与菜单入口同源);</li>
     *   <li>停用中的供应商账号:直接拒(与门户其它接口一致)。</li>
     * </ul>
     */
    private void requireDeliveryNoteView() {
        String code = portal.currentSupplierCode();
        if (code == null) {
            perm.requirePanelView(com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE);
            return;
        }
        if (code.isEmpty()) {
            throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用,请联系采购部");
        }
    }

    /** 打印留痕(谁、何时、打了哪张单) */
    @PostMapping("/print")
    public ApiResult<Void> print(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String docNo = body == null || body.get("docNo") == null ? "" : String.valueOf(body.get("docNo")).trim();
        if (docNo.isEmpty()) throw new IllegalArgumentException("缺少单据编号");
        portal.recordPrint(docNo, clientIp(request));
        return ApiResult.ok(null);
    }

    // ============ 供应商采购打印·日期范围(2026-12-07) ============
    // 用户口径:供应商可以在这上面只看到某个时间段的单据(默认 2026-01-01 至今),
    // 每家供应商在全局默认基础上可单独改并保存记忆。
    //   · /pref        当前会话生效值(供应商 = 自己的覆盖 → 全局默认;内部账号 = 全局默认)
    //   · POST /pref   供应商保存自己的覆盖(内部账号 403)
    //   · /defaults    全局默认(只有「配置供应商账号」权限能读写,与账号维护同一条闸门)

    /** 当前会话生效的打印日期范围 */
    @GetMapping("/pref")
    public ApiResult<Map<String, Object>> datePref() {
        return ApiResult.ok(portal.datePref());
    }

    /** 供应商保存自己的日期范围覆盖(存到自己账号) */
    @PostMapping("/pref")
    public ApiResult<Map<String, Object>> saveDatePref(@RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(portal.saveDatePref(
                b.get("dateFrom") == null ? "" : String.valueOf(b.get("dateFrom")),
                b.get("dateTo") == null ? "" : String.valueOf(b.get("dateTo"))));
    }

    /** 全局默认日期范围(供应商权限配置页) */
    @GetMapping("/defaults")
    public ApiResult<Map<String, Object>> dateDefaults() {
        portal.requireAccountConfig();
        return ApiResult.ok(portal.globalDateDefaults());
    }

    /** 保存全局默认日期范围(供应商权限配置页);最高超额比例设置已下线(2026-12-22,请求里的 overRatio 一律忽略) */
    @PostMapping("/defaults")
    public ApiResult<Map<String, Object>> saveDateDefaults(@RequestBody(required = false) Map<String, Object> body) {
        portal.requireAccountConfig();
        Map<String, Object> b = body == null ? Map.of() : body;
        return ApiResult.ok(portal.saveGlobalDateDefaults(
                b.get("dateFrom") == null ? "" : String.valueOf(b.get("dateFrom")),
                b.get("dateTo") == null ? "" : String.valueOf(b.get("dateTo"))));
    }

    // ============ 管理端:供应商账号维护 ============
    // 2026-10-25 用户口径「不只是管理员可以来配置,需要能够通过组织架构添加可以配置的账号」:
    //   **管理员 ∪ 组织架构里给该角色勾了「供应商权限配置 · 配置供应商账号」的账号** 都能进;
    //   判据统一走 SupplierPortalService.requireAccountConfig()(逐请求现查 yj_role_panel,收回立即生效)。

    /** 本账号能不能配置供应商账号(前端入口显隐用;真闸门是各写接口里的 requireAccountConfig) */
    @GetMapping("/accounts/permission")
    public ApiResult<Map<String, Object>> accountPermission() {
        return ApiResult.ok(Map.of("canConfig", portal.canConfigAccounts()));
    }

    @GetMapping("/accounts/overview")
    public ApiResult<Map<String, Object>> overview() {
        portal.requireAccountConfig();
        return ApiResult.ok(portal.overview());
    }

    @GetMapping("/accounts")
    public ApiResult<List<Map<String, Object>>> accounts(@RequestParam(required = false) String keyword,
                                                         @RequestParam(required = false) String supplierCode) {
        portal.requireAccountConfig();
        return ApiResult.ok(portal.accounts(keyword, supplierCode));
    }

    /** 供应商档案下拉(dm_gf);供应商权限配置页选供应商用 */
    @GetMapping("/suppliers")
    public ApiResult<List<Map<String, Object>>> suppliers(@RequestParam(required = false) String keyword) {
        portal.requireAccountConfig();
        return ApiResult.ok(portal.suppliers(keyword));
    }

    @PostMapping("/accounts/save")
    public ApiResult<Void> saveAccount(@RequestBody Map<String, Object> body) {
        portal.requireAccountConfig();
        portal.saveAccount(body == null ? Map.of() : body);
        return ApiResult.ok(null);
    }

    @DeleteMapping("/accounts/{id}")
    public ApiResult<Void> deleteAccount(@PathVariable int id) {
        portal.requireAccountConfig();
        portal.deleteAccount(id);
        return ApiResult.ok(null);
    }

    private static String clientIp(HttpServletRequest request) {
        String fwd = request.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return request.getRemoteAddr();
    }
}
