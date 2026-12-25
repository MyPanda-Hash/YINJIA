package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 手机报工按原始回执认账号。显示姓名、单号、客户端传来的工单行都不能单独作为授权依据。 */
public final class MobileWorkReports {
    private MobileWorkReports() {}

    static final String CHANGED = "报工已撤回或状态已变化，请刷新后核对";

    /** 过账已把工单行与产品写实。只落服务端核验过的批次，任何不一致随本次报工一起回滚。 */
    static void persist(JdbcTemplate db, String no, WorkReportFrame frame) {
        int affected = db.update("""
                UPDATE dbo.scjl SET 碳棒批次=? WHERE 报工单号=? AND gldh=? AND 工单行号=? AND wzdm=?
                  AND wgzt='Y' AND ISNULL(asp_cancel,'N')<>'Y' AND 碳棒批次 IS NULL
                """, frame.batch(), no, frame.order(), frame.line(), frame.product());
        if (affected != 1) throw new IllegalStateException("灌料框标与报工工单行不符，请重新扫码");
    }

    /** 桌面弃审后可改数量。禁止换工单行或删掉已绑定行再插一条无批次的行。撤回走独立作废流程。 */
    static void checkBinding(JdbcTemplate db, String no) {
        var invalid = db.queryForList("""
                SELECT TOP 1 s.id FROM dbo.scjl s
                WHERE s.报工单号=? AND s.碳棒批次 IS NOT NULL AND (s.asp_cancel='Y'
                    OR NOT EXISTS (SELECT 1 FROM dbo.wo_carb_batch b
                        WHERE b.批次号=s.碳棒批次 AND b.工单号=s.gldh AND b.工单行号=s.工单行号
                          AND b.产品编码=s.wzdm))
                """, no);
        if (!invalid.isEmpty()) throw new IllegalStateException("已绑定灌料框标的报工行不能更换工单行或删除");
    }

    // 电脑端已弃审、改过再审核的单据不再是手机原单。整单作废前必须保证仅有这一行。
    private static final String ORIGINAL = """
            r.asp_cancel='N' AND r.username=s.asp_user1 AND d.shr=r.username AND s.wgzt='Y'
            AND NOT EXISTS (SELECT 1 FROM dbo.scjl other WHERE other.报工单号=s.报工单号
                            AND other.id<>s.id AND ISNULL(other.asp_cancel,'N')<>'Y')
            AND NOT EXISTS (SELECT 1 FROM dbo.yj_form_approval a WHERE a.panel_code='WO_REPORT'
                            AND a.form_no=s.报工单号 AND a.action='UNAUDIT')
            """;

    /** 保留旧客户端的个人今日记录契约。 */
    static List<Map<String, Object>> today(JdbcTemplate db, String actor, String wo, Long rowId) {
        LocalDate day = LocalDate.now();
        String sql = """
                SELECT s.id, ISNULL(s.报工单号,N'') AS 报工单号, s.gldh AS 工单号, s.工单行号, s.碳棒批次,
                       ISNULL(s.gxdm,N'') AS 工序, ISNULL(s.sl,0) AS 报工数量, s.jldw AS 计量单位,
                       ISNULL(s.ywman,N'') AS 报工人, ISNULL(s.wgzt,N'N') AS 完工状态,
                       CONVERT(varchar(19),s.sc_date,120) AS 单据日期, CONVERT(char(8),s.wgsj,108) AS 报工时间,
                       CASE WHEN %s THEN CONVERT(varchar(36),r.request_id) END AS requestId
                FROM dbo.scjl s
                LEFT JOIN dbo.yj_doc_status d ON d.panel_code='WO_REPORT' AND d.doc_no=s.报工单号
                JOIN dbo.wo_report_request r ON r.username=? AND r.username=s.asp_user1
                     AND r.doc_no=s.报工单号 AND r.asp_cancel='N'
                WHERE ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(d.canceled,'N')<>'Y'
                  AND s.sc_date>=? AND s.sc_date<?
                """.formatted(ORIGINAL);
        if (wo == null)
            return db.queryForList(sql + " ORDER BY s.id DESC", actor, day, day.plusDays(1));
        return db.queryForList(sql + " AND s.gldh=? AND EXISTS (SELECT 1 FROM dbo.plang p WHERE p.id=?"
                        + " AND p.pl_no=s.gldh AND " + WoReportService.ON_ROW + ") ORDER BY s.id DESC",
                actor, day, day.plusDays(1), wo, rowId);
    }

    /** 未扫码看今天，扫码后看该行全部历史。电脑与手机共用已审事实，回执只联本人今天的手机原单。 */
    static List<Map<String, Object>> shared(JdbcTemplate db, String actor, String wo, Long rowId) {
        LocalDate day = LocalDate.now();
        String sql = """
                SELECT s.id, ISNULL(s.报工单号,N'') AS 报工单号, p.pl_no AS 工单号, p.pl_xc AS 工单行号, s.碳棒批次,
                       ISNULL(s.gxdm,N'') AS 工序, ISNULL(s.sl,0) AS 报工数量,
                       COALESCE(NULLIF(s.jldw,N''),p.jldw,N'') AS 计量单位,
                       ISNULL(s.ywman,N'') AS 报工人, ISNULL(s.wgzt,N'N') AS 完工状态,
                       CONVERT(char(10),COALESCE(s.sc_date,s.wgsj),23) AS 单据日期,
                       CONVERT(char(8),s.wgsj,108) AS 报工时间,
                       CASE WHEN %s THEN CONVERT(varchar(36),r.request_id) END AS requestId
                FROM dbo.scjl s
                JOIN dbo.plang p ON p.pl_no=s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y' AND %s
                LEFT JOIN dbo.yj_doc_status d ON d.panel_code='WO_REPORT' AND d.doc_no=s.报工单号
                LEFT JOIN dbo.wo_report_request r ON r.doc_no=s.报工单号 AND r.asp_cancel='N'
                     AND r.username=? AND r.username=s.asp_user1 AND s.sc_date>=? AND s.sc_date<?
                WHERE ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(d.canceled,'N')<>'Y'
                  AND (s.wgzt='Y' OR r.request_id IS NOT NULL)
                """.formatted(ORIGINAL, WoReportService.ON_ROW);
        // 保留本人今日手机单的待审状态，不向其他账号公开草稿。
        if (wo == null)
            return db.queryForList(sql + " AND s.sc_date>=? AND s.sc_date<? ORDER BY s.id DESC",
                    actor, day, day.plusDays(1), day, day.plusDays(1));
        return db.queryForList(sql + " AND s.gldh=? AND p.id=? ORDER BY s.id DESC",
                actor, day, day.plusDays(1), wo, rowId);
    }

    /** 待审提示也按已审报工的工单行归属取数，不能用空批号匹配同单所有行。 */
    public static Map<String, Double> pendingByOp(JdbcTemplate db, String wo, long rowId) {
        Map<String, Double> pending = new LinkedHashMap<>();
        for (var row : db.queryForList("""
                SELECT s.gxdm AS op, SUM(ISNULL(s.sl,0)) AS qty
                FROM dbo.scjl s JOIN dbo.plang p ON p.pl_no=s.gldh
                LEFT JOIN dbo.yj_doc_status d ON d.panel_code='WO_REPORT' AND d.doc_no=s.报工单号
                WHERE s.gldh=? AND p.id=? AND ISNULL(s.asp_cancel,'N')<>'Y'
                  AND ISNULL(s.wgzt,'N')<>'Y' AND ISNULL(d.canceled,'N')<>'Y'
                  AND %s GROUP BY s.gxdm
                """.formatted(WoReportService.ON_ROW), wo, rowId)) {
            pending.put(String.valueOf(row.get("op")).trim(), ((Number) row.get("qty")).doubleValue());
        }
        return pending;
    }

    public record Withdrawal(UUID requestId, long id, String 报工单号) {
        String lockOriginal(JdbcTemplate db, String actor) {
            if (requestId == null || id <= 0 || 报工单号 == null || 报工单号.isBlank())
                throw new IllegalArgumentException(CHANGED);
            // 与断网重试同序锁回执和单据状态。回执不能物理删除，否则旧请求可能再次过账。
            var docs = db.queryForList("""
                    SELECT doc_no FROM dbo.wo_report_request WITH (UPDLOCK,HOLDLOCK)
                    WHERE username=? AND request_id=? AND asp_cancel='N'
                    """, String.class, actor, requestId.toString());
            if (docs.size() != 1 || !报工单号.equals(docs.getFirst())) throw new IllegalStateException(CHANGED);
            LocalDate day = LocalDate.now();
            var rows = db.queryForList("""
                    SELECT s.gldh, s.工单行号 FROM dbo.yj_doc_status d WITH (UPDLOCK,HOLDLOCK)
                    JOIN dbo.scjl s WITH (UPDLOCK,ROWLOCK) ON s.报工单号=d.doc_no
                    JOIN dbo.wo_report_request r ON r.doc_no=d.doc_no AND r.username=? AND r.request_id=?
                    WHERE d.panel_code='WO_REPORT' AND d.doc_no=? AND s.id=? AND ISNULL(s.asp_cancel,'N')<>'Y'
                      AND s.sc_date>=? AND s.sc_date<? AND
                    """ + ORIGINAL, actor, requestId.toString(), 报工单号, id, day, day.plusDays(1));
            if (rows.size() != 1 || !(rows.getFirst().get("工单行号") instanceof Number line))
                throw new IllegalStateException(CHANGED);
            ProductionOrderGuard.requireActive(db, (String) rows.getFirst().get("gldh"), line.intValue());
            return docs.getFirst();
        }

        /** 通用作废只标记单据状态。直接读 scjl 的待审统计也必须排除撤回行。 */
        void cancel(JdbcTemplate db, String actor, String no) {
            int n = db.update("""
                    UPDATE dbo.scjl SET asp_cancel='Y', asp_user2=?, asp_time2=SYSDATETIME()
                    WHERE id=? AND 报工单号=? AND ISNULL(asp_cancel,'N')<>'Y' AND wgzt IS NULL
                    """, actor, id, no);
            if (n != 1 || db.update("""
                    UPDATE dbo.wo_report_request SET asp_cancel='Y', asp_user2=LEFT(?,50), asp_time2=SYSDATETIME()
                    WHERE username=? AND request_id=? AND doc_no=? AND asp_cancel='N'
                    """, actor, actor, requestId.toString(), no) != 1)
                throw new IllegalStateException(CHANGED);
        }
    }
}
