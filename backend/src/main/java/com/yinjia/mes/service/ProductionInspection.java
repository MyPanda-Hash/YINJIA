package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

/** 出货检验与工单行的关联，供检验回写、产成品入库和工单结案使用。 */
public final class ProductionInspection {
    private ProductionInspection() {}

    private static String tableOf(String panel) {
        return switch (panel) {
            case "QC_PROC_INSP" -> "qc_proc_insp_head";
            case "QC_ASM_INSP" -> "qc_asm_insp_head";
            default -> throw new IllegalArgumentException("不支持的出货检验类型");
        };
    }

    // 旧检验单可能没有行号。只允许非空批次在同工单中唯一命中，不把别行的单据算到当前行。
    private static final String SAME_LINE = """
                ((h.工单行号>0 AND h.工单行号=p.pl_xc)
                  OR (ISNULL(h.工单行号,0)=0 AND NULLIF(LTRIM(RTRIM(h.批次号)),N'') IS NOT NULL
                      AND h.批次号=p.批次号 AND NOT EXISTS (
                        SELECT 1 FROM dbo.plang other WHERE other.pl_no=p.pl_no
                        AND other.批次号=p.批次号 AND other.id<>p.id AND ISNULL(other.asp_cancel,'N')<>'Y')))
                """;

    // 面板删除只写状态表，头表仍在。自动出单保留删除意图，手工重选才允许重新开单。
    private static String issuedSql(String panel, boolean pickerColumn, boolean manual) {
        String table = tableOf(panel);
        return "SELECT TOP 1 h.[单据编号] FROM dbo." + table + " h"
                + (pickerColumn ? " WHERE h.工单号=p.pl_no" : " JOIN dbo.plang p ON p.pl_no=h.工单号 WHERE p.id=?")
                + " AND (" + SAME_LINE + " OR (ISNULL(p.pl_xc,0)=0 AND ISNULL(h.工单行号,0)=0))"
                + " AND ISNULL(h.asp_cancel,'N')<>'Y'"
                + (manual ? " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code=N'" + panel
                        + "' AND s.doc_no=h.[单据编号] AND s.canceled='Y')" : "")
                + " ORDER BY h.id DESC";
    }

    public static String selectedNoColumn(String panel) {
        return " ISNULL((" + issuedSql(panel, true, true) + "),N'') AS 已建单号";
    }

    public static String selectedNo(JdbcTemplate db, String panel, long rowId) {
        var nos = db.queryForList(issuedSql(panel, false, true), String.class, rowId);
        return nos.isEmpty() ? "" : nos.getFirst();
    }

    static boolean alreadyIssued(JdbcTemplate db, String panel, long rowId) {
        return !db.queryForList(issuedSql(panel, false, false), String.class, rowId).isEmpty();
    }

    /** 同一保存事务先锁工单行再查重，串行化手工开单与报工自动开单。 */
    public static boolean lockLine(JdbcTemplate db, long rowId) {
        return !db.queryForList("SELECT id FROM dbo.plang WITH (UPDLOCK, ROWLOCK)"
                + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", Long.class, rowId).isEmpty();
    }

    private static String source(String panel) {
        return " FROM dbo." + tableOf(panel) + " h"
                + " JOIN dbo.plang p ON p.pl_no=h.工单号 AND ISNULL(p.asp_cancel,'N')<>'Y' AND " + SAME_LINE;
    }

    /** docNo 不为空时必须是入库单实际引用的检验单，不能拿同行另一张已审单代替。 */
    static boolean audited(JdbcTemplate db, String panel, String wo, int xc, String docNo) {
        if (wo == null || wo.isBlank() || xc <= 0 || (docNo != null && docNo.isBlank())) return false;
        String sql = "SELECT TOP 1 h.单据编号" + source(panel) + """
                JOIN dbo.yj_doc_status s ON s.panel_code=? AND s.doc_no=h.单据编号
                WHERE p.pl_no=? AND p.pl_xc=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                  AND NULLIF(LTRIM(RTRIM(s.shr)),N'') IS NOT NULL AND ISNULL(s.pending,'N')<>'Y'
                  AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'
                """;
        return docNo == null ? !db.queryForList(sql,panel,wo,xc).isEmpty()
                : !db.queryForList(sql + " AND h.单据编号=?",panel,wo,xc,docNo).isEmpty();
    }

    /** 未审核单仅供草稿预填。提交和审核仍按实际单号调用 audited。 */
    static String latest(JdbcTemplate db, String panel, String wo, int xc) {
        if (wo.isBlank() || xc <= 0) return "";
        var nos = db.queryForList("SELECT TOP 1 h.单据编号" + source(panel) + """
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code=? AND s.doc_no=h.单据编号
                WHERE p.pl_no=? AND p.pl_xc=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                  AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'
                ORDER BY CASE WHEN NULLIF(LTRIM(RTRIM(s.shr)),N'') IS NOT NULL
                               AND ISNULL(s.pending,'N')<>'Y' THEN 0 ELSE 1 END, h.id DESC
                """, String.class, panel, wo, xc);
        return nos.isEmpty() || nos.getFirst() == null ? "" : nos.getFirst().trim();
    }

    static List<Map<String,Object>> affected(JdbcTemplate db, String panel, String no) {
        if (!"QC_PROC_INSP".equals(panel) && !"QC_ASM_INSP".equals(panel)) return List.of();
        return db.queryForList("SELECT DISTINCT p.id, p.pl_no AS wo, p.pl_xc AS xc" + source(panel)
                + " WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY p.id", no);
    }
}
