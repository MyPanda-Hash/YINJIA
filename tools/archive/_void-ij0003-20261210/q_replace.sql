SET NOCOUNT ON;
SELECT 'CAT_ALL' AS 段, id, 物料编码, 批次号, 检验状态, 是否合格, 检验单号, 检验数据记录单号, asp_cancel
FROM qc_catalog_detail WHERE 物料编码 IN ('YJ-YKRS-008','YJ-XH-002') AND 批次号 IN ('20261201','20261109') ORDER BY id;
SELECT 'REC_OF_IJ0011' AS 段, 单据编号, 物料编码, 来料检验单号, 检验结论, asp_cancel FROM qc_insp_rec WHERE 来料检验单号='IJ-2026-11-0004';
SELECT 'PI_COLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('bd_purchase_in') ORDER BY c.column_id;
SELECT 'PI_FOR_SL' AS 段, b.单据编号, b.asp_cancel, b.来源单号, COUNT(d.id) AS 行数 FROM bd_purchase_in b LEFT JOIN bl_purchase_in d ON d.单据编号=b.单据编号 WHERE b.来源单号 IN ('SL-2026-12-0006','IJ-2026-12-0001') GROUP BY b.单据编号, b.asp_cancel, b.来源单号;
