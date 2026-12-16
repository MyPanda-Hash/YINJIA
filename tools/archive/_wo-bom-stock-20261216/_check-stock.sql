-- 只读检查本机两个账套。测试工单 GD-2026-12-0007 的用料按存货编码跨仓、跨批合计。
SET NOCOUNT ON;
SELECT DB_NAME() AS 账套, COUNT(*) AS 迁移记录数, (SELECT COUNT(*) FROM dbo.yj_panel) AS 面板数
  FROM dbo.yj_schema_log;
IF OBJECT_ID(N'dbo.erp_stock_sync_log', N'U') IS NOT NULL
  EXEC sp_executesql N'SELECT COUNT(*) AS 成功同步次数, MAX(结束时间) AS 最后成功时间
    FROM dbo.erp_stock_sync_log WHERE 状态 = N''成功'';';
IF DB_NAME() = N'HSDZ_MES_TEST'
BEGIN
  SELECT wzdm, COUNT(DISTINCT ckdm) AS 仓库数, COUNT(*) AS 结存行数, SUM(yl) AS 现存量
    FROM dbo.kucun
   WHERE ISNULL(asp_cancel,'N') <> 'Y'
     AND wzdm IN (N'A-54-08**TB',N'YJ-SZJH-001',N'YJ-SZJH-002',N'YJ-KBL-012',N'YJ-GL-027',
                  N'YJ-TJHZ-006',N'YJ-YPS-002',N'YJ-ZX-003',N'YJ-SLD-009',N'KG-AJE-A01')
   GROUP BY wzdm ORDER BY wzdm;
END;
