SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000, N'only HSDZ_MES_TEST', 1;
DECLARE @no nvarchar(60) = N'ZL-2026-12-0005';
DELETE FROM yj_attachment WHERE panel_code = N'RD_SELFMADE' AND doc_no = @no;
DELETE FROM rd_selfmade_detail WHERE 单据编号 = @no;
DELETE FROM rd_selfmade_head WHERE 单据编号 = @no;
DELETE FROM yj_doc_status WHERE panel_code = N'RD_SELFMADE' AND doc_no = @no;
DELETE FROM qc_self_insp_rec_detail WHERE 单据编号 IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM yj_doc_status WHERE panel_code = N'QC_SELF_INSP_REC' AND doc_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM yj_form_approval WHERE form_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = @no);
DELETE FROM qc_self_insp_rec WHERE 来源单号 = @no;
SELECT (SELECT COUNT(*) FROM rd_selfmade_head WHERE 单据编号=@no) AS head,
       (SELECT COUNT(*) FROM rd_selfmade_detail WHERE 单据编号=@no) AS detail,
       (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no=@no) AS status,
       (SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号=@no) AS qcrec;
