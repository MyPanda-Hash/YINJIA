/* 清理「自制料数量」UI 验证造的单据（只允许测试账套）
   selfmade: head/detail/status；保存时自动出的 QC_SELF_INSP_REC 草稿 + 其状态行。 */
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
    THROW 51000, N'本脚本只允许在 HSDZ_MES_TEST 执行', 1;

DECLARE @no nvarchar(60) = N'ZL-2026-12-0004';

DELETE FROM yj_attachment
 WHERE panel_code = N'RD_SELFMADE' AND doc_no = @no;
DELETE FROM rd_selfmade_detail WHERE 单据编号 = @no;
DELETE FROM rd_selfmade_head   WHERE 单据编号 = @no;
DELETE FROM yj_doc_status      WHERE panel_code = N'RD_SELFMADE' AND doc_no = @no;

DELETE FROM qc_self_insp_rec_detail
 WHERE 单据编号 IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM yj_doc_status
 WHERE panel_code = N'QC_SELF_INSP_REC'
   AND doc_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM yj_form_approval
 WHERE form_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM qc_self_insp_rec WHERE 来源单号 = @no;

PRINT N'== 清理后残留(应全 0) ==';
SELECT
  (SELECT COUNT(*) FROM rd_selfmade_head WHERE 单据编号 = @no) AS selfmade_head,
  (SELECT COUNT(*) FROM rd_selfmade_detail WHERE 单据编号 = @no) AS selfmade_detail,
  (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no = @no) AS selfmade_status,
  (SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号 = @no) AS qc_rec,
  (SELECT COUNT(*) FROM yj_attachment WHERE panel_code = N'RD_SELFMADE' AND doc_no = @no) AS attach;
