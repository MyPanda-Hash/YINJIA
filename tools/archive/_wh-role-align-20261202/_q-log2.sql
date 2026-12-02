SET NOCOUNT ON; SELECT DB_NAME() AS db, (SELECT COUNT(*) FROM yj_schema_log) AS n_all, (SELECT COUNT(*) FROM yj_schema_log WHERE script_name <> N'migrate-wh-role-align-20261202.sql') AS n_without;
