SET NOCOUNT ON;
PRINT '--- rd_change_head NOT NULL 无默认 列 ---';
SELECT c.name, ty.name AS type FROM sys.columns c JOIN sys.types ty ON ty.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('rd_change_head') AND c.is_nullable=0 AND c.is_identity=0
  AND NOT EXISTS (SELECT 1 FROM sys.default_constraints dc WHERE dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id);
PRINT '--- rd_change_detail NOT NULL 无默认 列 ---';
SELECT c.name, ty.name AS type FROM sys.columns c JOIN sys.types ty ON ty.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('rd_change_detail') AND c.is_nullable=0 AND c.is_identity=0
  AND NOT EXISTS (SELECT 1 FROM sys.default_constraints dc WHERE dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id);
PRINT '--- rd_change_detail 全部列 ---';
SELECT c.name, ty.name AS type, c.is_nullable FROM sys.columns c JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('rd_change_detail') ORDER BY c.column_id;
PRINT '--- 现存 RD_CHANGE 单据数 ---';
SELECT COUNT(*) AS heads FROM rd_change_head; SELECT COUNT(*) AS details FROM rd_change_detail;
