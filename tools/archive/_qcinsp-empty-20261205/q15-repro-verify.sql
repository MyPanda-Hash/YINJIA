SET NOCOUNT ON;
SELECT N'【复现结果】' AS k, h.单据编号, h.asp_user2 AS 头最后写人, h.asp_time2 AS 头最后写时间,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号=h.单据编号) AS 明细总行,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,N'N')<>N'Y') AS 有效行
FROM dbo.qc_insp h WHERE h.单据编号 = N'IJ-2026-99-0001';

SELECT N'【明细行两个戳】' AS k, id, 物料编码, 送检数量, 合格数量, asp_cancel,
       asp_user1, asp_time1, asp_user2, asp_time2
FROM dbo.qc_insp_detail WHERE 单据编号 = N'IJ-2026-99-0001';

SELECT N'【状态行】' AS k, doc_no, saved, canceled, pending, update_at FROM dbo.yj_doc_status
WHERE panel_code=N'QC_INSP' AND doc_no = N'IJ-2026-99-0001';
