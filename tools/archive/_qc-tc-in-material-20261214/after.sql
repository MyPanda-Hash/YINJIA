SELECT DB_NAME(),COUNT(*),COUNT(NULLIF(t.物料编码,N'')),COUNT(NULLIF(r.物料编码,N'')),SUM(CASE WHEN r.物料编码<>N'' AND ISNULL(t.物料编码,N'')<>r.物料编码 THEN 1 ELSE 0 END) FROM qc_tc_in t LEFT JOIN qc_insp_rec r ON r.单据编号=t.检验数据记录单号 WHERE ISNULL(t.asp_cancel,'N')<>'Y';
SELECT 单据编号,物料编码 FROM qc_tc_in WHERE 物料编码 IS NOT NULL;
SELECT label,col_name,place,seq FROM yj_field WHERE panel_code=N'QC_TC_IN' AND label=N'物料编码';
