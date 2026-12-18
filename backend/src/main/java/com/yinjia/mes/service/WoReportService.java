package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * 工序报工记账(2026-09-27 终版:**scjl 单表化**——录入载体与事实账合一)。
 *
 * <p>WO_REPORT/WO_REPORT_LIST 两面板数据源已切 scjl(migrate-scjl-single-table.sql):
 * 新增报工单=直接 INSERT scjl 草稿行(wgzt 空),保存/yj_doc_status 状态机如常;
 * <ul><li>审核 hook:本单 scjl 行 wgzt='Y'+wgsj(完工)+ 落 jc_no 产成品流水 + 补排产镜像字段
 *     (gd_id/gldh 锚定 plang_pc;产线/批次/客户/产品等镜像自 plang×plang_pc)——**不再另插新行**;</li>
 * <li>弃审 hook:wgzt 回空、wgsj 置空、jc_no 保留(历史留痕,不再软删);
 *     已有入库回写(post_no)的拒绝弃审;</li>
 * <li>守卫(plang 口径):工单存在·未结案·已排产;工序封顶(本工序已报+本次 ≤ Σ排产)。</li></ul>
 * wo_report 停用为遗留表。参考库关联:scjl.gd_id=plang_pc.id、gldh=pl_no(docs 盘点 §2.3/§3.2)。
 */
@Service
public class WoReportService {

    private final JdbcTemplate jdbc;
    /** 工序量换算(与工单详情同一口径):报工封顶按**换算后的工序量**,见 processPlanQty */
    private final ProcessTaskService processTask;

    public WoReportService(JdbcTemplate jdbc, ProcessTaskService processTask) {
        this.jdbc = jdbc;
        this.processTask = processTask;
    }

    public static boolean posts(String panelCode) {
        return "WO_REPORT".equals(panelCode);
    }

    /**
     * 报工单**保存后**补「工单行号」(2026-10-15 用户口径:报工单必带工单行号 —— 落库 + 界面显示)。
     *
     * <p>为什么在保存时补而不只在审核时:权威行键 {@code gd_id} 只在**审核**时由 {@link #complete} 写入
     * ⇒ 草稿期的报工单不携带任何行信息,列表上看不出"这张单是哪一行的",同工单号多行时无法分辨。
     * 本方法在草稿阶段就把行号解析出来落库(冗余展示列),审核时再由 complete() 按行锚定 gd_id。
     *
     * <p>解析口径(与 {@link #reportRows} 同源,取不到**不猜**):① 已有 gd_id → 经 plang_pc 反查 pl_xc;
     * ② 否则按(工单号 + 批次号)找该行,**恰命中 1 行**才写;0 行/多行留空(等审核时按行锚定)。
     *
     * <p>⚠ 2026-11-01:「工单行号 = 0」也算**未解析**(前端新增明细行的整数格默认填 0;
     * 只判 IS NULL 的话这类行永远补不上,行锚点一直挂空 —— 用户报障的
     * 「报工缺少唯一工单行锚点…不能审核」正是这么来的)。两条 UPDATE 一并按 ISNULL(col,0)=0 判。
     */
    public void stampRowNo(String panelCode, String no) {
        if (!posts(panelCode) || no == null || no.isBlank()) return;
        // ① 已有 gd_id(=plang_pc.id)→ 经 plang_pc.plang_id 反查该行的 pl_xc
        jdbc.update(
                "UPDATE s SET s.[工单行号] = x.pl_xc FROM dbo.scjl s"
                        + " CROSS APPLY (SELECT TOP 1 p.pl_xc FROM dbo.plang_pc pc"
                        + "   JOIN dbo.plang p ON p.id = pc.plang_id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "   WHERE pc.id = s.gd_id) x"
                        + " WHERE s.[报工单号]=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(s.[工单行号],0) = 0 AND ISNULL(s.gd_id,0) > 0", no);
        // ② 没有 gd_id(草稿期常态)→ 按(工单号 + 批次号)找该行,**恰命中 1 行**才写;0 行/多行留空。
        //    ⚠ 必须用 CTE + HAVING COUNT(*)=1 的形态:T-SQL 的 `UPDATE … FROM … GROUP BY` 是**语法错**
        //      (实测 "Incorrect syntax near the keyword 'GROUP'"),与迁移脚本 migrate-scjl-wo-line-20261015.sql 同款。
        jdbc.update(
                "WITH cand AS ("
                        + "  SELECT s.id AS sid, MIN(p.pl_xc) AS xc FROM dbo.scjl s"
                        + "  JOIN dbo.plang p ON p.pl_no = s.gldh AND ISNULL(p.[批次号],N'') = ISNULL(s.[批次号],N'')"
                        + "       AND ISNULL(p.asp_cancel,'N') <> 'Y'"
                        + "  WHERE s.[报工单号]=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "    AND ISNULL(s.[工单行号],0) = 0 AND ISNULL(s.gd_id,0) = 0 AND ISNULL(s.[批次号],N'') <> N''"
                        + "  GROUP BY s.id HAVING COUNT(*) = 1)"
                        + " UPDATE s SET s.[工单行号] = c.xc FROM dbo.scjl s JOIN cand c ON c.sid = s.id", no);
    }

    /**
     * 报工单**单据日期**补默认(2026-11-01 用户报障:
     * 「我报工了这一条为什么没有显示当前日期的实际报工数量」)。
     *
     * <p>根因:报工单的「单据日期」没人填时 {@code scjl.sc_date} 落成 NULL;而
     * 工单排产/生产工单的**日期列**是拿 sc_date 把「已审核报工」分到当天的
     * (见 WorkOrderDayPlanService.actualByDate)⇒ 这张单已审核了,日期格上却查不到实际值
     * (实测 BG-2026-11-0001:wgsj=2026-11-01,wgzt=Y,sc_date=NULL ⇒ 11-01 格只有计划 2)。
     *
     * <p>口径:只在**为空**时补,已填的日期一律不动;日期取**应用本地日期**
     * (与 wgsj 同一把墙钟 —— SQL Server 在 Docker 里是 UTC,不能直接 GETDATE() 取日期)。
     * 草稿保存/审核(直审)时兜底;**提交审批那一刻**的正式取值见 {@link #stampSubmitDate}。
     */
    public void stampDocDate(String panelCode, String no) {
        if (!posts(panelCode) || no == null || no.isBlank()) return;
        jdbc.update("UPDATE dbo.scjl SET sc_date = ? WHERE [报工单号]=? AND sc_date IS NULL"
                        + " AND ISNULL(asp_cancel,'N')<>'Y'",
                java.sql.Date.valueOf(java.time.LocalDate.now()), no);
    }

    /**
     * **提交审批**时自动生成单据日期(2026-11-01 用户口径:
     * 「当前工序报工的单据日期应该在提交审批的时候自动生成」)。
     *
     * <p>为什么在提交审批这一步**覆盖写**而不是只补空:单据日期 = 这张报工单实际送审的日期,
     * 是报工事实的一部分(排产看板日期列、「完工明细/报工记录」都按它归日)。草稿可能存几天
     * 才送审(或先存草稿再改数量),保存时的日期不是报工日 ⇒ 送审这一刻以**提交当天**为准。
     * 取应用本地日期(与 wgsj 同一把墙钟,不用 GETDATE —— Docker 里库是 UTC)。
     *
     * <p>审核/审批通过不再改它(core field 已定稿):{@link #post} 只在为空时兜底,
     * 正常流程(提交审批 → 审批通过)日期保持提交日不变。
     */
    public void stampSubmitDate(String panelCode, String no) {
        if (!posts(panelCode) || no == null || no.isBlank()) return;
        jdbc.update("UPDATE dbo.scjl SET sc_date = ? WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'",
                java.sql.Date.valueOf(java.time.LocalDate.now()), no);
    }

    /**
     * 报工单**保存时**补产品信息(2026-12-03 用户口径:
     * 「这两个报工记录是电脑操作的导致不存在产品编码,需要为电脑的报工记录处增加产品编号和产品名称
     *  这些内容带入到报工记录中,当前报工记录填写了对应的生产工单和工单行号还有工序进行报工,
     *  填写生产工单号和工单行号后就能带入对应的产品编号信息在当前的工序报工中」)。
     *
     * <p>根因:{@link #writeComplete} 只在**审核**时把 plang 的产品信息(编码/名称/规格/单位)与排产线
     * 镜像进 scjl ⇒ 电脑端建的单在「审批中/草稿」阶段列表上产品编码一栏是空的(现场截图两行:
     * 报工人已填、完工状态空)。本方法在保存后按行锚点补镜像,保存即可见,审核路径行为不变。
     *
     * <p>只补空值:已有值不覆盖(老数据/参考库直写的历史值保持原样)。行锚点解析与
     * {@link #stampRowNo} 同一优先级 —— ① gd_id(= plang_pc.id)精确到排产行;② 工单号+工单行号;
     * 两者都没有(行号=0 且无 gd_id)时不猜,留给审核时的判据。
     */
    public void stampProductInfo(String panelCode, String no) {
        if (!posts(panelCode) || no == null || no.isBlank()) return;
        jdbc.update(
                "UPDATE s SET"
                        + " s.wzdm = CASE WHEN ISNULL(s.wzdm,N'')=N'' THEN x.dm ELSE s.wzdm END,"
                        + " s.mc   = CASE WHEN ISNULL(s.mc,N'')=N'' THEN x.mc ELSE s.mc END,"
                        + " s.gg   = CASE WHEN ISNULL(s.gg,N'')=N'' THEN x.gg ELSE s.gg END,"
                        + " s.jldw = CASE WHEN ISNULL(s.jldw,N'')=N'' THEN x.jldw ELSE s.jldw END,"
                        + " s.scx  = CASE WHEN ISNULL(s.scx,N'')=N'' THEN x.scx ELSE s.scx END"
                        + " FROM dbo.scjl s"
                        + " OUTER APPLY (SELECT TOP 1 p.dm, p.mc, p.gg, p.jldw,"
                        + "        COALESCE(NULLIF(p.scx,N''), pc.scx) AS scx"
                        + "   FROM dbo.plang p"
                        + "   LEFT JOIN dbo.plang_pc pc ON pc.plang_id = p.id AND ISNULL(pc.asp_cancel,'N')<>'Y'"
                        + "     AND (ISNULL(s.gd_id,0)=0 OR pc.id = s.gd_id)"
                        + "   WHERE p.pl_no = s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + "     AND (ISNULL(s.gd_id,0)>0 OR ISNULL(s.[工单行号],0)>0)"
                        + "     AND (ISNULL(s.[工单行号],0)=0 OR ISNULL(p.pl_xc,0)=s.[工单行号])"
                        + "   ORDER BY ISNULL(pc.id,0), p.id) x"
                        + " WHERE s.[报工单号]=? AND ISNULL(s.asp_cancel,'N')<>'Y'"
                        + "   AND ISNULL(s.gldh,N'')<>N''"
                        + "   AND (ISNULL(s.wzdm,N'')=N'' OR ISNULL(s.mc,N'')=N'' OR ISNULL(s.gg,N'')=N''"
                        + "        OR ISNULL(s.jldw,N'')=N'' OR ISNULL(s.scx,N'')=N'')", no);
    }

    /**
     * 报工行的**行锚点**解析(取不到返回 null = 不猜):
     *   ① 本单已带 gd_id(=plang_pc.id,重审/再报时)→ plang_pc.plang_id;
     *   ② 本单带 工单行号(scjl.工单行号,界面可见)→ (工单号 + 行号 [+批次]) 恰命中 1 行。
     *
     * <p>供 {@link #complete}(审核既有判据)与 {@link #assertRowAnchors}(提交审批前置)共用,
     * 保证「提交审批放行的」与「审核能落点的」是同一份判据(不会出现送审能过、审核必炸的错位)。
     */
    private Long anchorRowId(Map<String, Object> r) {
        // ① gd_id(= plang_pc.id,重审/再报时)→ plang_pc.plang_id
        double ownGd = num(r.get("gd_id"));
        if (ownGd > 0) {
            List<Long> rr = jdbc.queryForList(
                    "SELECT TOP 1 pc.plang_id FROM dbo.plang_pc pc"
                            + " JOIN dbo.plang p ON p.id = pc.plang_id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " WHERE pc.id=?", Long.class, (long) ownGd);
            if (!rr.isEmpty()) return rr.get(0);
        }
        // ② 工单号 + 工单行号(+批次)恰命中 1 行才认,多行不猜
        if (r.get("own_xc") != null) {
            String wo = String.valueOf(r.get("gldh") == null ? "" : r.get("gldh")).trim();
            String rptBatch = r.get("rpt_batch") == null ? "" : String.valueOf(r.get("rpt_batch")).trim();
            List<Long> rr = jdbc.queryForList(
                    "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL(pl_xc,0)=?"
                            + " AND ISNULL(asp_cancel,'N')<>'Y'"
                            + " AND (? = N'' OR ISNULL([批次号],N'') = ?)"
                            + " ORDER BY id", Long.class, wo, ((Number) r.get("own_xc")).intValue(),
                    rptBatch, rptBatch);
            if (rr.size() == 1) return rr.get(0);
        }
        return null;
    }

    /**
     * **提交审批前**的整行校验(2026-11-01 用户口径:
     * 「这个需要在提交审批处来进行校验而不是点击审批通过的时候出现校验」/「当前这个也是」)。
     *
     * <p>为什么前置:报工单的企业数据(工单号+工单行号锚点、工序是否在本行工艺路线内、是否跳序、
     * 数量是否超上限、工单是否已结案/未排产)都是**编制环节**就该填对的东西。原实现只在
     * {@link #complete}(审核 / 审批通过共用)才校验:编制者带着坏数据提交审批没人拦,审批人点
     * 「审批通过」才被拒(用户两次截图:「报工缺少唯一工单行锚点…不能审核」/
     * 「工序「OP-CX」不在工单…的工艺路线…内」),还得先审批驳回、回草稿改完再重提。
     *
     * <p>现在提交审批先按**审核同一份判据**({@link #validateRow})逐行校验,坏数据直接拒绝送审;
     * 审核路径的守卫**保留**(历史已送审单据 / 管理员直审仍需兜底),正常流程不会再走到那一步。
     */
    public void validateBeforeSubmit(String panelCode, String no) {
        if (!posts(panelCode) || no == null || no.isBlank()) return;
        // 与审核同源:先尽力补一次行号(按 gd_id / 工单号+批次号 唯一命中才补,补不到不猜)
        stampRowNo(panelCode, no);
        // 单据日期也补一次:日期列(排产看板「日报工」)按它分桶,空着会让已审报工在日期上消失
        stampDocDate(panelCode, no);
        for (Map<String, Object> r : rows(no)) {
            validateRow(r, "提交审批");
        }
    }

    /** 审核 → 本单 scjl 行 wgzt='Y'+wgsj,补 jc_no 与排产镜像。 */
    public void post(String panelCode, String no, String user) {
        if (!posts(panelCode)) return;
        // 审核前先补行号(2026-10-15):complete() 的锚定与工序校验都读 scjl.[工单行号];
        //   若本单是"直接审核"(没走过保存)或行号尚未解析,这里补一次,保证按「工单号+工单行号」落点。
        stampRowNo(panelCode, no);
        // 单据日期同样补一次(2026-11-01):空着的话排产看板日期列查不到这条已审报工的「实际值」
        stampDocDate(panelCode, no);
        for (Map<String, Object> r : rows(no)) {
            complete(r, user);
        }
    }

    /** 该报工单涉及的**工单号**(去重;转序派线按工单号定位台账) */
    public List<String> workOrdersOf(String panelCode, String no) {
        if (!posts(panelCode)) return java.util.List.of();
        return jdbc.queryForList(
                "SELECT DISTINCT ISNULL(gldh,N'') FROM dbo.scjl WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'",
                String.class, no);
    }

    /**
     * 该报工单**锚定到的工单行**(转序按「工单号 + 工单行号」唯一作用):
     *   scjl.gd_id = 排产镜像 plang_pc.id → plang_pc.plang_id = plang.id(=工单行);
     *   老数据没有 gd_id 时退回按(工单号 + 批次号)找该行的 id。
     */
    public List<Map<String, Object>> reportRows(String panelCode, String no) {
        if (!posts(panelCode)) return java.util.List.of();
        // 行定位优先级(用户口径 2026-10-15「工单号+工单行号确定当前唯一工单」):
        //   ① gd_id(= plang_pc.id)→ plang_pc.plang_id  —— 排产行级精确锚(最准)
        //   ② (工单号 + scjl.[工单行号])               —— 行标识本身(报工保存时 stampRowNo 落库)
        //   ③ (工单号 + 批次号)                        —— 老数据兜底
        //   三级都取不到 ⇒ NULL(不猜行)
        return jdbc.queryForList(
                "SELECT DISTINCT ISNULL(s.gldh,N'') AS 工单号, ISNULL(pc.plang_id,"
                        + "   ISNULL((SELECT TOP 1 p.id FROM dbo.plang p WHERE p.pl_no = s.gldh"
                        + "      AND ISNULL(p.pl_xc,0) = ISNULL(s.[工单行号],0) AND ISNULL(s.[工单行号],0) > 0"
                        + "      AND ISNULL(p.asp_cancel,'N')<>'Y' ORDER BY p.id),"
                        + "     (SELECT TOP 1 p.id FROM dbo.plang p WHERE p.pl_no = s.gldh"
                        + "        AND ISNULL(p.[批次号],N'') = ISNULL(s.[批次号],N'')"
                        + "        AND ISNULL(p.asp_cancel,'N')<>'Y' ORDER BY p.id))) AS 工单行id"
                        + " FROM dbo.scjl s LEFT JOIN dbo.plang_pc pc ON pc.id = s.gd_id"
                        + " WHERE s.[报工单号]=? AND ISNULL(s.asp_cancel,'N')<>'Y'", no);
    }

    /** 弃审 → wgzt 回空(留痕不软删);已有 post_no 的拒绝。 */
    public void unpost(String panelCode, String no, String user) {
        if (!posts(panelCode)) return;
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.scjl WHERE [报工单号]=? AND ISNULL(post_no,'')<>'' AND ISNULL(asp_cancel,'N')<>'Y'",
                Integer.class, no);
        if (n != null && n > 0) {
            throw new IllegalStateException("该报工已有完工入库回写(post_no),请先弃审对应入库单");
        }
        jdbc.update("UPDATE dbo.scjl SET wgzt=NULL, wgsj=NULL, asp_user2=?, asp_time2=GETDATE()"
                        + " WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'",
                user, no);
    }

    private List<Map<String, Object>> rows(String no) {
        return jdbc.queryForList(
                "SELECT id, ISNULL(gldh,N'') AS gldh, ISNULL(gxdm,N'') AS gxdm, ISNULL(sl,0) AS sl,"
                        + " ISNULL([批次号],N'') AS rpt_batch, ISNULL(gd_id,0) AS gd_id,"
                        // 「工单行号」= 保存时由 stampRowNo 落库的行标识(2026-10-15 行级锚点)
                        + " [工单行号] AS own_xc FROM dbo.scjl"
                        + " WHERE [报工单号]=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
    }

    /** 审核完成化:先走 {@link #validateRow}(与「提交审批」同一份判据),再补镜像/锚定/完成态。 */
    private void complete(Map<String, Object> r, String user) {
        Integer rowId = (Integer) r.get("id");
        String wo = String.valueOf(r.get("gldh")).trim();
        // 校验与「提交审批」前置校验共用同一份判据;审核时再校验一次
        // (提交之后数据可能又变:同工序别人先报了、工单被结案…)。
        Map<String, Object> t = validateRow(r, "审核");
        writeComplete(t, rowId, wo, user);
    }

    /**
     * 行校验(**只读**,不写库)—— 审核(complete)与「提交审批」前置校验共用同一份判据。
     * 通过时返回**落点行**(plang_pc × plang 镜像),失败直接抛 IllegalStateException。
     *
     * <p>2026-11-01 用户口径:「这个需要在提交审批处来进行校验而不是点击审批通过的时候出现校验」/
     * 「当前这个也是」—— 报工单的锚点、工序是否在本行路线内、是否跳序、数量上限、工单结案/排产,
     * 全是编制环节的数据校验,统一前移到提交审批;审核侧保留同一判据兜底(历史已送审单据)。
     *
     * @param action 报错文案里的动作名(审核 / 提交审批),只影响"锚点缺失"那一句措辞
     */
    private Map<String, Object> validateRow(Map<String, Object> r, String action) {
        Integer rowId = (Integer) r.get("id");
        String wo = String.valueOf(r.get("gldh")).trim();
        String op = String.valueOf(r.get("gxdm")).trim();
        double qty = num(r.get("sl"));
        if (wo.isEmpty() || op.isEmpty()) throw new IllegalStateException("报工单缺少工单号或工序,不能过账");
        // 本次报工归属的**批次**(2026-10-07 行级口径:唯一键 = 工单号 + 工单行号;批次号用于锚定到行)
        String rptBatch = r.get("rpt_batch") == null ? "" : String.valueOf(r.get("rpt_batch")).trim();
        // 本行锚点(2026-10-15「工单号+工单行号确定当前唯一工单」):
        //   ① 本单已带 gd_id(=plang_pc.id,重审/再报时)→ plang_pc.plang_id
        //   ② 本单带 工单行号(scjl.工单行号,界面可见)→ (工单号 + 行号) 定位该行
        //   ⚠ 优先取 ①:gd_id 是排产行级别的精确锚,行号可能对应多个物理行。
        //   ⚠ 2026-11-01:判据抽到 {@link #anchorRowId},与「提交审批」前置校验共用同一份
        //     (用户口径「这个需要在提交审批处来进行校验而不是点击审批通过的时候出现校验」)。
        Long wantRowId = anchorRowId(r);
        // ── 工序报工必须跟随工单的**工艺路线**(2026-10-05 用户口径:报工按当前工单路线执行,选错工序会报错)──
        //   ① 报工的工序必须在 plang.工艺路线 的工序明细内;
        //   ② 不得跳序:路线中排在该工序之前的工序若尚无**已审核**报工 → 拦截(提示先报前道)。
        // 工单未关联路线时不校验(兼容历史单);校验在**写入之前**,失败不落任何数据。
        // 🔴 2026-10-15 修(用户口径「工单号+工单行号确定当前唯一工单,各个工单的进程、流程追溯都这样实现」):
        //   原按 `pl_no` 取**整单首条非空路线** —— 而**同一工单号的不同行可以有不同路线**
        //   (实测 GD-2026-10-0002:行2/3/4 = GY-2026-10-0003,行1/5/6/7/8 = GY-CB-STD)
        //   ⇒ 给行2 报工时拿的是行1 的路线,工序校验/不跳序判断全落在**别的行**的工序集上
        //   (正确工序被拒 / 错误工序被放行)。现改为取**本行**(工单行id → 批次兜底)的路线。
        Long repRowId = wantRowId;
        if (repRowId == null) {
            throw new IllegalStateException("报工缺少唯一工单行锚点(请先选择工单号+工单行号),不能" + action);
        }
        List<String> rtRows = repRowId != null
                ? jdbc.queryForList("SELECT ISNULL([工艺路线],N'') FROM dbo.plang WHERE id=?"
                        + " AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL([工艺路线],N'')<>N''", String.class, repRowId)
                : List.of();
        String route = rtRows.isEmpty() ? "" : rtRows.get(0);
        // ── 本行**按量派生**(2026-11-11 按量流转):路线/换算率/已审报工/可加工量全部读
        //    {@link ProcessFlow}(唯一口径),报工闸门与转序、完工判定**同源**。
        //    用户口径(原话)：「第一个工序有500个计划完成量,我就应该有200个报工完成的数量后,
        //    第二个工序就能报工对应的200来源于上一道工序完成的报工数」。
        double rowPlanSl = 0;
        try {
            rowPlanSl = num(jdbc.queryForObject(
                    "SELECT ISNULL(pl_sl,0) FROM dbo.plang WHERE id=?", Double.class, repRowId));
        } catch (Exception ignore) { /* 行不存在:按 0 继续,由落点查询给出可读错误 */ }
        List<ProcessFlow.Step> flow = ProcessFlow.steps(jdbc, wo, repRowId, rowPlanSl, route);
        int opIdx = ProcessFlow.indexOf(flow, op);
        // ① 报工的工序必须在**本行**工艺路线内(未关联路线的历史单不校验,与旧行为一致)
        if (!route.isBlank() && opIdx < 0) {
            throw new IllegalStateException("工序「" + op + "」不在工单 " + wo + " 的工艺路线「" + route + "」内("
                    + String.join("→", flow.stream().map(ProcessFlow.Step::op).toList()) + "),不能报工");
        }
        // ② 不跳序(2026-11-11 由「前道有任意一笔已审报工」改为**按量**):
        //    前道必须真的把量流下来才能报后道。⚠ 不是"前道报满"——前道报 200/计划 500,
        //    后道就能报 200(用户 2026-11-11 口径);上限由下面第 ③ 段「按量封顶」卡住。
        ProcessFlow.Step prevOp = opIdx > 0 ? flow.get(opIdx - 1) : null;
        if (prevOp != null && !prevOp.flowing()) {
            throw new IllegalStateException("前道工序「" + prevOp.op() + "」还没有已审核报工,不能报「" + op
                    + "」(工单路线:" + String.join("→", flow.stream().map(ProcessFlow.Step::op).toList()) + ")");
        }
        if (qty <= 0) throw new IllegalStateException("报工数量必须大于 0");
        // 守卫+落点:plang 未结案行 × plang_pc 排产行
        //   用户口径(2026-10-15)「工单号+工单行号确定当前唯一工单」:报工单**必须**锚到本行。
        //   锚定优先级:① 本单已有 gd_id(重审/再报)② 本单带的**工单行号**(界面已显示该列)
        //   ③ 批次号 ④ 才退回 FIFO(订单行号→批次;历史单兼容)。
        //   ⚠ 原实现只认批次号、否则 FIFO 取第一行 —— 同工单多行同批次时会**认错行**
        //     (把行6 的报工记到行1 头上),这正是用户报障的"同工单号不同行混在一起"。
        Map<String, Object> t;
        try {
            t = jdbc.queryForMap(
                    "SELECT TOP 1 pc.id AS pc_id, pc.[批次号] AS pc_batch, pc.scx AS pc_scx, pc.lb AS pc_lb,"
                            + " p.comm AS comm, p.dm AS dm, ISNULL(p.mc,N'') AS mc, ISNULL(p.gg,N'') AS gg,"
                            + " ISNULL(p.jldw,N'') AS jldw, ISNULL(p.khdm,N'') AS khdm, ISNULL(p.lot_no,N'') AS lot_no,"
                            + " ISNULL(p.pl_sl,0) AS pl_sl, ISNULL(p.od_no,N'') AS od_no, p.od_xc AS od_xc,"
                            + " ISNULL(p.zl,0) AS zl, ISNULL(p.llxz,N'') AS llxz, ISNULL(p.djlx,N'') AS djlx,"
                            + " p.id AS plang_id, p.pl_xc AS pl_xc"
                            + " FROM dbo.plang_pc pc"
                            + " JOIN dbo.plang p ON pc.plang_id = p.id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                            + " WHERE pc.pl_no = ? AND ISNULL(pc.asp_cancel,'N')<>'Y' AND ISNULL(pc.scx,N'')<>N''"
                            + "   AND " + PlangClose.notClosed("p") + ""
                            + "   AND (? IS NULL OR p.id = ?)"                       // ① 本单锚定的行(已有 gd_id / 带行号)
                            + "   AND (? = N'' OR ISNULL(pc.[批次号],N'') = ?)"      // ② 批次
                            + " ORDER BY p.pl_xc, pc.[批次号], p.id",
                    wo, wantRowId, wantRowId, rptBatch, rptBatch);
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            Integer exists = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, wo);
            if (exists == null || exists == 0) throw new IllegalStateException("工单不存在:" + wo);
            // 结案判定同样走 PlangClose(ja=Y 且 入库≥排产,或参考库号段)—— 外部程序乱写 ja 不挡报工
            Integer closed = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dbo.plang p WHERE p.pl_no=? AND ISNULL(p.asp_cancel,'N')<>'Y' AND "
                            + PlangClose.closed("p"),
                    Integer.class, wo);
            if (closed != null && closed > 0) throw new IllegalStateException("工单 " + wo + " 已结案,不能报工");
            throw new IllegalStateException("工单 " + wo + " 未排产,不能报工(先在快速排产排入产线)");
        }
        // ③ 工序维度封顶(2026-11-11 **按量流转**,取代"本道计划量封顶"):
        //   可报上限 = min(本道计划量, 本道**可加工量**) × 1.01
        //   可加工量 = 上一道已审报工折成品 × 本道换算率(首道 = 排产数量 × 本道换算率)
        //   ⇒ 工序1 计划 500 只报 200 时,工序2 最多报 200(报 201 被拒)—— 用户 2026-11-11 口径。
        //   首道的可加工量恒等于计划量 ⇒ 首道封顶与历史口径完全一致(计划量 × 1.01)。
        //   取不到路线/换算率时退回历史口径(本行排产 × 该道换算率),老单行为不变。
        double rowPl = num(t.get("pl_sl"));
        Object rowIdObj = t.get("plang_id");
        Long plangRowId = rowIdObj == null ? null : ((Number) rowIdObj).longValue();
        ProcessFlow.Step curStep = ProcessFlow.stepOf(flow, op);
        double cap;
        double allowed;
        if (curStep != null && curStep.avail() > ProcessFlow.EPS) {
            cap = Math.min(curStep.planQty() > ProcessFlow.EPS ? curStep.planQty() : curStep.avail(), curStep.avail());
            allowed = curStep.reportCap();                       // 已含 1% 容差
        } else {
            Double rowRate = plangRowId == null ? null : jdbc.queryForObject(
                    "SELECT TOP 1 ISNULL(r.换算率,1) FROM dbo.plang p JOIN dbo.bs_route r"
                            + "   ON r.工艺路线编码 = ISNULL(p.[工艺路线],N'') AND r.工序名称 = ? AND ISNULL(r.asp_cancel,'N')<>'Y'"
                            + " WHERE p.id = ?", Double.class, op, plangRowId);
            if (rowRate != null && rowPl > 0) {
                cap = FormingPlan.qty(op, rowPl, rowRate <= 0 ? 1 : rowRate);
            } else {
                cap = processTask.processPlanQty(wo, op);       // 兜底:老口径
                if (cap <= 0) {
                    Double totalPl = jdbc.queryForObject(
                            "SELECT ISNULL(SUM(ISNULL(pl_sl,0)),0) FROM dbo.plang WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y'",
                            Double.class, wo);
                    cap = totalPl == null ? 0 : totalPl;
                }
            }
            allowed = cap * 1.01d;
        }
        // 已报量也按**该行**(锚 scjl.gd_id → plang_pc.plang_id;老数据按批次兜底)统计,与转序一致
        Double opSum = jdbc.queryForObject(
                "SELECT ISNULL(SUM(ISNULL(s.sl,0)),0) FROM dbo.scjl s"
                        + " WHERE s.gldh=? AND s.gxdm=? AND s.id<>? AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.wgzt,'N')='Y'"
                        + "   AND (? IS NULL"
                        + "        OR EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.id = s.gd_id AND pc.plang_id = ?)"
                        + "        OR (ISNULL(s.gd_id,0)=0 AND ISNULL(s.[批次号],N'') = ?))",
                Double.class, wo, op, rowId, plangRowId, plangRowId, t.get("pc_batch"));
        double reported = opSum == null ? 0 : opSum;
        if (cap <= 0 && curStep == null) {
            throw new IllegalStateException("工序[" + op + "]没有有效计划数量,不能报工");
        }
        if (reported + qty > allowed + 0.0001d) {
            // 2026-11-13 用户口径「报工提示文案要简洁明了」(手机端):原来一句话套四层括号
            //   (上限 1200(本道可加工量 1200,来自上一道已审完工折成品 1200),允许至 1212;已报 1100,本次 200),
            //   现场读不懂。改成一眼能算的短句:
            //   报工数量超出可报上限:本道最多可报 100(上限 1200 − 已报 1100),本次 200
            //   后道再补一句「上一道已审完工 1200」说明这个上限是从哪来的(前面卡住的是上一道的实际产出)。
            double left = Math.max(cap - reported, 0);
            String fromDesc = "";
            if (curStep != null && curStep.availBase() < rowPl - ProcessFlow.EPS) {
                fromDesc = ",可加工量 " + trimQty(curStep.avail()) + " 来自上一道已审完工 " + trimQty(curStep.availBase());
            }
            throw new IllegalStateException("报工数量超出可报上限:本道最多可报 " + trimQty(left)
                    + "(上限 " + trimQty(cap) + " − 已报 " + trimQty(reported) + ")" + fromDesc
                    + ",本次 " + trimQty(qty));
        }
        return t;
    }

    /** 审核落库(校验已在 {@link #validateRow} 通过):补 jc_no / 排产镜像 / 锚定 / wgzt=Y。 */
    private void writeComplete(Map<String, Object> t, Integer rowId, String wo, String user) {
        // jc_no 产成品流水(产线--yyMMdd-8位,按 线+日 递增)
        String scx = String.valueOf(t.get("pc_scx"));
        String day = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyMMdd"));
        Integer seq = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.scjl WHERE scx=? AND jc_no LIKE ?", Integer.class,
                scx, scx + "--" + day + "-%");
        String jcNo = scx + "--" + day + "-" + String.format("%08d", (seq == null ? 0 : seq) + 1);
        // 就地完成化:补镜像 + 锚定 + 完工状态(草稿行本来就在 scjl,不另插行)
        // 「工单行号」(2026-10-15):权威行键 gd_id 在此写定,行号随之落库 —— 界面直接显示"哪一行",
        //   同工单号多行/多批次时一眼可辨(此前只有批次号,同天多笔转单批次号相同则分不出)。
        //
        // 🔴 完工时间口径(2026-10-16 用户口径「完工明细里的完工时间要取**当时完成报工那一刻**的时间」):
        //   wgsj 必须写**应用所在机器的本地墙钟** {@code LocalDateTime.now()},**不能再用 GETDATE()**。
        //   根因:SQL Server 跑在 Docker 容器里时容器 TZ=UTC(实测 SYSDATETIMEOFFSET=+00:00),
        //   GETDATE() 比北京时间慢 8 小时 ⇒ 完工明细上显示 09:5x,而现场是 17:5x。
        //   实证(HSDZ_MES,报工单 BG-2026-10-0047):同一行 scjl.asp_time1=17:56:23(应用写入,本地)
        //   而 scjl.wgsj=09:56:39(库写入,UTC),两者本应只差 16 秒。
        //   列类型 scjl.wgsj=datetime,与 asp_time1/asp_time2 同类型,而 asp_time1 一向由
        //   ButtonService 用 {@code LocalDateTime.now()} 绑定写入(库里就是本地墙钟)⇒ 同款写法在这里同样成立,
        //   且本机与服务器(原生 SQL Server,库时钟=本地)两种环境的取值都正确。
        //   asp_time2 同批同源(留痕时间与完工时刻必须是同一把钟)。
        java.time.LocalDateTime doneAt = java.time.LocalDateTime.now();
        jdbc.update("UPDATE dbo.scjl SET"
                        + " comm=?, gd_id=?, tm=?, scx=?, scxmc=?, jbbh=?,"
                        + " wzdm=?, mc=?, gg=?, jldw=?, khdm=?, lot_no=?, pl_sl=?,"
                        + " od_no=?, od_xc=?, zl=?, llxz=?, djlx=?, [批次号]=?, [工单行号]=?,"
                        + " wgzt=N'Y', wgsj=?, jc_no=?, ywman=COALESCE(NULLIF(ywman,''),?),"
                        + " asp_user2=?, asp_time2=?"
                        + " WHERE id=?",
                t.get("comm"), t.get("pc_id"), wo, scx, scx,
                t.get("pc_lb"),
                t.get("dm"), t.get("mc"), t.get("gg"), t.get("jldw"), t.get("khdm"), t.get("lot_no"), t.get("pl_sl"),
                t.get("od_no"), t.get("od_xc"), t.get("zl"), t.get("llxz"), t.get("djlx"), t.get("pc_batch"),
                t.get("pl_xc"),
                doneAt, jcNo, user, user, doneAt, rowId);
    }

    /**
     * 报工单 → **工单行**(plang.id):行级口径的唯一身份(用户口径 2026-10-15
     * 「工单号+工单行号确定当前唯一工单」)。
     *
     * <p>解析顺序(取不到返回 null,调用方退回整单口径 = 旧行为):
     * ① 本单已锚定的 {@code scjl.gd_id}(= plang_pc.id)→ {@code plang_pc.plang_id = plang.id};
     * ② 本单带了批次号 → 按(工单号 + 批次号)找该行(**恰命中 1 行**才认,多行不猜);
     * ③ 都不行 → null。
     */
    private Long resolveRowIdForReport(String wo, String rptBatch) {
        if (wo == null || wo.isBlank()) return null;
        List<Long> anchored = jdbc.queryForList(
                "SELECT TOP 1 pc.plang_id FROM dbo.scjl s JOIN dbo.plang_pc pc ON pc.id = s.gd_id"
                        + " JOIN dbo.plang p ON p.id = pc.plang_id AND ISNULL(p.asp_cancel,'N')<>'Y'"
                        + " WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.gd_id,0) > 0"
                        + " ORDER BY s.id DESC", Long.class, wo);
        if (!anchored.isEmpty() && anchored.get(0) != null) return anchored.get(0);
        if (rptBatch != null && !rptBatch.isBlank()) {
            List<Long> byBatch = jdbc.queryForList(
                    "SELECT id FROM dbo.plang WHERE pl_no=? AND ISNULL([批次号],N'')=?"
                            + " AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", Long.class, wo, rptBatch);
            if (byBatch.size() == 1) return byBatch.get(0);
        }
        return null;
    }

    private static double num(Object o) {
        if (o == null) return 0;
        try { return Double.parseDouble(String.valueOf(o)); } catch (NumberFormatException e) { return 0; }
    }

    /** 数量展示(整数不拖 .0;报错文案用,2026-11-11 按量流转) */
    private static String trimQty(double v) {
        if (Math.abs(v - Math.rint(v)) < 0.00005) return String.valueOf((long) Math.rint(v));
        return java.math.BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
    }
}
