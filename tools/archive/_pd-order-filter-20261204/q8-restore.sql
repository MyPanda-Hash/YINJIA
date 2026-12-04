-- 还原造数(仅测试账套):这张单的行未执行数量原本整列为 NULL
UPDATE bl_pu_order SET 行未执行数量 = NULL WHERE 单据编号 = N'YJ-20261012-07';
SELECT 单据编号, 行号, 行未执行数量 FROM bl_pu_order WHERE 单据编号 = N'YJ-20261012-07' ORDER BY TRY_CAST(行号 AS int);
SELECT COUNT(*) AS 非空行未执行数量 FROM bl_pu_order WHERE 行未执行数量 IS NOT NULL;