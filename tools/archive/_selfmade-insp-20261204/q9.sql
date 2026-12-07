SELECT label, data_type, dict_sql FROM yj_field WHERE panel_code=N'FINISH_IN' AND label IN (N'业务类型',N'入库类别');
SELECT '--- 现有值' AS x;
SELECT TOP 5 业务类型, 入库类别, COUNT(*) AS n FROM bd_finish_in GROUP BY 业务类型, 入库类别;
