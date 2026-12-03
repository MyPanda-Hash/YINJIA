SELECT TOP 15 h.单据编号, h.单据日期, h.产品名称, h.不合格品数量, h.不合格品比例, h.编制人, h.申请人,
  ISNULL(s.canceled,'N') AS canceled, ISNULL(s.pending,'N') AS pending, ISNULL(s.shr,'') AS shr, ISNULL(h.单据状态,'') AS st
FROM qc_tc_in h LEFT JOIN yj_doc_status s ON s.panel_code='QC_TC_IN' AND s.doc_no=h.单据编号
WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
ORDER BY CASE WHEN ISNULL(s.shr,'')='' THEN 0 ELSE 1 END, h.单据编号 DESC
