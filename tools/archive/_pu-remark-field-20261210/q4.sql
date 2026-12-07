SET NOCOUNT ON;
PRINT N'== 1) yj_field 结构(有哪些列/非空/默认值) ==';
SELECT c.column_id, c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空,
       OBJECT_DEFINITION(c.default_object_id) AS 默认值
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.yj_field')
ORDER BY c.column_id;

PRINT N'== 2) yj_field 上的索引/唯一约束(判断能否重复插「备注」) ==';
SELECT i.name AS 索引名, i.is_unique AS 唯一, i.is_primary_key AS 主键,
       STUFF((SELECT N',' + c2.name FROM sys.index_columns ic2
              JOIN sys.columns c2 ON c2.object_id = ic2.object_id AND c2.column_id = ic2.column_id
              WHERE ic2.object_id = i.object_id AND ic2.index_id = i.index_id
              ORDER BY ic2.key_ordinal FOR XML PATH('')), 1, 1, N'') AS 列
FROM sys.indexes i WHERE i.object_id = OBJECT_ID(N'dbo.yj_field') AND i.name IS NOT NULL;

PRINT N'== 3) 现役明细 seq 空位(PU_ORDER / SUPPLIER_PU_ORDER) ==';
SELECT panel_code, place, MIN(seq) AS 最小seq, MAX(seq) AS 最大seq,
       SUM(CASE WHEN seq = 960 THEN 1 ELSE 0 END) AS seq960行数, COUNT(*) AS 总行数
FROM yj_field WHERE panel_code IN (N'PU_ORDER', N'SUPPLIER_PU_ORDER')
GROUP BY panel_code, place ORDER BY panel_code, place;

PRINT N'== 4) 有没有别的面板已经这么干(同一面板同 col_name 既 header 又 detail) ==';
SELECT TOP 15 panel_code, col_name, COUNT(*) AS 行数,
       STUFF((SELECT N',' + f2.place FROM yj_field f2
              WHERE f2.panel_code = f1.panel_code AND f2.col_name = f1.col_name
              ORDER BY f2.place FOR XML PATH('')), 1, 1, N'') AS places
FROM yj_field f1
WHERE place IN (N'header', N'detail')
GROUP BY panel_code, col_name
HAVING COUNT(*) > 1
ORDER BY panel_code;

PRINT N'== 5) 已有译名: 备注 / 行备注 ==';
SELECT scope, ref_key, locale, text, source FROM yj_translation
WHERE scope = N'field' AND ref_key IN (N'备注', N'行备注') ORDER BY ref_key, locale;
