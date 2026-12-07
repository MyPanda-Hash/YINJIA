/* ============================================================================
 * migrate-qc-catalog-clean-voided-20261207.sql —— 清理「挂靠检验单已作废」的待检验目录行
 * ----------------------------------------------------------------------------
 * 用户报障(2026-12-07,附现场截图):
 *   「这一行两张单据显示为已作废,但是这一行却无法删除;点击进去查看这两个单据也是提示
 *     单据已经作废不在这个单据列表中。」
 *   现场:待检验目录一行(鑫恒 80-250 / 20261106 / 90000kg / 正在检验中),挂靠
 *   IJ-2026-11-0002(已作废)与 JYSJ-2026-11-0011(已作废)。
 *
 * 根因(两层,本脚本只做数据层,代码层同提交):
 *   ① 单据作废只写 yj_doc_status.canceled='Y'(见 ButtonService.voidDoc),qc_catalog_detail
 *      里的目录行不会跟着清 —— 于是「正在检验中」一直挂着;
 *   ② 旧删除守卫 QcCatalogService.assertNoLinkedDocs 判「挂靠单据还在」时只看业务表
 *      asp_cancel(作废单仍是 'N')⇒ 把已作废单据当成仍挂靠,拒绝删除 ⇒ 目录行永久删不掉。
 *   代码层已修:作废检验单/检验数据记录时自动软删对应目录行;守卫改为「业务行在 且 状态表未作废」。
 *   本脚本负责把**已经积压**的这类行一次性软删(用户现场那一行部署后即消失)。
 *
 * 口径(窄且可解释):
 *   · 只动 ISNULL(asp_cancel,'N')<>'Y' 且 检验状态<>'已完成检验' 的**待检验**行;
 *   · 只清「挂靠检验单已作废」的行 —— 判据与 docStatusOf 同口径:
 *       yj_doc_status(QC_INSP, 检验单号).canceled='Y'  或  qc_insp.单据编号 且 asp_cancel='Y';
 *   · 不碰已完成检验的历史行(弃审前必须先在明细表「取消完成」,历史不能被本脚本吞掉);
 *   · 不碰只作废了「检验数据记录」、检验单仍活着的行(检验还在进行,只是报告废了,留给人处理)。
 *
 * 幂等:UPDATE 带 asp_cancel<>'Y' 条件,重跑不再命中;末尾自检。
 * 两账套都执行:HSDZ_MES → HSDZ_MES_TEST。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-qc-catalog-clean-voided-20261207 ==';

/* ① 清理 */
UPDATE d
   SET d.asp_cancel = 'Y',
       d.asp_user2 = N'migration',
       d.asp_time2 = GETDATE()
  FROM dbo.qc_catalog_detail d
 WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
   AND ISNULL(d.检验状态, N'') <> N'已完成检验'
   AND ISNULL(d.检验单号, N'') <> N''
   AND (
        EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                 WHERE s.panel_code = N'QC_INSP' AND s.doc_no = d.检验单号
                   AND ISNULL(s.canceled, 'N') = 'Y')
     OR EXISTS (SELECT 1 FROM dbo.qc_insp i
                 WHERE i.单据编号 = d.检验单号 AND ISNULL(i.asp_cancel, 'N') = 'Y')
   );
PRINT N'[清理] 挂靠检验单已作废的待检验目录行: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ② 自检:不应再有「检验单已作废 + 待检验」的活行 */
DECLARE @bad int = 0;
SELECT @bad = COUNT(*)
  FROM dbo.qc_catalog_detail d
 WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
   AND ISNULL(d.检验状态, N'') <> N'已完成检验'
   AND ISNULL(d.检验单号, N'') <> N''
   AND (
        EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                 WHERE s.panel_code = N'QC_INSP' AND s.doc_no = d.检验单号
                   AND ISNULL(s.canceled, 'N') = 'Y')
     OR EXISTS (SELECT 1 FROM dbo.qc_insp i
                 WHERE i.单据编号 = d.检验单号 AND ISNULL(i.asp_cancel, 'N') = 'Y')
   );
IF @bad > 0 RAISERROR(N'待检验目录清理自检失败:仍残留 %d 行挂靠已作废检验单的待检验行', 16, 1, @bad);
ELSE PRINT N'[OK] 待检验目录已无挂靠「已作废检验单」的待检验行';
GO

/* ③ 现状输出(核对用) */
SELECT N'待检验目录活行' AS 项, COUNT(*) AS 值
  FROM dbo.qc_catalog_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'其中已完成检验', COUNT(*)
  FROM dbo.qc_catalog_detail
 WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(检验状态, N'') = N'已完成检验'
UNION ALL
SELECT N'其中待检验', COUNT(*)
  FROM dbo.qc_catalog_detail
 WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(检验状态, N'') <> N'已完成检验';
GO
