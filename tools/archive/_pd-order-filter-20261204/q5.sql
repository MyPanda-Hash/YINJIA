SELECT TOP 12 单据编号, COUNT(*) AS 行数,
       SUM(CASE WHEN ISNULL(行未执行数量,0) > 0 THEN 1 ELSE 0 END) AS 未入库行,
       MIN(行未执行数量) AS 最小未入库, MAX(行未执行数量) AS 最大未入库
FROM bl_pu_order
WHERE ISNULL(asp_cancel,'N') <> 'Y'
GROUP BY 单据编号
HAVING SUM(CASE WHEN 行未执行数量 IS NULL THEN 1 ELSE 0 END) = 0
   AND SUM(CASE WHEN ISNULL(行未执行数量,0) > 0 THEN 1 ELSE 0 END) = COUNT(*)
ORDER BY 单据编号 DESC;