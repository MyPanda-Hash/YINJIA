SET NOCOUNT ON;
PRINT '--- A. 组装工艺清单「物料清单」里引用 **TB 的样本 ---';
SELECT TOP 20 d.单据编号, d.表区, d.物料编号, d.物料名, d.用量
FROM dbo.rd_asm_proc_detail d
WHERE d.表区 = N'物料清单' AND UPPER(ISNULL(d.物料编号,N'')) LIKE N'%**TB%'
ORDER BY d.单据编号 DESC;
GO
PRINT '--- B. 组装工艺清单 物料清单 中「物料编号 = 表头产品编号」的行(自引用) ---';
SELECT d.单据编号, h.产品编号, d.物料编号, d.物料名, d.用量
FROM dbo.rd_asm_proc_detail d
JOIN dbo.rd_asm_proc_head h ON h.单据编号 = d.单据编号
WHERE d.表区 = N'物料清单' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.物料编号,N'')) = UPPER(ISNULL(h.产品编号,N''))
  AND ISNULL(h.产品编号,N'') <> N'';
GO
PRINT '--- C. A-32-25 与 A-48-43 的组装工艺清单物料行 ---';
SELECT d.单据编号, d.物料编号, d.物料名, d.用量
FROM dbo.rd_asm_proc_detail d
WHERE d.单据编号 IN (N'AP-2026-11-0009', N'AP-2026-11-0010') AND d.表区 = N'物料清单'
ORDER BY d.单据编号, d.id;
