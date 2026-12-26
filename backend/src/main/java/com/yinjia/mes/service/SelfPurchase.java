package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** 自制采购仍记在原采购链。分流依据是上游供方，不能由客户端指定检验种类。 */
public final class SelfPurchase {
    public static final String CODE = "YJ-YJYL";
    private static final Set<String> REPORT_FIELDS = Set.of("物料编码", "物料名称", "主批次", "物料批次",
            "送检数量", "合格数量", "不合格数量", "计量单位");

    private SelfPurchase() {}

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    public static boolean isSelf(Object code) {
        return CODE.equalsIgnoreCase(text(code));
    }

    public static boolean isInspection(JdbcTemplate db, String no) {
        return !text(no).isEmpty() && db.queryForList(
                "SELECT 供应商代码 FROM qc_insp WHERE 单据编号=?", String.class, no)
                .stream().anyMatch(SelfPurchase::isSelf);
    }

    /** 与自制汇总使用相同的目录批次和来源，纸面显示值不写入报告或覆盖原审批。 */
    static void fillReportSources(JdbcTemplate db, List<Map<String,Object>> docs) {
        var byNo = new java.util.HashMap<String, Map<String,Object>>();
        for (var doc : docs) {
            if (text(doc.get("来源单号")).startsWith("IJ-")) byNo.put(text(doc.get("编号")), doc);
        }
        if (byNo.isEmpty()) return;
        String in = String.join(",", java.util.Collections.nCopies(byNo.size(), "?"));
        String sql = """
                SELECT r.检验数据记录单号, r.规格型号, CONVERT(nvarchar(10), s.单据日期, 23) AS 来料日期
                FROM dbo.v_qc_self_insp_rec_detail r
                LEFT JOIN dbo.sl_recv s ON s.单据编号=r.送料暂收单号 AND ISNULL(s.asp_cancel,'N')<>'Y'
                WHERE r.检验单号 IS NOT NULL AND r.检验数据记录单号 IN (
                """ + in + ")";
        for (var row : db.queryForList(sql, byNo.keySet().toArray())) {
            var doc = byNo.get(text(row.get("检验数据记录单号")));
            if (doc == null) continue;
            doc.put("规格型号", text(row.get("规格型号")));
            doc.put("来料日期", text(row.get("来料日期")));
        }
    }

    static boolean isReport(JdbcTemplate db, String no) {
        return !text(no).isEmpty() && !db.queryForList(
                "SELECT id FROM qc_self_insp_rec WHERE 单据编号=? AND 来源单号 LIKE 'IJ-%'", Long.class, no).isEmpty();
    }

    static void protectReport(JdbcTemplate db, String no, Map<String,Object> body) {
        if (isReport(db, no)) REPORT_FIELDS.forEach(body::remove);
    }

    // 按暂收单锁定本次生单；同时核对行级采购单，覆盖多订单合并与旧单缺编码。
    public static boolean fromReceipt(JdbcTemplate db, String no) {
        return fromReceipt(db, no, false);
    }

    private static boolean fromReceipt(JdbcTemplate db, String no, boolean legacyExternal) {
        var rows = db.queryForList("""
                SELECT r.供应商代码 code,r.供应商 supplier,p.供应商编码 origin
                FROM sl_recv r WITH (UPDLOCK,HOLDLOCK)
                LEFT JOIN sl_recv_detail d ON d.单据编号=r.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y'
                LEFT JOIN bd_pu_order p ON p.单据编号=COALESCE(NULLIF(LTRIM(RTRIM(d.采购单号)),''),r.采购订单号)
                WHERE r.单据编号=? AND ISNULL(r.asp_cancel,'N')<>'Y'
                """, no);
        // 旧外购单可能已找不到原暂收记录，仍允许原样保存。自制或新生单必须有有效来源。
        if (rows.isEmpty() && legacyExternal) return false;
        if (rows.isEmpty()) throw new IllegalStateException("找不到有效送料暂收单 " + no);
        boolean self = false, other = false;
        for (var row : rows) {
            for (String key : List.of("code","origin")) {
                if (isSelf(row.get(key))) self = true;
                else if (!text(row.get(key)).isEmpty()) other = true;
            }
        }
        if ((self && other) || (!self && "银嘉原料制备车间".equals(text(rows.getFirst().get("supplier")))))
            throw new IllegalStateException("暂收单 " + no + " 的供应商编码缺失或冲突，请核对来源采购订单");
        return self;
    }

    static void checkSave(JdbcTemplate db, String panel, String no, Map<String,Object> body) {
        if ("QC_INSP".equals(panel)) {
            var old = text(no).isEmpty() ? List.<Map<String,Object>>of() : db.queryForList(
                    "SELECT 暂收单号,供应商代码 FROM qc_insp WHERE 单据编号=?",no);
            boolean stored = !old.isEmpty() && isSelf(old.getFirst().get("供应商代码"));
            String previous = old.isEmpty() ? "" : text(old.getFirst().get("暂收单号"));
            String source = text(body.getOrDefault("暂收单号", previous));
            boolean requested = isSelf(body.get("供应商代码"));
            boolean legacyExternal = !old.isEmpty() && !stored && !requested && previous.equalsIgnoreCase(source);
            boolean self = !source.isEmpty() && fromReceipt(db, source, legacyExternal);
            if (!old.isEmpty() && (stored || self || requested) && (!previous.equalsIgnoreCase(source) || self != stored))
                throw new IllegalStateException("已生成的检验单不可切换自制与外部供方或更换来源暂收单");
            if ((self && !requested && !text(body.get("供应商代码")).isEmpty()) || (!self && (requested || stored)))
                throw new IllegalStateException("自制检验单和送料暂收单的供应商不一致，请从自制暂收单生成");
            if (self) body.put("供应商代码", CODE);
        }
        if ("QC_RECV".equals(panel) && no != null
                && !db.queryForList("SELECT id FROM form_flow_link WHERE source_panel_code='QC_RECV' AND source_form_no=?"
                + " AND link_status='ACTIVE'",Long.class,no).isEmpty()) {
            boolean self = fromReceipt(db,no);
            if (self && text(body.get("供应商代码")).isEmpty()) body.put("供应商代码", CODE);
            if (body.containsKey("供应商代码") && self!=isSelf(body.get("供应商代码")))
                throw new IllegalStateException("暂收单已生单，不可切换自制与外部供方");
        }
    }

    /**
     * 只同步实际勾选的自制暂收行。整行送检跟随改量，分批送检保留各自占用，
     * 正常行和赠品行合并后按目标行汇总，避免最后一行覆盖整批数量。
     * 未勾选或新增行仍由暂收单生单入口处理，不自动塞入每一张已有的检验单。
     */
    static void syncReceiptLines(JdbcTemplate db, String receipt, String inspection, String user) {
        String links = """
                 FROM form_flow_link l
                 LEFT JOIN sl_recv_detail d ON d.单据编号=l.source_form_no AND CONCAT(d.单据编号,N'#',d.id)=l.source_line_key
                 LEFT JOIN qc_insp_detail i ON i.单据编号=l.target_form_no AND CONCAT(i.单据编号,N'#',i.id)=l.target_line_key
                 WHERE l.source_panel_code='QC_RECV' AND l.target_panel_code='QC_INSP' AND l.link_status='ACTIVE'
                   AND l.source_form_no=? AND l.target_form_no=?
                """;
        if (!db.queryForList("SELECT l.id " + links + """
                 AND (d.id IS NULL OR i.id IS NULL OR d.asp_cancel='Y' OR i.asp_cancel='Y'
                      OR ISNULL(d.物料编码,N'')<>ISNULL(i.物料编码,N'')
                      OR (NULLIF(d.批次号,N'') IS NOT NULL AND d.批次号<>ISNULL(i.批次号,N''))
                      OR ISNULL(d.数量,0)<=0
                      OR (l.source_quantity<>l.linked_quantity AND d.数量 < (
                          SELECT SUM(a.linked_quantity) FROM form_flow_link a WHERE a.source_panel_code='QC_RECV'
                            AND a.source_line_key=l.source_line_key AND a.link_status='ACTIVE')))
                """, Long.class, receipt,inspection).isEmpty())
            throw new IllegalStateException("暂收明细与已送检的物料、批次或数量不一致，请先核对检验单 " + inspection);
        db.update("UPDATE l SET linked_quantity=d.数量, source_quantity=d.数量 " + links
                + " AND l.source_quantity=l.linked_quantity AND l.source_quantity<>d.数量", receipt,inspection);
        db.update("""
                ;WITH grouped AS (
                  SELECT i.id, SUM(l.linked_quantity) qty, MAX(d.单价) price,
                         SUM(CASE WHEN NULLIF(LTRIM(RTRIM(d.采购订单行号)),N'') IS NOT NULL
                                      AND TRY_CAST(d.采购订单行号 AS decimal(28,10))=0
                                  THEN l.linked_quantity ELSE 0 END) gifts
                """ + links + """
                  GROUP BY i.id
                )
                UPDATE x SET 数量=g.qty,送检数量=g.qty,赠品数量=g.gifts,单价=g.price,asp_user2=?,asp_time2=GETDATE()
                  FROM qc_insp_detail x JOIN grouped g ON g.id=x.id
                """, receipt,inspection,user);
    }

    // 入口包括直审、提审、审批通过。与采购共用审核生单和退回，不允许反向选单绕过检验。
    static void guardAudit(JdbcTemplate db, String panel, String no) {
        if ("QC_INSP".equals(panel) && isInspection(db,no)) {
            // 同一检验单的并发审核必须串行，防止两个事务各建一张采购入库单。
            db.queryForList("SELECT id FROM qc_insp WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?",Long.class,no);
            var invalid = db.queryForList("""
                    SELECT id FROM qc_insp_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                    AND (ISNULL(送检数量,0)<=0 OR 合格数量<0
                      OR (ISNULL(是否全部入库,N'否')<>N'是' AND 合格数量 IS NULL)
                      OR ISNULL(不合格数量,0)<0 OR ISNULL(合格数量,0)+ISNULL(不合格数量,0)>送检数量)
                    """,Long.class,no);
            if (!invalid.isEmpty()) throw new IllegalStateException("请核对自制送检、合格和不合格数量，非全收入库行须填写合格数量");
            if (db.queryForList("""
                    SELECT l.id FROM form_flow_link l
                    JOIN sl_recv r ON l.source_form_no=r.单据编号
                    JOIN qc_insp i ON i.单据编号=l.target_form_no AND i.暂收单号=r.单据编号
                    JOIN yj_doc_status s ON s.panel_code='QC_RECV' AND s.doc_no=r.单据编号
                    WHERE l.source_panel_code='QC_RECV' AND l.target_panel_code='QC_INSP'
                      AND l.target_form_no=? AND l.link_status='ACTIVE' AND ISNULL(r.asp_cancel,'N')<>'Y'
                      AND ISNULL(s.canceled,'N')<>'Y' AND NULLIF(s.shr,'') IS NOT NULL
                    """,Long.class,no).isEmpty()) throw new IllegalStateException("自制检验须关联已审核的送料暂收单");
            if (!db.queryForList("""
                    SELECT d.id FROM qc_insp_detail d
                    OUTER APPLY (
                        SELECT SUM(l.linked_quantity) sent FROM form_flow_link l
                        WHERE l.source_panel_code='QC_RECV' AND l.target_panel_code='QC_INSP'
                          AND l.target_form_no=d.单据编号 AND l.link_status='ACTIVE'
                          AND l.target_line_key=CONCAT(d.单据编号,N'#',d.id)
                          AND l.inventory_code=d.物料编码 AND ISNULL(l.batch_no,N'')=ISNULL(d.批次号,N'')
                    ) a WHERE d.单据编号=? AND ISNULL(d.asp_cancel,'N')<>'Y' AND d.送检数量>ISNULL(a.sent,0)
                    """, Long.class,no).isEmpty())
                throw new IllegalStateException("自制检验的物料、批次或数量超出暂收单实际送检范围");
        }
        if (!"PURCHASE_IN".equals(panel)) return;
        var rows = db.queryForList("""
                SELECT DISTINCT h.供应商编码 supplier, i.供应商代码 origin, s.shr auditor,
                    i.单据编号 inspection, h.来源单号 sourceNo, claimed.供应商代码 claimedSupplier,
                    po.供应商编码 orderSupplier, r.供应商代码 receiptSupplier
                FROM bd_purchase_in h LEFT JOIN form_flow_link l ON l.target_panel_code='PURCHASE_IN'
                  AND l.target_form_no=h.单据编号 AND l.link_status='ACTIVE'
                LEFT JOIN qc_insp claimed ON claimed.单据编号=h.来源单号
                LEFT JOIN sl_recv r ON r.单据编号=h.来源单号
                LEFT JOIN bl_purchase_in x ON x.单据编号=h.单据编号 AND ISNULL(x.asp_cancel,'N')<>'Y'
                LEFT JOIN bd_pu_order po ON po.单据编号=COALESCE(NULLIF(x.源单编号,''),h.采购订单号)
                LEFT JOIN qc_insp i ON l.source_panel_code='QC_INSP' AND l.source_form_no=i.单据编号
                  AND ISNULL(i.asp_cancel,'N')<>'Y'
                LEFT JOIN yj_doc_status s ON s.panel_code='QC_INSP' AND s.doc_no=i.单据编号 AND ISNULL(s.canceled,'N')<>'Y'
                WHERE h.单据编号=?
                """,no);
        String inspection = "";
        for (var row : rows) {
            boolean self = isSelf(row.get("supplier"));
            boolean sourceSelf = isSelf(row.get("origin")) || isSelf(row.get("claimedSupplier"))
                    || isSelf(row.get("orderSupplier")) || isSelf(row.get("receiptSupplier"));
            if (self != sourceSelf || self && (!isSelf(row.get("origin")) || text(row.get("auditor")).isEmpty()
                    || (!text(row.get("orderSupplier")).isEmpty() && !isSelf(row.get("orderSupplier")))
                    || !text(row.get("inspection")).equalsIgnoreCase(text(row.get("sourceNo")))))
                throw new IllegalStateException("自制采购入库必须关联同一供应商的已审核检验单");
            if (self) inspection = text(row.get("inspection"));
        }
        if (!inspection.isEmpty()) checkInbound(db, no, inspection);
    }

    /** 采购自制检验审核只生成一张入库单。逐批核对实收，合并正常行与赠品行后比较。 */
    private static void checkInbound(JdbcTemplate db, String no, String inspection) {
        db.queryForList("SELECT id FROM qc_insp WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?",Long.class,inspection);
        if (!db.queryForList("""
                SELECT p.id FROM bd_purchase_in p
                JOIN yj_doc_status s ON s.panel_code='PURCHASE_IN' AND s.doc_no=p.单据编号
                WHERE p.来源单号=? AND p.单据编号<>? AND ISNULL(p.asp_cancel,'N')<>'Y'
                  AND ISNULL(s.canceled,'N')<>'Y' AND (NULLIF(s.shr,N'') IS NOT NULL OR s.pending='Y')
                """, Long.class,inspection,no).isEmpty())
            throw new IllegalStateException("该自制检验单已有其他已审核或审批中的采购入库单");
        if (!db.queryForList("""
                SELECT 存货编码,批次号 FROM (
                  SELECT 存货编码,ISNULL(批次号,N'') 批次号,实收数量 qty
                    FROM bl_purchase_in WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                  UNION ALL
                  SELECT 物料编码,ISNULL(批次号,N''),
                         -CASE WHEN 是否全部入库=N'是' THEN 送检数量 ELSE 合格数量 END
                    FROM qc_insp_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                ) lines GROUP BY 存货编码,批次号 HAVING SUM(qty)<>0
                """, no,inspection).isEmpty())
            throw new IllegalStateException("自制采购入库的物料、批次和实收数量须与检验单应入库数量一致（全收按送检数量，其余按合格数量）");
    }
}
