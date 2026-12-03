SET NOCOUNT ON;
SELECT N'【检验数据记录 与 检验单/暂收单 的对应】' AS k, r.单据编号, r.物料编码, r.来料检验单号, r.物料批次,
       r.检验日期, r.asp_cancel, r.asp_user1, r.asp_time1, r.asp_user2, r.asp_time2,
       ISNULL(s.canceled,N'-') AS 状态作废, s.shr AS 审核人, s.pending, s.update_at
FROM dbo.qc_insp_rec r
LEFT JOIN dbo.yj_doc_status s ON s.panel_code = N'QC_INSP_REC' AND s.doc_no = r.单据编号
WHERE r.来料检验单号 IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002')
   OR r.单据编号 IN (N'JYSJ-2026-11-0011', N'JYSJ-2026-11-0029')
ORDER BY r.单据编号;

SELECT N'【目录行】' AS k, c.检验单号, c.物料编码, c.是否合格, c.asp_cancel, c.asp_user1, c.asp_time2
FROM dbo.qc_catalog_detail c
WHERE c.检验单号 IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002') ORDER BY c.id;
