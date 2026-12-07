SELECT script_name, LEFT(content_hash, 10) AS h, applied_at
  FROM yj_schema_log
 WHERE script_name LIKE N'%one-row%' OR script_name LIKE N'%resync%'
 ORDER BY applied_at;
SELECT COUNT(*) AS total FROM yj_schema_log;
