package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
 *   <li><b>自动生成</b>:手工生单(暂收单→检验单)生成检验单后,按检验单明细物料
 *       <b>各建一张检验数据记录草稿</b>,并在检验目录写入对应行(幂等:同一检验单号+物料编码只有一行)。</li>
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
    /** 检验单号前缀(检验单面板 yj_panel.prefix) */
    private static final String INSP_PREFIX = "IJ";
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
     * 按明细物料建检验数据记录草稿并写目录行;幂等 —— 同一(检验单号, 物料编码)只保留一行。
     *
     * @return 本次新建/刷新的目录行数
     */
    @Transactional
    public int syncFromInspection(String inspNo, String user) {
        if (inspNo == null || inspNo.isBlank()) return 0;
        List<Map<String, Object>> rows = loadInspRows(inspNo);
        if (rows.isEmpty()) {
            log.warn("[QC目录] 检验单 {} 无明细行,跳过目录同步", inspNo);
            return 0;
        }
        String catalogNo = ensureCatalogDoc(user);
        String batchNo = str(headValue(inspNo, "批次号"));
        String inspDate = str(headValue(inspNo, "单据日期"));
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
            String curBatch = str(r.get("批次号"));
            if (curBatch.isBlank()) curBatch = batchNo;          // 明细批次号为空时用检验单头(批次号可能后回填)

            Long existId = firstLong("SELECT TOP 1 id FROM qc_catalog_detail WHERE 单据编号=? AND 检验单号=? AND 物料编码=?"
                    + " AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC", catalogNo, inspNo, invCode);
            String recNo;
            if (existId != null) {
                // 已生成过:复用其检验数据记录单号(仍存活才复用,否则新建)
                String oldRec = str(firstValue("SELECT 检验数据记录单号 FROM qc_catalog_detail WHERE id=?", existId));
                if (recExists(oldRec)) {
                    recNo = oldRec;
                    // 2026-12-08 用户口径:检验报告抬头也要有规格型号 —— 老记录没有就补上,
                    // 已有值(检验员在报告上手改过)不覆盖。
                    if (!spec.isBlank()) {
                        jdbc.update("UPDATE qc_insp_rec SET 规格型号=? WHERE 单据编号=? AND ISNULL(规格型号,N'')=N''",
                                spec, recNo);
                    }
                } else {
                    recNo = createInspRecord(inspNo, invName, invCode, spec, qty, unit, inspDate, curBatch, user);
                }
                jdbc.update("UPDATE qc_catalog_detail SET 检测物料类别=?, 物料名称=?, 规格型号=?, 数量=?, 计量单位=?, 批次号=?, 检验数据记录单号=?,"
                        + " asp_user2=?, asp_time2=GETDATE() WHERE id=?",
                        nv(category), nv(invName), nv(spec), nv(qty), nv(unit), nv(curBatch), nv(recNo), user, existId);
            } else {
                recNo = createInspRecord(inspNo, invName, invCode, spec, qty, unit, inspDate, curBatch, user);
                // 列序:…,计量单位,检验状态,是否合格,检验单号,检验数据记录单号,asp_user1,asp_time1
                // ⇒ 检验状态=ST_DOING(正在检验中)、是否合格=NULL(未判定) —— 原实现把 NULL 写在检验状态位、
                //    且少一个 ?(10 占位 vs 11 参数)致 "index 11 out of range"(2026-09-24 修,口径同存量数据)
                // 2026-12-08:补 规格型号(纸面「物料编码」后面那列),取数见上方 spec
                jdbc.update("INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 规格型号, 批次号, 数量, 计量单位,"
                        + " 检验状态, 是否合格, 检验单号, 检验数据记录单号, asp_user1, asp_time1)"
                        + " VALUES (?,?,?,?,?,?,?,?,?,NULL,?,?,?,GETDATE())",
                        catalogNo, nv(category), nv(invName), nv(invCode), nv(spec), nv(curBatch), nv(qty), nv(unit),
                        ST_DOING, inspNo, nv(recNo), user);
            }
            n++;
        }
        log.info("[QC目录] 检验单 {} → 目录 {}:同步 {} 行", inspNo, catalogNo, n);
        return n;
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
    private String ensureCatalogDoc(String user) {
        String no = str(firstValue("SELECT TOP 1 单据编号 FROM qc_catalog WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id"));
        if (!no.isBlank()) return no;
        String newNo = formNoService.next("JYML", user);
        jdbc.update("INSERT INTO qc_catalog (单据编号, 单据日期, 备注, asp_user1, asp_time1) VALUES (?,?,?,?,GETDATE())",
                newNo, LocalDate.now().toString(), "来料品质待检验目录(由检验单生单自动维护)", user);
        mergeStatus(CATALOG_PANEL, newNo, user, true);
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

    private boolean recExists(String recNo) {
        if (recNo == null || recNo.isBlank()) return false;
        Integer c = jdbc.queryForObject("SELECT COUNT(*) FROM qc_insp_rec WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Integer.class, recNo);
        return c != null && c > 0;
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
        if (!"已审核".equals(inspStatus)) {
            throw new IllegalStateException("关联检验单 " + inspNo + " 尚未审批(当前:" + inspStatus + "),请先完成检验单审核");
        }
        if (recNo.isBlank()) throw new IllegalStateException("该目录行没有关联检验数据记录,无法完成");
        if ("已作废".equals(recStatus)) {
            throw new IllegalStateException(deadReason("关联检验数据记录", recNo, REC_PANEL)
                    + "，本行无法完成检验：请删除本目录行，或补建检验数据记录后再完成");
        }
        if (!("已归档".equals(recStatus) || "已审核".equals(recStatus))) {
            throw new IllegalStateException("关联检验数据记录 " + recNo + " 尚未审批(当前:" + recStatus + "),请先完成报告审批/归档");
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
                CATALOG_PANEL, docNo, user, user, changes, meta, user);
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
     * <p>2026-11-11 起「取消完成」的入口搬到了**检验数据记录明细表**(QC_INSP_REC_DETAIL)的行内:
     * 待检验目录(QC_CATALOG)只显示「正在检验中」的行,已完成的行在那里看不到 ⇒ 提示语也指到那张表。
     */
    public void assertLinkedRowNotCompleted(String panelCode, String docNo) {
        if (docNo == null || docNo.isBlank()) return;
        String col = INSP_PANEL.equals(panelCode) ? "检验单号" : (REC_PANEL.equals(panelCode) ? "检验数据记录单号" : null);
        if (col == null) return;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT TOP 1 物料名称, 批次号 FROM qc_catalog_detail"
                + " WHERE " + col + "=? AND 检验状态=? AND ISNULL(asp_cancel,'N')<>'Y'", docNo, ST_DONE);
        if (!rows.isEmpty()) {
            Map<String, Object> r = rows.get(0);
            throw new IllegalStateException("该单据在「检验数据记录明细表」中已标记「" + ST_DONE + "」(" + str(r.get("物料名称"))
                    + " / " + str(r.get("批次号")) + "),请先在明细表点「取消完成」,再反审核");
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
        boolean recAlive = !recNo.isBlank() && docAlive("qc_insp_rec", REC_PANEL, recNo);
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
        String col = INSP_PANEL.equals(panelCode) ? "检验单号"
                : (REC_PANEL.equals(panelCode) ? "检验数据记录单号" : null);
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
            if (docAlive("qc_insp", INSP_PANEL, inspNo) || docAlive("qc_insp_rec", REC_PANEL, recNo)) continue;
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
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, 物料名称, 物料编码, 批次号, 检验单号, 检验数据记录单号"
                        + " FROM qc_catalog_detail WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND ISNULL(检验状态,N'')<>? ORDER BY id",
                catalogDocNo, ST_DONE);
        for (Map<String, Object> r : rows) {
            String inspNo = str(r.get("检验单号")), recNo = str(r.get("检验数据记录单号"));
            boolean inspAlive = !inspNo.isBlank() && docAlive("qc_insp", INSP_PANEL, inspNo);
            boolean recAlive = !recNo.isBlank() && docAlive("qc_insp_rec", REC_PANEL, recNo);
            boolean inspDead = !inspNo.isBlank() && !inspAlive;
            boolean recDead = !recNo.isBlank() && !recAlive;
            if (!inspDead && !recDead) continue;
            List<String> msg = new ArrayList<>();
            if (inspDead) msg.add(deadReason("检验单", inspNo, INSP_PANEL));
            if (recDead) msg.add(deadReason("检验数据记录", recNo, REC_PANEL));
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

    private Map<String, Object> rowOf(Long rowId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, 检测物料类别, 物料名称, 物料编码, 批次号, 数量,"
                + " 检验状态, 是否合格, 检验单号, 检验数据记录单号 FROM qc_catalog_detail WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'", rowId);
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

    private Long firstLong(String sql, Object... args) {
        Object v = firstValue(sql, args);
        if (v == null) return null;
        return v instanceof Number n ? n.longValue() : Long.valueOf(String.valueOf(v));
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
