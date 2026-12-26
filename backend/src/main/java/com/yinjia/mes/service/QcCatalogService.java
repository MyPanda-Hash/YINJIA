package com.yinjia.mes.service;

import com.yinjia.mes.service.InspectionCatalogRows.Lot;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 待检验目录(QC_CATALOG)↔ 检验单(QC_INSP)↔ 检验数据记录(QC_INSP_REC)联动服务(2026-09-22 用户口径)。
 * <p>2026-11-11 面板已改名「待检验目录」(只显示待检验的行);面板编码与下表结构不变。
 *
 * <p>口径(逐条对应需求):
 * <ol>
 *   <li>目录逐检验明细显示检验单行号和送检量。同检验单、同物料、同批次共用一份汇总报告。</li>
 *   <li><b>目录不可手工编辑</b>:目录行只由生单与「完成/修改」按钮驱动;检测物料类别由
 *       商品档案 {@code bs_inv.所属类别} 按物料编码带出(为空则不填,前端亦不归纳)。</li>
 *   <li><b>数量</b>=检验单明细「送检数量 + 单位」;<b>批次号</b>随检验单带入(2026-10-04 口径:
 *       批次号在「采购订单→送料暂收单」生单那一刻定稿、逐站继承到检验单,报告与目录行**建单即带号**,
 *       不再有"等采购入库审核回填")。</li>
 *   <li><b>检验状态</b>开局「正在检验中」;「完成」按钮校验关联的检验单与检验数据记录都已审批
 *       (检验单=已审核;检验数据记录=已归档/已审核),通过后置「已完成检验」;
 *       「是否合格」是<b>完成检验的必填项</b>(2026-12-02 口径),候选词表来自标准库 qc.catalog_result。</li>
 *   <li><b>两个单号</b>:检验单号(查看详情/跳转)+ 检验数据记录单号(数据挂靠键)。</li>
 *   <li><b>「修改」按钮</b>:把「已完成检验」回弹为「正在检验中」(目录移出完成态后,才可反审核挂靠单据),
 *       并写一条修改记录(复用 yj_doc_modify_log,由既有「修改记录」按钮展示)。</li>
 *   <li><b>守卫</b>:挂靠单据反审核时若目录行已完成 → 拒绝并提示先在目录点「修改」;
 *       删除目录行时若两个挂靠单据仍在 → 拒绝并提示先删除它们。</li>
 *   <li><b>挂靠单据已作废(2026-12-11)</b>:检验单 / 检验数据记录**互不连坐**,可分别删除;
 *       任一侧作废后目录行<b>保留</b>并给出人话原因(哪张单、何时、谁作废的),「完成检验」明确拒绝,
 *       「删除记录」放行 —— 不再出现"删不掉又完不成"的死行。原因通过
 *       {@link #deadLinksOf(String)} 下发给纸面 / {@link #docStatusOf(String, String)} 下发给报告纸面。</li>
 * </ol>
 *
 * <p>依赖刻意保持极轻(JdbcTemplate + FormNoService),不反向依赖 ButtonService,
 * 以免与 ButtonService→本服务的调用形成循环依赖;挂靠单据的状态判定由 ButtonService 传入。
 */
@Service
public class QcCatalogService {

    private static final Logger log = LoggerFactory.getLogger(QcCatalogService.class);

    /** 目录面板编码 */
    public static final String CATALOG_PANEL = "QC_CATALOG";
    public static final String SELF_CATALOG_PANEL = "QC_SELF_CATALOG";
    public static final String SELF_REC_PANEL = "QC_SELF_INSP_REC";
    /** 检验数据记录面板编码 */
    public static final String REC_PANEL = "QC_INSP_REC";
    /** 检验单面板编码 */
    public static final String INSP_PANEL = "QC_INSP";
    /** 检验状态两态(与 yj_field 字典一致) */
    public static final String ST_DOING = "正在检验中";
    public static final String ST_DONE = "已完成检验";
    /** 检验报告固定项(与前端 core/panel/docDefaults.js 的 QC_INSP_REC 默认值同口径) */
    private static final String REC_DOC_CODE = "YJ-QR-96";
    private static final String REC_BASIS = "YJ-Q-30";
    private static final String REC_REVIEWER = "冯敏";
    /** 检验数据记录号前缀 */
    private static final String REC_PREFIX = "JYSJ";

    private final JdbcTemplate jdbc;
    private final FormNoService formNoService;

    public QcCatalogService(JdbcTemplate jdbc, FormNoService formNoService) {
        this.jdbc = jdbc;
        this.formNoService = formNoService;
    }

    // ==================== ① 生单联动:建报告草稿 + 目录行 ====================

    /**
     * 检验单生成后调用(手工生单两包:分批生单 generateBatch / 通用生单 handle)。
     * 外部和自制的目录均按明细同步，报告按检验单内物料、批次汇总。
     *
     * @return 本次新建/刷新的目录行数
     */
    @Transactional
    public int syncFromInspection(String inspNo, String user) {
        if (inspNo == null || inspNo.isBlank()) return 0;
        // 同张检验单的生单、补单和重复点击串行，避免两个事务各自创建报告。
        if (firstValue("SELECT id FROM qc_insp WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?"
                + " AND ISNULL(asp_cancel,'N')<>'Y'", inspNo) == null
                || !docAlive("qc_insp", INSP_PANEL, inspNo)) return 0;
        boolean self = SelfPurchase.isInspection(jdbc, inspNo);
        List<Map<String, Object>> rows = loadInspRows(inspNo);
        String batchNo = str(headValue(inspNo, "批次号"));
        var lots = reportLots(inspNo, rows, batchNo, self);
        String catalogNo = ensureCatalogDoc(user, self);
        var catalog = new InspectionCatalogRows(jdbc, catalogNo, inspNo, user);
        String inspDate = str(headValue(inspNo, "单据日期"));
        Map<Lot, String> reports = new LinkedHashMap<>();
        int n = 0;
        for (Map<String, Object> r : rows) {
            String invCode = str(r.get("物料编码"));
            if (invCode.isBlank()) continue;                     // 无物料编码的行不进目录(无从取类别)
            String invName = str(r.get("物料名称"));
            String qty = qtyWithUnit(r);                          // 数量+单位拼合文本(2026-09-24 用户口径:合在一起,不拆列)
            String unit = unitOf(r);                              // 计量单位独立列仅作链路流转(界面隐藏)
            String category = categoryOf(invCode);               // 商品档案 所属类别(空则不填,不归纳)
            // 规格型号(2026-12-08 用户口径「待检验目录在物料编码后面加个规格型号」):
            // 检验单明细上的 规格型号 是生单时从商品档案带下来、检验员可能改过的副本 ⇒ 优先它;
            // 明细为空再回落商品档案 bs_inv.规格型号;两边都空就留空(纸面空白,不写空串)。
            String spec = str(r.get("规格型号"));
            if (spec.isBlank()) spec = specOf(invCode);
            Lot lot = lotOf(r, batchNo);
            String report = reports.get(lot);
            if (report == null) {
                var total = lots.get(lot);
                String old = catalog.report(lot);
                report = self
                        ? selfReport(inspNo, invName, invCode, lot.batch(), qtyNum(total), unit, inspDate, old, user)
                        : externalReport(inspNo, lot, invName, spec, qtyWithUnit(total), unit, inspDate, old, user);
                reports.put(lot, report);
            }
            catalog.save(new InspectionCatalogRows.Line(((Number) r.get("id")).intValue(),
                    lot, nv(invName), nv(spec), nv(category),
                    nv(qty), nv(unit), report));
            n++;
        }
        catalog.removeMissing();
        if (self) refreshPurchaseIn(inspNo, user);
        log.info("[QC目录] 检验单 {} → 目录 {}:同步 {} 行", inspNo, catalogNo, n);
        return n;
    }

    /** 已有外部目录才跟随普通保存同步，避免手工草稿提前生成报告。 */
    public boolean hasLinkedLines(String inspNo) {
        return firstValue("SELECT TOP 1 id FROM qc_catalog_detail WHERE 检验单号=?"
                + " AND 来源检验明细ID IS NOT NULL AND ISNULL(asp_cancel,'N')<>'Y'", inspNo) != null;
    }

    private String externalReport(String inspNo, Lot lot, String name, String spec, String qty,
                                  String unit, String date, String old, String user) {
        var matches = jdbc.queryForList("""
                SELECT r.单据编号 FROM qc_insp_rec r WITH (UPDLOCK)
                 WHERE r.来料检验单号=? AND r.物料编码=? AND ISNULL(r.物料批次,N'')=?
                   AND ISNULL(r.asp_cancel,'N')<>'Y'
                   AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                                   AND s.canceled='Y')
                 ORDER BY r.id
                """, String.class, inspNo, lot.code(), lot.batch(), REC_PANEL);
        if (matches.isEmpty()) return createInspRecord(inspNo, name, lot.code(), spec, qty, unit, date, lot.batch(), user);
        if (matches.size() > 1 && !matches.contains(old))
            throw new IllegalStateException("同一检验单、物料及批次存在多张外部来料报告，请核对：" + matches);
        String no = matches.contains(old) ? old : matches.getFirst();
        // 只维护草稿来源数量，保留人工校正的规格及已签字的报告。
        jdbc.update("""
                UPDATE r SET 来料数量=?, 计量单位=?, 规格型号=COALESCE(NULLIF(r.规格型号,N''),?), asp_user2=?, asp_time2=GETDATE()
                FROM qc_insp_rec r WHERE r.单据编号=?
                  AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                    AND (s.canceled='Y' OR s.stopped='Y' OR s.pending='Y' OR s.archived='Y'
                         OR s.deleting='Y' OR ISNULL(s.shr,N'')<>N''))
                  AND (ISNULL(r.来料数量,N'')<>? OR ISNULL(r.计量单位,N'')<>?
                       OR (ISNULL(r.规格型号,N'')=N'' AND ?<>N''))
                """, nv(qty), nv(unit), nv(spec), user, no, REC_PANEL, qty, unit, spec);
        return no;
    }

    /** 检验单明细行(中文标签键,与前端取数口径一致;2026-12-08 起带 规格型号 —— 目录纸面要在物料编码后面显示) */
    private List<Map<String, Object>> loadInspRows(String inspNo) {
        return jdbc.queryForList("SELECT id, 物料编码, 物料名称, 规格型号, 批次号, 送检数量, 数量, 单位, 计量单位"
                + " FROM qc_insp_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", inspNo);
    }

    /** 数量(纯数值)与 计量单位 分列返回(2026-09-24 用户口径:单位与数量一起保存但各自成列,
     *  不再拼文本——旧版 qtyWithUnit 拼成 '1kg' 塞进数量列,报表/统计取数困难)。 */
    private String qtyNum(Map<String, Object> row) {
        Object q = row.get("送检数量");
        if (q == null) q = row.get("数量");
        if (q == null) return "";
        if (q instanceof BigDecimal decimal) return decimal.stripTrailingZeros().toPlainString();
        return q instanceof Number num0 ? trimNum(num0.doubleValue()) : str(q);
    }

    /** 单位 = 单位(缺失退回 计量单位) */
    private String unitOf(Map<String, Object> row) {
        String unit = str(row.get("单位"));
        if (unit.isBlank()) unit = str(row.get("计量单位"));
        return unit;
    }

    /** 兼容旧调用:数量+单位拼文本(纸面展示用) */
    private String qtyWithUnit(Map<String, Object> row) {
        String num = qtyNum(row);
        String unit = unitOf(row);
        return num.isEmpty() ? unit : num + unit;
    }

    private static String trimNum(double v) {
        if (Math.abs(v - Math.rint(v)) < 1e-9) return String.valueOf((long) Math.rint(v));
        return String.valueOf(Math.round(v * 10000.0) / 10000.0);
    }

    /** 检测物料类别:商品档案 bs_inv.所属类别(按存货编码);找不到/为空 → 空串(前端不归纳) */
    private String categoryOf(String invCode) {
        return str(firstValue("SELECT TOP 1 所属类别 FROM bs_inv WHERE 存货编码=? ORDER BY id", invCode));
    }

    /** 规格型号兜底:商品档案 bs_inv.规格型号(按存货编码);找不到/为空 → 空串(纸面留空) */
    private String specOf(String invCode) {
        return str(firstValue("SELECT TOP 1 规格型号 FROM bs_inv WHERE 存货编码=? ORDER BY id", invCode));
    }

    /** 目录单:单单据面板只有一张,没有则建一张(与前端「新增」同口径) */
    private String ensureCatalogDoc(String user, boolean self) {
        String table = self ? "qc_self_catalog" : "qc_catalog";
        String no = str(firstValue("SELECT TOP 1 单据编号 FROM " + table + " WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id"));
        if (!no.isBlank()) return no;
        String newNo = formNoService.next(self ? "ZJML" : "JYML", user);
        jdbc.update("INSERT INTO " + table + " (单据编号, 单据日期, 备注, asp_user1, asp_time1) VALUES (?,?,?,?,GETDATE())",
                newNo, LocalDate.now().toString(), self ? "待检验目录（自制）" : "来料品质待检验目录(由检验单生单自动维护)", user);
        mergeStatus(self ? SELF_CATALOG_PANEL : CATALOG_PANEL, newNo, user, true);
        return newNo;
    }

    /**
     * 建检验数据记录(检验报告):抬头带出物料/数量等,**建出来就是已保存态**(用户口径:报告数据要已经保存好的);
     * **物料批次随建单写入**(2026-10-04 口径):批次号在「采购订单→送料暂收单」生单那一刻就定稿、
     * 逐站继承到检验单,故本报告建出来就带号 —— 不再有"等采购入库审核回填"这一说
     * (旧 {@code refreshBatchNosFromInsp} 收尾已删除)。
     *
     * @param inspNo  来源来料检验单号(**2026-10-19 新增**:报告纸上要能一键跳回这张检验单 ——
     *                用户口径 task 6「检验报告右边带来料检验单单号的链接」;空串/空表不写)
     * @param spec    规格型号(2026-12-08 用户口径:检验报告抬头「物料编码」后要显示);空串落 NULL
     * @param batchNo 检验单头上的批次号(为空则落 NULL,不写空串)
     */
    private String createInspRecord(String inspNo, String invName, String invCode, String spec, String qty, String unit,
                                    String inspDate, String batchNo, String user) {
        String no = formNoService.next(REC_PREFIX, user);
        String date = LocalDate.now().toString();
        // 来料数量 = 数量+单位拼合(用户口径:合在一起);计量单位列仅作链路(界面隐藏)
        // 列序:单据编号,单据日期,物料名称,物料编码,规格型号,物料批次,检验日期,来料数量,计量单位,
        //      文件编码,检验依据,表单审核人,来料检验单号,asp_user1,asp_time1
        // ⚠ 2026-12-15 用户口径「谁提交审核谁是检验人,默认留空」:建单**不再写 检验人**,
        //   由 ButtonService.doSubmitApproval 在提交审批时按提交人回填(见 INSPECTOR_BY_SUBMITTER_PANELS)。
        // ⇒ 14 个 ? 对应 13 个业务参数 + user(asp_user1);原实现少一个 ? 致 "index 12 out of range"(2026-09-24 修)。
        jdbc.update("INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 规格型号, 物料批次, 检验日期, 来料数量, 计量单位,"
                + " 文件编码, 检验依据, 表单审核人, 来料检验单号, asp_user1, asp_time1)"
                + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE())",
                no, date, nv(invName), nv(invCode), nv(spec), nv(batchNo), nv(inspDate.isBlank() ? date : inspDate), nv(qty), nv(unit),
                REC_DOC_CODE, REC_BASIS, REC_REVIEWER, nv(inspNo), user);
        mergeStatus(REC_PANEL, no, user, true);
        return no;
    }

    /** 状态行(merger 幂等):saved=Y 表示报告建出来即已保存态;目录单同口径写 Y */
    private void mergeStatus(String panelCode, String docNo, String user, boolean saved) {
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?,?)) AS s(panel_code, doc_no)"
                + " ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no"
                + " WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, saved, update_at) VALUES (?, ?, 'N', ?, GETDATE());",
                panelCode, docNo, panelCode, docNo, saved ? "Y" : "N");
    }

    private static Lot lotOf(Map<String, Object> row, String fallback) {
        String batch = str(row.get("批次号"));
        return new Lot(str(row.get("物料编码")), batch.isBlank() ? fallback : batch);
    }

    /** 汇总只用于报告，目录仍按原明细读取。 */
    private Map<Lot, Map<String, Object>> reportLots(String inspNo, List<Map<String, Object>> rows,
                                                      String batchNo, boolean self) {
        Map<Lot, Map<String, Object>> lots = new LinkedHashMap<>();
        for (var row : rows) {
            Lot key = lotOf(row, batchNo);
            String qty = qtyNum(row);
            Map<String, Object> lot = lots.get(key);
            if (lot == null) {
                lot = new LinkedHashMap<>(row);
                lot.put("批次号", key.batch());
                lots.put(key, lot);
            } else if (!qty.isBlank()) {
                if (!unitOf(row).equals(unitOf(lot))) throw new IllegalStateException("同批物料计量单位不一致：" + key.code());
                String prev = qtyNum(lot);
                lot.put("送检数量", new BigDecimal(qty).add(prev.isBlank() ? BigDecimal.ZERO : new BigDecimal(prev)));
            }
        }
        if (!self) return lots;
        // 来源改料、换批或删行不能留下孤立报告。包括目录意外丢失但报告仍存活的情形。
        for (var report : jdbc.queryForList("""
                SELECT r.单据编号, r.物料编码, r.主批次 FROM qc_self_insp_rec r
                WHERE r.来源单号=? AND ISNULL(r.asp_cancel,'N')<>'Y'
                  AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                                  AND s.canceled='Y')
                """, inspNo, SELF_REC_PANEL)) {
            if (!lots.containsKey(new Lot(str(report.get("物料编码")), str(report.get("主批次"))))) {
                throw new IllegalStateException("已生成自制检验报告 " + report.get("单据编号") + "，不能更换物料、批次或删除对应明细");
            }
        }
        return lots;
    }

    /** 审核和弃审时核对数量、刷新入库号，不生成报告或入库单。 */
    @Transactional
    public void syncPurchaseIn(String inspNo, String user) {
        if (SelfPurchase.isInspection(jdbc, inspNo)) refreshPurchaseIn(inspNo, user);
    }

    private void refreshPurchaseIn(String inspNo, String user) {
        // 先锁定有差异的报告与审批状态，整单通过后再同步。按报告列精度比较，EXCEPT 区分 NULL 和零。
        String changes = """
                ;WITH lots AS (
                    SELECT d.物料编码, COALESCE(NULLIF(LTRIM(RTRIM(d.批次号)),N''),h.批次号,N'') AS 批次号,
                           CAST(SUM(COALESCE(d.送检数量,d.数量)) AS decimal(18,4)) AS 送检数量,
                           CAST(SUM(d.合格数量) AS decimal(18,4)) AS 合格数量,
                           CAST(SUM(d.不合格数量) AS decimal(18,4)) AS 不合格数量
                      FROM qc_insp_detail d JOIN qc_insp h ON h.单据编号=d.单据编号
                     WHERE d.单据编号=? AND ISNULL(d.asp_cancel,'N')<>'Y'
                     GROUP BY d.物料编码, COALESCE(NULLIF(LTRIM(RTRIM(d.批次号)),N''),h.批次号,N'')
                ), changed AS (
                    SELECT r.id, l.送检数量, l.合格数量, l.不合格数量,
                           s.pending, s.shr, s.archived, s.stopped, s.deleting
                      FROM qc_self_insp_rec r WITH (UPDLOCK)
                      JOIN lots l ON r.物料编码=l.物料编码 AND ISNULL(r.主批次,N'')=l.批次号
                      LEFT JOIN yj_doc_status s WITH (UPDLOCK,HOLDLOCK) ON s.panel_code=? AND s.doc_no=r.单据编号
                     WHERE r.来源单号=? AND ISNULL(r.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                       AND EXISTS (SELECT r.送检数量,r.合格数量,r.不合格数量 EXCEPT SELECT l.送检数量,l.合格数量,l.不合格数量)
                )
                """;
        if (firstValue(changes + """
                SELECT TOP 1 id FROM changed WHERE pending='Y' OR ISNULL(shr,N'')<>N''
                    OR archived='Y' OR stopped='Y' OR deleting='Y'
                """, inspNo, SELF_REC_PANEL, inspNo) != null)
            throw new IllegalStateException("自制检验报告已锁定，请先将报告恢复为草稿再修改检验数量");
        jdbc.update(changes + """
                UPDATE r SET 送检数量=c.送检数量, 合格数量=c.合格数量, 不合格数量=c.不合格数量, asp_user2=?, asp_time2=GETDATE()
                  FROM qc_self_insp_rec r JOIN changed c ON c.id=r.id
                """, inspNo, SELF_REC_PANEL, inspNo, user);
        // 同批多行可指向同一入库单。优先取行级占用，历史无占用时用检验明细回填值。
        var rows = jdbc.queryForList("""
                SELECT DISTINCT d.物料编码, COALESCE(NULLIF(LTRIM(RTRIM(d.批次号)),N''), h.批次号) AS 批次号,
                       COALESCE(f.target_form_no, d.入库单号) AS 入库单号
                  FROM qc_insp_detail d JOIN qc_insp h ON h.单据编号=d.单据编号
                  LEFT JOIN form_flow_link f ON f.source_panel_code='QC_INSP' AND f.source_form_no=d.单据编号
                      AND f.source_line_key=CONCAT(d.单据编号,N'#',d.id) AND f.link_status='ACTIVE'
                      AND f.target_panel_code='PURCHASE_IN'
                 WHERE d.单据编号=? AND ISNULL(d.asp_cancel,'N')<>'Y'
                """, inspNo);
        record Key(String code, String batch) {}
        Map<Key, java.util.SortedSet<String>> numbers = new LinkedHashMap<>();
        for (var row : rows) {
            Key key = new Key(str(row.get("物料编码")), str(row.get("批次号")));
            var docs = numbers.computeIfAbsent(key, k -> new java.util.TreeSet<>());
            String pi = str(row.get("入库单号"));
            if (!pi.isBlank() && docAlive("bd_purchase_in", "PURCHASE_IN", pi)) docs.add(pi);
        }
        numbers.forEach((key, docs) -> {
            String value = String.join(",", docs);
            jdbc.update("""
                    UPDATE r SET 入库单号=?, asp_user2=?, asp_time2=GETDATE()
                      FROM qc_self_insp_rec r
                     WHERE r.来源单号=? AND r.物料编码=? AND ISNULL(r.主批次,N'')=? AND ISNULL(r.asp_cancel,'N')<>'Y'
                       AND ISNULL(r.入库单号,N'')<>?
                       AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                                       AND s.canceled='Y')
                    """, nv(value), user, inspNo, key.code(), key.batch(), value, SELF_REC_PANEL);
        });
    }

    /** 只匹配本次采购检验单，不碰历史制程报告。目录丢失时按来源、物料、主批次找回原报告。 */
    private String selfReport(String inspNo, String name, String code, String batch, String qty, String unit,
                              String inspDate, String oldRec, String user) {
        List<String> matches = jdbc.queryForList("""
                SELECT r.单据编号 FROM qc_self_insp_rec r WITH (UPDLOCK)
                WHERE r.来源单号=? AND r.物料编码=? AND ISNULL(r.主批次,N'')=? AND ISNULL(r.asp_cancel,'N')<>'Y'
                  AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                                  AND s.canceled='Y')
                ORDER BY r.id
                """, String.class, inspNo, code, batch, SELF_REC_PANEL);
        if (!oldRec.isBlank() && !matches.contains(oldRec) && docAlive("qc_self_insp_rec", SELF_REC_PANEL, oldRec)) {
            throw new IllegalStateException("目录与自制检验报告的来源、物料或批次不一致：" + oldRec);
        }
        BigDecimal amount = qty.isBlank() ? null : new BigDecimal(qty);
        String today = LocalDate.now().toString();
        String date = inspDate.isBlank() ? today : inspDate;
        if (!matches.isEmpty()) {
            if (matches.size() > 1 && !matches.contains(oldRec)) {
                throw new IllegalStateException("同一检验单、物料及批次存在多张自制报告，请核对：" + matches);
            }
            String no = matches.contains(oldRec) ? oldRec : matches.getFirst();
            // 只跟随来源字段，实际检验数据、签名、备注和已提交的报告不动。
            jdbc.update("""
                    UPDATE r SET 物料名称=?, 物料批次=?, 计量单位=?, asp_user2=?, asp_time2=GETDATE()
                    FROM qc_self_insp_rec r WHERE r.单据编号=?
                      AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=? AND s.doc_no=r.单据编号
                          AND (s.canceled='Y' OR s.stopped='Y' OR s.pending='Y' OR s.archived='Y'
                               OR s.deleting='Y' OR ISNULL(s.shr,N'')<>N''))
                      AND EXISTS (SELECT r.物料名称, r.物料批次, r.计量单位 EXCEPT SELECT ?, ?, ?)
                    """, nv(name), nv(batch), nv(unit), user, no, SELF_REC_PANEL,
                    nv(name), nv(batch), nv(unit));
            return no;
        }
        String no = formNoService.next("ZZJY", user);
        jdbc.update("""
                INSERT INTO qc_self_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 主批次, 物料批次, 送检数量,
                    检验日期, 文件编码, 检验依据, 表单审核人, 来源单号, 计量单位, asp_user1, asp_time1)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE())
                """, no, today, nv(name), code, nv(batch), nv(batch), amount, date,
                REC_DOC_CODE, REC_BASIS, REC_REVIEWER, inspNo, nv(unit), user);
        mergeStatus(SELF_REC_PANEL, no, user, true);
        return no;
    }

    // ==================== ② 完成 / 修改(按钮) ====================

    /**
     * 「完成」:校验挂靠单据已审批 → 置「已完成检验」并给出是否合格。
     *
     * <p>2026-12-02 用户口径:「合不合格用标准库来维护。可以增加,并且是必填才能完成。」
     * ⇒ 「是否合格」从「可空、先完成再补」的备注变成**完成检验的必填项**:
     * <ul><li>候选词表来自标准库(yj_field.data_type=标准库 + dict_sql=库编码;
     *     播种见 tools/migrate-qc-catalog-result-stdlib-20261202.sql),界面「标准库维护」里可增删条目;</li>
     * <li>空值在**服务端**硬拦 —— 前端弹窗的校验只是顺手,绕过按钮直接调接口同样被拒。</li></ul>
     *
     * @param inspStatus 检验单状态(由 ButtonService 按同一状态机推导后传入)
     * @param recStatus  检验数据记录状态(同上;已归档/已审核都算已审批)
     * @param qualified  是否合格(必填;取值来自标准库 qc.catalog_result)
     */
    @Transactional
    public Map<String, Object> completeRow(Long rowId, String inspStatus, String recStatus, String qualified, String user) {
        Map<String, Object> row = rowOf(rowId);
        // 必填先行:先报缺项,别让用户补完检验单审批才发现判定没选
        String q = str(qualified).trim();
        if (q.isEmpty()) {
            throw new IllegalStateException("「是否合格」为必填项:请先在「完成检验」弹窗里选择"
                    + "(候选可在「标准库维护」里增删)");
        }
        String inspNo = str(row.get("检验单号")), recNo = str(row.get("检验数据记录单号"));
        if (inspNo.isBlank()) throw new IllegalStateException("该目录行没有关联检验单,无法完成");
        // 2026-12-11:挂靠单据"已作废"要给**专属提示**,不能再说"尚未审批"——
        // 作废单不进列表、也没有复活入口,再说"请先完成检验单审核"等于让人去点一个不存在的东西。
        if ("已作废".equals(inspStatus)) {
            throw new IllegalStateException(deadReason("关联检验单", inspNo, INSP_PANEL)
                    + "，本行无法完成检验：请删除本目录行（该批要重新检验时，从送料暂收单重新生单会生成新的检验单与目录行；原记录保留不动）");
        }
        if (!inspectionApproved(inspStatus)) {
            throw new IllegalStateException("关联检验单 " + inspNo + " 尚未审批(当前:" + inspStatus + "),请先完成检验单审核");
        }
        if (recNo.isBlank()) throw new IllegalStateException("该目录行没有关联检验数据记录,无法完成");
        if ("已作废".equals(recStatus)) {
            throw new IllegalStateException(deadReason("关联检验数据记录", recNo, reportOf(row))
                    + "，本行无法完成检验：请删除本目录行，或补建检验数据记录后再完成");
        }
        if (!reportApproved(recStatus)) {
            throw new IllegalStateException("关联检验数据记录 " + recNo + " 尚未审批(当前:" + recStatus + "),请先完成报告审批/归档");
        }
        if (!docAlive("qc_insp", INSP_PANEL, inspNo) || !reportAlive(reportOf(row), recNo)) {
            throw new IllegalStateException("关联检验单或检验数据记录已失效，请刷新目录后重试");
        }
        jdbc.update("UPDATE qc_catalog_detail SET 检验状态=?, 是否合格=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                ST_DONE, q, user, rowId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", rowId);
        out.put("检验状态", ST_DONE);
        out.put("是否合格", q);
        out.put("检验单号", inspNo);
        out.put("检验数据记录单号", recNo);
        return out;
    }

    /**
     * 「修改」:把「已完成检验」回弹为「正在检验中」,并写一条修改记录(由「修改记录」按钮展示)。
     * 目的:已完成态下不允许改动挂靠单据,必须先在此取消完成。
     */
    @Transactional
    public Map<String, Object> reopenRow(String docNo, Long rowId, String user) {
        Map<String, Object> row = rowOf(rowId);
        docNo = str(row.get("单据编号"));
        String cur = str(row.get("检验状态"));
        if (!ST_DONE.equals(cur)) {
            throw new IllegalStateException("该目录行当前不是「已完成检验」(当前:" + (cur.isBlank() ? "未填" : cur) + "),无需取消完成");
        }
        jdbc.update("UPDATE qc_catalog_detail SET 检验状态=?, asp_user2=?, asp_time2=GETDATE() WHERE id=?", ST_DOING, user, rowId);
        String tag = str(row.get("物料名称")) + " / " + str(row.get("批次号"));
        String changes = "[{\"kind\":\"修改\",\"label\":\"检验状态\",\"old\":\"" + esc(ST_DONE)
                + "\",\"new\":\"" + esc(ST_DOING) + "\"}"
                + ",{\"kind\":\"修改\",\"label\":\"记录\",\"old\":\"" + esc(tag.trim())
                + "\",\"new\":\"取消完成,可反审核挂靠单据\"}]";
        String meta = "{\"changedRows\":1,\"changedSamples\":[\"" + esc(tag.trim()) + "\"]}";
        jdbc.update("INSERT INTO yj_doc_modify_log (panel_code, doc_no, apply_by, apply_at, approve_by, approve_at,"
                + " changes, change_meta, rearchive_by, rearchive_at)"
                + " VALUES (?,?,?,GETDATE(),?,GETDATE(),?,?,?,GETDATE())",
                catalogPanel(docNo), docNo, user, user, changes, meta, user);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", rowId);
        out.put("检验状态", ST_DOING);
        out.put("已写修改记录", true);
        return out;
    }

    // ==================== ③ 守卫 ====================

    /**
     * 反审核守卫:挂靠单据(检验单 / 检验数据记录)在目录中已「已完成检验」时拒绝反审核。
     * 用户口径:已完成的数据需要先「取消完成」把目录行回弹,才能反审核改动挂靠单据。
     *
     * <p>「取消完成」位于「检验数据汇总表（外部来料）」(QC_INSP_REC_DETAIL) 的行内。
     * 待检验目录(QC_CATALOG)只显示「正在检验中」的行,已完成的行在那里看不到 ⇒ 提示语也指到那张表。
     */
    public void assertLinkedRowNotCompleted(String panelCode, String docNo) {
        if (docNo == null || docNo.isBlank()) return;
        String col = linkColumn(panelCode);
        if (col == null) return;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT TOP 1 单据编号, 物料名称, 批次号 FROM qc_catalog_detail"
                + " WHERE " + col + "=? AND 检验状态=? AND ISNULL(asp_cancel,'N')<>'Y'", docNo, ST_DONE);
        if (!rows.isEmpty()) {
            Map<String, Object> r = rows.get(0);
            String summary = SELF_REC_PANEL.equals(reportOf(r)) ? "检验数据汇总表（自制）" : "检验数据汇总表（外部来料）";
            throw new IllegalStateException("该单据已标记「" + ST_DONE + "」（" + str(r.get("物料名称"))
                    + " / " + str(r.get("批次号")) + "）。请先在「" + summary + "」中点击「取消完成」，再反审核。");
        }
    }

    /**
     * 删除守卫(用户口径,2026-12-11 修订):
     * 挂靠的检验单 / 检验数据记录**两侧都还活着**才拒绝删除本目录行;
     * **任一侧已作废(或已不存在)** ⇒ 本行已失去挂靠,放行删除 —— 且**不连带作废另一侧**
     * (检验数据记录里有已审核的质量数据,删它是人的决定,不是删目录行的副产品)。
     *
     * <p>为什么改:2026-12-07 的判活只按"业务行还在 且 状态表未作废",于是出现
     * 「检验单已作废、记录还活着 ⇒ 目录行永远删不掉、又永远无法完成」的死锁
     * (现场实例 IJ-2026-12-0003 / IJ-2026-12-0001 / IJ-2026-11-0004)。
     * 现在:死锁行可以删;两侧都活的仍然拦住,提示先删单据。</p>
     */
    public void assertNoLinkedDocs(Long rowId) {
        Map<String, Object> row = rowOf(rowId);
        String inspNo = str(row.get("检验单号")), recNo = str(row.get("检验数据记录单号"));
        boolean inspAlive = !inspNo.isBlank() && docAlive("qc_insp", INSP_PANEL, inspNo);
        boolean recAlive = !recNo.isBlank() && reportAlive(reportOf(row), recNo);
        // 是否"明确失去挂靠"(有单号但对不上活单据);空单号不算失去挂靠(老数据没填,保持原判定)
        boolean inspDead = !inspNo.isBlank() && !inspAlive;
        boolean recDead = !recNo.isBlank() && !recAlive;
        if ((inspAlive || recAlive) && !inspDead && !recDead) {
            throw new IllegalStateException("该目录行仍挂靠 检验单 " + inspNo + "、检验数据记录 " + recNo
                    + ",请先删除仍挂靠的单据后再删除目录记录");
        }
    }

    /**
     * 挂靠单据作废(删除)后清理**已经彻底失去挂靠**的目录行(2026-12-07 用户报障)。
     *
     * <p>背景:检验单 / 检验数据记录删掉后,{@code qc_catalog_detail} 那一行仍留着「正在检验中」并指向
     * 已作废单据;用户点「删除记录」时旧守卫又按业务行判活拒绝 ⇒ 目录行删不掉、单据也点不进去
     * (作废单不进列表),形成死锁。</p>
     *
     * <p><b>只有两张挂靠单据都作废才清</b>:和 {@link #assertNoLinkedDocs} 同一口径。
     * 只删了报告、检验单还活着时,检验仍在进行,目录行必须留着让人看见(否则会把"流程卡在检验"掩盖掉);
     * 两单仍按用户口径可分别删除,最后一张也作废时本方法负责收尾。</p>
     *
     * <p>只清理**未完成检验**的行:已完成检验的行不从这条自动路径清掉(历史留在库里)。</p>
     *
     * @return 本次清理的目录行数
     */
    @Transactional
    public int detachVoidedDoc(String panelCode, String docNo, String user) {
        String col = linkColumn(panelCode);
        if (col == null || docNo == null || docNo.isBlank()) return 0;
        List<Long> ids = jdbc.queryForList("SELECT id FROM qc_catalog_detail WHERE " + col + "=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(检验状态,N'')<>?",
                Long.class, docNo, ST_DONE);
        int n = 0;
        for (Long id : ids) {
            Map<String, Object> row;
            try {
                row = rowOf(id);
            } catch (IllegalStateException e) {
                continue; // 并发下已被删掉
            }
            String inspNo = str(row.get("检验单号")), recNo = str(row.get("检验数据记录单号"));
            if (docAlive("qc_insp", INSP_PANEL, inspNo) || reportAlive(reportOf(row), recNo)) continue;
            n += jdbc.update("UPDATE qc_catalog_detail SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", user, id);
        }
        if (n > 0) log.info("[QC目录] 挂靠单据 {} {} 已作废 → 清理待检验目录行 {} 行", panelCode, docNo, n);
        return n;
    }

    /** 目录行软删(守卫通过后调用) */
    @Transactional
    public int deleteRow(Long rowId, String user) {
        assertNoLinkedDocs(rowId);
        return jdbc.update("UPDATE qc_catalog_detail SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                user, rowId);
    }

    // ==================== ④ 「挂靠单据已作废」的说明(2026-12-11) ====================

    /**
     * 某张目录单里**失去挂靠**的行(未完成检验,且检验单/检验数据记录有一侧已作废)。
     *
     * <p>用途:待检验目录纸面在行上标出「已作废」并给出人话原因 —— 用户口径
     * 「检验数据记录需要存在提示,说明是什么原因」:记录不删、目录行不静默消失,
     * 但必须让人看见"这张行为什么完不成、是哪张单在什么时候被谁作废的"。</p>
     *
     * @return 每行 {id, 物料名称, 物料编码, 批次号, 检验单号, 检验单作废, 检验数据记录单号, 记录作废, 提示}
     */
    public List<Map<String, Object>> deadLinksOf(String catalogDocNo) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (catalogDocNo == null || catalogDocNo.isBlank()) return out;
        String report = recordPanel(catalogPanel(catalogDocNo));
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, 物料名称, 物料编码, 批次号, 检验单号, 检验数据记录单号"
                        + " FROM qc_catalog_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND ISNULL(检验状态,N'')<>? ORDER BY id",
                catalogDocNo, ST_DONE);
        for (Map<String, Object> r : rows) {
            String inspNo = str(r.get("检验单号")), recNo = str(r.get("检验数据记录单号"));
            boolean inspAlive = !inspNo.isBlank() && docAlive("qc_insp", INSP_PANEL, inspNo);
            boolean recAlive = !recNo.isBlank() && reportAlive(report, recNo);
            boolean inspDead = !inspNo.isBlank() && !inspAlive;
            boolean recDead = !recNo.isBlank() && !recAlive;
            if (!inspDead && !recDead) continue;
            List<String> msg = new ArrayList<>();
            if (inspDead) msg.add(deadReason("检验单", inspNo, INSP_PANEL));
            if (recDead) msg.add(deadReason("检验数据记录", recNo, report));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("物料名称", str(r.get("物料名称")));
            m.put("物料编码", str(r.get("物料编码")));
            m.put("批次号", str(r.get("批次号")));
            m.put("检验单号", inspNo);
            m.put("检验单作废", inspDead);
            m.put("检验数据记录单号", recNo);
            m.put("记录作废", recDead);
            m.put("提示", String.join("；", msg));
            out.add(m);
        }
        return out;
    }

    /** 单张单据的作废信息(只读):{panel, no, canceled, cancelBy, cancelAt} —— 检验报告纸面提示用 */
    public Map<String, Object> docStatusOf(String panel, String no) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("panel", panel);
        out.put("no", no);
        Map<String, Object> st = statusRow(panel, no);
        out.put("canceled", "Y".equalsIgnoreCase(str(st.get("canceled"))));
        out.put("cancelBy", str(st.get("cancel_by")));
        out.put("cancelAt", str(st.get("cancel_at")));
        return out;
    }

    /** 人话原因:「检验单 IJ-… 已于 2026-12-03 13:45 被 JXG 作废(删除单据)」 */
    private String deadReason(String label, String no, String panel) {
        Map<String, Object> st = statusRow(panel, no);
        if (!"Y".equalsIgnoreCase(str(st.get("canceled")))) {
            return label + " " + no + " 已不存在";
        }
        String by = str(st.get("cancel_by")), at = str(st.get("cancel_at"));
        return label + " " + no + (at.isBlank() ? "" : " 已于 " + at)
                + " 被 " + (by.isBlank() ? "操作人" : by) + " 作废(删除单据)";
    }

    /** yj_doc_status 一行(只取作废三列;取不到回空 Map) */
    private Map<String, Object> statusRow(String panel, String no) {
        if (panel == null || no == null || no.isBlank()) return Map.of();
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT TOP 1 canceled, cancel_by,"
                        + " CONVERT(nvarchar(19), cancel_at, 120) AS cancel_at FROM yj_doc_status"
                        + " WHERE panel_code=? AND doc_no=? ORDER BY CASE WHEN ISNULL(canceled,'N')='Y' THEN 0 ELSE 1 END, id DESC",
                panel, no);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    // ==================== 小工具 ====================

    private static String linkColumn(String panel) {
        if (INSP_PANEL.equals(panel)) return "检验单号";
        return REC_PANEL.equals(panel) || SELF_REC_PANEL.equals(panel) ? "检验数据记录单号" : null;
    }

    /** 目录头所在的表决定权限与报告类型，不能信任客户端传来的单号前缀或面板。 */
    public String catalogPanel(String docNo) {
        if (firstValue("SELECT id FROM qc_self_catalog WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", docNo) != null) {
            return SELF_CATALOG_PANEL;
        }
        if (firstValue("SELECT id FROM qc_catalog WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'", docNo) != null) {
            return CATALOG_PANEL;
        }
        throw new IllegalStateException("待检验目录不存在或已删除：" + docNo);
    }

    public static String recordPanel(String catalog) {
        if (SELF_CATALOG_PANEL.equals(catalog)) return SELF_REC_PANEL;
        if (CATALOG_PANEL.equals(catalog)) return REC_PANEL;
        throw new IllegalStateException("该按钮仅待检验目录可用");
    }

    private String reportOf(Map<String, Object> row) {
        return recordPanel(catalogPanel(str(row.get("单据编号"))));
    }

    // 目录中的两个审核标记与完成按钮共用状态口径，报告还允许审批归档。
    static boolean inspectionApproved(String status) {
        return "已审核".equals(status);
    }

    static boolean reportApproved(String status) {
        return "已审核".equals(status) || "已归档".equals(status);
    }

    static String reportTable(String panel) {
        return SELF_REC_PANEL.equals(panel) ? "qc_self_insp_rec" : "qc_insp_rec";
    }

    private boolean reportAlive(String panel, String no) {
        return docAlive(reportTable(panel), panel, no);
    }

    /** ButtonService 已校验按钮所属面板权限，这里再校验行归属，避免跨目录提交 id。 */
    public Map<String, Object> requireRow(String panel, Long rowId) {
        Map<String, Object> row = rowOf(rowId);
        if (!catalogPanel(str(row.get("单据编号"))).equals(panel)) {
            throw new IllegalStateException("该记录不属于当前待检验目录");
        }
        return row;
    }

    private Map<String, Object> rowOf(Long rowId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, 单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量,"
                + " 检验状态, 是否合格, 检验单号, 检验数据记录单号 FROM qc_catalog_detail WITH (UPDLOCK)"
                + " WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", rowId);
        if (rows.isEmpty()) throw new IllegalStateException("待检验目录记录不存在或已删除:" + rowId);
        return rows.get(0);
    }

    /**
     * 挂靠单据是否**还活着**:业务表行存在(未软删)**且**状态表未标「已作废」。
     *
     * <p>两个口径都必须看 —— 单据作废只写 {@code yj_doc_status.canceled='Y'},业务表
     * {@code asp_cancel} 仍是 'N'(见 {@code ButtonService.voidDoc});只查业务表会把作废单
     * 当成还在,导致目录行永远删不掉(2026-12-07 报障)。
     */
    private boolean docAlive(String table, String panelCode, String docNo) {
        if (docNo == null || docNo.isBlank()) return false;
        Integer c = jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " t"
                        + " WHERE t.单据编号=? AND ISNULL(t.asp_cancel,'N')<>'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code=?"
                        + "   AND s.doc_no=t.单据编号 AND ISNULL(s.canceled,'N')='Y')",
                Integer.class, docNo, panelCode);
        return c != null && c > 0;
    }

    private Object firstValue(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
        return rows.isEmpty() ? null : rows.get(0).values().iterator().next();
    }

    private Object headValue(String inspNo, String col) {
        return firstValue("SELECT TOP 1 " + col + " FROM qc_insp WHERE 单据编号=?", inspNo);
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    /** null/空串统一写 NULL(避免把空串写进列) */
    private static String nv(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static String esc(String s) {
        return s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
