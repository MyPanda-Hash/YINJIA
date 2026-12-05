SET NOCOUNT ON;
SELECT N'REQ' AS k, r.session_id, r.status, r.command, r.wait_time, r.wait_type, r.blocking_session_id, DB_NAME(r.database_id) AS db, LEFT(t.text, 120) AS txt
  FROM sys.dm_exec_requests r CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
 WHERE r.session_id <> @@SPID;
SELECT N'LOCK' AS k, resource_type, DB_NAME(resource_database_id) AS db, COUNT(*) AS n FROM sys.dm_tran_locks GROUP BY resource_type, resource_database_id;
