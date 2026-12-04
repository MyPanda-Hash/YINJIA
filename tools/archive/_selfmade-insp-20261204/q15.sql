WITH k AS (
  SELECT N'FINISH_IN' AS p, N'产品编码' AS label, N'bl_finish_in' AS tbl UNION ALL
  SELECT N'FINISH_IN', N'产品名称', N'bl_finish_in' UNION ALL
  SELECT N'FINISH_IN', N'规格型号', N'bl_finish_in' UNION ALL
  SELECT N'FINISH_IN', N'批次号', N'bl_finish_in' UNION ALL
  SELECT N'FINISH_IN', N'实收数量', N'bl_finish_in' UNION ALL
  SELECT N'FINISH_IN', N'计量单位', N'bl_finish_in'
)
SELECT k.p, k.label, f.col_name,
       CASE WHEN c.name IS NULL THEN N'!! 物理列不存在' ELSE N'ok' END AS col_ok
FROM k
LEFT JOIN yj_field f ON f.panel_code = k.p AND f.label = k.label
LEFT JOIN sys.columns c ON c.object_id = OBJECT_ID(N'dbo.' + k.tbl) AND c.name = f.col_name
ORDER BY k.label;
