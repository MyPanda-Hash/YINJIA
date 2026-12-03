-- 造数(仅测试账套,与上一步同一张单):只把 1/2 行标成收满,第 3 行还有未入库 ⇒ 这张单"部分完成",仍应可选
UPDATE bl_pu_order SET 行未执行数量 = CASE WHEN 行号 IN (N'1', N'2') THEN 0 ELSE 500 END
WHERE 单据编号 = N'YJ-20261012-07';
SELECT 单据编号, 行号, 行未执行数量 FROM bl_pu_order WHERE 单据编号 = N'YJ-20261012-07' ORDER BY TRY_CAST(行号 AS int);