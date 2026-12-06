SET NOCOUNT ON;

PRINT '== 1) 采购订单行「行未执行数量」(= 生单侧判已完成的唯一依据) 空值分布 ==';
SELECT
  SUM(CASE WHEN o.行未执行数量 IS NULL THEN 1 ELSE 0 END)                         AS 空值行数,
  SUM(CASE WHEN o.行未执行数量 IS NOT NULL AND TRY_CAST(o.行未执行数量 AS float) > 0.000001 THEN 1 ELSE 0 END) AS 未收满行数,
  SUM(CASE WHEN o.行未执行数量 IS NOT NULL AND TRY_CAST(o.行未执行数量 AS float) <= 0.000001 THEN 1 ELSE 0 END) AS 已收满行数,
  COUNT(*) AS 合计
FROM bl_pu_order o
JOIN yj_doc_status s ON s.panel_code = 'PU_ORDER' AND s.doc_no = o.单据编号
WHERE ISNULL(s.canceled, 'N') <> 'Y' AND ISNULL(s.stopped, 'N') <> 'Y';

PRINT '== 2) 同上,按订单年月(group by LEFT(单据编号,11) 近似) ==';
SELECT LEFT(o.单据编号, 11) AS 订单月份,
       COUNT(*) AS 行数,
       SUM(CASE WHEN o.行未执行数量 IS NULL THEN 1 ELSE 0 END) AS 空值行数
FROM bl_pu_order o
JOIN yj_doc_status s ON s.panel_code = 'PU_ORDER' AND s.doc_no = o.单据编号
WHERE ISNULL(s.canceled, 'N') <> 'Y' AND ISNULL(s.stopped, 'N') <> 'Y'
GROUP BY LEFT(o.单据编号, 11)
ORDER BY 1 DESC;

PRINT '== 3) 空值行抽样(最近 20 行,看是不是活跃订单) ==';
SELECT TOP 20 o.单据编号, o.行号, o.物料编码, o.数量, o.行已执行数量, o.行未执行数量, s.shr, s.erp_close_state
FROM bl_pu_order o
JOIN yj_doc_status s ON s.panel_code = 'PU_ORDER' AND s.doc_no = o.单据编号
WHERE o.行未执行数量 IS NULL
  AND ISNULL(s.canceled, 'N') <> 'Y'
ORDER BY o.单据编号 DESC, o.行号;

PRINT '== 4) YJ-20261111-06 全部行(参照:金蝶已超收满的行在 MES 里是什么值) ==';
SELECT 行号, 物料编码, 数量, 行已执行数量, 行未执行数量
FROM bl_pu_order WHERE 单据编号 = N'YJ-20261111-06' ORDER BY 行号;
GO
