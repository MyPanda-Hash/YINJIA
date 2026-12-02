package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 设备使用汇总表(2026-12-02)。
 *
 * <p><b>用户口径(原话)</b>:「设备使用登记表也做一个汇总表」;确认口径 = 与「测试申请汇总表」同款
 * (见 {@link TestApplySummaryService})。</p>
 *
 * <p><b>数据源(2026-12-02 取证,yj_panel + yj_field 实测)</b>:面板 {@code RD_EQUIP_USE}
 * (设备使用登记表,{@code mode=doc});头表 / 行表 / 编号列 / 日期列**一律读 {@code yj_panel}**,
 * 列名一律经 {@code yj_field}({@link PanelRegistry})解析 —— 本类不写死任何物理表名与列名:</p>
 * <ul>
 *   <li>头(place=header):{@code 单据编号 / 单据日期 / 设备名称 / 备注};</li>
 *   <li>行(place=detail):{@code 使用日期 / 测试项目 / 测试标准 / 使用工位 / 设备状态 / 使用人 / 备注};</li>
 *   <li>建表与字段登记见 {@code tools/migrate-rd-lab-sheets.sql} §3。</li>
 * </ul>
 *
 * <p><b>为什么列名不能按 label 拼</b>(AGENTS.md §5 ①):行里的「设备状态」label 带换行注释
 * 「设备状态 + 括号内检查项目」,物理列却是「设备状态」⇒ 按 label 拼 {@code SET [label]} 会报
 * 「列名无效」。这里把 label 的**首行**与候选名比对后取 {@code col_name},再用 {@code sys.columns}
 * 核实这一列真的在库里(元数据登记了但物理列没建时不进 SQL,接口不会 500)。</p>
 *
 * <p><b>它是记录表,不是审批单</b>(用户 2026-12-02 明确):没有审批状态可查 ⇒ 本类**不查**
 * {@code yj_doc_status}、不输出「单据状态」;只按 {@code asp_cancel} 排除作废登记。
 * 同理行里没有可供计算时长的起止时刻(那是「仪器使用记录表」的列)⇒ 汇总卡里不含时长指标
 * —— 宁可少一张卡,也不凭空编字段。</p>
 *
 * <p><b>输出</b>(一行一单,折叠口径同 {@link TestApplySummaryService}):
 * {@code {数据时间, 查询条件, 汇总, 按设备:[{…, 单据明细:[…]}], 按单据:[{…, 明细:[…]}]}}。
 * 空库/零单时各集合为空、汇总全 0,不报错(本地正式账套当前就是 0 行)。</p>
 *
 * <p><b>只读</b>:本服务不改任何业务数据;权限闸门在 Controller
 * ({@code PxController.equipUseSummary} → {@code requirePanelView(RD_EQUIP_USE)}),
 * 不新造页面级虚拟面板码 —— 能看到设备使用登记表的人才看得到它的汇总。</p>
 */
@Service
public class EquipUseSummaryService {

    /** 面板码:设备使用登记表(本次汇总页的权限码与跳转目标) */
    static final String PANEL_CODE = "RD_EQUIP_USE";

    /**
     * 单据行输出列(<b>顺序即契约</b>:前端 {@code EquipUseSummary.vue} 的 {@code SUMMARY_COLUMNS}
     * 与导出 Excel 表头必须逐字同序,由 {@code equipUseSummary.test.js} 守住)。
     *
     * <p>末列不设「面板码」(测试申请汇总表有):那张表要区分内部委托/销售端两个页签,
     * 本汇总只对应一张记录表,回显面板码是噪声。</p>
     */
    static final String[] SUMMARY_COLUMNS = {
            "单据日期", "单据编号", "设备名称", "设备状态", "使用人", "使用记录数",
            "使用日期", "测试项目", "测试标准", "使用工位", "备注",
    };

    /** 行明细(展开区)输出列,顺序即界面列序 */
    private static final String[] LINE_COLUMNS = {
            "使用日期", "使用人", "测试项目", "测试标准", "使用工位", "设备状态", "备注",
    };

    /** 单次最多取回的行(按天/周汇总远达不到;防「查全库」把内存和界面拖死) */
    private static final int MAX_ROWS = 20000;
    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 取不到设备/使用人时的归集名(与「未填申请人」同款口径:行不丢,只是归到一个可读分组) */
    private static final String NO_DEVICE = "未填设备";
    private static final String NO_USER = "未填使用人";

    /** 字段标签(取 label 首行;只用来找 col_name,绝不拼进 SQL) */
    private static final String L_CODE = "单据编号";
    private static final String L_DATE = "单据日期";
    private static final String L_DEVICE = "设备名称";
    private static final String L_USE_DATE = "使用日期";
    private static final String L_ITEM = "测试项目";
    private static final String L_STANDARD = "测试标准";
    private static final String L_STATION = "使用工位";
    private static final String L_STATE = "设备状态";
    private static final String L_USER = "使用人";
    private static final String L_REMARK = "备注";

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(EquipUseSummaryService.class);

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;

    public EquipUseSummaryService(JdbcTemplate jdbc, PanelRegistry registry) {
        this.jdbc = jdbc;
        this.registry = registry;
    }

    /**
     * 汇总取数(只读)。
     *
     * @param from    日期起(YYYY-MM-DD;缺省 = 今天)
     * @param to      日期止(缺省 = 日期起;传反了按同一区间查,不报错)
     * @param device  设备名称(模糊,头表列)
     * @param user    使用人(模糊,行表列)
     * @param keyword 单号 / 设备 / 使用人 / 测试项目 / 测试标准 / 使用工位 / 备注 任一段
     * @return {@code {数据时间, 查询条件, 汇总, 按设备:[…], 按单据:[…]}}
     */
    public Map<String, Object> summary(String from, String to, String device, String user, String keyword) {
        String f = nz(from).trim();
        String t = nz(to).trim();
        if (f.isEmpty()) f = LocalDate.now().toString();
        if (t.isEmpty()) t = f;
        if (f.compareTo(t) > 0) {                     // 传反了不报错:按同一区间查(与相邻汇总页同口径)
            String x = f;
            f = t;
            t = x;
        }
        String dv = str(device);
        String us = str(user);
        String kw = str(keyword);

        Map<String, Object> cond = new LinkedHashMap<>();
        cond.put("日期起", f);
        cond.put("日期止", t);
        cond.put("设备", nz(dv));
        cond.put("使用人", nz(us));
        cond.put("keyword", nz(kw));

        List<Map<String, Object>> rows = new ArrayList<>();
        String note = "";
        PanelRegistry.PanelDef def = defOf();
        if (def == null || !def.hasHeadTable()) {
            note = "元数据里没有登记「设备使用登记表」的头表,本次不取数";
        } else {
            String head = def.headTable();
            Map<String, String> headCols = colsOf(def, head);
            String line = nz(def.lineTable()).trim();
            Map<String, String> lineCols = line.isEmpty() ? Map.of() : colsOf(def, line);
            if (headCols.isEmpty()) {
                note = "元数据里没有可用的头表列,本次不取数";
            } else {
                if (!headCols.containsKey(L_DATE)) {
                    note = "元数据未登记「单据日期」列,日期区间未生效(其余条件照常取数)";
                }
                rows = query(def, head, line, headCols, lineCols, f, t, dv, us, kw);
            }
        }

        List<Map<String, Object>> docs = foldDocs(rows);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("数据时间", LocalDateTime.now().format(TS));
        out.put("查询条件", cond);
        if (!note.isEmpty()) out.put("说明", note);
        out.put("汇总", summarize(docs));
        out.put("按设备", foldDevices(docs));
        out.put("按单据", docs);
        return out;
    }

    // ───────────────────────────── 元数据 ─────────────────────────────

    /** 面板定义(读不到/没登记都返回 null,由调用方给一句说明,不让接口 500) */
    private PanelRegistry.PanelDef defOf() {
        try {
            return registry.find(PANEL_CODE);
        } catch (RuntimeException e) {
            log.warn("[{}] 面板元数据读取失败,设备使用汇总本次不取数:{}", PANEL_CODE, e.getMessage());
            return null;
        }
    }

    /**
     * 标签(首行) → 物理列名,并**只保留库表里真的存在**的列。
     *
     * <p>两头都来自元数据:{@code yj_field.label → col_name} × {@code sys.columns} 实测。
     * 元数据登记了列而物理列缺失(历史遗留 / 两账套结构不同源)⇒ 该列不进 SQL,只降级不报错。</p>
     */
    private Map<String, String> colsOf(PanelRegistry.PanelDef def, String table) {
        Set<String> physical = columnsOf(table);
        Map<String, String> out = new LinkedHashMap<>();
        if (physical.isEmpty()) return out;
        for (PanelRegistry.FieldDef fd : def.fields()) {
            String col = nz(fd.col()).trim();
            if (col.isEmpty() || !physical.contains(col)) continue;
            String key = firstLine(fd.label());
            if (!key.isEmpty()) out.putIfAbsent(key, col);
        }
        return out;
    }

    // ───────────────────────────── 取数 ─────────────────────────────

    /** 一条 SQL 取回「单据 × 行」(没有行的单据也保留:LEFT JOIN),折叠交给 {@link #foldDocs} */
    private List<Map<String, Object>> query(PanelRegistry.PanelDef def, String head, String line,
                                            Map<String, String> headCols, Map<String, String> lineCols,
                                            String from, String to,
                                            String device, String user, String keyword) {
        String codeCol = nz(def.codeCol()).trim();
        if (codeCol.isEmpty()) codeCol = L_CODE;
        String dateCol = headCols.get(L_DATE);
        String dateExpr = dateCol == null ? "N''"
                : "LEFT(ISNULL(CONVERT(nvarchar(20), h.[" + dateCol + "]), N''), 10)";
        boolean hasLine = !line.isEmpty();
        String headDevice = sel(headCols, L_DEVICE, "h");
        String headRemark = sel(headCols, L_REMARK, "h");
        String lineUseDate = hasLine ? sel(lineCols, L_USE_DATE, "d") : "N''";
        String lineItem = hasLine ? sel(lineCols, L_ITEM, "d") : "N''";
        String lineStandard = hasLine ? sel(lineCols, L_STANDARD, "d") : "N''";
        String lineStation = hasLine ? sel(lineCols, L_STATION, "d") : "N''";
        String lineState = hasLine ? sel(lineCols, L_STATE, "d") : "N''";
        String lineUser = hasLine ? sel(lineCols, L_USER, "d") : "N''";
        String lineRemark = hasLine ? sel(lineCols, L_REMARK, "d") : "N''";

        List<Object> args = new ArrayList<>();
        StringBuilder sql = new StringBuilder("SELECT TOP ").append(MAX_ROWS)
                .append(" h.[").append(codeCol).append("] AS [单据编号],")
                .append(" ").append(dateExpr).append(" AS [单据日期],")
                .append(" ").append(headDevice).append(" AS [设备名称],")
                .append(" ").append(headRemark).append(" AS [头备注],")
                .append(" ").append(lineUseDate).append(" AS [使用日期],")
                .append(" ").append(lineItem).append(" AS [测试项目],")
                .append(" ").append(lineStandard).append(" AS [测试标准],")
                .append(" ").append(lineStation).append(" AS [使用工位],")
                .append(" ").append(lineState).append(" AS [设备状态],")
                .append(" ").append(lineUser).append(" AS [使用人],")
                .append(" ").append(lineRemark).append(" AS [行备注]")
                .append(" FROM dbo.[").append(head).append("] h");
        if (hasLine) {
            sql.append(" LEFT JOIN dbo.[").append(line).append("] d ON d.[").append(codeCol)
                    .append("] = h.[").append(codeCol).append("]");
        }
        // 作废登记不算使用记录(记录表没有审批状态,只有这一列能判废)
        sql.append(" WHERE ISNULL(h.[asp_cancel], N'N') <> N'Y'");
        if (dateCol != null) {
            sql.append(" AND ").append(dateExpr).append(" >= ? AND ").append(dateExpr).append(" <= ?");
            args.add(from);
            args.add(to);
        }
        if (device != null) {
            sql.append(headCols.containsKey(L_DEVICE) ? " AND (" + headDevice + ") LIKE ?" : " AND 1 = 0");
            if (headCols.containsKey(L_DEVICE)) args.add("%" + device + "%");
        }
        if (user != null) {
            sql.append(lineCols.containsKey(L_USER) ? " AND (" + lineUser + ") LIKE ?" : " AND 1 = 0");
            if (lineCols.containsKey(L_USER)) args.add("%" + user + "%");
        }
        if (keyword != null) {
            // 只把**真存在**的列放进关键字匹配(缺列的库不会因此报「列名无效」)
            List<String> parts = new ArrayList<>();
            parts.add(expr(codeCol, "h"));
            addIfPresent(parts, headCols, L_DEVICE, "h");
            addIfPresent(parts, headCols, L_REMARK, "h");
            if (hasLine) {
                addIfPresent(parts, lineCols, L_USE_DATE, "d");
                addIfPresent(parts, lineCols, L_ITEM, "d");
                addIfPresent(parts, lineCols, L_STANDARD, "d");
                addIfPresent(parts, lineCols, L_STATION, "d");
                addIfPresent(parts, lineCols, L_STATE, "d");
                addIfPresent(parts, lineCols, L_USER, "d");
                addIfPresent(parts, lineCols, L_REMARK, "d");
            }
            String like = "%" + keyword + "%";
            sql.append(" AND (");
            for (int i = 0; i < parts.size(); i++) {
                if (i > 0) sql.append(" OR ");
                sql.append(parts.get(i)).append(" LIKE ?");
                args.add(like);
            }
            sql.append(")");
        }
        // 日期列缺失时退化为按单号倒序(常量表达式不能进 ORDER BY)
        sql.append(" ORDER BY ").append(dateCol == null ? expr(codeCol, "h") : dateExpr)
                .append(" DESC, h.[").append(codeCol).append("] DESC");
        try {
            return jdbc.queryForList(sql.toString(), args.toArray());
        } catch (RuntimeException e) {
            // 元数据漂移(如列被改名)时留一条可诊断的日志,不把 500 甩给前端页
            log.warn("[{}] 设备使用汇总取数失败(头表 {}):{}", PANEL_CODE, head, e.getMessage());
            return new ArrayList<>();
        }
    }

    /** 列表达式:{@code alias.[col]};该标签没有可用列时退化为 {@code N''}(不拼不存在的列) */
    private static String sel(Map<String, String> cols, String label, String alias) {
        String c = cols.get(label);
        return c == null ? "N''" : alias + ".[" + c + "]";
    }

    /** 列名 → {@code alias.[col]}(列名来自元数据,已按 sys.columns 核实存在) */
    private static String expr(String col, String alias) {
        return alias + ".[" + col + "]";
    }

    /** 该标签有可用列时才把它加进多列 LIKE 匹配 */
    private static void addIfPresent(List<String> parts, Map<String, String> cols, String label, String alias) {
        String c = cols.get(label);
        if (c != null) parts.add(expr(c, alias));
    }

    // ───────────────────────────── 折叠 ─────────────────────────────

    /** 行 → 单据(一行一单):标题列取第一个非空,使用人/项目等去重汇总,行数按有效行计 */
    private List<Map<String, Object>> foldDocs(List<Map<String, Object>> rows) {
        Map<String, Map<String, Object>> docs = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            String no = str(r.get("单据编号"));
            if (no == null) continue;
            Map<String, Object> doc = docs.get(no);
            if (doc == null) {
                doc = new LinkedHashMap<>();
                doc.put("_日期", nz(str(r.get("单据日期"))));
                doc.put("_设备", "");
                doc.put("_备注", "");
                doc.put("_行数", 0);
                doc.put("_使用人", new LinkedHashSet<String>());
                doc.put("_使用日期", new LinkedHashSet<String>());
                doc.put("_项目", new LinkedHashSet<String>());
                doc.put("_标准", new LinkedHashSet<String>());
                doc.put("_工位", new LinkedHashSet<String>());
                doc.put("_状态", new LinkedHashSet<String>());
                doc.put("_明细", new ArrayList<Map<String, Object>>());
                docs.put(no, doc);
            }
            setIfEmpty(doc, "_设备", str(r.get("设备名称")));
            setIfEmpty(doc, "_备注", str(r.get("头备注")));

            String useDate = str(r.get("使用日期"));
            String item = str(r.get("测试项目"));
            String standard = str(r.get("测试标准"));
            String station = str(r.get("使用工位"));
            String state = str(r.get("设备状态"));
            String who = str(r.get("使用人"));
            String remark = str(r.get("行备注"));
            // 空壳行(只有单据编号)不算一条使用记录 —— 头表 LEFT JOIN 产生的占位行
            if (useDate == null && item == null && standard == null && station == null
                    && state == null && who == null && remark == null) continue;
            doc.put("_行数", (Integer) doc.get("_行数") + 1);
            if (who != null) setOf(doc, "_使用人").add(who);
            if (useDate != null) setOf(doc, "_使用日期").add(useDate);
            if (item != null) setOf(doc, "_项目").add(item);
            if (standard != null) setOf(doc, "_标准").add(standard);
            if (station != null) setOf(doc, "_工位").add(station);
            if (state != null) setOf(doc, "_状态").add(state);

            Map<String, Object> lineRow = new LinkedHashMap<>();
            lineRow.put("使用日期", nz(useDate));
            lineRow.put("使用人", nz(who));
            lineRow.put("测试项目", nz(item));
            lineRow.put("测试标准", nz(standard));
            lineRow.put("使用工位", nz(station));
            lineRow.put("设备状态", nz(state));
            lineRow.put("备注", nz(remark));
            listOf(doc, "_明细").add(lineRow);
        }

        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<String, Map<String, Object>> e : docs.entrySet()) {
            Map<String, Object> raw = e.getValue();
            Map<String, Object> d = new LinkedHashMap<>();
            // 按 SUMMARY_COLUMNS 顺序装配(顺序即契约,前端/导出/测试三方同源)
            String dev = nz((String) raw.get("_设备"));
            d.put("单据日期", raw.get("_日期"));
            d.put("单据编号", e.getKey());
            d.put("设备名称", dev.isEmpty() ? NO_DEVICE : dev);
            d.put("设备状态", join(setOf(raw, "_状态")));
            d.put("使用人", join(setOf(raw, "_使用人")));
            d.put("使用记录数", raw.get("_行数"));
            d.put("使用日期", join(setOf(raw, "_使用日期")));
            d.put("测试项目", join(setOf(raw, "_项目")));
            d.put("测试标准", join(setOf(raw, "_标准")));
            d.put("使用工位", join(setOf(raw, "_工位")));
            d.put("备注", raw.get("_备注"));
            d.put("明细", listOf(raw, "_明细"));
            out.add(d);
        }
        return out;
    }

    /** 单据 → 设备分组(按设备看「哪台机器用得最多」;组内自带该设备的单据明细,前端展开直接用) */
    private List<Map<String, Object>> foldDevices(List<Map<String, Object>> docs) {
        Map<String, Map<String, Object>> groups = new LinkedHashMap<>();
        for (Map<String, Object> d : docs) {
            String name = nz((String) d.get("设备名称"));
            if (name.isEmpty()) name = NO_DEVICE;
            Map<String, Object> g = groups.get(name);
            if (g == null) {
                g = new LinkedHashMap<>();
                g.put("_设备", name);
                g.put("_单据数", 0);
                g.put("_行数", 0);
                g.put("_使用人", new LinkedHashSet<String>());
                g.put("_项目", new LinkedHashSet<String>());
                g.put("_最近", "");
                g.put("_明细", new ArrayList<Map<String, Object>>());
                groups.put(name, g);
            }
            g.put("_单据数", (Integer) g.get("_单据数") + 1);
            g.put("_行数", (Integer) g.get("_行数") + intOf(d.get("使用记录数")));
            for (String p : split(nz((String) d.get("使用人")))) {
                if (!NO_USER.equals(p)) setOf(g, "_使用人").add(p);
            }
            for (String p : split(nz((String) d.get("测试项目")))) setOf(g, "_项目").add(p);
            String date = nz((String) d.get("单据日期"));
            if (date.compareTo((String) g.get("_最近")) > 0) g.put("_最近", date);
            listOf(g, "_明细").add(d);
        }

        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> raw : groups.values()) {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("设备名称", raw.get("_设备"));
            g.put("设备使用单据数", raw.get("_单据数"));
            g.put("使用记录条数", raw.get("_行数"));
            g.put("使用人数", setOf(raw, "_使用人").size());
            g.put("测试项目", join(setOf(raw, "_项目")));
            g.put("最近使用日期", raw.get("_最近"));
            g.put("单据明细", listOf(raw, "_明细"));
            out.add(g);
        }
        // 单多的排前面;同单数按最近日期倒序,再按设备名(顺序稳定,便于对照)
        out.sort((a, b) -> {
            int c = Integer.compare(intOf(b.get("设备使用单据数")), intOf(a.get("设备使用单据数")));
            if (c != 0) return c;
            c = String.valueOf(b.get("最近使用日期")).compareTo(String.valueOf(a.get("最近使用日期")));
            if (c != 0) return c;
            return String.valueOf(a.get("设备名称")).compareTo(String.valueOf(b.get("设备名称")));
        });
        return out;
    }

    /** 汇总条(5 项 KPI,全部由现有列算出:单据数 / 涉及设备数 / 使用人数 / 使用记录条数 / 测试项目项次) */
    private Map<String, Object> summarize(List<Map<String, Object>> docs) {
        Set<String> devices = new LinkedHashSet<>();
        Set<String> people = new LinkedHashSet<>();
        int lines = 0;
        int items = 0;
        for (Map<String, Object> d : docs) {
            String dev = nz((String) d.get("设备名称"));
            if (!dev.isEmpty() && !NO_DEVICE.equals(dev)) devices.add(dev);
            for (String p : split(nz((String) d.get("使用人")))) {
                if (!NO_USER.equals(p)) people.add(p);
            }
            lines += intOf(d.get("使用记录数"));
            items += split(nz((String) d.get("测试项目"))).size();
        }
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("设备使用单据数", docs.size());
        s.put("涉及设备数", devices.size());
        s.put("使用人数", people.size());
        s.put("使用记录条数", lines);
        s.put("测试项目项次", items);
        return s;
    }

    // ───────────────────────────── 元数据与工具 ─────────────────────────────

    /** 表/列存在性(只读元数据):缺列/缺表时不拼 SQL,避免「列名无效」把整个接口打死 */
    private Set<String> columnsOf(String table) {
        // OBJECT_ID 按调用者的默认架构解析;台账表不一定都在默认架构下,故 dbo. 前缀再兜一次
        for (String t : new String[] {table, "dbo." + table}) {
            try {
                List<String> names = jdbc.queryForList(
                        "SELECT [name] FROM sys.[columns] WHERE [object_id] = OBJECT_ID(?)", String.class, t);
                if (!names.isEmpty()) return new LinkedHashSet<>(names);
            } catch (RuntimeException e) {
                return new LinkedHashSet<>();
            }
        }
        return new LinkedHashSet<>();
    }

    /** 标签首行:yj_field.label 里带换行注释的(如「设备状态」后面跟括号注释)按首行比对 */
    private static String firstLine(String label) {
        if (label == null) return "";
        String s = label.replace("\r", "");
        int i = s.indexOf('\n');
        return (i >= 0 ? s.substring(0, i) : s).trim();
    }

    @SuppressWarnings("unchecked")
    private static Set<String> setOf(Map<String, Object> m, String key) {
        return (Set<String>) m.get(key);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> listOf(Map<String, Object> m, String key) {
        return (List<Map<String, Object>>) m.get(key);
    }

    /** 去重并集按「；」拼接(空集合 → 空串) */
    private static String join(Set<String> set) {
        return String.join("；", set);
    }

    /** 组行里的多值列是拼好的串,拆回集合(分组去重时用) */
    private static List<String> split(String s) {
        List<String> out = new ArrayList<>();
        if (s == null || s.isBlank()) return out;
        for (String part : s.split("；")) {
            String p = part.trim();
            if (!p.isEmpty()) out.add(p);
        }
        return out;
    }

    private static void setIfEmpty(Map<String, Object> m, String key, String v) {
        if (v == null) return;
        if (nz((String) m.get(key)).isEmpty()) m.put(key, v);
    }

    private static String str(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v);
        return s.isBlank() ? null : s.trim();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static int intOf(Object v) {
        if (v == null) return 0;
        if (v instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
