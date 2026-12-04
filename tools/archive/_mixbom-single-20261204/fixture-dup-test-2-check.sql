SELECT b.单据编号, b.烧结类型, b.来源单号, b.版本号,
       ISNULL((SELECT TOP 1 s.canceled FROM dbo.yj_doc_status s WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号),'N') AS 已作废,
       (SELECT TOP 1 s.cancel_by FROM dbo.yj_doc_status s WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号) AS 作废人
  FROM dbo.bs_mix_bom b WHERE b.产品编号 = N'ZZ-DEDUP-TEST' ORDER BY b.单据编号;

