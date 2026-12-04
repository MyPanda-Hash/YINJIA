SELECT TOP 10 h.单据编号, h.单据日期, h.供应商, h.总数量, h.不合格品数量, h.不合格品比例, h.检验数据记录单号,
       ISNULL(s.canceled,'N') AS canceled, s.pending, s.shr
FROM qc_tc_in h LEFT JOIN yj_doc_status s ON s.panel_code='QC_TC_IN' AND s.doc_no=h.单据编号
WHERE ISNULL(h.asp_cancel,'N')<>'Y' ORDER BY h.单据编号 DESC
