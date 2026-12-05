SET NOCOUNT ON;

PRINT '== A) 采购订单面板「金蝶未入库数量 / 金蝶已入库数量」字段定义(可见性决定生单侧取不取得到) ==';
SELECT id, panel_code, label, col_name, seq, place, visible, hidden, data_type
FROM yj_field
WHERE panel_code IN (N'PU_ORDER', N'SUPPLIER_PU_ORDER')
  AND label IN (N'金蝶未入库数量', N'金蝶已入库数量', N'行未执行数量', N'行已执行数量')
ORDER BY panel_code, seq;

PRINT '== B) bl_pu_order 行未执行数量 的空值分布(空 ⇒ kdDone 返回 null ⇒ 永不判已完成) ==';
SELECT COUNT(*) AS 总行数,
       COUNT(CASE WHEN 行未执行数量 IS NULL THEN 1 END) AS 空值行数,
       COUNT(CASE WHEN 行未执行数量 = N'' THEN 1 END) AS 空串行数,
       COUNT(CASE WHEN TRY_CAST(行未执行数量 AS float) > 0.000001 THEN 1 END) AS 未收满行数,
       COUNT(CASE WHEN TRY_CAST(行未执行数量 AS float) <= 0.000001 THEN 1 END) AS 已收满行数
FROM bl_pu_order;

PRINT '== C) 单据级已完成(erp_close_state=S)但仍有未收满行 —— 普遍性 ==';
WITH done AS (
  SELECT s.doc_no
  FROM yj_doc_status s
  WHERE s.panel_code = 'PU_ORDER'
    AND s.erp_close_state = 'S'
    AND ISNULL(s.canceled, 'N') <> 'Y'
    AND ISNULL(s.stopped, 'N') <> 'Y'
)
SELECT COUNT(DISTINCT d.doc_no) AS 已完成单总数,
       COUNT(DISTINCT CASE WHEN TRY_CAST(o.行未执行数量 AS float) > 0.000001 THEN d.doc_no END) AS 其中仍有可收行的单数
FROM done d
LEFT JOIN bl_pu_order o ON o.单据编号 = d.doc_no;

PRINT '== D) 抽样:已完成单里仍未收满的前 15 行 ==';
WITH done AS (
  SELECT TOP 500 s.doc_no
  FROM yj_doc_status s
  WHERE s.panel_code = 'PU_ORDER'
    AND s.erp_close_state = 'S'
    AND ISNULL(s.canceled, 'N') <> 'Y'
    AND ISNULL(s.stopped, 'N') <> 'Y'
)
SELECT TOP 15 o.单据编号, o.行号, o.物料编码, o.数量, o.行已执行数量, o.行未执行数量
FROM done d
JOIN bl_pu_order o ON o.单据编号 = d.doc_no
WHERE TRY_CAST(o.行未执行数量 AS float) > 0.000001
ORDER BY TRY_CAST(o.行未执行数量 AS float) DESC;
GO
