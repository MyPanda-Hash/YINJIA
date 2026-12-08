SELECT script_name, LEFT(content_hash, 12) AS hash12, applied_at
  FROM yj_schema_log
 WHERE applied_at >= '2026-12-06'
 ORDER BY applied_at;
