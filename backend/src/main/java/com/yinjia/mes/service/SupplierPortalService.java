package com.yinjia.mes.service;

import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 供应商门户(2026-10-24)—— 供应商账号的「是谁 / 能看什么」唯一真源。
 *
 * <p>用户口径:「采购管理里面多增加俩个面版,一个是供应商采购打印面版,一个是供应商权限配置。
 * 供应商可以通过登录供应商配置的账号登录进来,<b>只能看到供应商采购打印面版(和对应供应商编码的数据)</b>。
 * 然后供应商可以通过这个面版来查看和打印数据。<b>没有别的权限</b>。」
 *
 * <h3>权限模型:供应商会话是「降权」而不是「加权」</h3>
 * <ul>
 *   <li><b>账号独立成表</b>(2026-10-25 用户口径「供应商配置的账号不属于用户账号,单独一个表吧」):
 *       账号、口令、姓名、电话、启停、归属供应商**全部在 {@code yj_supplier_account}**,
 *       与 {@code yj_user} 无任何行级关联 —— 供应商账号不会出现在组织架构/用户管理里;</li>
 *   <li>登录成功那一刻命中本表 ⇒ {@code AuthController} 把会话整体改写为:
 *       {@code supplierCode} + {@code visiblePanels=[SUPPLIER_PU_ORDER]} + 全部其它权限清单清空
 *       —— 前端菜单树因此只剩「采购管理 → 供应商门户 → 供应商采购打印」这一条;</li>
 *   <li>后端不靠"菜单藏起来"当闸门:{@link SupplierPortalGuardFilter} 在过滤器层把供应商账号的
 *       **全部 /api 请求**收口到 {@code /api/supplier/portal/*} 白名单,其余一律 403 ——
 *       拿令牌直接调 /api/px/* 读不到任何别的面板,也调不动任何业务按钮;</li>
 *   <li>数据范围:本服务每个取数方法都按 {@link #currentSupplierCode()} 拼
 *       {@code AND 供应商编码 = ?},{@code supplierCode} 为空的会话(内部账号)取不到 supplier 视角的数据。</li>
 * </ul>
 *
 * <p>⚠ 两账套(ADR-0003):`yj_supplier_account` 与 `yj_user` 都是**各账套一份**,
 * 本服务全部走当前路由的 JdbcTemplate,故账号、绑定、订单数据都跟随登录时选的账套。
 */
@Service
public class SupplierPortalService {

    /** 供应商端唯一可见的页面面板码(见 {@link PagePanelRegistry#SUPPLIER_PRINT}) */
    public static final String PANEL_PRINT = PagePanelRegistry.SUPPLIER_PRINT;
    /** 供应商权限配置(管理员专属页面,见 {@link PagePanelRegistry#SUPPLIER_ACCOUNT}) */
    public static final String PANEL_ACCOUNT = PagePanelRegistry.SUPPLIER_ACCOUNT;

    private static final String HEAD = "bd_pu_order";
    private static final String LINE = "bl_pu_order";
    /** 账号名规则:字母数字下划线点横线,3~40 位(与 yj_user.username nvarchar(40) 对齐) */
    private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9_.\\-]{3,40}$");

    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    /** 批次号预览/取号(与材料码打印、采购订单生单共用一个号池) */
    private final BatchService batchService;
    /**
     * 查不到归属表时的兜底结论({@code null} 或 {@code "Y"} ⇒ 内部账号照常放行)。
     *
     * <p>为什么需要它:过滤器按"是不是供应商"一刀切,若库还停在旧结构(未跑
     * {@code migrate-supplier-portal-20261024.sql})而服务已更新,异常会**把人全挡在门外**
     * (所有内部账号一律被当成非供应商 —— 反过来不挡又等于大门敞开,只有真供应商账号存在时才挡)。
     * 所以一次异常就把它钉成"不挡",直到进程重启:是安全的默认,也不会把故障放大成全员 403。
     */
    private volatile String unavailable = null;

    public SupplierPortalService(JdbcTemplate jdbc, PasswordEncoder encoder, BatchService batchService) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.batchService = batchService;
    }

    // ==================== 会话身份 ====================

    /** 当前登录账号名(无认证上下文时记 system,与其他埋点同口径) */
    public static String currentUserName() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : "system";
    }

    /**
     * 当前会话若为供应商账号,返回其绑定供应商编码;内部账号返回 null。
     * 每次请求查一次主键唯一索引,开销可忽略 —— 换来的是"停用/改绑立即生效"(不用等令牌过期)。
     *
     * <p>⚠ 本方法**吞掉**查库异常(返回 null = 不是供应商),原因见 {@link #unavailable}:
     * 它是过滤器层的判据,抛异常会把整个 /api 打成 500。
     */
    public String supplierCodeOf(String username) {
        if (username == null || username.isBlank() || "system".equals(username)) return null;
        if ("Y".equals(unavailable)) return null;
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT supplier_code, enabled FROM yj_supplier_account WHERE username = ?", username);
            if (rows.isEmpty()) return null;                                  // 内部账号
            if (!"1".equals(String.valueOf(rows.get(0).get("enabled")))) return "";   // 已停用
            String code = rows.get(0).get("supplier_code") == null ? "" : String.valueOf(rows.get(0).get("supplier_code")).trim();
            return code.isEmpty() ? null : code;
        } catch (RuntimeException e) {
            unavailable = "Y";
            org.slf4j.LoggerFactory.getLogger(SupplierPortalService.class)
                    .error("供应商账号表不可用，本次进程内不启用供应商会话收口，请核查供应商门户迁移", e);
            return null;
        }
    }

    public String currentSupplierCode() {
        return supplierCodeOf(currentUserName());
    }

    /** 当前请求是不是供应商会话(停用中的供应商账号也算 —— 它同样不该看到任何东西) */
    public boolean isSupplierSession() {
        return supplierCodeOf(currentUserName()) != null;
    }

    /**
     * 「供应商权限配置」的权限词(与 {@link PagePanelRegistry#SUPPLIER_ACCOUNT} 动作集同一个词)。
     * 词落 yj_role_panel.perms:组织架构 →「角色与面板权限」→ 智能供应链 →「供应商权限配置」勾上即授权。
     */
    public static final String PERM_SUPPLIER_ACCOUNT = "supplier";

    /**
     * 配置供应商账号的闸门(2026-10-25 用户口径「不只是管理员可以来配置,需要能够通过组织架构
     * 添加可以配置的账号」)。
     *
     * <p>判据 = **管理员 ∪ 角色在本面板持有 {@code supplier} 词**:
     * <ul>
     *   <li>管理员恒过(与全站其他面板一致);</li>
     *   <li>组织架构里给某角色勾上「供应商权限配置 · 配置供应商账号」,该角色下的账号即可维护供应商账号
     *       (与 field/warn 同一套「逐面板授予的配置权」);</li>
     *   <li>供应商账号本身永远不过 —— 它只能看自己的采购订单,不能自己开账号;</li>
     *   <li>权限收回也立即生效(每次请求现查 yj_role_panel,无缓存)。</li>
     * </ul>
     * 前端只做入口显隐(未授权时菜单里不出现该项),这里才是真闸门。
     */
    public void requireAccountConfig() {
        String user = currentUserName();
        try {
            Integer admin = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_user WHERE username = ? AND is_admin = 'Y'", Integer.class, user);
            if (admin != null && admin > 0) return;   // 管理员恒过
        } catch (RuntimeException ignore) {
            // 账号表异常:继续走权限词判定(宁可拦下,也不放大权限)
        }
        if (supplierCodeOf(user) != null) {
            throw new AccessDeniedException("供应商账号无「供应商权限配置」权限");
        }
        boolean granted;
        try {
            granted = jdbc.queryForList(
                    "SELECT rp.perms FROM yj_user u JOIN yj_role_panel rp ON rp.role_id = u.role_id"
                            + " WHERE u.username = ? AND rp.panel_code = ?", user, PANEL_ACCOUNT)
                    .stream().anyMatch(r -> hasWord(r.get("perms"), PERM_SUPPLIER_ACCOUNT));
        } catch (RuntimeException e) {
            granted = false;
        }
        if (!granted) {
            throw new AccessDeniedException("当前账号没有「供应商权限配置」权限(请联系管理员在组织架构里为该角色勾选「配置供应商账号」)");
        }
    }

    /** 当前账号能否配置供应商账号(前端入口显隐用;真闸门在 requireAccountConfig) */
    public boolean canConfigAccounts() {
        try {
            requireAccountConfig();
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** csv 权限词表是否含某词(与 PanelPermissionService.hasAnyPerm 同口径:逐词精确匹配) */
    private static boolean hasWord(Object perms, String word) {
        if (perms == null) return false;
        String s = String.valueOf(perms);
        for (String p : s.split(",")) {
            if (word.equals(p.trim())) return true;
        }
        return false;
    }

    /**
     * 供应商门店取数前的闸门:必须**登录态属于某个供应商**(管理员/内部账号不适用 ——
     * 他们没有"对应供应商编码",一律 403;管理员要看数据请到采购订单面板)。
     * 返回的编码已经是**服务端认定的**,前端传来的任何供应商编码一律不采信。
     */
    private String requireSupplier() {
        String code = currentSupplierCode();
        if (code == null) {
            throw new AccessDeniedException("当前账号不是供应商账号,无法使用供应商门户");
        }
        if (code.isEmpty()) {
            throw new AccessDeniedException("供应商账号已停用,请联系采购部");
        }
        return code;
    }

    // ==================== 供应商端:采购订单(只读) ====================

    /**
     * 供应商的采购订单清单(服务端强制 {@code 供应商编码 = 当前供应商})。
     *
     * @param keyword 模糊搜 单据编号/物料编码/物料名称(留空不筛)
     * @param start   单据日期下限(yyyy-MM-dd,可空)
     * @param end     单据日期上限(yyyy-MM-dd,可空)
     * @param onlyOpen 只看未关闭(status 里带「草稿」或「关闭状态」为空)
     * @param pageNo  1 起
     * @param pageSize 行数(前端固定 20~100)
     */
    public Map<String, Object> orders(String keyword, String start, String end, boolean onlyOpen, int pageNo, int pageSize) {
        String code = requireSupplier();
        int size = Math.max(1, Math.min(pageSize <= 0 ? 20 : pageSize, 200));
        int page = Math.max(1, pageNo);
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(h.[供应商编码],N'') = ?");
        args.add(code);
        if (start != null && !start.isBlank()) { where.append(" AND h.[单据日期] >= ?"); args.add(start.trim()); }
        if (end != null && !end.isBlank()) { where.append(" AND h.[单据日期] <= ?"); args.add(end.trim()); }
        if (onlyOpen) {
            // 「未关闭」= 不是已审核，或 关闭状态 为空/未关闭（账套里关闭状态为空串表示未关闭）
            where.append(" AND (ISNULL(h.[单据状态],N'') <> N'已审核'"
                    + " OR ISNULL(h.[关闭状态],N'') IN (N'', N'未关闭'))");
        }
        String kw = keyword == null ? "" : keyword.trim();
        if (!kw.isEmpty()) {
            where.append(" AND (h.[单据编号] LIKE ? OR EXISTS (SELECT 1 FROM ").append(LINE)
                    .append(" l WHERE l.[单据编号] = h.[单据编号] AND (l.[物料编码] LIKE ? OR l.[物料名称] LIKE ?)))");
            String like = "%" + kw + "%";
            args.add(like); args.add(like); args.add(like);
        }
        Integer total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + HEAD + " h" + where, Integer.class, args.toArray());
        int skip = (page - 1) * size;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT h.[单据编号] AS docNo, CONVERT(varchar(10),h.[单据日期],120) AS docDate,"
                        + " ISNULL(h.[供应商编码],N'') AS supplierCode, ISNULL(h.[供应商],N'') AS supplier,"
                        + " ISNULL(h.[单据状态],N'') AS status, ISNULL(h.[关闭状态],N'') AS closeStatus,"
                        + " ISNULL(h.[付款方式],N'') AS payType, ISNULL(h.[备注],N'') AS remark,"
                        + " CONVERT(varchar(10),h.[交货日期],120) AS deliveryDate,"
                        + " (SELECT COUNT(*) FROM " + LINE + " l WHERE l.[单据编号] = h.[单据编号]"
                        + "    AND ISNULL(l.asp_cancel,'N') <> 'Y') AS lineCount,"
                        + " (SELECT ISNULL(SUM(l.[数量]),0) FROM " + LINE + " l WHERE l.[单据编号] = h.[单据编号]"
                        + "    AND ISNULL(l.asp_cancel,'N') <> 'Y') AS totalQty,"
                        + " (SELECT ISNULL(SUM(l.[金额]),0) FROM " + LINE + " l WHERE l.[单据编号] = h.[单据编号]"
                        + "    AND ISNULL(l.asp_cancel,'N') <> 'Y') AS totalAmount"
                        + " FROM " + HEAD + " h" + where
                        + " ORDER BY h.[单据日期] DESC, h.[单据编号] DESC"
                        + " OFFSET " + skip + " ROWS FETCH NEXT " + size + " ROWS ONLY",
                args.toArray());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("total", total == null ? 0 : total);
        out.put("page", page);
        out.put("size", size);
        out.put("supplierCode", code);
        out.put("supplierName", supplierName(code));
        return out;
    }

    /**
     * 单张订单(头 + 明细行),**按单据号 + 当前供应商编码双重过滤** ——
     * 供应商猜中别人的订单号也取不到货(这是本门户的数据隔离闸门,不要只按单据号查)。
     */
    public Map<String, Object> orderDetail(String docNo) {
        String code = requireSupplier();
        if (docNo == null || docNo.isBlank()) throw new IllegalArgumentException("缺少单据编号");
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT h.[单据编号] AS docNo, CONVERT(varchar(10),h.[单据日期],120) AS docDate,"
                        + " ISNULL(h.[供应商编码],N'') AS supplierCode, ISNULL(h.[供应商],N'') AS supplier,"
                        + " ISNULL(h.[单据状态],N'') AS status, ISNULL(h.[关闭状态],N'') AS closeStatus,"
                        + " ISNULL(h.[付款方式],N'') AS payType, ISNULL(h.[备注],N'') AS remark,"
                        + " CONVERT(varchar(10),h.[交货日期],120) AS deliveryDate"
                        + " FROM " + HEAD + " h WHERE h.[单据编号] = ? AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + " AND ISNULL(h.[供应商编码],N'') = ?", docNo.trim(), code);
        if (heads.isEmpty()) throw new AccessDeniedException("该采购订单不存在,或不属于当前供应商:" + docNo);
        // ⚠ 别名列一律用 [方括号] 包起来:`lineNo` 是 T-SQL 保留字(行号别名),
        //   `AS lineNo` 会直接报「关键字 'lineNo' 附近有语法错误」(2026-10-24 实测)。
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT ISNULL(l.[行号],N'') AS [lineNo], ISNULL(l.[物料编码],N'') AS [itemCode],"
                        + " ISNULL(l.[物料名称],N'') AS [itemName], ISNULL(l.[规格型号],N'') AS [spec],"
                        + " ISNULL(l.[单位],N'') AS [unit], ISNULL(l.[数量],0) AS [qty], ISNULL(l.[单价],0) AS [price],"
                        + " ISNULL(l.[金额],0) AS [amount], ISNULL(l.[税率%],0) AS [taxRate],"
                        + " CONVERT(varchar(10),l.[预计到货日期],120) AS [arrivalDate], ISNULL(l.[备注],N'') AS [remark]"
                        + " FROM " + LINE + " l WHERE l.[单据编号] = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY l.id", docNo.trim());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("head", heads.get(0));
        out.put("lines", lines);
        return out;
    }

    // ==================== 供应商端:历史送货单打印(2026-12-15) ====================
    // 用户口径:「供应商打印的时候,对应有个历史送货单打印。进入这个页面可以根据对应的送货单查找
    //   历史的送货单,然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单
    //   页面可以加一个勾选已打印材料码的过滤。」
    // 送货单 = 「打印订单无金额 / 合单送货单」落下的报表打印记录(bd_pu_print,版式=无金额,单号 MP-…);
    // 材料码 = 这些送货单的行现打标签(来源打印单号 = 送货单号,见 PuLabelService.printFromDelivery)。

    /** 报表打印记录(送货单)头表 */
    static final String DELIVERY_HEAD = "bd_pu_print";
    /** 报表打印记录行表(送货单行快照:数量 = 本次送货数量) */
    static final String DELIVERY_LINE = "bl_pu_print";

    public Map<String, Object> deliveries(String keyword, String start, String end,
                                          boolean onlyUnlabeled, int pageNo, int pageSize) {
        String code = currentSupplierCode();          // null = 内部账号(看全部)
        int size = Math.max(1, Math.min(pageSize <= 0 ? 20 : pageSize, 200));
        int page = Math.max(1, pageNo);
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(
                " WHERE h.[打印版式] = N'无金额' AND ISNULL(h.asp_cancel,'N') <> 'Y'");
        if (code != null) { where.append(" AND ISNULL(h.[供应商编码],N'') = ?"); args.add(code); }
        if (start != null && !start.isBlank()) { where.append(" AND h.[单据日期] >= ?"); args.add(start.trim()); }
        if (end != null && !end.isBlank()) { where.append(" AND h.[单据日期] <= ?"); args.add(end.trim()); }
        String kw = keyword == null ? "" : keyword.trim();
        if (!kw.isEmpty()) {
            where.append(" AND (h.[单据编号] LIKE ? OR ISNULL(h.[采购订单号],N'') LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like); args.add(like);
        }
        // 2026-12-15 第三轮用户口径「跳转后的界面也和合单生单的选单界面一样,并且只能选一张,
        //   因为我们是对着一张送货单打印的(之前就有合并送货单了)」:
        //   ⇒ 列表**按「一张送货单」成组**(合单落下的 N 张 MP 共用「合并批次」= 纸上那一张),
        //     一张单占一组行、组内一行一个物料(与 MergePickDocsDialog 同一套读法),单选。
        //   「只看未打材料码」仍按整张单判:组内**任何** MP 有存活材料码记录就算"已打"。
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT h.[单据编号] AS docNo, ISNULL(h.[采购订单号],N'') AS orderNo,"
                        + " CONVERT(varchar(10),h.[单据日期],120) AS docDate,"
                        + " ISNULL(h.[供应商编码],N'') AS supplierCode, ISNULL(sup.[供应商],N'') AS supplier,"
                        + " ISNULL(h.[行数],0) AS lineCount, ISNULL(h.[数量合计],0) AS totalQty,"
                        + " CONVERT(varchar(19),h.[打印时间],120) AS printTime, ISNULL(h.[打印人],N'') AS printUser,"
                        + " ISNULL(h.[合并批次],N'') AS mergeBatch"
                        + " FROM " + DELIVERY_HEAD + " h"
                        + " OUTER APPLY (SELECT TOP 1 o.[供应商] FROM bd_pu_order o"
                        + "   WHERE o.[单据编号] = h.[采购订单号] AND ISNULL(o.asp_cancel,'N') <> 'Y') sup"
                        + where
                        + " ORDER BY h.[单据日期] DESC, h.[单据编号] DESC",
                args.toArray());

        // ① 按「合并批次(没有就自己一张)」成组,保持日期倒序
        Map<String, List<Map<String, Object>>> groups = new LinkedHashMap<>();
        for (Map<String, Object> h : heads) {
            String batch = str(h.get("mergeBatch"));
            String gkey = batch.isEmpty() ? "D|" + str(h.get("docNo")) : "M|" + batch;
            groups.computeIfAbsent(gkey, k -> new ArrayList<>()).add(h);
        }
        // ② 这一批单的 行 / 材料码记录 一次取回(IN 一批单号)
        List<String> allDocNos = new ArrayList<>();
        for (Map<String, Object> h : heads) allDocNos.add(str(h.get("docNo")));
        Map<String, List<Map<String, Object>>> linesByDoc = new LinkedHashMap<>();
        Map<String, List<Map<String, Object>>> labelsByDoc = new LinkedHashMap<>();
        if (!allDocNos.isEmpty()) {
            String in = String.join(",", java.util.Collections.nCopies(allDocNos.size(), "?"));
            for (Map<String, Object> l : jdbc.queryForList(
                    "SELECT l.[单据编号] AS docNo, ISNULL(l.[采购订单行id],0) AS [lineId], ISNULL(l.[行号],N'') AS [行号],"
                            + " ISNULL(l.[物料编码],N'') AS [物料编码], ISNULL(l.[物料名称],N'') AS [物料名称],"
                            + " ISNULL(l.[规格型号],N'') AS [规格型号], ISNULL(l.[单位],N'') AS [单位],"
                            + " ISNULL(l.[打印数量],0) AS [送货数量], ISNULL(l.[赠品数量],0) AS [赠品数量],"
                            // 行上的采购订单号(2026-12-15:界面点物料要能跳那张采购订单看这个物料的订单信息;
                            // 合单送货单里不同行可能来自不同订单 ⇒ 以**行**为准,单头只作兜底)
                            + " ISNULL(o.[单据编号],N'') AS [采购订单号], ISNULL(o.[行号],N'') AS [订单行号]"
                            + " FROM " + DELIVERY_LINE + " l"
                            + " LEFT JOIN bl_pu_order o ON o.id = l.[采购订单行id]"
                            + " WHERE l.[单据编号] IN (" + in + ")"
                            + " AND ISNULL(l.asp_cancel,'N') <> 'Y' ORDER BY l.[单据编号], l.id",
                    allDocNos.toArray())) {
                linesByDoc.computeIfAbsent(str(l.get("docNo")), k -> new ArrayList<>()).add(l);
            }
            for (Map<String, Object> b : jdbc.queryForList(
                    "SELECT b.[单据编号] AS [单据编号], b.[来源打印单号] AS srcDoc, ISNULL(b.[批次号],N'') AS [批次号],"
                            + " ISNULL(b.[打印次数],0) AS [打印次数],"
                            + " CONVERT(varchar(19),b.[打印时间],120) AS [打印时间], ISNULL(b.[打印人],N'') AS [打印人],"
                            + " (SELECT COUNT(*) FROM bl_pu_label x WHERE x.[单据编号] = b.[单据编号]"
                            + "    AND ISNULL(x.asp_cancel,'N') <> 'Y') AS [行数],"
                            + " (SELECT ISNULL(SUM(x.[打印数量]),0) FROM bl_pu_label x WHERE x.[单据编号] = b.[单据编号]"
                            + "    AND ISNULL(x.asp_cancel,'N') <> 'Y') AS [数量合计]"
                            + " FROM bd_pu_label b WHERE b.[来源打印单号] IN (" + in + ")"
                            + " AND ISNULL(b.asp_cancel,'N') <> 'Y' ORDER BY b.[单据编号]",
                    allDocNos.toArray())) {
                labelsByDoc.computeIfAbsent(str(b.get("srcDoc")), k -> new ArrayList<>()).add(b);
            }
        }
        // ③ 攒成"一张送货单一组",并把组内的行摊平(组内一行一个物料,供货单号带在行上)
        List<Map<String, Object>> all = new ArrayList<>();
        for (Map.Entry<String, List<Map<String, Object>>> e : groups.entrySet()) {
            List<Map<String, Object>> hs = e.getValue();
            Map<String, Object> first = hs.get(0);
            List<String> paperNos = new ArrayList<>();
            List<String> orderNos = new ArrayList<>();
            List<Map<String, Object>> lines = new ArrayList<>();
            List<Map<String, Object>> labels = new ArrayList<>();
            double qty = 0;
            String date = "";
            String supplier = "";
            String supplierCode = "";
            for (Map<String, Object> h : hs) {
                String docNo = str(h.get("docNo"));
                paperNos.add(docNo);
                String on = str(h.get("orderNo"));
                if (!on.isEmpty()) orderNos.add(on);
                if (date.isEmpty()) date = str(h.get("docDate"));
                if (supplier.isEmpty()) supplier = str(h.get("supplier"));
                if (supplierCode.isEmpty()) supplierCode = str(h.get("supplierCode"));
                qty += toNum(h.get("totalQty"));
                for (Map<String, Object> l : linesByDoc.getOrDefault(docNo, List.of())) {
                    Map<String, Object> one = new LinkedHashMap<>(l);
                    one.put("送货单号", docNo);
                    lines.add(one);
                }
                labels.addAll(labelsByDoc.getOrDefault(docNo, List.of()));
            }
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("gkey", e.getKey());
            g.put("docNo", str(first.get("docNo")));
            g.put("paperNos", paperNos);
            g.put("orderNo", String.join("、", orderNos));
            g.put("docDate", date);
            g.put("supplierCode", supplierCode);
            g.put("supplier", supplier);
            // 行级打印状态 + 预填批次号(2026-12-15:弹窗里要按行勾选、填每箱数量与批次号、支持部分补打)
            markLinePrintState(lines, labels);
            boolean anyLineLeft = false;
            for (Map<String, Object> l : lines) if (!Boolean.TRUE.equals(l.get("已打印"))) anyLineLeft = true;
            g.put("anyLineLeft", anyLineLeft);
            g.put("lineCount", lines.size());
            g.put("totalQty", qty);
            g.put("mergeBatch", str(first.get("mergeBatch")));
            g.put("isMerged", hs.size() > 1);
            g.put("printTime", str(first.get("printTime")));
            g.put("lines", lines);
            g.put("labels", labels);
            g.put("labelDocs", labels.size());
            g.put("canPrint", anyLineLeft);
            // 2026-12-15:可以**部分补打** ⇒ 只要还有没打过的行就算可打(整单每行都打过才置灰)
            all.add(g);
        }
        // ④ 「只看未打材料码」按整张单过滤(勾上 = 只看还没打过的)
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> g : all) {
            if (onlyUnlabeled && !Boolean.TRUE.equals(g.get("canPrint"))) continue;
            rows.add(g);
        }
        int total = rows.size();
        int from = Math.min((page - 1) * size, total);
        int to = Math.min(from + size, total);
        List<Map<String, Object>> pageRows = new ArrayList<>(rows.subList(from, to));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", pageRows);
        out.put("total", total);
        out.put("page", page);
        out.put("size", size);
        out.put("supplierCode", code == null ? "" : code);
        return out;
    }

    /**
     * 给一组送货单的**每个物料行**补三样东西(2026-12-15 第四轮):
     * ① 批次号 = 按该行物料取的下一个 yyyyMMdd-NN(与材料码打印/生单共用一个号池),弹窗里预填且必填、可改;
     * ② 已打印 / 已打印数量 / 已打印单号:按 bl_pu_label.[采购订单行id] 判断这一行是否出过材料码(作废的不算);
     * ③ 剩余可打数量 = 送货数量 - 已打印数量。
     */
    private void markLinePrintState(List<Map<String, Object>> lines, List<Map<String, Object>> labels) {
        if (lines == null || lines.isEmpty()) return;
        Map<Integer, Map<String, Object>> printed = new LinkedHashMap<>();
        for (Map<String, Object> lb : labels == null ? List.<Map<String, Object>>of() : labels) {
            String labelDoc = str(lb.get("单据编号"));
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT ISNULL([采购订单行id],0) AS lineId, ISNULL([打印数量],0) AS qty FROM bl_pu_label"
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", labelDoc);
            for (Map<String, Object> r : rows) {
                int lineId = (int) toNum(r.get("lineId"));
                if (lineId <= 0) continue;
                Map<String, Object> acc = printed.computeIfAbsent(lineId, k -> new LinkedHashMap<>());
                acc.put("qty", toNum(acc.getOrDefault("qty", 0)) + toNum(r.get("qty")));
                acc.putIfAbsent("labelDoc", labelDoc);
            }
        }
        for (Map<String, Object> l : lines) {
            if (str(l.get("批次号")).isEmpty()) l.put("批次号", batchService.peekBatchNo(str(l.get("物料编码"))));
            Map<String, Object> hit = printed.get((int) toNum(l.get("lineId")));
            double done = hit == null ? 0 : toNum(hit.get("qty"));
            l.put("已打印数量", done);
            l.put("已打印", done > 0);
            l.put("已打印单号", hit == null ? "" : str(hit.get("labelDoc")));
            l.put("剩余可打数量", Math.max(0, toNum(l.get("送货数量")) - done));
        }
    }
    /**
     * 一张送货单的头 + 行 + 已打材料码记录(2026-12-15)。
     * 供应商会话按「送货单号 + 当前供应商编码」双重过滤:猜中别人的单号也取不到。
     */
    public Map<String, Object> deliveryDetail(String docNo) {
        if (docNo == null || docNo.isBlank()) throw new IllegalArgumentException("缺少送货单号");
        String code = currentSupplierCode();
        StringBuilder sql = new StringBuilder(
                "SELECT h.[单据编号] AS docNo, ISNULL(h.[采购订单号],N'') AS orderNo,"
                        + " CONVERT(varchar(10),h.[单据日期],120) AS docDate,"
                        + " ISNULL(h.[供应商编码],N'') AS supplierCode, ISNULL(sup.[供应商],N'') AS supplier,"
                        + " ISNULL(h.[行数],0) AS lineCount, ISNULL(h.[数量合计],0) AS totalQty,"
                        + " CONVERT(varchar(19),h.[打印时间],120) AS printTime, ISNULL(h.[打印人],N'') AS printUser"
                        + " FROM " + DELIVERY_HEAD + " h"
                        + " OUTER APPLY (SELECT TOP 1 o.[供应商] FROM bd_pu_order o"
                        + "   WHERE o.[单据编号] = h.[采购订单号] AND ISNULL(o.asp_cancel,'N') <> 'Y') sup"
                        + " WHERE h.[单据编号] = ? AND h.[打印版式] = N'无金额' AND ISNULL(h.asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        args.add(docNo.trim());
        if (code != null) { sql.append(" AND ISNULL(h.[供应商编码],N'') = ?"); args.add(code); }
        List<Map<String, Object>> heads = jdbc.queryForList(sql.toString(), args.toArray());
        if (heads.isEmpty()) throw new AccessDeniedException("该送货单不存在,或不属于当前供应商:" + docNo);

        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT ISNULL(l.[采购订单行id],0) AS [lineId], ISNULL(l.[行号],N'') AS [行号],"
                        + " ISNULL(l.[物料编码],N'') AS [物料编码], ISNULL(l.[物料名称],N'') AS [物料名称],"
                        + " ISNULL(l.[规格型号],N'') AS [规格型号], ISNULL(l.[单位],N'') AS [单位],"
                        + " ISNULL(l.[打印数量],0) AS [送货数量], ISNULL(l.[赠品数量],0) AS [赠品数量],"
                        + " ISNULL(l.[备注],N'') AS [备注]"
                        + " FROM " + DELIVERY_LINE + " l WHERE l.[单据编号] = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY l.id", docNo.trim());
        // 已打材料码(存活):一张送货单只许打一次 ⇒ 有记录就把「打印材料码」置灰
        List<Map<String, Object>> labels = jdbc.queryForList(
                "SELECT b.[单据编号] AS [单据编号], ISNULL(b.[批次号],N'') AS [批次号],"
                        + " ISNULL(b.[打印次数],0) AS [打印次数],"
                        + " CONVERT(varchar(19),b.[打印时间],120) AS [打印时间], ISNULL(b.[打印人],N'') AS [打印人],"
                        + " (SELECT COUNT(*) FROM bl_pu_label x WHERE x.[单据编号] = b.[单据编号]"
                        + "    AND ISNULL(x.asp_cancel,'N') <> 'Y') AS [行数],"
                        + " (SELECT ISNULL(SUM(x.[打印数量]),0) FROM bl_pu_label x WHERE x.[单据编号] = b.[单据编号]"
                        + "    AND ISNULL(x.asp_cancel,'N') <> 'Y') AS [数量合计]"
                        + " FROM bd_pu_label b WHERE b.[来源打印单号] = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY b.[单据编号]", docNo.trim());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("head", heads.get(0));
        out.put("lines", lines);
        out.put("labels", labels);
        // 只能打一次(2026-12-15 用户口径):有存活材料码记录 ⇒ 不能再打
        out.put("canPrint", labels.isEmpty());
        return out;
    }


    /**
     * 打印留痕:供应商每落一次纸记一行(bd_ 单据不能用 usage log 的语义,故走用记 yj_usage_log 的 action 事件,
     * 面板名列写「供应商采购打印」)。失败静默 —— 留痕不是业务前提(与 UsageLogService 同口径)。
     */
    public void recordPrint(String docNo, String ip) {
        String code;
        try {
            code = requireSupplier();
        } catch (AccessDeniedException e) {
            return;
        }
        try {
            // 先按同样口径核一遍归属:不属于本供应商的单据不记账(也就不可能被打印)
            Integer owns = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM " + HEAD + " WHERE [单据编号] = ? AND ISNULL([供应商编码],N'') = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, docNo, code);
            if (owns == null || owns == 0) throw new AccessDeniedException("该采购订单不属于当前供应商:" + docNo);
            jdbc.update("INSERT INTO yj_usage_log (user_name, real_name, event_type, panel_name, action_name, doc_no, ip)"
                            + " VALUES (?,?,?,?,?,?,?)",
                    currentUserName(), supplierName(code), "action", "供应商采购打印", "打印采购订单", docNo, ip);
        } catch (AccessDeniedException e) {
            throw e;
        } catch (Exception ignore) {
            // 留痕失败不影响打印
        }
    }

    /** 供应商名称(取供应商档案 dm_gf;查不到退回编码本身) */
    public String supplierName(String code) {
        if (code == null || code.isBlank()) return "";
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 [mc] FROM dm_gf WHERE [dm] = ?", String.class, code);
            if (!rows.isEmpty() && rows.get(0) != null && !rows.get(0).isBlank()) return rows.get(0);
        } catch (Exception ignore) {
            // 档案不可用时不影响出数
        }
        return code;
    }

    // ==================== 管理员端:供应商账号维护 ====================

    /**
     * 供应商档案候选(**就是单据里「关联供应商」用的那份基础资料**:账套内 `dm_gf` / 面板 GFDA)。
     *
     * <p>2026-10-25 用户口径:「不要下来框,要是可以勾选的弹窗。单据的关联供应商基础资料是一样的」
     * ⇒ 返回的列与单据参照弹窗一致:编码 / 名称 / 联系人 / 电话 / 地址,前端用**勾选弹窗**呈现。
     * 排序按编码;无关键字时最多 500 行(避免一次铺全部档案),有关键字时 100 行。
     */
    public List<Map<String, Object>> suppliers(String keyword) {
        String kw = keyword == null ? "" : keyword.trim();
        String cols = "SELECT TOP {n} ISNULL([dm],N'') AS code, ISNULL([mc],N'') AS name,"
                + " ISNULL([ywman],N'') AS contact, ISNULL([tel],N'') AS tel, ISNULL([addr],N'') AS addr";
        String from = " FROM dm_gf WHERE ISNULL(asp_cancel,'N') <> 'Y' AND ISNULL([dm],N'') <> N''";
        if (kw.isEmpty()) {
            return jdbc.queryForList(cols.replace("{n}", "500") + from + " ORDER BY [dm]");
        }
        String like = "%" + kw + "%";
        return jdbc.queryForList(cols.replace("{n}", "100") + from
                + " AND ([dm] LIKE ? OR [mc] LIKE ? OR ISNULL([ywman],N'') LIKE ? OR ISNULL([tel],N'') LIKE ?)"
                + " ORDER BY [dm]", like, like, like, like);
    }

    /**
     * 账号列表。**只读 yj_supplier_account 一张表**(2026-10-25 用户口径
     * 「供应商配置的账号不属于用户账号,单独一个表吧」—— 不再 join yj_user)。
     *
     * <p>`userEnabled` 保留同名字段给前端(状态标签看它),值直接取本表 enabled ——
     * 前端不必因为"换了个来源"而改判据。
     */
    public List<Map<String, Object>> accounts(String keyword, String supplierCode) {
        StringBuilder sql = new StringBuilder(
                "SELECT a.id, a.username AS userName, a.supplier_code AS supplierCode,"
                        + " ISNULL(g.[mc], N'') AS supplierName, a.enabled, ISNULL(a.remark,N'') AS remark,"
                        // 联系电话(2026-10-25 用户口径「可以有联系电话」):供应商侧业务联系方式,可空
                        + " ISNULL(a.phone,N'') AS phone,"
                        + " CONVERT(varchar(19),a.create_at,120) AS createAt, ISNULL(a.create_by,N'') AS createBy,"
                        // 姓名/启停全部来自本表(口令列查询接口不返回)
                        + " ISNULL(a.real_name,N'') AS realName, a.supplier_code AS userSupplierCode,"
                        + " a.enabled AS userEnabled,"
                        // 供应商采购打印的日期范围覆盖(2026-12-07):空 = 跟随全局默认,见 datePref()
                        + " CONVERT(varchar(10), a.print_date_from, 120) AS printDateFrom,"
                        + " CONVERT(varchar(10), a.print_date_to, 120) AS printDateTo,"
                        // 供应商打印最高超额比例覆盖(2026-12-15):空 = 跟随全局默认
                        + " a.print_over_ratio AS printOverRatio"
                        + " FROM yj_supplier_account a"
                        + " LEFT JOIN dm_gf g ON g.[dm] = a.supplier_code WHERE 1=1");
        List<Object> args = new ArrayList<>();
        String kw = keyword == null ? "" : keyword.trim();
        if (!kw.isEmpty()) {
            sql.append(" AND (a.username LIKE ? OR a.supplier_code LIKE ? OR g.[mc] LIKE ?"
                    + " OR ISNULL(a.phone,N'') LIKE ? OR ISNULL(a.real_name,N'') LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like); args.add(like); args.add(like); args.add(like); args.add(like);
        }
        if (supplierCode != null && !supplierCode.isBlank()) {
            sql.append(" AND a.supplier_code = ?");
            args.add(supplierCode.trim());
        }
        sql.append(" ORDER BY a.supplier_code, a.username");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    /**
     * 新建/修改供应商账号。一处写入两处状态:
     * <p><b>2026-10-25 起只写一张表</b>(用户口径「供应商配置的账号不属于用户账号,单独一个表吧」):
     * 归属、启停、姓名、电话、**登录口令**全在 {@code yj_supplier_account},不再碰 {@code yj_user}
     * —— 供应商账号从此不会出现在组织架构/用户管理里,也不会和内部账号抢同名。
     * 停用时把口令哈希也清掉:再启用必须由采购重新设密(防解约后旧口令复用)。
     */
    @Transactional
    public void saveAccount(Map<String, Object> body) {
        String userName = str(body.get("userName"));
        String supplierCode = str(body.get("supplierCode"));
        String realName = str(body.get("realName"));
        String remark = str(body.get("remark"));
        // 联系电话(2026-10-25 用户口径「可以有联系电话」):可空,只作档案联系信息,不参与鉴权
        String phone = str(body.get("phone"));
        if (phone.length() > 50) throw new IllegalArgumentException("联系电话最多 50 个字符");
        String password = body.get("password") == null ? "" : String.valueOf(body.get("password"));
        boolean enabled = !"0".equals(String.valueOf(body.getOrDefault("enabled", "1")));
        if (userName.isEmpty() || !USERNAME.matcher(userName).matches()) {
            throw new IllegalArgumentException("账号须为 3~40 位字母/数字/下划线/点/横线");
        }
        if (supplierCode.isEmpty()) throw new IllegalArgumentException("请选择供应商");

        Object idObj = body.get("id");
        boolean editing = idObj != null && !String.valueOf(idObj).isBlank();
        List<Map<String, Object>> exist = jdbc.queryForList(
                "SELECT id, username, supplier_code, enabled FROM yj_supplier_account WHERE username = ?", userName);

        if (editing) {
            int id = Integer.parseInt(String.valueOf(idObj));
            List<Map<String, Object>> cur = jdbc.queryForList(
                    "SELECT username FROM yj_supplier_account WHERE id = ?", id);
            if (cur.isEmpty()) throw new IllegalStateException("供应商账号不存在");
            if (!userName.equals(String.valueOf(cur.get(0).get("username")))) {
                throw new IllegalArgumentException("账号创建后不可改名(如需换名请新建账号并停用旧账号)");
            }
        } else {
            if (!exist.isEmpty()) throw new IllegalStateException("账号已存在:" + userName);
            // 与内部账号**重名**仍要拦:两者是两套凭据,但登录入口只有一个登录框,
            // 同名会让"到底登进了哪一边"无法解释 ⇒ 新建时明确拒绝,不制造歧义。
            Integer dup = jdbc.queryForObject("SELECT COUNT(*) FROM yj_user WHERE username = ?", Integer.class, userName);
            if (dup != null && dup > 0) throw new IllegalStateException("该账号名已被内部账号占用:" + userName);
            if (password.isBlank()) throw new IllegalArgumentException("新建供应商账号必须设置密码");
        }
        if (!password.isBlank() && password.length() < 6) throw new IllegalArgumentException("密码至少 6 位");
        // 姓名留空 ⇒ 取供应商档案名称(用户口径「姓名不用」指"不因勾选供应商自动改",不是"不许有姓名")
        if (realName.isEmpty()) realName = supplierName(supplierCode);

        String by = currentUserName();
        if (editing) {
            int id = Integer.parseInt(String.valueOf(idObj));
            if (!password.isBlank()) {
                jdbc.update("UPDATE yj_supplier_account SET supplier_code=?, enabled=?, remark=?, phone=?, real_name=?,"
                                + " password_hash=?, update_by=?, update_at=SYSDATETIME() WHERE id=?",
                        supplierCode, enabled ? "1" : "0", remark, phone.isEmpty() ? null : phone, realName,
                        encoder.encode(password), by, id);
            } else if (enabled) {
                // 启用且没改密码:口令保持原值(可能就是之前停用时被清空 ⇒ 下面兜底提示)
                jdbc.update("UPDATE yj_supplier_account SET supplier_code=?, enabled='1', remark=?, phone=?, real_name=?,"
                                + " update_by=?, update_at=SYSDATETIME() WHERE id=?",
                        supplierCode, remark, phone.isEmpty() ? null : phone, realName, by, id);
                requirePassword(userName);
            } else {
                // 停用 + 清空口令:重新启用必须重设密码(见方法头注)
                jdbc.update("UPDATE yj_supplier_account SET supplier_code=?, enabled='0', remark=?, phone=?, real_name=?,"
                                + " password_hash=NULL, update_by=?, update_at=SYSDATETIME() WHERE id=?",
                        supplierCode, remark, phone.isEmpty() ? null : phone, realName, by, id);
            }
        } else {
            jdbc.update("INSERT INTO yj_supplier_account (username, supplier_code, enabled, remark, phone, real_name,"
                            + " password_hash, create_by, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,SYSDATETIME())",
                    userName, supplierCode, enabled ? "1" : "0", remark, phone.isEmpty() ? null : phone, realName,
                    encoder.encode(password), by, by);
        }
        // 权限:只读词(view,query,print)登记到 yj_role_panel —— 供应商账号无角色时是空操作,
        // 真闸门仍是 SupplierPortalGuardFilter + QueryService 的 supplier_code 强制过滤。
        syncAccountPanel(userName);
        // 供应商采购打印日期范围覆盖(2026-12-07 用户口径「每个供应商可以在这个基础上再单独修改,
        // 并且保存记忆」):**只有显式带了这两个键才写** —— 启停/重置密码这类局部保存不带它们,
        // 不能把已经设好的覆盖清掉。
        if (body.containsKey("printDateFrom") || body.containsKey("printDateTo")) {
            String pdf = normDate(str(body.get("printDateFrom")), "打印起始日期");
            String pdt = normDate(str(body.get("printDateTo")), "打印截止日期");
            if (!pdf.isEmpty() && !pdt.isEmpty() && pdf.compareTo(pdt) > 0) {
                throw new IllegalArgumentException("打印起始日期不能晚于截止日期");
            }
            jdbc.update("UPDATE yj_supplier_account SET print_date_from = ?, print_date_to = ? WHERE username = ?",
                    pdf.isEmpty() ? null : pdf, pdt.isEmpty() ? null : pdt, userName);
        }
        // 供应商打印最高超额比例覆盖(2026-12-15):**同样只有显式带了键才写**,
        // 启停/重置密码这类局部保存不能把设好的覆盖清掉;空值 = 跟随全局默认。
        if (body.containsKey("printOverRatio")) {
            Object raw = body.get("printOverRatio");
            Double ratio = null;
            if (raw != null && !str(raw).isEmpty()) {
                double v;
                try {
                    v = Double.parseDouble(str(raw));
                } catch (NumberFormatException e) {
                    throw new IllegalArgumentException("最高超额比例格式不正确");
                }
                if (Double.isNaN(v) || v < 0d || v > BatchService.MAX_OVER_RATIO) {
                    throw new IllegalArgumentException("最高超额比例应在 0~50% 之间");
                }
                ratio = v;
            }
            jdbc.update("UPDATE yj_supplier_account SET print_over_ratio = ? WHERE username = ?", ratio, userName);
        }
    }

    /** 启用中的供应商账号必须有口令,否则"启用了却登不进"—— 报错说清补救办法 */
    private void requirePassword(String userName) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_supplier_account WHERE username = ? AND password_hash IS NOT NULL AND password_hash <> N''",
                Integer.class, userName);
        if (n == null || n == 0) {
            throw new IllegalStateException("该账号当前没有密码(停用时已清空),请在同一窗口直接设置新密码后再启用");
        }
    }

    /** 给供应商账号所属角色(若有)登记只读的 SUPPLIER_PRINT 行;供应商账号通常无角色 ⇒ 无操作 */
    private void syncAccountPanel(String userName) {
        List<Integer> roleIds = jdbc.queryForList(
                "SELECT role_id FROM yj_user WHERE username = ? AND role_id IS NOT NULL", Integer.class, userName);
        for (Integer roleId : roleIds) {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_role_panel WHERE role_id = ? AND panel_code = ?", Integer.class,
                    roleId, PANEL_PRINT);
            if (n == null || n == 0) {
                jdbc.update("INSERT INTO yj_role_panel (role_id, panel_code, perms, can_approve) VALUES (?,?,?,'N')",
                        roleId, PANEL_PRINT, "view,query,print");
            }
        }
    }

    /**
     * 删除供应商账号。**只删本表**(2026-10-25 起供应商账号独立成表,不再有 yj_user 行);
     * 历史打印留痕(yj_usage_log)保留,便于对账。
     */
    @Transactional
    public void deleteAccount(int id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT username FROM yj_supplier_account WHERE id = ?", id);
        if (rows.isEmpty()) throw new IllegalStateException("供应商账号不存在");
        String userName = String.valueOf(rows.get(0).get("username"));
        jdbc.update("DELETE FROM yj_supplier_account WHERE id = ?", id);
        // 兜底清理:历史遗留的镜像行(旧实现写过 yj_user),有才删、没有也不算错
        try {
            jdbc.update("DELETE FROM yj_user WHERE username = ? AND ISNULL(is_admin,'N') <> 'Y'"
                    + " AND NOT EXISTS (SELECT 1 FROM yj_supplier_account a WHERE a.username = yj_user.username)", userName);
        } catch (RuntimeException ignore) {
            // yj_user 结构差异不应挡住删除本身
        }
    }

    // ==================== 供应商账号登录(单表凭据) ====================

    /**
     * 按供应商账号表校验口令并返回登录所需信息(2026-10-25 用户口径
     * 「供应商配置的账号不属于用户账号,单独一个表吧」)。
     *
     * @return 命中并校验通过 → 该账号行;账号不存在 → {@code null};口令错/已停用 → 抛异常
     *
     * <p>⚠ 调用方(AuthController.login)先查 yj_user,查不到才走这里 —— 内部账号优先,
     * 供应商账号不会与内部账号同名(新建时已拦),所以不会出现"两边都能登"的歧义。
     */
    public Map<String, Object> authenticate(String username, String rawPassword) {
        if (username == null || username.isBlank()) return null;
        List<Map<String, Object>> rows;
        try {
            rows = jdbc.queryForList(
                    "SELECT id, username, supplier_code, enabled, ISNULL(real_name,N'') AS real_name,"
                            + " ISNULL(password_hash,N'') AS password_hash"
                            + " FROM yj_supplier_account WHERE username = ?", username);
        } catch (RuntimeException e) {
            // 表还没建(未执行迁移):当作"不是供应商账号",让内部账号流程继续报"用户名或密码错误"
            return null;
        }
        if (rows.isEmpty()) return null;
        Map<String, Object> row = rows.get(0);
        if (!"1".equals(String.valueOf(row.get("enabled")))) {
            throw new IllegalStateException("该供应商账号已停用,请联系采购部");
        }
        String hash = String.valueOf(row.get("password_hash"));
        if (hash.isBlank() || !encoder.matches(rawPassword, hash)) {
            throw new IllegalStateException("用户名或密码错误");
        }
        return row;
    }

    /** 供应商账号自助改密(口令就存在本表;停用账号不许改) */
    @Transactional
    public void changePassword(String username, String oldPassword, String newPassword) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT enabled, ISNULL(password_hash,N'') AS password_hash FROM yj_supplier_account WHERE username = ?",
                username);
        if (rows.isEmpty()) throw new IllegalStateException("供应商账号不存在");
        Map<String, Object> row = rows.get(0);
        if (!"1".equals(String.valueOf(row.get("enabled")))) {
            throw new IllegalStateException("账号已停用,不能修改密码");
        }
        String hash = String.valueOf(row.get("password_hash"));
        if (hash.isBlank() || !encoder.matches(oldPassword, hash)) {
            throw new IllegalStateException("原密码不正确");
        }
        jdbc.update("UPDATE yj_supplier_account SET password_hash = ?, update_by = ?, update_at = SYSDATETIME()"
                + " WHERE username = ?", encoder.encode(newPassword), username, username);
    }

    /** 该用户名是否属于供应商账号表(登录/回取会话时判分支用;表不可用时返回 false) */
    public boolean isSupplierAccount(String username) {
        if (username == null || username.isBlank()) return false;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM yj_supplier_account WHERE username = ?", Integer.class, username);
            return n != null && n > 0;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** 总览(供应商权限配置页顶部):账号数 / 供应商数 / 近 30 天打印次数 */
    public Map<String, Object> overview() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accounts", jdbc.queryForObject("SELECT COUNT(*) FROM yj_supplier_account", Integer.class));
        out.put("enabled", jdbc.queryForObject(
                "SELECT COUNT(*) FROM yj_supplier_account WHERE enabled='1'", Integer.class));
        out.put("suppliers", jdbc.queryForObject(
                "SELECT COUNT(DISTINCT supplier_code) FROM yj_supplier_account", Integer.class));
        Integer prints;
        try {
            prints = jdbc.queryForObject("SELECT COUNT(*) FROM yj_usage_log WHERE panel_name = N'供应商采购打印'"
                    + " AND created_at >= DATEADD(day, -30, SYSDATETIME())", Integer.class);
        } catch (Exception e) {
            prints = 0;
        }
        out.put("prints30d", prints);
        out.put("ledger", DataSourceRouter.current());
        return out;
    }

    // ==================== 供应商采购打印·日期范围偏好(2026-12-07) ====================
    //
    // 用户口径:「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来,现在先固定下来为今年
    // 2026-1-1到现在。供应商配置那可以统一设置默认配置。每个供应商可以在这个基础上再单独修改,
    // 并且保存记忆。」
    //
    // 三层取值(从高到低):
    //   ① 该供应商账号在 yj_supplier_account.print_date_from/to 上的覆盖(供应商自己改、自己保存);
    //   ② 全局默认 yj_app_setting.supplier_portal.print_date_from/to(供应商权限配置页统一设置);
    //   ③ 代码兜底 2026-01-01 ~ 至今(迁移也把这对缺省写进了参数表,这里只是双保险)。
    // 截止留空 = 至今(不设上限),正是用户说的「到现在」—— 不写死今天,否则过一天就过期。

    /** 全局默认起始日期参数键 / 截止参数键(与迁移脚本同一对键) */
    private static final String DATE_FROM_SETTING = "supplier_portal.print_date_from";
    private static final String DATE_TO_SETTING = "supplier_portal.print_date_to";
    /** 代码兜底起始日期(用户口径「先固定下来为今年 2026-1-1」) */
    private static final String DATE_FROM_FALLBACK = "2026-01-01";

    // ==================== 供应商打印·最高超额比例(2026-12-15) ====================
    // 用户口径:「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」。
    // 取值顺序与日期范围同一条思路:
    //   ① 该供应商账号在 yj_supplier_account.print_over_ratio 上的覆盖(空 = 跟随全局默认);
    //   ② 全局默认 yj_app_setting.supplier_portal.print_over_ratio(默认 0.2 = 20%);
    //   ③ 代码兜底 20%。
    // 2026-12-15 第二轮用户口径「内部账号也做限制」:
    //   · 供应商账号:账号覆盖 → 全局默认;
    //   · 内部账号:没有账号覆盖 ⇒ 直接跟随全局默认(送货单/材料码同样按它封顶,
    //     不再沿用 receive_over_ratio,也不再对送货单不设额度)。
    // 比例上限沿用 BatchService.MAX_OVER_RATIO(50%)。

    /** 全局默认最高超额比例参数键(与迁移脚本同一个键) */
    private static final String PRINT_OVER_RATIO_SETTING = "supplier_portal.print_over_ratio";
    /** 代码兜底最高超额比例:20%(用户口径「只能超额打20%」) */
    private static final double PRINT_OVER_RATIO_FALLBACK = 0.20d;

    /** 全局默认最高超额比例(0~0.5;缺省/非法按 20%) */
    public double globalPrintOverRatio() {
        return clampOverRatio(parseRatio(readSetting(PRINT_OVER_RATIO_SETTING), PRINT_OVER_RATIO_FALLBACK));
    }

    /** 某个供应商账号当前生效的最高超额比例(账号覆盖 → 全局默认) */
    public double printOverRatioOf(String username) {
        if (username != null && !username.isBlank() && !"system".equals(username)) {
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT print_over_ratio FROM yj_supplier_account WHERE username = ?", username);
                if (!rows.isEmpty() && rows.get(0).get("print_over_ratio") != null) {
                    return clampOverRatio(toNum(rows.get(0).get("print_over_ratio")));
                }
            } catch (RuntimeException ignore) {
                // 未跑迁移(缺列)/表不可用:按全局默认,不挡打印
            }
        }
        return globalPrintOverRatio();
    }

    /**
     * 当前会话生效的最高超额比例(所有账号都返回一个比例)。
     *
     * <ul>
     *   <li>供应商账号:该账号的 print_over_ratio 覆盖(空) ⇒ 全局默认;</li>
     *   <li>内部账号:没有账号覆盖 ⇒ 全局默认(2026-12-15「内部账号也做限制」)。</li>
     * </ul>
     * 送货单(无金额)与材料码(含历史送货单打码)都按它封顶。
     */
    public double currentPrintOverRatio() {
        return printOverRatioOf(currentUserName());
    }

    /** 比例钳制到 0~BatchService.MAX_OVER_RATIO;NaN/负数归 0 */
    private static double clampOverRatio(double v) {
        if (Double.isNaN(v) || v < 0d) return 0d;
        return Math.min(BatchService.MAX_OVER_RATIO, v);
    }

    /** 读参数转小数,空/非法用兜底值 */
    private static double parseRatio(String raw, double fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return Double.parseDouble(raw.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    /**
     * 当前会话**生效**的打印日期范围。
     *
     * <p>供应商会话:账号覆盖优先;账号没设过 ⇒ 全局默认。
     * 内部账号:没有"自己的覆盖",一律全局默认(可改但不落库 —— 他们不是某一家供应商)。
     *
     * @return {@code { dateFrom, dateTo, source('account'|'default'), canSave, supplierCode }}
     *         {@code dateTo} 空串 = 至今
     */
    public Map<String, Object> datePref() {
        Map<String, Object> def = globalDateDefaults();
        String from = str(def.get("dateFrom"));
        String to = str(def.get("dateTo"));
        String source = "default";
        Map<String, Object> acc = accountPrefRow(currentUserName());
        if (acc != null && (acc.get("f") != null || acc.get("t") != null)) {
            String af = str(acc.get("f"));
            from = af.isEmpty() ? from : af;   // 只设了截止 ⇒ 起始仍跟全局默认
            to = str(acc.get("t"));            // 空 = 至今(该账号自己取消过截止)
            source = "account";
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dateFrom", from);
        out.put("dateTo", to);
        out.put("source", source);
        out.put("canSave", acc != null && "1".equals(str(acc.get("enabled"))));
        out.put("supplierCode", acc == null ? "" : str(acc.get("supplier_code")));
        return out;
    }

    /**
     * 供应商自己保存打印日期范围(存到自己账号行;供应商会话专属)。
     * 内部账号调用一律拒绝 —— 他们的"默认"在供应商权限配置页统一设。
     */
    @Transactional
    public Map<String, Object> saveDatePref(String dateFrom, String dateTo) {
        String user = currentUserName();
        Map<String, Object> acc = accountPrefRow(user);
        if (acc == null) throw new AccessDeniedException("只有供应商账号可以保存自己的打印日期范围");
        if (!"1".equals(str(acc.get("enabled")))) throw new AccessDeniedException("供应商账号已停用");
        String f = normDate(dateFrom, "打印起始日期");
        String t = normDate(dateTo, "打印截止日期");
        if (!f.isEmpty() && !t.isEmpty() && f.compareTo(t) > 0) {
            throw new IllegalArgumentException("打印起始日期不能晚于截止日期");
        }
        jdbc.update("UPDATE yj_supplier_account SET print_date_from = ?, print_date_to = ?,"
                        + " update_by = ?, update_at = SYSDATETIME() WHERE username = ?",
                f.isEmpty() ? null : f, t.isEmpty() ? null : t, user, user);
        return datePref();
    }

    /** 全局默认日期范围(供应商权限配置页设;缺省 = 2026-01-01 ~ 至今) + 默认最高超额比例 */
    public Map<String, Object> globalDateDefaults() {
        String from = readSetting(DATE_FROM_SETTING);
        if (from.isEmpty()) from = DATE_FROM_FALLBACK;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dateFrom", from);
        out.put("dateTo", readSetting(DATE_TO_SETTING));
        out.put("overRatio", globalPrintOverRatio());
        return out;
    }

    /** 保存全局默认日期范围(权限闸门在控制器:requireAccountConfig) */
    @Transactional
    public Map<String, Object> saveGlobalDateDefaults(String dateFrom, String dateTo) {
        return saveGlobalDateDefaults(dateFrom, dateTo, null);
    }

    /**
     * 保存全局默认日期范围 + 最高超额比例(overRatio 为空 = 不改比例,兼容只传日期的老前端)。
     * 权限闸门在控制器:requireAccountConfig。
     */
    @Transactional
    public Map<String, Object> saveGlobalDateDefaults(String dateFrom, String dateTo, Double overRatio) {
        String f = normDate(dateFrom, "默认起始日期");
        String t = normDate(dateTo, "默认截止日期");
        if (!f.isEmpty() && !t.isEmpty() && f.compareTo(t) > 0) {
            throw new IllegalArgumentException("默认起始日期不能晚于截止日期");
        }
        String by = currentUserName();
        writeSetting(DATE_FROM_SETTING, f,
                "供应商采购打印·全局默认起始日期(2026-12-07 用户口径:先固定为今年 2026-1-1;"
                        + "在「供应商权限配置」里可改,每家供应商可在其账号上单独覆盖)", by);
        writeSetting(DATE_TO_SETTING, t,
                "供应商采购打印·全局默认截止日期(空 = 至今,不设上限)", by);
        if (overRatio != null) {
            if (Double.isNaN(overRatio) || overRatio < 0d || overRatio > BatchService.MAX_OVER_RATIO) {
                throw new IllegalArgumentException("最高超额比例应在 0~50% 之间");
            }
            writeSetting(PRINT_OVER_RATIO_SETTING, String.valueOf(overRatio),
                    "供应商采购打印·全局默认最高超额比例(0~1;默认 0.2 = 20%;打印送货单/材料码时"
                            + "最多可按订单数量超额该比例;在「供应商权限配置」里可改,每家供应商可单独覆盖)", by);
        }
        return globalDateDefaults();
    }

    /** 当前登录账号在 yj_supplier_account 的偏好行(不是供应商账号 ⇒ null) */
    private Map<String, Object> accountPrefRow(String username) {
        if (username == null || username.isBlank() || "system".equals(username)) return null;
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT username, supplier_code, enabled,"
                            + " CONVERT(varchar(10), print_date_from, 120) AS f,"
                            + " CONVERT(varchar(10), print_date_to, 120) AS t"
                            + " FROM yj_supplier_account WHERE username = ?", username);
            return rows.isEmpty() ? null : rows.get(0);
        } catch (RuntimeException e) {
            return null;   // 未跑迁移/表不可用:按"没有覆盖"处理,不挡打印页
        }
    }

    /** yj_app_setting 取值(没有/表不可用 ⇒ 空串) */
    private String readSetting(String key) {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 setting_value AS v FROM yj_app_setting WHERE setting_key = ?", key);
            return rows.isEmpty() ? "" : str(rows.get(0).get("v"));
        } catch (RuntimeException e) {
            return "";
        }
    }

    /** yj_app_setting 写值(有则 UPDATE、无则 INSERT;只碰这两列,两账套结构差异不影响) */
    private void writeSetting(String key, String value, String remark, String user) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM yj_app_setting WHERE setting_key = ?", Integer.class, key);
        if (n == null || n == 0) {
            jdbc.update("INSERT INTO yj_app_setting (setting_key, setting_value, remark, asp_user1, asp_time1)"
                            + " VALUES (?,?,?,?,SYSDATETIME())", key, value, remark, user);
        } else {
            jdbc.update("UPDATE yj_app_setting SET setting_value = ?, asp_time2 = SYSDATETIME() WHERE setting_key = ?",
                    value, key);
        }
    }

    /** yyyy-MM-dd 校验:合法回原串、空回空串、非法抛可读异常(前端弹提示) */
    private static String normDate(String raw, String label) {
        String s = str(raw);
        if (s.isEmpty()) return "";
        try {
            return java.time.LocalDate.parse(s).toString();
        } catch (RuntimeException e) {
            throw new IllegalArgumentException(label + "格式应为 yyyy-MM-dd");
        }
    }

    /** 数字兜底(BigDecimal/Double/String 都可能来,空 → 0) */
    private static double toNum(Object v) {
        if (v == null) return 0d;
        if (v instanceof Number n) return n.doubleValue();
        try { return Double.parseDouble(String.valueOf(v).trim()); } catch (Exception e) { return 0d; }
    }
    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }
}
