SELECT c.name AS col, t.name AS typ, c.max_length, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('dbo.wo_pick_return') ORDER BY c.column_id;

SELECT c.name AS col, t.name AS typ, c.max_length, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('dbo.wo_pick_batch') ORDER BY c.column_id;

SELECT c.name AS col FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.plang') ORDER BY c.column_id;

SELECT c.name AS col FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.bd_material_out') ORDER BY c.column_id;

SELECT TOP 5 id,工单号,工单行号,领料类型,状态,领料单号,物料项数,已领项数,领料部门名称 FROM dbo.wo_pick_doc ORDER BY id DESC;

SELECT TOP 10 id, 领料单号, 工单号, 工单行号, 物料编码, 退料数量, 退料单号, asp_cancel FROM dbo.wo_pick_return ORDER BY id DESC;
