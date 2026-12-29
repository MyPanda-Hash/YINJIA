package com.yinjia.mes.config;

import com.yinjia.mes.service.SupplierPortalService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * 供应商会话收口闸门(2026-10-24)。
 *
 * <p>用户口径:「供应商可以通过登录供应商配置的账号登录进来,<b>只能看到供应商采购打印面版
 * (和对应供应商编码的数据)</b>……<b>没有别的权限</b>。」
 *
 * <p>前端把菜单树裁到只剩一条并**不能**算数 —— 拿到令牌直接调 /api/px/* 照样能读任意面板。
 * 故在过滤器层做**默认拒绝**:只要当前登录账号落在 {@code yj_supplier_account} 里(供应商会话),
 * 除少数几条"任何登录人都需要"的只读接口外,**全部 /api 请求一律 403**。
 * 放行清单刻意写死、不含任何业务面板接口:
 * <ul>
 *   <li>{@code /api/supplier/portal/*} —— 供应商门户自己的接口(内部再做 requireSupplier + 供应商编码过滤);</li>
 *   <li>{@code /api/auth/logout}、{@code /api/auth/changePassword} —— 退出与自助改密;</li>
 *   <li>{@code /api/auth/perms}、{@code /api/auth/userinfo} —— 会话身份与权限清单
 *       (前端启动时据此重建供应商菜单;内网部署下不是敏感面);</li>
 *   <li>{@code /api/locale/*} —— 语言包(任何登录人都要);</li>
 *   <li>{@code /api/base/factory/list} —— 账套清单(登录页与顶栏显示用,不含业务数据)。</li>
 * </ul>
 *
 * <p>为什么是 Filter 而不是在 PermissionService 里加判断:供应商会话要挡的是**所有**入口
 * (PxController/ReportController/StockController/… 几十个控制器,将来还会加新的),
 * 逐个加判断必然漏;这里按"身份"一刀切,新增的接口**默认对供应商不可见**,不需要回头登记。
 *
 * <p>性能:每个需要认证的请求一次查询，同时验证内部和供应商账号。停用/改绑立即生效
 * —— 不必等令牌过期,也不必维护一份会长歪的缓存。
 *
 * <p>顺序:`@Order(0)` 使其排在 Spring Security 过滤器链(默认 -100 区间之后)之前被注册;
 * 此时 {@link JwtAuthFilter} 已把身份与账套路由放好 —— 与 {@code @Order(-1)} 的注册过滤器同一保证,
 * 单测里也按"先 JwtAuthFilter 再本过滤器"的顺序调用。
 */
@Component
@Order(0)
public class SupplierPortalGuardFilter extends OncePerRequestFilter {

    private final SupplierPortalService portal;

    public SupplierPortalGuardFilter(SupplierPortalService portal) {
        this.portal = portal;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String path = request.getRequestURI() == null ? "" : request.getRequestURI();
        if (!path.startsWith("/api/") && !path.equals("/api")) {
            chain.doFilter(request, response);   // 静态资源/页面照常
            return;
        }
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken
                || "OPTIONS".equals(request.getMethod()) || PUBLIC_PATHS.contains(path)) {
            chain.doFilter(request, response);   // 未登录:交给 SecurityConfig 的 permitAll / 401 规则
            return;
        }
        String supplierCode;
        try {
            supplierCode = portal.supplierCodeOf(auth.getName());
        } catch (RuntimeException e) {
            logger.warn("账号状态查询失败 " + DiagnosticLog.trace(e));
            deny(response, 503, 503, "服务暂时不可用");
            return;
        }
        if ("".equals(supplierCode)) {
            deny(response, 401, 401, "账号已停用或不存在");
            return;
        }
        if (supplierCode == null) {
            chain.doFilter(request, response);   // 内部账号:照旧
            return;
        }
        if (allowed(path, request)) {
            chain.doFilter(request, response);
            return;
        }
        deny(response, 200, 403, "供应商账号仅可使用「供应商采购打印」,无其它权限");
    }

    // 与 SecurityConfig 的公开接口一致。工厂选择、重登和网关上报不依赖旧账号状态。
    private static final java.util.Set<String> PUBLIC_PATHS = java.util.Set.of(
            "/api/auth/login", "/api/base/factory/list", "/api/locale/list", "/api/locale/dict",
            "/api/dc/ingest", "/api/dc/ingest/text", "/api/dc/heartbeat");

    /** 供应商会话唯一放行清单(全是只读/自身接口,永不含写接口) */
    private static boolean allowed(String path, jakarta.servlet.http.HttpServletRequest request) {
        if (path.startsWith("/api/supplier/portal/")) return true;
        // 2026-10-25 用户口径「供应商打印面版的前端要与采购订单一致。只是显示和权限不一样」:
        // 供应商端直接渲染**采购订单面板**(PanelxList),它靠这一条接口取列表。
        // 放行的代价由 QueryService.enforceSupplierScope 兜住 —— 服务端用登录态认定的供应商编码
        // **覆盖**前端条件,且只认 PU_ORDER;前端传什么、传不传都不影响结果。其余面板接口仍一律 403。
        if (path.equals(com.yinjia.mes.service.QueryService.PANEL_LIST_PATH)) return true;
        // 同上:面板元数据配置(工具栏按钮组/明细页签/字段)。只读元数据,不含业务数据 ——
        // 不放行则供应商端缺「打印」组,与采购订单长得不一样;放行后业务数据仍受范围过滤约束。
        if (path.equals(com.yinjia.mes.service.QueryService.PANEL_CONFIG_PATH)
                && com.yinjia.mes.service.QueryService.SUPPLIER_PANEL_CODE.equals(request.getParameter("panelCode"))) return true;
        // 同上:单张单据详情(纸质单打印/明细预览取「头+行」)。逐单归属核对在
        // PxController.getFormDescriptor → QueryService.supplierMayReadDoc(别人的单一律 403)。
        if (path.equals(com.yinjia.mes.service.QueryService.FORM_DESCRIPTOR_PATH)) return true;
        // 材料码打印(2026-10-29 用户报障「供应商登录打印材料码时,直接就显示打印成功了,没有和采购订单一样有弹窗」):
        // 供应商的「打印」组里有「打印材料码」,它必须先开弹窗填批次号、再登记落库 ——
        // 这两步走的正是下面两条 /px/puLabel/*。不放行 ⇒ 弹窗取数/登记全 403,界面只剩一句"打印成功"。
        // 归属核对在 PxController.requireMaterialLabelAccess(只认自己供应商的采购订单,别人的一律 403)。
        if (path.equals("/api/px/puLabel/dialog")) return true;
        if (path.equals("/api/px/puLabel/print")) return true;
        // 批次号锁定查询(只读):供应商面板打开单据时问一次,决定「批次号」是否只读
        if (path.equals("/api/px/puLabel/batchLock")) return true;
        // 重打 / 作废(2026-10-29 用户报障「打印材料码的时候作废和重打,都有问题,
        // 作废显示成功,时间没有变化,重打就是报错 undefined」):
        // 弹窗的「已打印记录」表格里就有这两颗按钮,客户自己打的码自然要能自己重打/作废
        // (作废=预约量释放回余量)。**不放行 ⇒ 403,而前端 unwrap 不抛错 ⇒ 界面还显示"成功"**,
        // 于是表现为"作废成功但记录没变、重打报 undefined"。
        // 归属核对在 PxController:同样是 requireMaterialLabelAccess(只能动自己订单下的打印单)。
        if (path.equals("/api/px/puLabel/reprint")) return true;
        if (path.equals("/api/px/puLabel/void")) return true;
        // 采购订单报表打印记录(2026-11-07):供应商的「打印」组里同样有 打印采购订单 / 打印订单无金额,
        // 弹窗要读「已打印记录」、每次打印要落快照,记录里还有「重打 / 作废」两颗按钮。
        // 这四条不放行 ⇒ 供应商端打印不能用记录、重打/作废全 403(与上一版材料码同款坑)。
        // 归属核对在 PxController.requirePrintRecordAccess(ByPrintDoc):只认自己供应商的订单/记录。
        if (path.equals("/api/px/puPrint/records")) return true;
        if (path.equals("/api/px/puPrint/print")) return true;
        if (path.equals("/api/px/puPrint/reprint")) return true;
        if (path.equals("/api/px/puPrint/void")) return true;
        // 点记录行看明细(2026-11-09):只读快照行,归属核对在 PxController.requirePrintRecordRead
        if (path.equals("/api/px/puPrint/lines")) return true;
        if (path.equals("/api/px/puPrint/quotas")) return true;
        if (path.equals("/api/px/puPrint/twin")) return true;
        // 合单送货单选单(2026-12-07 用户口径「无金额打印(送货单)也要有和合单生单一样的功能」):
        // 候选来源必须走同一条「已审核 + 还有未送量」口径(VoucherFlowService.sources)。
        // 供应商会话只能查 SUPPLIER_PU_ORDER —— QueryService.enforceSupplierScope 在服务端二次收口,
        // 传别的面板/别的供应商条件一律 403,故放行这一条不扩大数据范围。
        if (path.equals("/api/px/voucherFlow/sources")) return true;
        // 合单送货单(2026-12-07 用户口径「无金额打印(送货单)也要有和合单生单一样的功能」):
        // 供应商自己勾自己供应商的订单打一张合并送货单;归属核对在 PxController(逐单
        // requirePrintRecordAccess),混别的供应商一律 403。
        if (path.equals("/api/px/puPrint/merge")) return true;
        return path.equals("/api/auth/logout")
                || path.equals("/api/auth/changePassword")
                || path.equals("/api/auth/perms")
                || path.equals("/api/auth/userinfo")
                || path.startsWith("/api/locale/")
                || path.equals("/api/base/factory/list");
    }

    /**
     * 403 走项目既定形状(HTTP 200 + body code 403,见 GlobalExceptionHandler)——前端
     * request.js 据此提示而不是整页登出(登出会让供应商以为"账号坏了")。
     */
    private static void deny(HttpServletResponse response, int status, int code, String message) throws IOException {
        ApiLogFilter.result(code);
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType("application/json;charset=UTF-8");
        String body = "{\"code\":" + code + ",\"message\":\"" + message.replace("\"", "\\\"") + "\",\"data\":null}";
        response.getWriter().write(body);
    }
}
