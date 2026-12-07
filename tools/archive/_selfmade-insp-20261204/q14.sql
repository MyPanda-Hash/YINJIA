WITH k AS (
  SELECT N'FINISH_IN' AS p, N'单据日期' AS label UNION ALL SELECT N'FINISH_IN', N'业务类型' UNION ALL SELECT N'FINISH_IN', N'入库类别'
  UNION ALL SELECT N'FINISH_IN', N'经手人' UNION ALL SELECT N'FINISH_IN', N'备注'
  UNION ALL SELECT N'FINISH_IN', N'产品编码' UNION ALL SELECT N'FINISH_IN', N'产品名称' UNION ALL SELECT N'FINISH_IN', N'规格型号'
  UNION ALL SELECT N'FINISH_IN', N'批次号' UNION ALL SELECT N'FINISH_IN', N'实收数量' UNION ALL SELECT N'FINISH_IN', N'计量单位'
  UNION ALL SELECT N'QC_BHZ', N'单据日期' UNION ALL SELECT N'QC_BHZ', N'物料名称' UNION ALL SELECT N'QC_BHZ', N'物料编码'
  UNION ALL SELECT N'QC_BHZ', N'物料批次' UNION ALL SELECT N'QC_BHZ', N'生产数量' UNION ALL SELECT N'QC_BHZ', N'问题来源'
  UNION ALL SELECT N'QC_BHZ', N'问题描述' UNION ALL SELECT N'QC_BHZ', N'备注' UNION ALL SELECT N'QC_BHZ', N'检验数据记录单号'
)
SELECT k.p, k.label, f.col_name,
       CASE WHEN c.name IS NULL THEN N'!! 物理列不存在' ELSE N'ok' END AS col_ok
FROM k
LEFT JOIN yj_field f ON f.panel_code = k.p AND f.label = k.label
LEFT JOIN sys.columns c ON c.object_id = OBJECT_ID(N'dbo.' + CASE WHEN k.p = N'FINISH_IN' THEN N'bd_finish_in' ELSE N'qc_bhz' END) AND c.name = f.col_name
ORDER BY k.p, k.label;
