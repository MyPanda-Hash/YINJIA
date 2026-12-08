SET NOCOUNT ON;
DELETE FROM dbo.rd_mold_proc_detail WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.rd_mold_proc_head WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.yj_doc_status WHERE panel_code='RD_MOLD_PROC' AND doc_no=N'ZZ-MP-OVERAGE-TEST';
DELETE FROM dbo.bs_mix_bom WHERE 单据编号=N'ZZ-MIX-OVERAGE-TEST-01';
DELETE FROM dbo.yj_doc_status WHERE panel_code='MIX_BOM' AND doc_no=N'ZZ-MIX-OVERAGE-TEST-01';
SELECT (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号 LIKE N'ZZ-MIX-OVERAGE-TEST%') AS mix_rows,
       (SELECT COUNT(*) FROM dbo.rd_mold_proc_head WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST') AS head_rows,
       (SELECT COUNT(*) FROM dbo.rd_mold_proc_detail WHERE 单据编号=N'ZZ-MP-OVERAGE-TEST') AS line_rows,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no LIKE N'ZZ-%-OVERAGE-TEST%') AS status_rows;
GO
