SET NOCOUNT ON;

PRINT '=== ① 组装物料清单:standardOf(B-34-04) 选中的那张 + 是否有半成品行 ===';
SELECT TOP 1 b.单据编号, ISNULL(b.默认BOM,N'') AS 默认BOM, ISNULL(b.版本号,N'') AS 版本号
FROM dbo.bs_asm_bom b
WHERE b.产品编码 = N'B-34-04' AND b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND ISNULL(b.状态,N'启用') <> N'停用'
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
GROUP BY b.单据编号, b.版本号, b.默认BOM, b.来源
ORDER BY CASE WHEN ISNULL(b.默认BOM,N'') = N'是' THEN 0 ELSE 1 END, b.版本号 DESC, b.单据编号 DESC;
GO

PRINT '=== ② 该清单的半成品行(生成混料领料要找的就是它) ===';
SELECT b.行序, b.子件编码, b.子件名称, b.计量单位, b.标准用量
FROM dbo.bs_asm_bom b
WHERE b.产品编码 = N'B-34-04' AND b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(b.子件编码,N'')) LIKE N'%**TB%'
ORDER BY ISNULL(b.行序,999), b.id;
GO

PRINT '=== ③ MixBomService.of(B-34-04**TB) 会选中的清单(候选集 A/B + 全部过滤) ===';
SELECT TOP 1 b.单据编号, b.产品编号, ISNULL(b.版本号,N'') AS 版本号, COUNT(*) AS 行数
FROM dbo.bs_mix_bom b
WHERE b.产品编号 IN (N'B-34-04**TB', N'B-34-04')
  AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND ISNULL(b.状态,N'启用') <> N'停用'
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
GROUP BY b.单据编号, b.产品编号, b.版本号
ORDER BY MAX(ISNULL(b.版本号,N'')) DESC, b.单据编号 DESC;
GO

PRINT '=== ④ 混料领料明细预测(工单排产 10000 × 半成品用量 1 × 单件用量) ===';
SELECT b.行序, b.物料编号, ISNULL(i.存货名称,N'') AS 物料名称, ISNULL(i.计量单位,N'') AS 单位,
       b.单支含量g,
       CAST(ROUND(CAST(b.单支含量g AS float) / 1000.0, 6) AS decimal(18,6)) AS 单件用量,
       CAST(ROUND(CAST(b.单支含量g AS float) / 1000.0 * 10000.0, 4) AS decimal(18,4)) AS 需求数量
FROM dbo.bs_mix_bom b
LEFT JOIN dbo.bs_inv i ON i.存货编码 = b.物料编号 AND ISNULL(i.asp_cancel,'N') <> 'Y'
WHERE b.单据编号 = N'MIX-2026-12-0004' AND ISNULL(b.asp_cancel,'N') <> 'Y'
ORDER BY ISNULL(b.行序,999), b.id;
GO

PRINT '=== ⑤ 该工单当前开单情况(应仍是 1 张组装、0 张混料 = 未被代点) ===';
SELECT 领料单号, 工单号, 工单行号, 产品编号, 领料类型, 状态, 物料项数
FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0001' ORDER BY id;
