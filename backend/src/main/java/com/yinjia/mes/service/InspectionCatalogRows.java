package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;

/** 一次检验单同步的目录行索引。报告可共用，完成状态和数量只属于各自的检验明细。 */
final class InspectionCatalogRows {
    // 与来料检验单展示顺序一致：有效明细按 id 升序。旧行仅在同料同批唯一匹配时显示行号。
    static final String LINE_NUMBER = """
            (SELECT CASE WHEN COUNT(*)=1 THEN MAX(src.rn) END
             FROM (
                 SELECT i.id,i.单据编号,i.物料编码,
                        COALESCE(NULLIF(TRIM(i.批次号),N''),h.批次号,N'') AS batch,
                        ROW_NUMBER() OVER (PARTITION BY i.单据编号 ORDER BY i.id) AS rn
                 FROM qc_insp_detail i JOIN qc_insp h ON h.单据编号=i.单据编号
                 WHERE ISNULL(i.asp_cancel,'N')<>'Y' AND ISNULL(h.asp_cancel,'N')<>'Y'
             ) src
             WHERE src.单据编号=t.检验单号 AND
                   (src.id=t.来源检验明细ID OR (t.来源检验明细ID IS NULL AND src.物料编码=t.物料编码
                    AND src.batch=ISNULL(t.批次号,N'')))) AS __inspectionLine
            """;
    record Lot(String code, String batch) {}
    record Line(int sourceId, Lot lot, String name, String spec, String category,
                String quantity, String unit, String report) {}
    private record Existing(long id, Lot lot, String report, boolean done) {}

    private final JdbcTemplate db;
    private final String catalog, inspection, user;
    private final Map<Integer, Existing> bySource = new HashMap<>();
    private final Map<Lot, Existing> legacy = new HashMap<>();
    private final Map<Lot, String> reports = new HashMap<>();

    /** 只把审批事实附到返回行。检验单和共享报告分别取状态，不把完成检验当成审批通过。 */
    static void fillApprovals(JdbcTemplate db, String catalogPanel, List<Map<String, Object>> rows) {
        String reportPanel = QcCatalogService.recordPanel(catalogPanel);
        Set<String> inspections = approved(db, rows, "检验单号", QcCatalogService.INSP_PANEL,
                "qc_insp", QcCatalogService::inspectionApproved);
        Set<String> reports = approved(db, rows, "检验数据记录单号", reportPanel,
                QcCatalogService.reportTable(reportPanel), QcCatalogService::reportApproved);
        for (var row : rows) {
            row.put("检验单已审核", inspections.contains(text(row.get("检验单号"))));
            row.put("检验数据记录已审核", reports.contains(text(row.get("检验数据记录单号"))));
        }
    }

    private static Set<String> approved(JdbcTemplate db, List<Map<String, Object>> rows, String label,
                                        String panel, String table, Predicate<String> accepted) {
        var numbers = rows.stream().map(row -> text(row.get(label))).filter(no -> !no.isEmpty()).distinct().toList();
        Set<String> result = new HashSet<>();
        // 一个目录可含整年单据。先去重再分批，避免逐行访问和 SQL Server 参数上限。
        for (int start = 0; start < numbers.size(); start += 1000) {
            var batch = numbers.subList(start, Math.min(start + 1000, numbers.size()));
            String marks = String.join(",", java.util.Collections.nCopies(batch.size(), "?"));
            var params = new java.util.ArrayList<>(List.of(panel));
            params.addAll(batch);
            for (var status : db.queryForList("""
                    SELECT s.doc_no, s.shr, s.canceled, s.stopped, s.pending, s.approve_node, s.archived,
                           s.deleting, s.modify_state, s.effective, s.erp_close_state
                    FROM yj_doc_status s JOIN %s d ON d.单据编号=s.doc_no AND ISNULL(d.asp_cancel,'N')<>'Y'
                    WHERE s.panel_code=? AND s.doc_no IN (%s)
                    """.formatted(table, marks), params.toArray())) {
                if (accepted.test(QueryService.docStatus(panel, status))) result.add(text(status.get("doc_no")));
            }
        }
        return result;
    }

    InspectionCatalogRows(JdbcTemplate db, String catalog, String inspection, String user) {
        this.db = db;
        this.catalog = catalog;
        this.inspection = inspection;
        this.user = user;
        for (var row : db.queryForList("""
                SELECT id, 来源检验明细ID, 物料编码, 批次号, 检验数据记录单号, 检验状态
                FROM qc_catalog_detail WITH (UPDLOCK) WHERE 单据编号=? AND 检验单号=?
                  AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id
                """, catalog, inspection)) {
            Lot lot = new Lot(text(row.get("物料编码")), text(row.get("批次号")));
            String report = text(row.get("检验数据记录单号"));
            Existing old = new Existing(((Number) row.get("id")).longValue(), lot, report,
                    QcCatalogService.ST_DONE.equals(row.get("检验状态")));
            if (row.get("来源检验明细ID") instanceof Number n) bySource.put(n.intValue(), old);
            else legacy.put(lot, old);
            if (!report.isEmpty()) reports.put(lot, report);
        }
    }

    String report(Lot lot) {
        return reports.getOrDefault(lot, "");
    }

    void save(Line line) {
        Existing old = bySource.remove(line.sourceId);
        // 旧目录尚无来源行键，只在再次同步该单时认领一次，不能让后面的明细覆盖它。
        if (old == null) old = legacy.remove(line.lot);
        if (old == null) {
            db.update("""
                    INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 规格型号, 批次号,
                        数量, 计量单位, 检验状态, 检验单号, 检验数据记录单号, 来源检验明细ID, asp_user1, asp_time1)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE())
                    """, catalog, line.category, line.name, line.lot.code, line.spec, nullable(line.lot.batch),
                    line.quantity, line.unit, QcCatalogService.ST_DOING, inspection, line.report,
                    line.sourceId, user);
            return;
        }
        if (!old.report.equals(line.report) || !old.lot.equals(line.lot)) {
            db.update("UPDATE qc_catalog_detail SET 检验状态=?, 是否合格=NULL WHERE id=?",
                    QcCatalogService.ST_DOING, old.id);
        }
        db.update("""
                UPDATE qc_catalog_detail SET 检测物料类别=?, 物料名称=?, 物料编码=?, 规格型号=?, 批次号=?,
                  数量=?, 计量单位=?, 检验数据记录单号=?, 来源检验明细ID=?, asp_cancel='N', asp_user2=?, asp_time2=GETDATE()
                WHERE id=?
                """, line.category, line.name, line.lot.code, line.spec, nullable(line.lot.batch),
                line.quantity, line.unit, line.report, line.sourceId, user, old.id);
    }

    void removeMissing() {
        for (var old : bySource.values()) {
            if (old.done) throw new IllegalStateException("请先取消完成检验再删除来源明细：" + inspection);
            db.update("UPDATE qc_catalog_detail SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                    user, old.id);
        }
    }

    private static String text(Object value) { return Objects.toString(value, "").trim(); }
    private static String nullable(String value) { return value.isBlank() ? null : value; }
}
