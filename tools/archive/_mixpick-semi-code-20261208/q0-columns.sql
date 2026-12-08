SET NOCOUNT ON;
PRINT '=== plang columns ===';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.plang') ORDER BY c.column_id;
PRINT '=== bs_mix_bom columns ===';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.bs_mix_bom') ORDER BY c.column_id;
PRINT '=== bs_asm_bom columns ===';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.bs_asm_bom') ORDER BY c.column_id;
PRINT '=== wo_bom columns ===';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.wo_bom') ORDER BY c.column_id;
