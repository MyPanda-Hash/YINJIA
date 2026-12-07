SELECT script_name, LEFT(content_hash, 10) AS hash10, applied_at
  FROM yj_schema_log
 WHERE script_name LIKE N'%qc-insp-detail%' OR script_name LIKE N'%qc-ship-detail%'
 ORDER BY applied_at;
