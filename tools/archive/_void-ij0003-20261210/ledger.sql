SET NOCOUNT ON;
MERGE yj_schema_log AS t
USING (SELECT N'migrate-qc-catalog-deadlink-20261211.sql' AS script_name,
              '99477af1882c6f8a5e6ca7284e6b09377d323410ef87eeb6588135ed2abebfb8' AS content_hash) AS s
   ON t.script_name = s.script_name
WHEN MATCHED THEN UPDATE SET content_hash = s.content_hash, applied_at = SYSDATETIME()
WHEN NOT MATCHED THEN INSERT (script_name, content_hash) VALUES (s.script_name, s.content_hash);
SELECT script_name, content_hash, applied_at FROM yj_schema_log WHERE script_name = N'migrate-qc-catalog-deadlink-20261211.sql';
