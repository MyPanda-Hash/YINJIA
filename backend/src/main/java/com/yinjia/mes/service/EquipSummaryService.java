package com.yinjia.mes.service;

import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 设备使用汇总表（2026-12-10）—— 实验室全部设备的「设备使用登记表」使用记录总表，
 * 按时间范围 / 设备 / 使用人 / 单据状态筛选，可勾选并导出 Excel。
 *
 * <p><b>用户口径</b>：「为当前的设备使用增加汇总表，需要包含上述状态内容（使用日期 / 测试项目 /
 * 测试标准 / 使用工位 / 设备状态 / 使用人 / 备注 / 手机照片），再增加单据编号、单据日期、单据状态。
 * 菜单放在当前的实验使用记录表中。」
 *
 * <p><b>数据</b>：{@code rd_equip_use_detail} × {@code rd_equip_use_head}，一行 = 一条设备使用记录
 * （不是一张单一行：同一张单可以登记多台设备 / 多条使用记录，跨全部单据）。
 * 设备名称优先取明细行上由「一台设备一组」写下的 {@code [设备名称]}，为空退回表头同名列；
 * 使用日期优先取明细 {@code [使用日期]}，为空退回表头 {@code [单据日期]} 参与筛选/排序，
 * 但页面与导出里的「使用日期」列仍显示明细实际填写的值（没有就是空），不拿单据日期冒充。
 *
 * <p><b>单据状态</b>：设备的单头表没有「单据状态 / 审核时间」列，状态真源只有
 * {@code yj_doc_status(panel_code='RD_EQUIP_USE', doc_no=单据编号)}；取值优先级与
 * {@code ButtonService.docStatusOf} / {@link QueryService} 一致：
 * 已作废 &gt; 已中止 &gt; 审批中 &gt; 已审核 &gt; 草稿。默认筛掉已作废 / 已中止的废单，
 * 要看它们时在「单据状态」里显式选择。
 *
 * <p><b>日期列是 nvarchar</b>（源表按纸样填 {@code yyyy-MM-dd}）：过滤 / 排序用
 * {@code CASE WHEN ISDATE(...) = 1 THEN CONVERT(date, ...) END} 兜底，脏值不参与也不报错；
 * <b>不用 TRY_CONVERT</b> —— 本机 SQL Server 兼容级别不认（实测消息 195）。
 *
 * <p><b>只读</b>：不落库、不建表、不产生单据；权限闸门在 Controller
 * （页面级虚拟面板 {@link PagePanelRegistry#EQUIP_SUMMARY} 的 view / query / export 词）。
 */
@Service
public class EquipSummaryService {

    /** 单次最多取回的使用记录行（一天最多几十条；上限只防“查全库”把内存和界面拖死） */
    public static final int MAX_ROWS = 5000;
    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /**
     * 汇总列（顺序即页面/导出顺序）：在用户表样的 8 列前补「单据编号 / 单据日期 / 单据状态」，
     * 并把表头里的「设备名称」显式列出 —— 跨设备汇总不显示设备名就不知道这条记录属于哪台设备。
     */
    public static final String[] COLS = {
            "单据编号", "单据日期", "单据状态", "设备名称",
            "使用日期", "测试项目", "测试标准", "使用工位", "设备状态", "使用人", "备注", "手机照片",
    };

    private final JdbcTemplate jdbc;

    public EquipSummaryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 汇总取数（只读）。
     *
     * @param body 条件：{@code 日期起} / {@code 日期止}（YYYY-MM-DD，任一端可空 = 不限）、
     *             {@code 设备名称}（模糊）、{@code 使用人}（模糊）、
     *             {@code 单据状态}（草稿/审批中/已审核/已作废/已中止/全部）、
     *             {@code keyword}（单据编号、设备名称、测试项目、测试标准、备注、使用人 任一模糊）
     * @return {@code {数据时间, 查询条件, 汇总:{记录条数, 涉及设备, 使用人数, 涉及项目}, 列表:[…], 截断}}
     */
    public Map<String, Object> summary(Map<String, Object> body) {
        Map<String, Object> b = body == null ? Map.of() : body;
        String from = nz(str(b.get("日期起")));
        String to = nz(str(b.get("日期止")));
        if (!from.isEmpty() && !to.isEmpty() && from.compareTo(to) > 0) {
            String t = from;                       // 传反了不报错：按同一区间查（与查询弹窗的容错一致）
            from = to;
            to = t;
        }
        String device = str(b.get("设备名称"));
        String user = str(b.get("使用人"));
        String status = nz(str(b.get("单据状态")));
        String keyword = str(b.get("keyword"));

        String deviceExpr = deviceExpr();

        StringBuilder inner = new StringBuilder("SELECT ")
                .append(" d.id AS [记录id],")
                .append(" h.[单据编号] AS [单据编号],")
                .append(" ").append(dateTextExpr("h.[单据日期]")).append(" AS [单据日期],")
                .append(" ").append(statusExpr()).append(" AS [单据状态],")
                .append(" ").append(deviceExpr).append(" AS [设备名称],")
                .append(" ").append(dateTextExpr("d.[使用日期]")).append(" AS [使用日期],")
                .append(" ISNULL(d.[测试项目], N'') AS [测试项目],")
                .append(" ISNULL(d.[测试标准], N'') AS [测试标准],")
                .append(" ISNULL(d.[使用工位], N'') AS [使用工位],")
                .append(" ISNULL(d.[设备状态], N'') AS [设备状态],")
                .append(" ISNULL(d.[使用人], N'') AS [使用人],")
                .append(" ISNULL(d.[备注], N'') AS [备注],")
                .append(" ISNULL(d.[手机照片], N'') AS [手机照片],")
                // 筛选/排序用：使用日期优先，为空退回单据日期（nvarchar ⇒ ISDATE 兜底；脏值 = NULL）
                .append(" ").append(dateExpr()).append(" AS [业务日期]")
                .append(" FROM dbo.rd_equip_use_detail d")
                .append(" JOIN dbo.rd_equip_use_head h ON h.[单据编号] = d.[单据编号]")
                .append(" OUTER APPLY (SELECT TOP 1 s.shr, s.canceled, s.stopped, s.pending")
                .append("   FROM dbo.yj_doc_status s")
                .append("  WHERE s.panel_code = N'RD_EQUIP_USE' AND s.doc_no = h.[单据编号]")
                .append("  ORDER BY s.id DESC) ds")
                .append(" WHERE ISNULL(d.asp_cancel, N'N') <> N'Y'")
                .append("   AND ISNULL(h.asp_cancel, N'N') <> N'Y'");

        StringBuilder sql = new StringBuilder("SELECT TOP ").append(MAX_ROWS).append(" * FROM (")
                .append(inner).append(") t WHERE ");
        List<Object> args = new ArrayList<>();
        if (status.isEmpty() || "全部".equals(status)) {
            // 废单不算工作量：已作废 / 已中止要显式筛状态才看（与样品检验汇总表同一口径）
            sql.append("单据状态 IN (N'草稿', N'审批中', N'已审核')");
        } else {
            sql.append("单据状态 = ?");
            args.add(status);
        }
        if (!from.isEmpty()) {
            sql.append(" AND [业务日期] >= CONVERT(date, ?) ");
            args.add(from);
        }
        if (!to.isEmpty()) {
            sql.append(" AND [业务日期] <= CONVERT(date, ?) ");
            args.add(to);
        }
        if (device != null) {
            sql.append(" AND [设备名称] LIKE ? ");
            args.add("%" + device + "%");
        }
        if (user != null) {
            sql.append(" AND [使用人] LIKE ? ");
            args.add("%" + user + "%");
        }
        if (keyword != null) {
            String like = "%" + keyword + "%";
            sql.append(" AND ([单据编号] LIKE ? OR [设备名称] LIKE ? OR [测试项目] LIKE ?")
                    .append(" OR [测试标准] LIKE ? OR [备注] LIKE ? OR [使用人] LIKE ?)");
            for (int i = 0; i < 6; i++) args.add(like);
        }
        sql.append(" ORDER BY [业务日期] DESC, [单据编号] DESC, [记录id] DESC");

        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> list = new ArrayList<>(rows.size());
        Set<String> devices = new LinkedHashSet<>();
        Set<String> users = new LinkedHashSet<>();
        Set<String> projects = new LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("记录id", r.get("记录id"));
            for (String c : COLS) row.put(c, nz(str(r.get(c))));
            list.add(row);
            addDistinct(devices, str(r.get("设备名称")));
            addDistinct(users, str(r.get("使用人")));
            addDistinct(projects, str(r.get("测试项目")));
        }

        Map<String, Object> stat = new LinkedHashMap<>();
        stat.put("记录条数", list.size());
        stat.put("涉及设备", devices.size());
        stat.put("使用人数", users.size());
        stat.put("涉及项目", projects.size());

        Map<String, Object> cond = new LinkedHashMap<>();
        cond.put("日期起", from);
        cond.put("日期止", to);
        cond.put("设备名称", device == null ? "" : device);
        cond.put("使用人", user == null ? "" : user);
        cond.put("单据状态", status.isEmpty() ? "全部" : status);
        cond.put("keyword", keyword == null ? "" : keyword);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("数据时间", LocalDateTime.now().format(TS));
        out.put("查询条件", cond);
        out.put("汇总", stat);
        out.put("列表", list);
        // 截断提示：行数到上限 = 还有没取回来的记录，页面要明确告诉用户「缩小时间范围」
        out.put("截断", list.size() >= MAX_ROWS);
        return out;
    }

    /** 导出结果：文件名 + 工作簿字节（Controller 直接落响应头） */
    public record ExportFile(String fileName, byte[] bytes) { }

    /**
     * 导出「实验室设备使用记录表」(.xlsx，单 sheet)。
     *
     * <p>版式与仪器使用汇总表一致：第 1 行跨 12 列的居中大标题，第 2 行灰底表头，
     * 之后一行 = 一条设备使用记录；A4 横向、按宽度缩放到一页，表头冻结 + 自动筛选。
     *
     * @param body 与 {@link #summary(Map)} 同一套查询条件；
     *             另可带 {@code 记录id: [Long…]} = **只导选中的行**（页面勾选后传，空/缺省 = 全部）
     */
    public ExportFile export(Map<String, Object> body) {
        Map<String, Object> data = summary(body);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) data.getOrDefault("列表", List.of());
        @SuppressWarnings("unchecked")
        Map<String, Object> cond = (Map<String, Object>) data.getOrDefault("查询条件", Map.of());
        Set<Long> picked = pickedIds(body);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            if (picked == null || picked.contains(idOf(r.get("记录id")))) out.add(r);
        }

        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("设备使用汇总");
            CellStyle titleStyle = titleStyle(wb);
            CellStyle headStyle = headStyle(wb);
            CellStyle bodyStyle = bodyStyle(wb, false);
            CellStyle wrapStyle = bodyStyle(wb, true);

            // ── 第 1 行：跨全部列的大标题 ──
            Row title = sheet.createRow(0);
            title.setHeightInPoints(30f);
            Cell tc = title.createCell(0);
            tc.setCellValue("实验室设备使用记录表");
            tc.setCellStyle(titleStyle);
            for (int i = 1; i < COLS.length; i++) title.createCell(i).setCellStyle(titleStyle);
            sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, COLS.length - 1));

            // ── 第 2 行：表头（「设备状态」按纸面补上检查项说明） ──
            Row head = sheet.createRow(1);
            head.setHeightInPoints(34f);
            for (int i = 0; i < COLS.length; i++) {
                Cell c = head.createCell(i);
                c.setCellValue(headerOf(i));
                c.setCellStyle(headStyle);
            }
            int[] widths = {20, 12, 10, 18, 12, 24, 18, 12, 28, 11, 22, 22};
            for (int i = 0; i < widths.length; i++) sheet.setColumnWidth(i, widths[i] * 256);

            int r = 2;
            for (Map<String, Object> row : out) {
                Row x = sheet.createRow(r);
                x.setHeightInPoints(20f);
                for (int i = 0; i < COLS.length; i++) {
                    setCell(x, i, strOf(row.get(COLS[i])), isWide(i) ? wrapStyle : bodyStyle);
                }
                r++;
            }
            // 空表也让表头行有下边框：补一行空白（便于直接打印）
            if (out.isEmpty()) {
                Row blank = sheet.createRow(2);
                blank.setHeightInPoints(20f);
                for (int i = 0; i < COLS.length; i++) setCell(blank, i, "", bodyStyle);
                r = 3;
            }

            sheet.createFreezePane(0, 2);
            sheet.setAutoFilter(new CellRangeAddress(1, Math.max(1, r - 1), 0, COLS.length - 1));
            // 纸面版式：A4 横向 + 缩放到 1 页宽（整行 12 列）
            sheet.getPrintSetup().setLandscape(true);
            sheet.getPrintSetup().setPaperSize(org.apache.poi.ss.usermodel.PrintSetup.A4_PAPERSIZE);
            sheet.setFitToPage(true);
            // 「适配 1 页宽」只能落到 CTWorksheet/CTPageSetup：fitToWidth=1、fitToHeight=0（高度不限）
            org.openxmlformats.schemas.spreadsheetml.x2006.main.CTWorksheet ct =
                    ((org.apache.poi.xssf.usermodel.XSSFSheet) sheet).getCTWorksheet();
            if (!ct.isSetPageSetup()) ct.addNewPageSetup();
            ct.getPageSetup().setFitToWidth(1);
            ct.getPageSetup().setFitToHeight(0);

            wb.write(bos);
            String from = compactDate(strOf(cond.get("日期起")));
            String to = compactDate(strOf(cond.get("日期止")));
            String range = from.isEmpty() && to.isEmpty() ? "全部"
                    : (from.isEmpty() ? "" : from) + (to.isEmpty() || to.equals(from) ? "" : "-" + to);
            String fileName = "实验室设备使用记录表_" + range + ".xlsx";
            return new ExportFile(fileName, bos.toByteArray());
        } catch (IOException e) {
            throw new IllegalStateException("生成实验室设备使用记录表失败:" + e.getMessage(), e);
        }
    }

    /** 「设备名称」列：明细优先（「一台设备一组」写在这里），为空退回表头同名列 */
    private static String deviceExpr() {
        return "ISNULL(NULLIF(LTRIM(RTRIM(d.[设备名称])), N''), ISNULL(h.[设备名称], N''))";
    }

    /** 筛选/排序用的业务日期：明细使用日期优先，为空退回表头单据日期（nvarchar） */
    private static String rawDateExpr() {
        return "ISNULL(NULLIF(LTRIM(RTRIM(d.[使用日期])), N''), ISNULL(h.[单据日期], N''))";
    }

    /** 日期比较用表达式：脏值（非日期字符串）返回 NULL，不参与过滤/排序也不报错 */
    private static String dateExpr() {
        String raw = rawDateExpr();
        return "CASE WHEN ISDATE(" + raw + ") = 1 THEN CONVERT(date, " + raw + ") END";
    }

    /** 日期显示值：能解析成日期的统一给 yyyy-MM-dd（去掉可能带的时间部分），否则原样 / 空 */
    private static String dateTextExpr(String raw) {
        String v = "NULLIF(LTRIM(RTRIM(" + raw + ")), N'')";
        return "CASE WHEN ISDATE(" + v + ") = 1"
                + " THEN CONVERT(varchar(10), CONVERT(date, " + v + "), 23)"
                + " ELSE ISNULL(" + v + ", N'') END";
    }

    /**
     * 单据状态表达式（别名 ds 固定，与页面列表 / 品质流程监控同一优先级）。
     *
     * <p>设备使用登记表的单头**没有**「单据状态 / 审核时间」列，所以只认 yj_doc_status：
     * 没有状态行 = 草稿；有行按 已作废 &gt; 已中止 &gt; 审批中 &gt; 已审核 &gt; 草稿 折叠。
     */
    private static String statusExpr() {
        return "CASE WHEN ds.shr IS NULL AND ds.canceled IS NULL AND ds.stopped IS NULL AND ds.pending IS NULL"
                + " THEN N'草稿'"
                + " WHEN ISNULL(ds.canceled, 'N') = 'Y' THEN N'已作废'"
                + " WHEN ISNULL(ds.stopped, 'N') = 'Y' THEN N'已中止'"
                + " WHEN ISNULL(ds.pending, 'N') = 'Y' THEN N'审批中'"
                + " WHEN ISNULL(ds.shr, N'') <> N'' THEN N'已审核'"
                + " ELSE N'草稿' END";
    }

    /** 导出表头：第 9 列「设备状态」按纸面补检查项说明，其余同 COLS */
    private static String headerOf(int col) {
        if (col == 8) return "设备状态\n（检查管路、阀门、启动是否正常）";
        return COLS[col];
    }

    private static void addDistinct(Set<String> set, String v) {
        String s = v == null ? "" : v.trim();
        if (!s.isEmpty()) set.add(s);
    }

    /** 只导勾选行：body 里的 {@code 记录id} 支持数组 / 逗号串 / 单值；缺省或空 = 不过滤 */
    private static Set<Long> pickedIds(Map<String, Object> body) {
        if (body == null) return null;
        Object v = body.get("记录id");
        if (v == null) return null;
        Set<Long> ids = new LinkedHashSet<>();
        if (v instanceof Iterable<?> it) {
            for (Object o : it) {
                Long id = parseId(o);
                if (id != null) ids.add(id);
            }
        } else {
            for (String part : String.valueOf(v).split("[,，\\s]+")) {
                Long id = parseId(part);
                if (id != null) ids.add(id);
            }
        }
        return ids.isEmpty() ? null : ids;
    }

    private static Long parseId(Object o) {
        if (o == null) return null;
        if (o instanceof Number n) return n.longValue();
        try {
            return Long.parseLong(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static long idOf(Object v) {
        Long id = parseId(v);
        return id == null ? -1L : id;
    }

    /** 需要换行样式的列：测试项目(5)、测试标准(6)、设备状态(8)、备注(10)、手机照片(11) */
    private static boolean isWide(int col) {
        return col == 5 || col == 6 || col == 8 || col == 10 || col == 11;
    }

    private static void setCell(Row row, int col, String value, CellStyle style) {
        Cell c = row.createCell(col);
        c.setCellValue(value == null ? "" : value);
        c.setCellStyle(style);
    }

    /** 大标题：16pt 加粗、居中、无边框（与仪器使用汇总表同款） */
    private static CellStyle titleStyle(XSSFWorkbook wb) {
        Font f = wb.createFont();
        f.setBold(true);
        f.setFontHeightInPoints((short) 16);
        f.setFontName("宋体");
        CellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        return s;
    }

    /** 表头：加粗、浅灰底、居中、细边框 */
    private static CellStyle headStyle(XSSFWorkbook wb) {
        Font f = wb.createFont();
        f.setBold(true);
        f.setFontHeightInPoints((short) 11);
        f.setFontName("宋体");
        CellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setWrapText(true);
        border(s);
        return s;
    }

    /** 正文：细边框、垂直居中；wrap=true 用于长文本列 */
    private static CellStyle bodyStyle(XSSFWorkbook wb, boolean wrap) {
        Font f = wb.createFont();
        f.setFontHeightInPoints((short) 11);
        f.setFontName("宋体");
        CellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setAlignment(HorizontalAlignment.LEFT);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        if (wrap) s.setWrapText(true);
        border(s);
        return s;
    }

    private static void border(CellStyle s) {
        s.setBorderTop(BorderStyle.THIN);
        s.setBorderBottom(BorderStyle.THIN);
        s.setBorderLeft(BorderStyle.THIN);
        s.setBorderRight(BorderStyle.THIN);
    }

    /** 2026-12-10 → 20261210（文件名用） */
    private static String compactDate(String s) {
        return s == null ? "" : s.replace("-", "").trim();
    }

    private static String strOf(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static String str(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v);
        return s.isBlank() ? null : s.trim();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
