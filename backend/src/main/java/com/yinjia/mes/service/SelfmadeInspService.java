package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 自制料制程记录(RD_SELFMADE) → 检验数据记录（自制）(QC_SELF_INSP_REC) 出单联动(2026-12-04)。
 *
 * <p>用户口径(见 {@code _scratch/selfmade-insp-20261204/SPEC.md} §1):
 * <ol>
 *   <li><b>保存即出单</b>：自制料录入(材料名 / 主批次 / 若干子批次)保存后，**自动产生一张**
 *       检验数据记录（自制）；**主批次一张**，不按子批次拆 —— 子批次只在备注里汇总
 *       (「子批次：261025-1、261025-2」)。</li>
 *   <li><b>失败不影响录入</b>：生成失败只 {@code log.warn}，录入照常保存成功；
 *       下次保存同一张单按「来源单号」幂等重试补上。故本方法**不得**在
 *       {@code ButtonService.callButton}(@Transactional)内部调用 —— 必须由控制器在事务提交之后调用
 *       (见 {@code PxController.callButton})。</li>
 *   <li><b>物料编码唯一匹配</b>：按 {@code bs_inv.存货名称 = 材料名} 精确匹配，**恰好 1 行**才取
 *       存货编码/计量单位；0 行或多行留空并 {@code log.warn}(不猜、不 LIKE)。
 *       检验项带入由前端按「物料编码 → 物料名称」两段精确匹配完成，不在本服务里做。</li>
 *   <li><b>幂等</b>：按 {@code qc_self_insp_rec.来源单号}(= 制程记录单号)判重；
 *       已存在时**只在仍是草稿、表体为空、合格数量为空**这三个条件同时成立时跟随改名
 *       (材料名可能录入时先写得不准，改完再存一次要能跟着变)，否则跳过并 {@code log.info}。</li>
 * </ol>
 *
 * <p>依赖刻意保持极轻({@link JdbcTemplate} + {@link FormNoService})，**不依赖 ButtonService**，
 * 以免与 ButtonService 的调用形成循环依赖(与 {@link QcCatalogService} 同一约定)。
 * 记录建出来就是**已保存态**({@code yj_doc_status.saved='Y'})；检验人**留空**
 * (2026-12-15 用户口径「谁提交审核谁是检验人，默认留空」：提交审批时由 ButtonService 按提交人回填)。
 */
@Service
public class SelfmadeInspService {

    private static final Logger log = LoggerFactory.getLogger(SelfmadeInspService.class);

    /** 检验数据记录（自制）面板编码 */
    public static final String PANEL = "QC_SELF_INSP_REC";
    /** 单号前缀(与 yj_panel.prefix 一致) */
    private static final String PREFIX = "ZZJY";
    /** 受控表单固定项(与来料检验数据记录同口径，见前端 core/panel/docDefaults.js) */
    private static final String DOC_CODE = "YJ-QR-96";
    private static final String BASIS = "YJ-Q-30";
    private static final String REVIEWER = "冯敏";

    private final JdbcTemplate jdbc;
    private final FormNoService formNoService;

    public SelfmadeInspService(JdbcTemplate jdbc, FormNoService formNoService) {
        this.jdbc = jdbc;
        this.formNoService = formNoService;
    }

    /**
     * 按自制料制程记录单号**幂等**建/跟新「检验数据记录（自制）」。
     *
     * @param selfmadeDocNo 制程记录单号(rd_selfmade_head.单据编号)
     * @param user          触发保存的账号(记入 asp_user1;检验人不再写,提交审批时按提交人回填)
     * @return {created, updated, skipped, 单号, 说明}；不建单时也会返回原因，便于调用方日志
     */
    @Transactional
    public Map<String, Object> ensureRecord(String selfmadeDocNo, String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("created", false);
        out.put("updated", false);
        out.put("skipped", false);
        String no = str(selfmadeDocNo);
        if (no.isEmpty()) {
            out.put("skipped", true);
            out.put("说明", "制程记录单号为空");
            return out;
        }
        // ① 读制程记录头：材料名 / 主批次(两者任一为空 ⇒ 不建单：物料与批次都没定，建出来也是空纸)
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 材料名, 主批次 FROM rd_selfmade_head WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (heads.isEmpty()) {
            out.put("skipped", true);
            out.put("说明", "制程记录不存在或已作废");
            log.info("[{}] 制程记录 {} 不存在或已作废，跳过出单", PANEL, no);
            return out;
        }
        String matName = str(heads.get(0).get("材料名"));
        String mainBatch = str(heads.get(0).get("主批次"));
        if (matName.isEmpty() || mainBatch.isEmpty()) {
            out.put("skipped", true);
            out.put("说明", "材料名或主批次为空");
            log.info("[{}] 制程记录 {}(材料名='{}', 主批次='{}')为空，跳过出单", PANEL, no, matName, mainBatch);
            return out;
        }
        // ② 子批次汇总(记录粒度 = 主批次；子批次只进备注)
        List<String> subs = jdbc.queryForList(
                        "SELECT 子批次 FROM rd_selfmade_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                        String.class, no)
                .stream().map(SelfmadeInspService::str).filter(s -> !s.isEmpty()).distinct().toList();
        String remark = "由自制料制程记录 " + no + " 生成"
                + (subs.isEmpty() ? "" : "；子批次：" + String.join("、", subs));
        // ③ 物料档案：先按**存货名称**精确匹配；名称匹配不到再按**存货编码**精确匹配(2026-12-04 用户现场:
        //   自制料录入的「材料名」经常直接填物料编码(如 Y-S-Z)，只按名称匹配会让物料编码恒空、审批被挡)。
        //   按编码命中时把记录上的物料名称**规范成档案名称**(原录入值另记进备注，溯源不丢)。
        //   0 行或多行仍留空 + warn，绝不猜。
        String invCode = "";
        String unit = "";
        String recName = matName;                 // 记录上的物料名称(默认=材料名；按编码命中时规范成档案名)
        boolean matchedByCode = false;
        List<Map<String, Object>> invs = jdbc.queryForList(
                "SELECT 存货编码, 存货名称, 计量单位 FROM bs_inv WHERE 存货名称 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                matName);
        if (invs.size() != 1) {
            List<Map<String, Object>> byCodeRows = jdbc.queryForList(
                    "SELECT 存货编码, 存货名称, 计量单位 FROM bs_inv WHERE 存货编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    matName);
            if (byCodeRows.size() == 1) {
                invs = byCodeRows;
                matchedByCode = true;
            }
        }
        if (invs.size() == 1) {
            invCode = str(invs.get(0).get("存货编码"));
            unit = str(invs.get(0).get("计量单位"));
            String archiveName = str(invs.get(0).get("存货名称"));
            if (matchedByCode && !archiveName.isEmpty() && !archiveName.equals(matName)) {
                recName = archiveName;
                remark += "；制程记录材料名：" + matName;
                log.info("[{}] 制程记录 {} 材料名「{}」按**存货编码**命中商品档案 ⇒ 记录物料名称规范为「{}」",
                        PANEL, no, matName, archiveName);
            }
        } else {
            log.warn("[{}] 制程记录 {} 的材料名「{}」在商品档案按名称/编码都匹配到 {} 行(需恰好 1 行) ⇒ 物料编码/计量单位留空，待人工补",
                    PANEL, no, matName, invs.size());
        }
        // ④ 幂等：来源单号活着就复用
        List<String> exists = jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id",
                String.class, no);
        if (!exists.isEmpty()) {
            String recNo = str(exists.get(0));
            out.put("单号", recNo);
            // 只有「草稿 + 表体空 + 合格数量空」才跟随改名 —— 已经填过/已审批的记录绝不覆盖
            if (isDraft(recNo) && detailEmpty(recNo) && passQtyEmpty(recNo)) {
                jdbc.update("UPDATE qc_self_insp_rec SET 物料名称 = ?, 物料编码 = ?, 主批次 = ?, 物料批次 = ?,"
                                + " 备注 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                                + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                        nv(recName), nv(invCode), nv(mainBatch), nv(mainBatch), nv(remark), user, recNo);
                out.put("updated", true);
                log.info("[{}] 制程记录 {} → {}：草稿跟随改名(物料={}, 主批次={})", PANEL, no, recNo, recName, mainBatch);
            } else {
                out.put("skipped", true);
                out.put("说明", "已存在记录 " + recNo + " 且不满足跟随改名条件(非草稿/已有表体/已填合格数量)");
                log.info("[{}] 制程记录 {} 已出过记录 {}，非空草稿，跳过", PANEL, no, recNo);
            }
            return out;
        }
        // ⑤ 新建：取号 + 头表 + 状态行(建出来即已保存态)
        String recNo = formNoService.next(PREFIX, user);
        String today = LocalDate.now().toString();
        // ⚠ 2026-12-15 用户口径「谁提交审核谁是检验人,默认留空」:建单**不写 检验人**,
        //   提交审批时由 ButtonService.doSubmitApproval 按提交人回填。
        jdbc.update("INSERT INTO qc_self_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 主批次, 物料批次,"
                        + " 检验日期, 文件编码, 检验依据, 表单审核人, 备注, 来源单号, 计量单位, asp_user1, asp_time1)"
                        + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE())",
                recNo, today, nv(recName), nv(invCode), nv(mainBatch), nv(mainBatch),
                today, DOC_CODE, BASIS, REVIEWER, remark, nv(no), nv(unit), user);
        mergeStatus(recNo, user);
        out.put("created", true);
        out.put("单号", recNo);
        log.info("[{}] 制程记录 {} → 新记录 {}(物料={} / 编码={} / 主批次={} / 子批次 {})",
                PANEL, no, recNo, recName, invCode, mainBatch, subs.size());
        return out;
    }

    // ==================== 小工具 ====================

    /** 记录是否仍是草稿：pending≠Y、shr 空、archived≠Y、canceled≠Y(无状态行即草稿) */
    private boolean isDraft(String recNo) {
        List<Map<String, Object>> st = jdbc.queryForList(
                "SELECT pending, shr, archived, canceled FROM yj_doc_status WHERE panel_code = ? AND doc_no = ?",
                PANEL, recNo);
        if (st.isEmpty()) return true;
        Map<String, Object> r = st.get(0);
        return !"Y".equals(str(r.get("pending")))
                && str(r.get("shr")).isEmpty()
                && !"Y".equals(str(r.get("archived")))
                && !"Y".equals(str(r.get("canceled")));
    }

    /** 表体是否为空(含被软删的行不算) */
    private boolean detailEmpty(String recNo) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM qc_self_insp_rec_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                Integer.class, recNo);
        return n == null || n == 0;
    }

    private boolean passQtyEmpty(String recNo) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT 合格数量 FROM qc_self_insp_rec WHERE 单据编号 = ?", recNo);
        return rows.isEmpty() || rows.get(0).get("合格数量") == null
                || str(rows.get(0).get("合格数量")).isEmpty();
    }

    /** 状态行(merger 幂等)：建出来即已保存态(saved='Y') —— 与 {@link QcCatalogService} 同口径 */
    private void mergeStatus(String recNo, String user) {
        jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?,?)) AS s(panel_code, doc_no)"
                + " ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no"
                + " WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, saved, update_at)"
                + " VALUES (?, ?, 'N', 'Y', GETDATE());",
                PANEL, recNo, PANEL, recNo);
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    /** null/空串统一写 NULL(避免把空串写进列) */
    private static String nv(String s) {
        return s == null || s.isBlank() ? null : s;
    }
}

