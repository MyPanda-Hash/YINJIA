SET NOCOUNT ON;
SELECT N'LOG' AS k, script_name, applied_at FROM yj_schema_log WHERE script_name IN (N'migrate-qc-catalog-spec-20261208.sql', N'migrate-qc-proc-insp-batch-table-20261111.sql');
SELECT N'COUNT' AS k, COUNT(*) AS n FROM yj_schema_log;
