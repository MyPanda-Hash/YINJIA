SET NOCOUNT ON;
SELECT 'F' AS t, panel_code, label, col_name, place, seq, visible, hidden, required
FROM yj_field
WHERE panel_code IN ('QC_RECV','QC_INSP','PURCHASE_IN')
  AND (label LIKE N'%仓库%' OR label LIKE N'%仓位%')
ORDER BY panel_code, place, seq;
