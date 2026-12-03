SET NOCOUNT ON;
DECLARE @no nvarchar(60) = N'IJ-2026-99-0001';
DELETE FROM dbo.qc_insp_detail WHERE 单据编号 = @no; PRINT N'明细删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.qc_insp        WHERE 单据编号 = @no; PRINT N'单头删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.yj_doc_status  WHERE panel_code = N'QC_INSP' AND doc_no = @no; PRINT N'状态删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
DELETE FROM dbo.form_flow_link WHERE (source_panel_code=N'QC_INSP' AND source_form_no=@no)
                              OR (target_panel_code=N'QC_INSP' AND target_form_no=@no); PRINT N'链路删除 ' + CAST(@@ROWCOUNT AS nvarchar(10));
SELECT (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号=@no) AS 残留单头,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE 单据编号=@no) AS 残留明细,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no=@no) AS 残留状态;
