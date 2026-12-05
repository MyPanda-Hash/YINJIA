SET NOCOUNT ON;
SELECT f.panel_code, f.label, f.place, f.seq, f.id
FROM yj_field f
WHERE f.panel_code IN ('PU_ORDER','QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN','SO_ORDER','SALE_OUT','SALE_IN','WO_ORDER','OUTSOURCE_ORDER','OTHER_IN','WORK_ORDER_LIST','MATERIAL_OUT','STOCK_PICK')
ORDER BY f.panel_code, f.seq, f.id;
