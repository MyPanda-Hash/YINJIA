-- 造数(仅测试账套):把这张单的每一行都标成"金蝶已收满" ⇒ 整张单"全部完成"
UPDATE bl_pu_order SET 行未执行数量 = 0 WHERE 单据编号 = N'YJ-20261012-07';
SELECT 单据编号, 行号, 行未执行数量 FROM bl_pu_order WHERE 单据编号 = N'YJ-20261012-07' ORDER BY TRY_CAST(行号 AS int);