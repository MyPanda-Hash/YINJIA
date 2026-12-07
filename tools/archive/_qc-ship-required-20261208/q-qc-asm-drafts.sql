SET NOCOUNT ON;
SELECT h.单据编号, s.saved, s.pending, s.archived, ISNULL(s.canceled,'N') AS canceled,
       ISNULL(h.总结论,N'') AS 总结论, ISNULL(h.处理方式,N'') AS 处理方式,
       (SELECT COUNT(*) FROM qc_asm_insp_detail d WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y') AS 行数
FROM qc_asm_insp_head h
LEFT JOIN yj_doc_status s ON s.panel_code=N'QC_ASM_INSP' AND s.doc_no=h.单据编号
WHERE ISNULL(h.asp_cancel,'N')<>'Y'
ORDER BY h.asp_time1 DESC;
