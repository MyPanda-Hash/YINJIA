SET NOCOUNT ON;
PRINT '--- yj_schema_log 行数 ---';
SELECT COUNT(*) AS 行数 FROM yj_schema_log;
INSERT INTO yj_schema_log (script_name, content_hash) SELECT N'migrate-asm-bom-semi-code-20261208.sql', 'c86633a923de19d7017512482114b9605c31298b0d451b43ddced99a0d8d7847' WHERE NOT EXISTS (SELECT 1 FROM yj_schema_log WHERE script_name = N'migrate-asm-bom-semi-code-20261208.sql');
SELECT script_name, content_hash, applied_at FROM yj_schema_log WHERE script_name = N'migrate-asm-bom-semi-code-20261208.sql';
SELECT COUNT(*) AS 新行数 FROM yj_schema_log;
