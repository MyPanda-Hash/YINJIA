SET NOCOUNT ON;
SELECT s.panel_code, s.doc_no, s.shr, s.pending, s.archived, s.canceled
  FROM yj_doc_status s
 WHERE s.doc_no IN (N'IJ-2026-09-0134', N'JYSJ-2026-09-0024', N'IJ-2026-09-0135', N'JYSJ-2026-09-0026');
GO
