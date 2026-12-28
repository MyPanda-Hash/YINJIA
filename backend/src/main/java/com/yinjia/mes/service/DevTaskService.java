package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 产品开发下发(2026-09-09)。
 *
 * 业务:产品信息表(RD_PROD_INFO)归档后,可点侧边栏「产品开发」把该产品下发到 5 个下游文件面板,
 * 下游据此开展研发设计。下发记录写 rd_dev_task(产品 × 面板);
 * 开发状态不存表,查询时从下游单据 + yj_doc_status 实时推导,避免与单据脱节。
 *
 * 状态口径(取最高进度,单调不回退):
 *   已归档 → 开发完毕 | 审批中 → 开发审核中 | 有草稿 → 开发中 | 无单据 → 未开发
 *
 * 产品键不统一:规格书用「编号」(语义即产品编号),其余用「产品编号」。
 *
 * 2026-09-11:成型配方(RD_MOLD_FORMULA)并入成型工艺清单第 2 页签、组装BOM表(RD_ASM_BOM)并入
 * 组装工艺清单第 2 页签,菜单下线 —— 下游面板矩阵从 5 列收敛为 **4 列**(成型工艺清单/组装工艺清单/
 * 规格书/出货检验计划表)。组装工艺清单原先不在矩阵里(它没有「产品编号」列,推导不出状态),
 * 当日随合并补齐 RD_ASM_PROC.产品编号(参照 RD_PROD_INFO)后正式入列。
 * 历史 rd_dev_task 行仍指向 RD_MOLD_FORMULA/RD_ASM_BOM(不删,留审计),只是不再参与矩阵统计。
 */
@Service
public class DevTaskService {

    /** 下游面板 → { 表名, 产品键字段, 显示名 }(顺序即矩阵列顺序) */
    private static final Map<String, String[]> DEV_PANELS = new LinkedHashMap<>();
    /** 面板 → 产品键字段 */
    private static final Map<String, String> PRODUCT_KEY = new HashMap<>();

    static {
        // ⚠ 顺序 = 设计《产品开发系统需求汇总.xlsx》sheet「文件汇总表」第 9 行的**文件列顺序**:
        //    规格书 → 成型工艺清单 → 组装工艺清单 → 出货检验计划表
        //    (2026-09-30 用户口径「产品文件列表的字段排列顺序按设计来」;
        //     此前是 成型/组装/规格书/出货,与设计第 8/9 行 B8:M8/B9:M9 不符)
        //    本顺序即矩阵列序(devPanelMeta),产品文件列表与桌面「产品开发」矩阵都按它排;
        //    计数/受控推导/分发落库都按 panelCode 取值,与顺序无关(受控日期取各文件归档时点的 MAX)。
        DEV_PANELS.put("RD_SPEC_DOC", new String[]{"rd_spec_doc_head", "产品编号", "规格书"});
        DEV_PANELS.put("RD_MOLD_PROC", new String[]{"rd_mold_proc_head", "产品编号", "烧结工艺清单"});
        DEV_PANELS.put("RD_ASM_PROC", new String[]{"rd_asm_proc_head", "产品编号", "组装工艺清单"});
        DEV_PANELS.put("RD_INSP_PLAN", new String[]{"rd_insp_plan_head", "产品编号", "出货检验计划表"});
        // ⚠ 产品键列名逐面板不同:规格书那列 2026-09-30 由「编号」改名「产品编号」
        //   (旧键名被引擎当单据标识用,值会被单据号覆盖,见 migrate-rd-specdoc-prodno-2026-09-30.sql)
        DEV_PANELS.forEach((code, v) -> PRODUCT_KEY.put(code, v[1]));
    }

    /**
     * **同族文件**：同一份产品文件的不同模板 —— 分发只发一行、状态只占一格，
     * 但两个面板各自建单（2026-10-30 用户口径「两个入口在产品文件里面是属于同一份文件，
     * 只是模板不一样」「一个产品可能有两个工艺也可能就只有一个工艺」）。
     *
     * <p>键 = 同族模板，值 = 它跟随的**主文件面板码**。落地三处：
     * <ul>
     *   <li>分发责任人：只发 {@code RD_MOLD_PROC} 一行，{@code RD_X_SINTER} 沿用同一个责任人；</li>
     *   <li>编辑门禁：{@code ButtonService.devFileEditVerdict} 用主文件的负责人判定，
     *       否则「不在开发文件清单里 ⇒ 门禁不适用」会让**任何人**都能改 X烧结；</li>
     *   <li>文件列表矩阵：烧结那一格取两个模板里**状态更好**的那个（任一归档即开发完毕）。</li>
     * </ul>
     *
     * <p>⚠ 不要把同族模板塞进 {@link #DEV_PANELS}：那个 map 是**分发行**与**矩阵列**的唯一真源，
     * 塞进去会多出一列、把 totalCount 撑大，导致「只填一个模板」的产品永远到不了开发完毕。
     */
    private static final Map<String, String> FILE_ALIAS = Map.of("RD_X_SINTER", "RD_MOLD_PROC");

    /** 该面板跟随的主文件面板码（自身不是同族模板时原样返回） */
    public static String fileOwnerPanelOf(String panelCode) {
        String c = panelCode == null ? "" : panelCode.trim();
        return FILE_ALIAS.getOrDefault(c, c);
    }

    /** 该面板是否属于「开发文件」范畴（含同族模板）；编辑门禁据此决定要不要拦 */
    public static boolean isDevFilePanel(String panelCode) {
        return DEV_PANELS.containsKey(fileOwnerPanelOf(panelCode));
    }

    /** 某个主文件涵盖的全部面板码（主文件在前，同族模板随后）；矩阵取状态时遍历它 */
    public static List<String> panelsOfFile(String mainPanel) {
        List<String> out = new ArrayList<>();
        out.add(mainPanel);
        FILE_ALIAS.forEach((alias, owner) -> {
            if (owner.equals(mainPanel)) out.add(alias);
        });
        return out;
    }

    public static final String STATUS_NONE = "未开发";
    public static final String STATUS_DOING = "开发中";
    public static final String STATUS_REVIEW = "开发审核中";
    public static final String STATUS_DONE = "开发完毕";
    public static final String STATUS_DISPATCHED = "已下发";

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(DevTaskService.class);

    public DevTaskService(JdbcTemplate jdbc, PanelRegistry registry) {
        this.jdbc = jdbc;
        this.registry = registry;
    }

    public static Set<String> devPanelCodes() {
        return DEV_PANELS.keySet();
    }

    public static String productKeyOf(String panelCode) {
        return PRODUCT_KEY.get(panelCode);
    }

    /**
     * 剥掉「成型工艺清单」产品编号的 -tb 后缀，还原成原始产品编号。
     *
     * <p>【为什么需要它】2026-10-27 用户口径「选产品编号后自动加 -tb」——前端
     * {@code core/panel/productCodeSuffix.js} 的 {@code productCodeWithSuffix} 会把
     * {@code A-54-12} 写成 {@code A-54-12-tb} 存进 {@code rd_mold_proc_head}。而
     * {@code rd_dev_task} / {@code rd_prod_info_head} / {@code rd_spec_assign} 里存的
     * **永远是原始编号**。凡是「拿单据上的产品编号去查这三张表」的读取方都必须先过这一层。
     *
     * <p>⚠ 不过这一层**不会报错，只会查不到**，表现成两类故障：
     * <ul>
     *   <li>四文件编辑门禁误判「尚未分发责任人」⇒ 该文件**真正的责任人**被挡在保存之外
     *       （2026-11-02 用户报障：刘磊是 A-54-12 的烧结工艺责任人，却存不了草稿，admin 可以）；</li>
     *   <li>规格书漂移提示、产品开发进度矩阵一律取不到单据（静默缺功能，不报错）。</li>
     * </ul>
     *
     * <p>与前端 {@code rawProductCode} 同一口径：只剥**结尾**一层，大小写不敏感，容忍前后空格；
     * 空值返回空串（绝不产出只有后缀的脏值）。
     */
    public static String baseProductCode(String code) {
        if (code == null) return "";
        String s = code.trim();
        if (s.isEmpty()) return "";
        return s.replaceFirst("(?i)-tb$", "").trim();
    }

    /**
     * 同一个产品的两种写法（原始 / 原始-tb），供「按产品编号去查 head 表」的 SQL 用
     * {@code IN (?,?)} 兜底 —— 老单据存原值、新单据存带后缀值，两种都得认。
     */
    public static List<String> productCodeForms(String code) {
        String base = baseProductCode(code);
        if (base.isEmpty()) return List.of();
        return List.of(base, base + "-tb");
    }

    public static List<Map<String, String>> devPanelMeta() {
        List<Map<String, String>> out = new ArrayList<>();
        DEV_PANELS.forEach((code, v) -> {
            Map<String, String> m = new LinkedHashMap<>();
            m.put("panelCode", code);
            m.put("panelName", v[2]);
            out.add(m);
        });
        return out;
    }

    /** 该产品是否已下发过(按产品编号判定,不按单据) */
    public boolean dispatched(String productCode) {
        String code = baseProductCode(productCode);   // 单据上的 A-54-12-tb → rd_dev_task 里的 A-54-12
        if (code.isEmpty()) return false;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rd_dev_task WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                Integer.class, code);
        return n != null && n > 0;
    }

    /** 该产品已下发的目标面板集合 */
    public Set<String> dispatchedPanels(String productCode) {
        Set<String> out = new LinkedHashSet<>();
        String code = baseProductCode(productCode);
        if (code.isEmpty()) return out;
        jdbc.queryForList(
                        "SELECT 目标面板 FROM rd_dev_task WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                        String.class, code)
                .forEach(out::add);
        return out;
    }

    /**
     * 分发责任人(2026-09-20 口径):把产品写到 4 个下游面板,**每个面板一个责任人**。
     *
     * 与原「产品开发下发」的差别:
     *   · 不再是"发过一次即 already 短路" —— 已分发的产品**可以改人**(UPDATE 而非跳过),
     *     否则"分发后随时改责任人"这条口径落不了地;
     *   · 载荷 picks = { 面板: 账号 } 决定每行负责人;未给某面板时退回 defaultOwner(产品负责人解析值,可空=挂起)。
     * 返回 already = 本次调用前是否已完整分发过(4 行齐全),供调用方决定发消息/回显。
     */
    @Transactional
    public Map<String, Object> dispatch(String productCode, String productName, String sourceDocNo, String user,
                                        String defaultOwner, Map<String, String> picks) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (productCode == null || productCode.isBlank()) {
            throw new IllegalArgumentException("产品编号为空,无法下发");
        }
        Map<String, String> existing = assignsOf(productCode);
        boolean already = existing.size() >= DEV_PANELS.size() && !existing.containsValue(null);
        LocalDateTime now = LocalDateTime.now();
        Map<String, String> assigns = new LinkedHashMap<>();
        for (Map.Entry<String, String[]> e : DEV_PANELS.entrySet()) {
            String panel = e.getKey();
            String owner = picks != null && picks.containsKey(panel) ? picks.get(panel) : defaultOwner;
            assigns.put(panel, owner);
            int rowId = rowIdOf(productCode, panel);
            if (rowId > 0) {
                jdbc.update("UPDATE rd_dev_task SET 负责人 = ?, 产品名称 = ?, 源单据号 = ?, 下发人 = ?, 下发时间 = ?,"
                                + " asp_user2 = ?, asp_time2 = ?, asp_cancel = 'N' WHERE id = ?",
                        owner, productName, sourceDocNo, user, now, user, now, rowId);
            } else {
                jdbc.update("INSERT INTO rd_dev_task (产品编号,产品名称,源单据号,目标面板,负责人,下发人,下发时间,asp_user1,asp_time1) "
                                + "VALUES (?,?,?,?,?,?,?,?,?)",
                        productCode, productName, sourceDocNo, panel, owner, user, now, user, now);
            }
        }
        out.put("already", already);
        out.put("productCode", productCode);
        out.put("panels", DEV_PANELS.keySet());
        out.put("assigns", assigns);
        fillSupervisor(out, productCode);
        return out;
    }

    /** 该产品×面板的活任务行 id(无则 0) */
    private int rowIdOf(String productCode, String panel) {
        String code = baseProductCode(productCode);
        if (code.isEmpty()) return 0;
        List<Integer> ids = jdbc.queryForList(
                "SELECT TOP 1 id FROM rd_dev_task WHERE 产品编号 = ? AND 目标面板 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                Integer.class, code, panel);
        return ids.isEmpty() || ids.get(0) == null ? 0 : ids.get(0);
    }

    /** 成型按实际炭棒归属查分发。来源产品已经确定，不能再剥一次后缀。 */
    Map<String, String> moldAssignments(String rod) {
        return assignmentsForProduct(MoldRodCodes.sourceProduct(jdbc, rod));
    }

    /** 该产品的四文件分工。 */
    public Map<String, String> assignsOf(String productCode) {
        return assignmentsForProduct(baseProductCode(productCode));
    }

    private Map<String, String> assignmentsForProduct(String code) {
        Map<String, String> out = new LinkedHashMap<>();
        if (code.isEmpty()) return out;
        jdbc.query("SELECT 目标面板, 负责人 FROM rd_dev_task WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                rs -> {
                    out.put(rs.getString("目标面板"), rs.getString("负责人"));
                }, code);
        return out;
    }

    /** 分发状态(前端弹窗/按钮用):是否已分发、四文件分工(账号 + 姓名)、总负责人 */
    public Map<String, Object> assignState(String productCode) {
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, String> assigns = assignsOf(productCode);
        Map<String, String> names = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : assigns.entrySet()) {
            names.put(e.getKey(), e.getValue() == null ? "" : realNameOf(e.getValue()));
        }
        out.put("productCode", productCode == null ? "" : productCode);
        out.put("dispatched", dispatched(productCode));
        out.put("assigns", assigns);
        out.put("assignNames", names);
        fillSupervisor(out, productCode);
        return out;
    }

    /** 启用账号清单(两级审批选人 / 分发选人;按姓名排序,前端下拉直接用) */
    public List<Map<String, Object>> enabledUsers() {
        return jdbc.queryForList(
                "SELECT username, ISNULL(real_name, username) AS realName FROM yj_user"
                        + " WHERE ISNULL(enabled,'1') = '1' ORDER BY ISNULL(real_name, username)");
    }

    /**
     * 产品变更申请单:启用账号 → 各自所属的**纸面部门行**(2026-12-02 用户口径第 5 条
     * 「根据会签人带入各个部门行」)。
     *
     * <p>映射口径与保存侧门禁**逐字同一套**（{@code ButtonService.changeDeptsOf} /
     * {@code ensureChangeDeptRows}）：
     * <pre>yj_user.dept_id → yj_change_dept.dept_id → yj_change_dept.部门（按 sort, 部门）</pre>
     * 前端据此在「会签人」多选变化时重建纸面「三、部门评审意见」的行；这里只读、不写库。</p>
     *
     * <p>返回结构（前端 {@code changeDeptRows.deptRowsBySigners} 消费）：
     * <pre>{ depts: ["开发部", …],           // 纸面部门行全量，按 sort —— 合并多账号时用它定序
     *   users: [{ username, realName, depts: ["品质部", …] }, …] }</pre>
     * admin / 没配 dept_id 的账号 {@code depts} 是空数组（不是 null，前端免判空）。</p>
     *
     * <p>⚠ 纸面部门名在 {@code yj_dept} 里并不存在（历史原因），故映射表是唯一真源；
     * 同一部门可能对应多个系统部门 id（如开发部 7/8/11），SQL 用 DISTINCT 去重，
     * Java 侧再用 LinkedHashSet 兜一次，避免一个账号出现两个「开发部」。</p>
     */
    public Map<String, Object> changeUserDepts() {
        // 纸面部门行全量（与 ButtonService.changeDeptRows 同一 SQL 口径：GROUP BY 去重 + MIN(sort) 定序）
        List<String> paperDepts = jdbc.queryForList(
                "SELECT 部门 FROM yj_change_dept GROUP BY 部门, sort ORDER BY MIN(sort), 部门", String.class);
        // 账号 → 部门（只取有映射的；ORDER BY sort 保证每个账号的 depts 也是纸面顺序）
        List<Map<String, Object>> pairs = jdbc.queryForList(
                "SELECT DISTINCT u.username AS username, c.部门 AS dept, c.sort AS sortKey"
                        + " FROM yj_user u JOIN yj_change_dept c ON c.dept_id = u.dept_id"
                        + " WHERE ISNULL(u.enabled,'1') = '1'"
                        + " ORDER BY c.sort, c.部门");
        Map<String, Set<String>> deptSet = new HashMap<>();
        for (Map<String, Object> r : pairs) {
            Object u = r.get("username");
            Object d = r.get("dept");
            if (u == null || d == null) continue;
            deptSet.computeIfAbsent(String.valueOf(u), k -> new LinkedHashSet<>()).add(String.valueOf(d));
        }
        List<Map<String, Object>> users = new ArrayList<>();
        for (Map<String, Object> u : enabledUsers()) {
            String name = String.valueOf(u.get("username"));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("username", name);
            row.put("realName", u.get("realName"));
            row.put("depts", new ArrayList<>(deptSet.getOrDefault(name, Set.of())));
            users.add(row);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("depts", paperDepts);
        out.put("users", users);
        return out;
    }



    /** 输出补总负责人字段(supervisor/supervisorName/supervisorResolved) */
    private void fillSupervisor(Map<String, Object> out, String productCode) {
        String supervisor = supervisorOf(productCode);
        out.put("supervisor", supervisor == null ? "" : supervisor);
        out.put("supervisorName", supervisor == null ? "" : realNameOf(supervisor));
        out.put("supervisorResolved", supervisor != null);
    }

    /** 姓名 → 启用账号(产品信息表「责任人」是姓名,rd_spec_assign/rd_dev_task 存账号);
     *  同名取最小 id(确定性);查无返回 null。 */
    public String resolveUsername(String realName) {
        if (realName == null || realName.isBlank()) return null;
        List<String> rows = jdbc.queryForList(
                "SELECT TOP 1 username FROM yj_user WHERE real_name = ? AND ISNULL(enabled,'1') = '1' ORDER BY id",
                String.class, realName.trim());
        return rows.isEmpty() || rows.get(0) == null ? null : String.valueOf(rows.get(0));
    }

    /**
     * 该产品的总负责人账号(活值):rd_dev_task.负责人 快照优先;历史行/挂起(NULL)时
     * 懒重解——按产品信息表「责任人」姓名匹配启用账号并回填快照。查无返回 null(任务挂起)。
     * 产品信息改负责人后,这里返回的是新负责人(权限判定用它,不用 rd_spec_assign 里的旧快照)。
     */
    public String supervisorOf(String productCode) {
        // 与 assignsOf 同源:单据上的 A-54-12-tb 必须还原成 A-54-12 才能命中 rd_dev_task / 产品信息表
        final String code = baseProductCode(productCode);
        if (code.isEmpty()) return null;
        List<String> cur = jdbc.queryForList(
                "SELECT TOP 1 负责人 FROM rd_dev_task WHERE 产品编号 = ? AND 负责人 IS NOT NULL"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                String.class, code);
        if (!cur.isEmpty()) return String.valueOf(cur.get(0)).trim();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 责任人 FROM rd_prod_info_head WHERE 产品编号 = ? AND 责任人 IS NOT NULL"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", code);
        if (rows.isEmpty()) return null;
        Object nm = rows.get(0).get("责任人");
        if (nm == null || String.valueOf(nm).isBlank()) return null;
        String account = resolveUsername(String.valueOf(nm));
        if (account != null) {
            jdbc.update("UPDATE rd_dev_task SET 负责人 = ? WHERE 产品编号 = ? AND 负责人 IS NULL", account, code);
        }
        return account;
    }

    /** 总负责人或管理员判定(活值,经 supervisorOf 懒重解;挂起产品仅管理员) */
    public boolean isSupervisorOrAdmin(String productCode, String user) {
        if (user == null || user.isBlank()) return false;
        if (isAdmin(user)) return true;
        String supervisor = supervisorOf(productCode);
        return supervisor != null && AccountIdentity.same(supervisor, user);
    }

    /** 规格书分配总览:某产品已分发的全部规格书单(负责人弹窗用;assigns 含单据状态) */
    public Map<String, Object> specAssignState(String productCode) {
        Map<String, Object> out = new LinkedHashMap<>();
        // 单据上可能是 A-54-12-tb,这张表存原始编号 ⇒ 统一还原后再查
        final String code = baseProductCode(productCode);
        if (code.isEmpty()) {
            out.put("assigns", List.of());
            return out;
        }
        out.put("productCode", productCode);
        out.put("dispatched", dispatched(code));
        fillSupervisor(out, code);
        List<Map<String, Object>> p = jdbc.queryForList(
                "SELECT TOP 1 产品名称 FROM rd_prod_info_head WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id DESC", code);
        out.put("productName", p.isEmpty() || p.get(0).get("产品名称") == null ? "" : String.valueOf(p.get(0).get("产品名称")));
        out.put("assigns", jdbc.queryForList(
                "SELECT a.单据编号, a.规格书种类, a.责任人, a.负责人, ISNULL(u.real_name, N'') AS ownerName,"
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                        + " WHEN ISNULL(s.deleting,'N')='Y' THEN N'删除申请中' WHEN ISNULL(s.modify_state,N'')='R' THEN N'修改申请中'"
                        + " WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' WHEN ISNULL(s.modify_state,N'')='Y' THEN N'修改中'"
                        + " WHEN ISNULL(s.archived,'N')='Y' THEN N'已归档' ELSE N'草稿' END AS status"
                        + " FROM rd_spec_assign a LEFT JOIN yj_user u ON u.username = a.责任人"
                        + " LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SPEC_DOC' AND s.doc_no = a.单据编号"
                        + " WHERE a.产品编号 = ? AND ISNULL(a.asp_cancel,'N') <> 'Y' ORDER BY a.id", productCode));
        // 可分配候选单(2026-09-12 用户口径:分发=把已有单据分给人,不再按种类建单):
        // 存活、未分配、且 编号为空(普通保存从不写该列)或已等于本产品编号(分发/历史导入盖过章)。
        // 删除申请中/已中止单据不再出现(2026-09-12「删除的就不再显示选择」:归档单点删除待审批 = 用户眼里的"已删除")
        out.put("docs", jdbc.queryForList(
                "SELECT h.单据编号, ISNULL(h.规格书种类, N'') AS 规格书种类,"
                        + " CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                        + " WHEN ISNULL(s.deleting,'N')='Y' THEN N'删除申请中' WHEN ISNULL(s.modify_state,N'')='R' THEN N'修改申请中'"
                        + " WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' WHEN ISNULL(s.modify_state,N'')='Y' THEN N'修改中'"
                        + " WHEN ISNULL(s.archived,'N')='Y' THEN N'已归档' ELSE N'草稿' END AS status"
                        + " FROM rd_spec_doc_head h LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SPEC_DOC' AND s.doc_no = h.单据编号"
                        + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'"
                        // ⚠ 2026-10-16 修:`h.编号` 这一列**在 rd_spec_doc_head 上不存在**(实测列清单:
                        //   id/单据编号/单据日期/名称/产品编号/…/规格书种类/…;历史上叫「编号」的列已不在)
                        //   ⇒ 每次打开产品信息表的「规格书分发」都 500:列名 '编号' 无效,
                        //   于是用户报的「申请修改后回去产品信息表分配责任人会报错」根本走不通。
                        //   分发盖章写的就是**产品编号**(见 ButtonService 分发路径 UPDATE ... SET 产品编号=?),
                        //   故此处判据同步改成 产品编号。
                        + " AND ISNULL(s.deleting,'N') <> 'Y' AND ISNULL(s.stopped,'N') <> 'Y' AND (h.产品编号 IS NULL OR h.产品编号 = ?)"
                        + " AND NOT EXISTS (SELECT 1 FROM rd_spec_assign a WHERE a.单据编号 = h.单据编号 AND ISNULL(a.asp_cancel,'N') <> 'Y')"
                        + " ORDER BY h.id DESC", productCode));
        return out;
    }

    /** 单张规格书单的分配(hasAssign=false 表示未分配,不受编辑封锁约束) */
    public Map<String, Object> specAssignOfDoc(String docNo) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (docNo == null || docNo.isBlank()) {
            out.put("hasAssign", false);
            return out;
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT a.产品编号, a.规格书种类, a.责任人, a.负责人, ISNULL(u.real_name, N'') AS ownerName"
                        + " FROM rd_spec_assign a LEFT JOIN yj_user u ON u.username = a.责任人"
                        + " WHERE a.单据编号 = ? AND ISNULL(a.asp_cancel,'N') <> 'Y'", docNo);
        if (rows.isEmpty()) {
            out.put("hasAssign", false);
            return out;
        }
        Map<String, Object> a = rows.get(0);
        String productCode = String.valueOf(a.get("产品编号"));
        String supervisor = supervisorOf(productCode);
        out.put("hasAssign", true);
        out.put("owner", String.valueOf(a.get("责任人")));
        out.put("ownerName", String.valueOf(a.get("ownerName")));
        out.put("kind", String.valueOf(a.get("规格书种类")));
        out.put("productCode", productCode);
        out.put("supervisor", supervisor == null ? "" : supervisor);
        out.put("supervisorName", supervisor == null ? "" : realNameOf(supervisor));
        return out;
    }

    /**
     * 该产品规格书的「批准」落款（rd_spec_doc_head.批准日期；未批准/无规格书 = 空串）。
     * 2026-11-06 用户口径：批准那格是「账号名加日期」，列表里已批准的产品直接显示它。
     */
    private String specApprovedOf(String productCode) {
        try {
            List<String> rows = jdbc.queryForList(
                    "SELECT TOP 1 批准日期 FROM rd_spec_doc_head WHERE 产品编号 = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY 单据编号 DESC", String.class, productCode);
            return rows.isEmpty() || rows.get(0) == null ? "" : String.valueOf(rows.get(0)).trim();
        } catch (Exception e) {
            return "";
        }
    }

    /** 当前登录账号（与 PanelPermissionService.currentUserName 同口径，这里只做落款取人） */
    private String currentUserNameOf() {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : "system";
    }

    private String realNameOf(String username) {
        if (username == null || username.isBlank()) return "";
        List<String> rows = jdbc.queryForList(
                "SELECT real_name FROM yj_user WHERE username = ?", String.class, username);
        return rows.isEmpty() || rows.get(0) == null ? "" : String.valueOf(rows.get(0));
    }

    /**
     * 产品文件列表 · 规格书「批准」落款（2026-11-06 用户口径）。
     *
     * 「谁点击了批准按钮就回填进批准这一栏，也是账号名加日期」——写
     * rd_spec_doc_head.批准日期（单列合写「姓名/yyyy.M.d」，与制订/审核同格式）。
     * 权限闸门在 controller（specapprove 词），本方法只负责落款。
     *
     * <p>2026-12-01 用户口径:「和是否受控和受控日期有关系,批准了才受控,同时写入批准的的时间为受控日期」
     * ⇒ 同一句 UPDATE 里把该文件头表的受控标记一并写上(备用列池:备用1=是否受控 / 备用2=受控日期,
     * 与 ButtonService.markFileControlled 完全同口径、同一时间源 GETDATE(),保证"受控日期 == 批准时间")。
     * 这样产品文件列表那行的「是否受控/受控日期」立即变「是/批准时刻」,不需要再点一次归档。
     *
     * @return 落款结果 {docNo, 批准日期, 受控日期}
     */
    public Map<String, Object> specApprove(String docNo) {
        String who = currentUserNameOf();
        String name = realNameOf(who);
        String stamp = (name.isBlank() ? who : name) + "/"
                + java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyy.M.d"));
        int n = jdbc.update("UPDATE rd_spec_doc_head SET 批准日期 = ?,"
                        + " 备用1 = N'是', 备用2 = CONVERT(nvarchar(20), GETDATE(), 120),"
                        + " asp_user2 = ?, asp_time2 = SYSDATETIME()"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", stamp, who, docNo);
        if (n == 0) throw new IllegalStateException("规格书不存在或已作废：" + docNo);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("docNo", docNo);
        out.put("批准日期", stamp);
        // 回读受控日期(同一条 UPDATE 刚写的 GETDATE()):前端拿它就地刷新「受控日期」列
        try {
            List<String> ctl = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(备用2,'') FROM rd_spec_doc_head WHERE 单据编号 = ?", String.class, docNo);
            out.put("受控日期", ctl.isEmpty() || ctl.get(0) == null ? "" : String.valueOf(ctl.get(0)).trim());
        } catch (Exception e) {
            out.put("受控日期", "");
        }
        return out;
    }

    private boolean isAdmin(String user) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT is_admin FROM yj_user WHERE username=?", user);
        return !rows.isEmpty() && "Y".equals(String.valueOf(rows.get(0).get("is_admin")));
    }

    static List<String> fileCodes(JdbcTemplate jdbc, String panel, String product) {
        return "RD_MOLD_PROC".equals(panel) ? MoldRodCodes.forProduct(jdbc, product) : productCodeForms(product);
    }

    /** 单产品 × 单面板的开发状态(实时推导) */
    public String statusOf(String productCode, String panelCode) {
        return statusTextOf(statusAndDocNo(productCode, panelCode).get("lvl"));
    }

    /**
     * 该产品在该文件面板的**状态所对应的那张单**的单据号(空串 = 未建单)。
     *
     * 与 {@link #statusOf} **同一取法**(同一排序:归档 > 待审 > 草稿,同级取最新一张)——
     * 前端产品文件列表点状态要直达的就是这张单,两者取法一分叉就会出现
     * 「显示开发完毕、点进去却打开另一张单」。
     */
    public String docNoOf(String productCode, String panelCode) {
        return statusAndDocNo(productCode, panelCode).get("docNo");
    }

    /** 单产品 × 单面板:开发状态级别 + 该状态那张单的单据号(一次查询取两样) */
    private Map<String, String> statusAndDocNo(String productCode, String panelCode) {
        String[] meta = DEV_PANELS.get(panelCode);
        if (meta == null || productCode == null || productCode.isBlank()) {
            return Map.of("lvl", "0", "docNo", "");
        }
        List<String> forms = fileCodes(jdbc, panelCode, productCode);
        if (forms.isEmpty()) return Map.of("lvl", "0", "docNo", "");
        String table = meta[0];
        String key = meta[1];
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 h.[单据编号] AS no,"
                        + " ISNULL(s.archived,'N') AS arc, ISNULL(s.pending,'N') AS pend "
                        + "FROM " + table + " h "
                        + "LEFT JOIN yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.[单据编号] "
                        + "WHERE h." + key + " IN (" + MoldRodCodes.marks(forms) + ") AND ISNULL(h.asp_cancel,'N') <> 'Y' "
                        + "AND ISNULL(s.canceled,'N') <> 'Y' "
                        + "ORDER BY CASE WHEN ISNULL(s.archived,'N')='Y' THEN 3"
                        + " WHEN ISNULL(s.pending,'N')='Y' THEN 2 ELSE 1 END DESC, h.id DESC",
                MoldRodCodes.panelArgs(panelCode, forms));
        if (rows.isEmpty() || rows.get(0) == null) return Map.of("lvl", "0", "docNo", "");
        Map<String, Object> r = rows.get(0);
        String lvl = "Y".equals(String.valueOf(r.get("arc"))) ? "3"
                : ("Y".equals(String.valueOf(r.get("pend"))) ? "2" : "1");
        Object no = r.get("no");
        return Map.of("lvl", lvl, "docNo", no == null ? "" : String.valueOf(no));
    }

    /**
     * 主文件 + 同族模板里**状态最好**的那一份（矩阵那一格用它）。
     *
     * <p>排序口径与 {@link #statusAndDocNo} 一致：已归档(3) &gt; 审批中(2) &gt; 有单(1) &gt; 无单(0)。
     * 同级别时优先「有单据号」的那份 —— 前端点状态要能直达那张单，取不到单号点了没反应。
     *
     * <p>例：某产品只填了 X烧结且已归档 ⇒ 烧结那一格显示「开发完毕」、点进去是 X烧结那张单；
     * 两个模板都建了单时，取归档的那份（都归档则取主文件 RD_MOLD_PROC）。
     */
    private Map<String, String> bestOfFile(String productCode, String mainPanel) {
        Map<String, String> best = null;
        for (String p : panelsOfFile(mainPanel)) {
            Map<String, String> sd = statusAndDocNo(productCode, p);
            if (best == null || lvlRank(sd.get("lvl")) > lvlRank(best.get("lvl"))
                    || (lvlRank(sd.get("lvl")) == lvlRank(best.get("lvl"))
                        && String.valueOf(best.get("docNo")).isBlank() && !sd.get("docNo").isBlank())) {
                best = sd;
            }
        }
        return best == null ? Map.of("lvl", "0", "docNo", "") : best;
    }

    /** "3"/"2"/"1"/"0" → 可比较的整数（无法识别按 0 处理，不抛错） */
    private static int lvlRank(String lvl) {
        try {
            return Integer.parseInt(String.valueOf(lvl).trim());
        } catch (Exception e) {
            return 0;
        }
    }

    /** 状态级别 → 文案(口径:已归档 → 开发完毕 | 审批中 → 开发审核中 | 有单 → 开发中 | 无单 → 未开发) */
    private static String statusTextOf(String lvl) {
        return switch (lvl == null ? "0" : lvl) {
            case "3" -> STATUS_DONE;
            case "2" -> STATUS_REVIEW;
            case "1" -> STATUS_DOING;
            default -> STATUS_NONE;
        };
    }

    /**
     * 该产品在该面板的参照标注:未下发 → 空(不标注,不属于下发流程);
     * 已下发 → 未开发 / 已开发。
     */
    public String annotate(String productCode, String panelCode) {
        if (productCode == null || productCode.isBlank()) return "";
        if (!dispatchedTo(productCode, panelCode)) return "";
        String st = statusOf(productCode, panelCode);
        return STATUS_NONE.equals(st) ? STATUS_NONE : "已开发";
    }

    /** 该产品是否已下发到指定面板 */
    public boolean dispatchedTo(String productCode, String panelCode) {
        if (productCode == null || productCode.isBlank()) return false;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rd_dev_task WHERE 产品编号 = ? AND 目标面板 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                Integer.class, productCode, panelCode);
        return n != null && n > 0;
    }

    /** 批量标注:产品编号列表 → { 未开发 | 已开发 } */
    public Map<String, String> annotateBatch(String panelCode, List<String> productCodes) {
        Map<String, String> out = new LinkedHashMap<>();
        if (productCodes == null) return out;
        for (String code : productCodes) {
            if (code == null || code.isBlank()) continue;
            out.put(code, annotate(baseProductCode(code), fileOwnerPanelOf(panelCode)));
        }
        return out;
    }

    /**
     * 已下发产品的开发矩阵:一行 = 一个产品,列 = 5 个下游面板。
     *
     * <p>**行必须以「产品信息表」为根**(2026-10-30 用户口径:「本地的这个产品文件列表也是和
     * 产品信息表关联的,没有对应的产品信息表就不显示了,现在我只有一个产品信息表,但是有三个
     * 文件列表数据」)。此前直接对 `rd_dev_task` 按产品编号 GROUP BY ⇒ 只要历史上给某个产品编号
     * 下发过文件,即使那个产品的产品信息表从没建过/已作废,它照样占一行(本地实测 3 行 vs 1 张表)。
     *
     * <p>判活两侧都排(与 QueryService / 本文件其它取数同口径):
     * <ul>
     *   <li>`asp_cancel='Y'` —— 业务行软删;</li>
     *   <li>`yj_doc_status.canceled='Y'` —— 作废/删除**只写这里,不动 asp_cancel**,
     *       只查前者会把作废单当成还活着(2026-10-30 的另一个坑,同批修过项目流程管控)。</li>
     * </ul>
     * <p>⚠ 产品编号两边的空值都必须排除:空 = 空 会把「产品编号没填的产品信息表」匹配到
     * 所有缺编号的下发行上,等于又放开了一道口子。
     */
    public List<Map<String, Object>> board() {
        List<Map<String, Object>> tasks = jdbc.queryForList(
                "SELECT t.产品编号, MAX(t.产品名称) AS 产品名称, MAX(t.源单据号) AS 源单据号,"
                        + " MAX(t.下发人) AS 下发人, MAX(t.下发时间) AS 下发时间"
                        + " FROM rd_dev_task t WHERE ISNULL(t.asp_cancel,'N') <> 'Y'"
                        + " AND LTRIM(RTRIM(ISNULL(t.产品编号, N''))) <> N''"
                        + " AND EXISTS (SELECT 1 FROM rd_prod_info_head h"
                        + "   WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + "     AND LTRIM(RTRIM(ISNULL(h.产品编号, N''))) <> N''"
                        + "     AND LTRIM(RTRIM(h.产品编号)) = LTRIM(RTRIM(t.产品编号))"
                        + "     AND NOT EXISTS (SELECT 1 FROM yj_doc_status s"
                        + "       WHERE s.panel_code = N'RD_PROD_INFO' AND s.doc_no = h.[单据编号]"
                        + "         AND ISNULL(s.canceled,'N') = 'Y'))"
                        + " GROUP BY t.产品编号 ORDER BY MAX(t.下发时间) DESC");
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> t : tasks) {
            String productCode = String.valueOf(t.get("产品编号"));
            Map<String, Object> row = new LinkedHashMap<>(t);
            Map<String, String> cells = new LinkedHashMap<>();
            // 每格状态对应的单据号(前端点状态直达该单;未开发=空)——与状态同一取法,一次查询取两样
            Map<String, String> docNos = new LinkedHashMap<>();
            int done = 0;
            int doing = 0;
            for (String panel : DEV_PANELS.keySet()) {
                // 同族文件(烧结工艺清单 + X烧结工艺清单)：取两个模板里**状态更好**的那个 ——
                // 用户口径「属于同一份文件，只是模板不一样」⇒ 任一归档即算这一份开发完毕。
                // 只填一个模板的产品不会因此卡在「开发中」。
                Map<String, String> sd = bestOfFile(productCode, panel);
                String st = statusTextOf(sd.get("lvl"));
                cells.put(panel, st);
                if (!STATUS_NONE.equals(st) && !sd.get("docNo").isBlank()) docNos.put(panel, sd.get("docNo"));
                if (STATUS_DONE.equals(st)) done++;
                else if (!STATUS_NONE.equals(st)) doing++;
            }
            row.put("cells", cells);
            row.put("docNos", docNos);
            row.put("doneCount", done);
            row.put("totalCount", DEV_PANELS.size());
            row.put("overall", done >= DEV_PANELS.size() ? STATUS_DONE
                    : (done + doing > 0 ? STATUS_DOING : STATUS_NONE));
            // 产品负责人(2026-10-19 用户口径:「产品文件列表的产品负责人填写对应的产品编号的
            //   规格书的负责人」)—— 此前 board() 压根没这个键,列表那一列一直是空的。
            row.put("产品负责人", specOwnerNameOf(productCode));
            // 规格书「批准」落款（2026-11-06）：已批准的产品在列表里显示「姓名/日期」而不是按钮。
            row.put("批准日期", specApprovedOf(productCode));
            // 产品信息表的填写人（2026-11-11 用户口径）：矩阵在 4 列文件之前先显示来源单据的信息。
            row.put("填写人", prodInfoFillerOf(productCode));
            out.add(row);
        }
        return out;
    }

    /**
     * 产品文件列表「产品负责人」= 该产品**规格书的负责人**(2026-10-19 用户口径)。
     *
     * 取法:rd_dev_task 里 目标面板=RD_SPEC_DOC 那行的负责人(存的是账号) → 转姓名显示;
     *   未分发/挂起(没有那一行或负责人为空)时退回产品信息表的总负责人(supervisorOf),
     *   再没有就空串 —— 不让这一列因为分发缺失而整片空白。
     */
    /**
     * 产品信息表的「填写人」—— 该产品那条产品信息表的**编辑人**（2026-12-12 用户口径）。
     *
     * <p>2026-11-11 首版取的是**制单人** asp_user1（"这张单是谁建的"）；2026-12-12 用户报障
     * 「产品文件列表的填写人应该是对应的产品信息表的编辑人，第一行的 B-97-02 错了」⇒ 改为取
     * 纸面那格「编辑人」（ButtonService 每次保存都会把当前操作人姓名写进 rd_prod_info_head.编辑人）。
     * 两者语义不同：制单人是**建单人**，编辑人是**最后保存这张单的人** —— 用户要看的是后者。</p>
     *
     * <p>兜底顺序：编辑人（存的就是姓名）→ 制单人账号转姓名 → 制单人账号本身。
     * 历史单据若 编辑人 为空（早期批量导入），退回制单人，不让这一列空着 —— 空着会被误读成"没人填"。
     * 同产品多条（历史作废）取最新一条、跳过已作废。</p>
     */
    private String prodInfoFillerOf(String productCode) {
        if (productCode == null || productCode.isBlank()) return "";
        try {
            Map<String, Object> row = jdbc.queryForMap(
                    "SELECT TOP 1 ISNULL(h.编辑人,N'') AS editor, ISNULL(h.asp_user1,N'') AS creator"
                            + " FROM rd_prod_info_head h"
                            + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                            + "   AND LTRIM(RTRIM(ISNULL(h.产品编号, N''))) = LTRIM(RTRIM(?))"
                            + " ORDER BY h.id DESC",
                    productCode);
            String editor = row.get("editor") == null ? "" : String.valueOf(row.get("editor")).trim();
            if (!editor.isEmpty()) return editor;
            String acc = row.get("creator") == null ? "" : String.valueOf(row.get("creator")).trim();
            if (!acc.isEmpty()) {
                String name = realNameOf(acc);
                return (name == null || name.isBlank()) ? acc : name;
            }
        } catch (Exception e) {
            log.warn("[RD_PROD_DOCLIST] 取产品信息表填写人失败 product={}: {}", productCode, e.getMessage());
        }
        return "";
    }

    private String specOwnerNameOf(String productCode) {
        try {
            String acc = jdbc.queryForObject(
                    "SELECT TOP 1 负责人 FROM rd_dev_task WHERE 产品编号 = ? AND 目标面板 = 'RD_SPEC_DOC'"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y' AND 负责人 IS NOT NULL ORDER BY id DESC",
                    String.class, productCode);
            if (acc != null && !acc.isBlank()) return realNameOf(acc);
        } catch (Exception e) {
            log.warn("[RD_PROD_DOCLIST] 取规格书负责人失败 product={}: {}", productCode, e.getMessage());
        }
        String sup = supervisorOf(productCode);
        return sup == null ? "" : realNameOf(sup);
    }

    /** 产品信息表侧边栏「产品开发」按钮状态:disabled / dispatched / ready;
     *  已下发时附带总负责人字段(「规格书分发」按钮显隐依据,顺带承担懒重解) */
    public Map<String, Object> buttonState(String productCode) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("productCode", productCode == null ? "" : productCode);
        boolean disp = dispatched(productCode);
        out.put("dispatched", disp);
        if (disp) fillSupervisor(out, productCode);
        return out;
    }

    /** 通知只取发给当前账号的未开发任务；查看面板或管理系统不等于被分配任务。 */
    public List<Map<String, Object>> pendingFor(String user, Set<String> visiblePanels, int limit) {
        if (user == null || user.isBlank() || visiblePanels == null || visiblePanels.isEmpty()) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String panel : DEV_PANELS.keySet()) {
            if (!visiblePanels.contains("*") && !visiblePanels.contains(panel)) continue;
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT DISTINCT 产品编号, 产品名称, 源单据号, 下发人, 下发时间 FROM rd_dev_task "
                            + "WHERE 目标面板 = ? AND 负责人 = ? AND ISNULL(asp_cancel,'N') <> 'Y' "
                            + "ORDER BY 下发时间 DESC", panel, user);
            for (Map<String, Object> r : rows) {
                String code = String.valueOf(r.get("产品编号"));
                String st = statusOf(code, panel);
                if (STATUS_NONE.equals(st)) {
                    Map<String, Object> item = new LinkedHashMap<>(r);
                    item.put("panelCode", panel);
                    item.put("panelName", DEV_PANELS.get(panel)[2]);
                    item.put("status", st);
                    out.add(item);
                    if (out.size() >= limit) return out;
                }
            }
        }
        return out;
    }

    /**
     * 某人在某文件面板下「待开发」的产品清单(2026-10-13 用户口径)。
     *
     * <p>口径(用户拍板):该产品在这个面板下**已有单据且审批通过(已审核/已归档)才算「已开发」**,
     * 其余(无单 / 草稿 / 审批中 / 待二级审批 / 被驳回)一律算「未开发」。
     * 与 {@link #statusOf} 的 4 档(未开发/开发中/开发审核中/开发完毕)不同 —— 那是产品文件列表
     * 矩阵用的;这里回答的是"这件事我还要不要去做",故合并成 2 档。取数与 statusOf 同源
     * (同一张头表 + yj_doc_status、同一"归档优先"排序),免得两处口径分叉出现
     * "矩阵说开发完毕、待开发清单里又冒出来"。
     *
     * <p>只看**当前登录人被分发**的产品(rd_dev_task.负责人 = user)—— 这同时也是入口按钮
     * 显隐与红点数字的依据。
     *
     * @return 每项含 单据编号(产品信息表那张单,弹窗按用户要求显示它)/ 产品编号 / 产品名称 /
     *         状态(已开发|未开发) / 下游单据编号;未开发的排在前面
     */
    public List<Map<String, Object>> pendingDocsFor(String panelCode, String user) {
        List<Map<String, Object>> out = new ArrayList<>();
        String[] meta = DEV_PANELS.get(panelCode);
        if (meta == null || user == null || user.isBlank()) return out;
        String table = meta[0];
        String key = meta[1];
        List<Map<String, Object>> tasks = jdbc.queryForList(
                "SELECT DISTINCT 产品编号 FROM rd_dev_task "
                        + "WHERE 目标面板 = ? AND 负责人 = ? AND ISNULL(asp_cancel,'N') <> 'Y' "
                        + "ORDER BY 产品编号", panelCode, user);
        Map<String,List<String>> rods = "RD_MOLD_PROC".equals(panelCode)
                ? MoldRodCodes.forProducts(jdbc, tasks.stream()
                    .map(t -> java.util.Objects.toString(t.get("产品编号"), "").trim()).toList())
                : Map.of();
        for (Map<String, Object> t : tasks) {
            String code = t.get("产品编号") == null ? "" : String.valueOf(t.get("产品编号")).trim();
            if (code.isEmpty()) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("产品编号", code);
            item.put("panelCode", panelCode);
            item.put("panelName", meta[2]);
            // 产品信息表侧:取**单据编号**(弹窗展示用)+ 产品名称
            try {
                List<Map<String, Object>> pi = jdbc.queryForList(
                        "SELECT TOP 1 单据编号, ISNULL(产品名称, N'') AS pname FROM rd_prod_info_head "
                                + "WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", code);
                item.put("单据编号", pi.isEmpty() || pi.get(0).get("单据编号") == null
                        ? "" : String.valueOf(pi.get(0).get("单据编号")));
                item.put("产品名称", pi.isEmpty() ? "" : String.valueOf(pi.get(0).get("pname")));
            } catch (Exception e) {
                item.put("单据编号", "");
                item.put("产品名称", "");
                log.debug("待开发:取产品信息表失败 code={} : {}", code, e.getMessage());
            }
            // 本面板侧:有没有单、审批到哪一步(已归档 或 已写审核人 ⇒ 已开发)
            String docNo = "";
            String status = STATUS_NONE;
            try {
                var forms = rods.getOrDefault(code, List.of(code));
                List<Map<String, Object>> rows = forms.isEmpty() ? List.of() : jdbc.queryForList(
                        "SELECT TOP 1 h.[单据编号] AS no, ISNULL(s.archived,'N') AS arc, ISNULL(s.shr, N'') AS shr "
                                + "FROM " + table + " h "
                                + "LEFT JOIN yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.[单据编号] "
                                + "WHERE h." + key + " IN (" + MoldRodCodes.marks(forms) + ") AND ISNULL(h.asp_cancel,'N') <> 'Y' "
                                + "AND ISNULL(s.canceled,'N') <> 'Y' "
                                + "ORDER BY CASE WHEN ISNULL(s.archived,'N')='Y' THEN 3 "
                                + "WHEN LEN(ISNULL(s.shr, N'')) > 0 THEN 2 ELSE 1 END DESC, h.id DESC",
                        MoldRodCodes.panelArgs(panelCode, forms));
                if (!rows.isEmpty()) {
                    Map<String, Object> r = rows.get(0);
                    docNo = r.get("no") == null ? "" : String.valueOf(r.get("no"));
                    boolean done = "Y".equals(String.valueOf(r.get("arc")))
                            || !String.valueOf(r.get("shr")).isBlank();
                    status = done ? "已开发" : STATUS_NONE;
                }
            } catch (Exception e) {
                log.debug("待开发判定回退(按未开发算) panel={} code={} : {}", panelCode, code, e.getMessage());
            }
            item.put("状态", status);
            item.put("下游单据编号", docNo);
            out.add(item);
        }
        out.sort((a, b) -> {
            boolean an = STATUS_NONE.equals(a.get("状态"));
            boolean bn = STATUS_NONE.equals(b.get("状态"));
            if (an != bn) return an ? -1 : 1;
            return String.valueOf(a.get("单据编号")).compareTo(String.valueOf(b.get("单据编号")));
        });
        return out;
    }

    // ==================== 以下为 PxController 下沉的数据访问(2026-10-09 分层收敛) ====================    // 原实现散在 PxController 里直写 jdbc;这些查询都是 rd_* 推导的一部分(与 board/statusOf 同域),
    // 归属本服务后 Controller 只剩「收参 → 校验 → 组装响应」。SQL 与异常降级口径逐字照搬,行为不变。

    /** 单据编号 → 产品编号(产品信息表侧边栏用;查不到返回空串) */
    public String productCodeOfDocNo(String docNo) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 产品编号 FROM rd_prod_info_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
        if (rows.isEmpty() || rows.get(0).get("产品编号") == null) return "";
        return String.valueOf(rows.get(0).get("产品编号")).trim();
    }

    /**
     * 产品文件列表(RD_PROD_DOCLIST)受控列推导:各面板「产品键 → 受控日期」。
     *
     * <p>⚠ 2026-09-30 改口径:原先取 MAX(yj_doc_status.archived_at) —— 那是"归档时点",
     * 而需求(《产品开发系统需求汇总》5.1)要的是**审批后自动受控**,且用户口径「受控按文件」:
     * 现在直接读该文件头表备用列池里的受控标记(备用1=是否受控 / 备用2=受控日期,
     * 由 ButtonService.markArchived → markFileControlled 写入)。
     * 历史单(本功能上线前归档的)没有这两个值 ⇒ 回退到 archived_at,不让老单显示成"未受控"。
     *
     * <p>某面板表/列缺失时降级:该面板不参与受控推导(空表),矩阵主体仍可用。
     */
    public Map<String, Map<String, String>> controlledAt() {
        Map<String, Map<String, String>> controlledAt = new LinkedHashMap<>();  // 面板 → (产品键 → 受控日期)
        for (String panel : DEV_PANELS.keySet()) {
            Map<String, String> m = new LinkedHashMap<>();
            try {
                String table = registry.panel(panel).headTable();
                String keyCol = PRODUCT_KEY.get(panel);
                String docCol = pickGroupCol(panel);
                jdbc.query("SELECT t.[" + keyCol + "] AS k,"
                                + " MAX(CASE WHEN ISNULL(t.[备用1], N'') = N'是' THEN ISNULL(t.[备用2], '') ELSE '' END) AS ctl,"
                                + " MAX(s.archived_at) AS at "
                                + "FROM " + table + " t "
                                + "LEFT JOIN yj_doc_status s ON s.panel_code = ? AND s.doc_no = t.[" + docCol + "] "
                                + "WHERE ISNULL(t.asp_cancel,'N') <> 'Y' "
                                + "GROUP BY t.[" + keyCol + "]",
                        rs -> {
                            String k = rs.getString("k");
                            if (k != null && !k.isBlank()) {
                                String ctl = rs.getString("ctl");
                                Object at = rs.getObject("at");
                                // 受控标记优先;没有(历史单)才回退归档时点
                                m.put(k, ctl != null && !ctl.isBlank() ? ctl : (at == null ? "" : String.valueOf(at)));
                            }
                        }, panel);
            } catch (Exception e) {
                // 某面板表/列缺失时降级:该面板不参与受控推导,矩阵主体仍可用
                log.warn("[RD_PROD_DOCLIST] 受控推导跳过 panel={}: {}", panel, e.getMessage());
            }
            controlledAt.put(panel, m);
        }
        return controlledAt;
    }

    /** 该面板的单据号列(状态表 doc_no 的对应列):优先 group_col,缺省「单据编号」 */
    private String pickGroupCol(String panelCode) {
        String g = registry.panel(panelCode).groupCol();
        return g == null || g.isBlank() ? "单据编号" : g;
    }

    /**
     * 「自动填充规格书」数据源:按产品编号取对应规格书的表头 + 检验要求明细行。
     *
     * <p>【为什么要专门开一个端点】规格书的产品键在通用查询链路里**看不见**——
     * QueryService.loadDocs 对每个 doc 面板都会执行 doc.put("编号", 单据编号)。该字段原先就叫
     * 「编号」,于是真值被覆盖成单据号(2026-09-30 用户报障「封面右上角显示的不是产品编号」);
     * 现在字段已改名「产品编号」(migrate-rd-specdoc-prodno-2026-09-30.sql),与单据标识键分家,
     * 但通用链路是**按面板动态出列**的、且列里没有「产品编号」的兜底,故这里仍直接读 head 表。
     *
     * <p>【产品编号 → 规格书单 的解析顺序】
     * <ol>
     *   <li>rd_spec_assign(产品编号=?)—— 分发写下的正式映射,带 责任人/负责人,是权威源;</li>
     *   <li>rd_spec_doc_head.产品编号 = ? —— 分发时盖在产品键列上的章(ButtonService 分发路径写)。</li>
     * </ol>
     * 两条都按 id 倒序取最新。同一产品可能分发了多张规格书(不同规格书种类),
     * 故用 matched 回报命中数,前端提示「按哪一张填的」,不让用户猜。
     *
     * <p>明细只取 [表区]='检验要求' 的行 —— 与 ButtonService.specTestRowsSnapshot 同款口径,
     * 那是规格书「检验项目及检验标准」页的行;其余表区(修订记录/物料清单…)不参与出货检验。
     *
     * <p>【表区参数(2026-10-13)】组装工艺清单(RD_ASM_PROC)的「组装BOM表」要从同一张规格书取
     * 「1.关键物料列表」的行 —— 那条链与此处**共用**产品编号解析与审批门禁,只差表区。
     * 故表区改成 {@link #specByProduct(String, String)} 的参数,本单参重载 = 传 null =
     * 出厂口径 '检验要求' ⇒ 出货检验计划表那条链的取数与返回结构一字不变。
     */
    public Map<String, Object> specByProduct(String productCode) {
        return specByProduct(productCode, null);
    }

    /** 规格书「检验项目及检验标准」页的表区值(出货检验计划表 ← 它的检验项目) */
    public static final String SPEC_SHEET_AREA_INSPECT = "检验要求";

    /** 规格书「1.关键物料列表」的表区值(组装工艺清单「组装BOM表」← 它的物料行) */
    public static final String SPEC_SHEET_AREA_MATERIAL = "物料清单";

    /**
     * {@link #specByProduct(String)} 的表区参数化版本。
     *
     * @param sheetArea 规格书明细的 [表区];为空 ⇒ {@link #SPEC_SHEET_AREA_INSPECT}(原口径)。
     *                  目前两种落点:检验要求(序号/检验项目/检验要求/检验方法/检验依据)、
     *                  物料清单(序号/物料编码/物料名称/规格参数/数量/备注)。
     *                  两处都用**参数化** [表区] = ?,不拼串。
     */
    public Map<String, Object> specByProduct(String productCode, String sheetArea) {
        // ⚠ 必过 baseProductCode:烧结工艺清单(RD_MOLD_PROC)单上的产品编号带 -tb,
        //   而 rd_spec_assign / rd_spec_doc_head 存的是原始编号 ⇒ 不剥就一个候选都取不到,
        //   「规格书已更新请核对」黄条与「带入规格书」都会静默失效(不报错)。
        String code = baseProductCode(productCode);
        String area = sheetArea == null || sheetArea.isBlank() ? SPEC_SHEET_AREA_INSPECT : sheetArea.trim();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("found", false);
        out.put("matched", 0);
        out.put("单据编号", "");
        out.put("产品编号", "");
        out.put("客户项目名称", "");
        out.put("产品类别", "");
        out.put("整体规格参数", "");
        out.put("items", List.of());
        if (code.isEmpty()) return out;

        List<String> nos = specDocNosOfProduct(code);
        out.put("matched", nos.size());
        if (nos.isEmpty()) return out;

        // 门禁(2026-09-21 用户口径):出货检验计划表按规格书自动带入检验方法,必须规格书**填写并提交审批完**
        // 才行 —— 未定稿的检验方法填进出货检验计划,等于把没批准的检验口径发到产线。
        // 门禁落在服务端(客户端绕不过);挑不到就把"是哪一张、什么状态"带回去,界面据此把原因说清楚。
        String no = "";
        String blockedNo = "";
        String blockedStatus = "";
        for (String cand : nos) {
            String st = specStatusOf(cand);
            if (specUsable(st)) { no = cand; break; }
            if (blockedNo.isEmpty()) { blockedNo = cand; blockedStatus = st; }
        }
        if (no.isEmpty()) {
            out.put("reason", "not_approved");
            out.put("规格书编号", blockedNo);
            out.put("规格书状态", blockedStatus);
            return out;
        }
        out.put("状态", specStatusOf(no));
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 单据编号, ISNULL(产品编号, N'') AS 产品编号, ISNULL(客户项目名称, N'') AS 客户项目名称,"
                        + " [客户名] AS [客户名称],"
                        + " ISNULL(产品类别, N'') AS 产品类别, ISNULL(整体规格参数, N'') AS 整体规格参数"
                        + " FROM rd_spec_doc_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (heads.isEmpty()) return out;

        Map<String, Object> h = heads.get(0);
        SpecCover.fillLoadedHeads(jdbc, Map.of(no, h));
        out.put("found", true);
        for (String k : List.of("单据编号", "产品编号", "客户项目名称", "产品类别", "整体规格参数")) {
            Object v = h.get(k);
            out.put(k, v == null ? "" : String.valueOf(v));
        }
        out.put("items", specDetailRows(no, area));
        return out;
    }

    /**
     * 规格书明细行(按表区出列):检验要求页 ← 检验项目五列;物料清单页 ← 物料六列。
     * 其余表区按检验要求的列形返回(空集)—— 不猜、不硬编第三套列。
     *
     * <p>【2026-10-15 撤掉物料清单页的派生列 所属类别】原为成型工艺清单「配方表 ← 规格书物料清单」
     * 那条链按 bs_inv 补 物料种类;用户改口「配方表的数据是在配方计算器里面填写数据然后填入单据的,
     * 而不是带入的规格书的」⇒ 该链连同 {@code specByProductForMold} 一并撤掉,这一列再没人取
     * (组装BOM表按显式 from 映射只取 物料编码/物料名称/规格参数/数量,不取它)。
     * 留着就是没人用的机制,故删除 —— 以后要再补,按当时的取数口径重新加。
     */
    private List<Map<String, Object>> specDetailRows(String no, String area) {
        if (SPEC_SHEET_AREA_MATERIAL.equals(area)) {
            return jdbc.queryForList(
                    "SELECT ISNULL(d.序号, N'') AS 序号, ISNULL(d.物料编码, N'') AS 物料编码,"
                            + " ISNULL(d.物料名称, N'') AS 物料名称, ISNULL(d.规格参数, N'') AS 规格参数,"
                            + " ISNULL(d.数量, N'') AS 数量, ISNULL(d.备注, N'') AS 备注"
                            + " FROM rd_spec_doc_detail d"
                            + " WHERE d.单据编号 = ? AND d.表区 = ?" + SpecDetailOrder.ACTIVE_AREA_ORDER, no, area);
        }
        return jdbc.queryForList(
                "SELECT ISNULL(序号, N'') AS 序号, ISNULL(检验项目, N'') AS 检验项目, ISNULL(检验子项, N'') AS 检验子项,"
                        + " ISNULL(检验要求, N'') AS 检验要求, ISNULL(检验方法, N'') AS 检验方法,"
                        + " ISNULL(检验依据, N'') AS 检验依据"
                        + " FROM rd_spec_doc_detail WHERE 单据编号 = ? AND 表区 = ?" + SpecDetailOrder.ACTIVE_AREA_ORDER, no, area);
    }

    /** 规格书可用状态:填写并提交审批完(审批通过 ⇒ 已归档/已审核)。草稿/审批中/修改中/已作废一律不可用 */
    private static boolean specUsable(String status) {
        return "已审核".equals(status) || "已归档".equals(status);
    }

    /**
     * 规格书单据状态 —— 口径与 {@link #statusAndDocNo} 的分发弹窗(CASE 派生)一致:
     * 已作废 &gt; 已中止 &gt; 删除申请中 &gt; 修改申请中 &gt; 审批中 &gt; 修改中 &gt; 已归档 &gt; 已审核 &gt; 草稿。
     * 读不到(表缺失/无状态行)一律按不可用返回"草稿" —— 宁可不带入,也不能拿没审批的口径去填出货检验计划。
     */
    private String specStatusOf(String no) {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废' WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                            + " WHEN ISNULL(s.deleting,'N')='Y' THEN N'删除申请中' WHEN ISNULL(s.modify_state,N'')='R' THEN N'修改申请中'"
                            + " WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中' WHEN ISNULL(s.modify_state,N'')='Y' THEN N'修改中'"
                            + " WHEN ISNULL(s.archived,'N')='Y' THEN N'已归档'"
                            + " WHEN ISNULL(s.shr,N'') <> N'' THEN N'已审核' ELSE N'草稿' END AS status"
                            + " FROM rd_spec_doc_head h LEFT JOIN yj_doc_status s"
                            + " ON s.panel_code = 'RD_SPEC_DOC' AND s.doc_no = h.单据编号"
                            + " WHERE h.单据编号 = ?", no);
            if (rows.isEmpty() || rows.get(0).get("status") == null) return "草稿";
            return String.valueOf(rows.get(0).get("status"));
        } catch (Exception e) {
            return "草稿";
        }
    }

    /** 产品编号 → 该产品已分发的规格书单号(最新在前,去重);rd_spec_assign 优先,退回 head.产品编号 盖章 */
    private List<String> specDocNosOfProduct(String productCode) {
        List<String> nos = new ArrayList<>();
        String[] sqls = {
                "SELECT 单据编号 FROM rd_spec_assign WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC",
                "SELECT 单据编号 FROM rd_spec_doc_head WHERE 产品编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC",
        };
        for (String sql : sqls) {
            try {
                for (Map<String, Object> r : jdbc.queryForList(sql, productCode)) {
                    Object v = r.get("单据编号");
                    String s = v == null ? "" : String.valueOf(v);
                    if (!s.isBlank() && !nos.contains(s)) nos.add(s);
                }
            } catch (Exception e) {
                // 表缺失时降级:另一条路径仍可用(与 prodDocList 的受控推导同款处理)
                log.warn("[specByProduct] 规格书单解析跳过 product={}: {}", productCode, e.getMessage());
            }
        }
        return nos;
    }
}
