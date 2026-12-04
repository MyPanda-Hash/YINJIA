SELECT b.单据编号, ISNULL((SELECT TOP 1 s.canceled FROM dbo.yj_doc_status s WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号),'N') AS 已作废
  FROM dbo.bs_mix_bom b WHERE b.产品编号 = N'ZZ-DEDUP-TEST' ORDER BY b.单据编号;
PRINT '== 清理夹具 ==';
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 IN (N'MIX-DEDUP-OLD', N'MIX-DEDUP-NEW');
DELETE FROM dbo.yj_doc_status WHERE doc_no IN (N'MIX-DEDUP-OLD', N'MIX-DEDUP-NEW', N'FIX-SINTER-OLD', N'FIX-SINTER-NEW');
SELECT (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 产品编号=N'ZZ-DEDUP-TEST') AS 残留清单,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no LIKE N'%DEDUP%' OR doc_no LIKE N'FIX-SINTER%') AS 残留状态;

