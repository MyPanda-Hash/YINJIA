IF NOT EXISTS (SELECT 1 FROM yj_schema_log WHERE script_name = N'migrate-qc-insp-detail-one-row-restore-20261207.sql')
    INSERT INTO yj_schema_log (script_name, content_hash)
    VALUES (N'migrate-qc-insp-detail-one-row-restore-20261207.sql', N'd134da10096065baa1faad00f31186779f164eccaf4aa650b5b1f751c07b4152');
ELSE
    UPDATE yj_schema_log SET content_hash = N'd134da10096065baa1faad00f31186779f164eccaf4aa650b5b1f751c07b4152', applied_at = SYSDATETIME()
     WHERE script_name = N'migrate-qc-insp-detail-one-row-restore-20261207.sql';

SELECT script_name, LEFT(content_hash, 10) AS h, applied_at FROM yj_schema_log
 WHERE script_name LIKE N'%qc-insp-detail%' ORDER BY applied_at;
