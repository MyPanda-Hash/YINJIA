SET NOCOUNT ON;
SELECT N'【A 字段必填】' AS k, place, label, col_name, [required], visible, hidden, editable
FROM dbo.yj_field WHERE panel_code = N'QC_INSP' AND [required] = 1 ORDER BY place, seq;

SELECT N'【B 单头(需看空值)】' AS k, h.* FROM dbo.qc_insp h
WHERE h.单据编号 IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002');
