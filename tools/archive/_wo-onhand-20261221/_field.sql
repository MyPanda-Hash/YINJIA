-- 只读核对库存明细的显示名和物理列名。
SELECT DB_NAME() AS 账套, f.panel_code, p.panel_name, f.label, f.col_name
FROM dbo.yj_field f JOIN dbo.yj_panel p ON p.panel_code = f.panel_code
WHERE f.panel_code = N'STOCK_DETAIL' AND f.label = N'现存量';

-- 按测试工单的物料编码汇总库存明细，与展开行逐项核对。
IF DB_NAME() = N'HSDZ_MES_TEST'
  SELECT x.编码, ISNULL(SUM(v.现存量), 0) AS 全仓现存量
  FROM (VALUES (N'A-54-08**TB'), (N'YJ-SZJH-001'), (N'YJ-SZJH-002'), (N'YJ-KBL-012'),
               (N'YJ-GL-027'), (N'YJ-TJHZ-006'), (N'YJ-YPS-002'), (N'YJ-ZX-003'), (N'YJ-SLD-009')) x(编码)
  LEFT JOIN dbo.v_stock_kucun v ON v.存货编码 = x.编码
  GROUP BY x.编码 ORDER BY x.编码;
