SET NOCOUNT ON;
DELETE FROM dbo.scjl WHERE [报工单号] = N'BG-2026-12-0001';
DELETE FROM dbo.yj_form_approval WHERE panel_code = N'WO_REPORT' AND form_no = N'BG-2026-12-0001';
DELETE FROM dbo.yj_doc_status WHERE panel_code = N'WO_REPORT' AND doc_no = N'BG-2026-12-0001';
SELECT (SELECT COUNT(*) FROM dbo.scjl WHERE [报工单号] = N'BG-2026-12-0001') AS scjl_left,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code = N'WO_REPORT' AND doc_no = N'BG-2026-12-0001') AS status_left;
