SELECT DB_NAME() AS db,
       CASE WHEN COL_LENGTH(N'dbo.qc_asm_insp_detail', N'检验结果') IS NULL THEN N'缺' ELSE N'有' END AS 检验结果列,
       (SELECT COUNT(*) FROM yj_schema_log WHERE script_name = N'migrate-qc-insp-detail-one-row-restore-20261207.sql') AS restore已记账,
       (SELECT COUNT(*) FROM yj_schema_log WHERE script_name = N'migrate-qc-insp-detail-panels-resync-20261207.sql') AS resync已记账;
