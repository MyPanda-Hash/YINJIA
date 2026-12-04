package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 「品质判不合格」给生产报工的**非阻断提醒**(2026-12-04)。
 *
 * <h3>用户口径</h3>
 * <blockquote>「当前的出货检验判定不合格后,能给到生产那边提示即可,比如我扫码准备报工的时候
 * 出现弹窗提示被出货检验（功能）判定为不合格,是否继续生产？这种形式实现。而不是直接阻断,
 * 然后再根据不合格处理单进行处理。」</blockquote>
 *
 * <p>所以本类只**读**、只**提示**:按工单行找**已审核**的工序检验单,「总结论=不合格」或明细不良数量&gt;0
 * 就返回一条提醒(带上自动生成的不合格品处理单号与状态)。报工闸门
 * ({@code WoReportService.validateRow}) 完全不看本类 —— 弹窗点「继续报工」照常提交。</p>
 *
 * <p>只看已审核:草稿/审批中的结论还不能当事实(与生产看板、工单结案同一口径)。</p>
 *
 * <p>查询失败(老库缺表/缺列)一律按「没有提醒」返回,绝不因为一条提示把报工上下文打挂。</p>
 */
public final class QcNgNotice {

    private QcNgNotice() { }

    /**
     * 一张判不合格的检验单(下发给前端弹窗/横幅)。
     *
     * @param panel         面板代号(前端按它选文案/跳转)
     * @param label         中文显示名(出货检验（功能）/出货检验（表观）/首件检验单)
     * @param docNo         检验单号
     * @param ngQty         明细不良数量合计(制程列名=不良数量,其余=不合格数量)
     * @param disposeNo     自动生成的不合格品处理单号(没生成/没有去向时为空)
     * @param disposeStatus 处理单状态(草稿/审批中/已审核/已作废;空=没有处理单)
     * @param date          检验单的单据日期(yyyy-MM-dd)
     */
    public record Item(String panel, String label, String docNo, double ngQty,
                       String disposeNo, String disposeStatus, String date) { }

    /** 面板 → 头表/行表/不良列/不合格品处理单(成品与表观去 QC_BHCP;首件没有处理单)。 */
    private record Source(String panel, String label, String headTable, String detailTable,
                          String ngColumn, String targetPanel, String targetTable) { }

    private static final List<Source> SOURCES = List.of(
            new Source("QC_PROC_INSP", "出货检验（功能）", "qc_proc_insp_head", "qc_proc_insp_detail",
                    "不良数量", "QC_BHC", "qc_bhc"),
            new Source("QC_ASM_INSP", "出货检验（表观）", "qc_asm_insp_head", "qc_asm_insp_detail",
                    "不合格数量", "QC_BHCP", "qc_bhc_cp"),
            new Source("QC_FIRST_INSP", "首件检验单", "qc_first_insp_head", "qc_first_insp_detail",
                    "不合格数量", "", ""));

    /**
     * 某工单行当前**已审核**的判不合格检验单。
     *
     * @param wo 工单号(空 / 行号 ≤ 0 ⇒ 空列表,不猜)
     * @param xc 工单行号
     */
    public static List<Item> ofLine(JdbcTemplate jdbc, String wo, int xc) {
        String no = wo == null ? "" : wo.trim();
        if (no.isEmpty() || xc <= 0) return List.of();
        List<Item> out = new ArrayList<>();
        for (Source s : SOURCES) {
            try {
                List<Map<String, Object>> rows = jdbc.queryForList(
                        "SELECT h.[单据编号] AS no, ISNULL(h.[总结论],N'') AS concl,"
                                + " CONVERT(varchar(10), h.[单据日期], 120) AS d,"
                                + " ISNULL((SELECT SUM(ISNULL(x.[" + s.ngColumn() + "],0)) FROM dbo." + s.detailTable()
                                + "   x WHERE x.[单据编号] = h.[单据编号] AND ISNULL(x.asp_cancel,'N')<>'Y'),0) AS ng"
                                + " FROM dbo." + s.headTable() + " h"
                                + " JOIN dbo.yj_doc_status st ON st.panel_code = ? AND st.doc_no = h.[单据编号]"
                                + " WHERE h.[工单号] = ? AND ISNULL(h.[工单行号],0) = ?"
                                + "   AND ISNULL(h.asp_cancel,'N')<>'Y'"
                                + "   AND st.shr IS NOT NULL"
                                + "   AND ISNULL(st.canceled,'N')<>'Y' AND ISNULL(st.stopped,'N')<>'Y'"
                                + " ORDER BY h.id DESC", s.panel(), no, xc);
                for (Map<String, Object> r : rows) {
                    double ng = num(r.get("ng"));
                    if (!"不合格".equals(nz(r.get("concl"))) && ng <= 0.0001) continue;
                    String docNo = nz(r.get("no"));
                    String disposeNo = "";
                    String disposeStatus = "";
                    if (!s.targetTable().isEmpty()) {
                        for (Map<String, Object> t : jdbc.queryForList(
                                "SELECT TOP 1 b.[单据编号] AS no,"
                                        + " CASE WHEN ISNULL(bs.canceled,'N')='Y' THEN N'已作废'"
                                        + "      WHEN ISNULL(bs.pending,'N')='Y' THEN N'审批中'"
                                        + "      WHEN bs.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS status"
                                        + " FROM dbo." + s.targetTable() + " b"
                                        + " LEFT JOIN dbo.yj_doc_status bs ON bs.panel_code = ? AND bs.doc_no = b.[单据编号]"
                                        + " WHERE b.[出货检验单号] = ? AND ISNULL(b.asp_cancel,'N')<>'Y'"
                                        + " ORDER BY b.id DESC", s.targetPanel(), docNo)) {
                            disposeNo = nz(t.get("no"));
                            disposeStatus = nz(t.get("status"));
                        }
                    }
                    out.add(new Item(s.panel(), s.label(), docNo, ng, disposeNo, disposeStatus, nz(r.get("d"))));
                }
            } catch (RuntimeException e) {
                // 老库缺表/缺列(未跑迁移)、或某张单暂时查不动 ⇒ 这一张不提示,不影响报工上下文
            }
        }
        return out;
    }

    private static String nz(Object o) { return o == null ? "" : String.valueOf(o).trim(); }

    private static double num(Object o) {
        if (o == null) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
