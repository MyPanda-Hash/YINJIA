SET NOCOUNT ON;
SELECT N'TRANS' AS k, scope, ref_key, locale, text FROM yj_translation WHERE ref_key=N'规格型号' ORDER BY locale;
SELECT N'FIELDS' AS k, panel_code, col_name, seq FROM yj_field WHERE col_name=N'规格型号' ORDER BY panel_code;
SELECT N'CAT_SPEC_FILL' AS k, COUNT(*) AS rows_total, SUM(CASE WHEN ISNULL(d.规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS from_insp, SUM(CASE WHEN ISNULL(d.规格型号,N'')=N'' AND ISNULL(v.规格型号,N'')<>N'' THEN 1 ELSE 0 END) AS from_inv FROM qc_catalog_detail c LEFT JOIN qc_insp_detail d ON d.单据编号=c.检验单号 AND d.物料编码=c.物料编码 AND ISNULL(d.asp_cancel,'N')<>'Y' LEFT JOIN bs_inv v ON v.存货编码=c.物料编码 WHERE ISNULL(c.asp_cancel,'N')<>'Y';
