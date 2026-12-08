SET NOCOUNT ON;
PRINT '--- A. B-34-04_V0002 表头 ---';
SELECT DISTINCT 单据编号, 产品编码, 产品名称, 规格型号, 工序, 版本号, 默认BOM, 工艺路线名称, 来源, 状态,
       asp_user1, asp_time1, asp_user2, asp_time2, 备注, asp_cancel
FROM dbo.bs_asm_bom WHERE 单据编号 = N'B-34-04_V0002';
GO
PRINT '--- B. 组装清单里 **TB 行的编码是否 = 产品编码+**TB ---';
SELECT TOP 30 d.产品编码, d.子件编码, d.子件名称, d.计量单位, d.标准用量
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%'
ORDER BY d.产品编码;
GO
PRINT '--- C. 半成品行编码 = 产品编码+'**TB' 的占比 ---';
SELECT SUM(CASE WHEN UPPER(d.子件编码) = UPPER(d.产品编码)+N'**TB' THEN 1 ELSE 0 END) AS 标准写法,
       SUM(CASE WHEN UPPER(d.子件编码) <> UPPER(d.产品编码)+N'**TB' THEN 1 ELSE 0 END) AS 其它写法
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%';
GO
PRINT '--- D. 引用成品编码作为子件的 BOM(全库) ---';
SELECT TOP 30 d.产品编码, d.单据编号, d.子件编码, d.子件名称
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) = UPPER(ISNULL(d.产品编码,N''))
  AND ISNULL(d.产品编码,N'') <> N'';
GO
PRINT '--- E. 烧结工艺清单 B-34-04-tb 状态 ---';
SELECT h.单据编号, h.产品编号, h.版本号,
       (SELECT TOP 1 s.doc_status FROM dbo.yj_doc_status s WHERE s.panel_code='RD_MOLD_PROC' AND s.doc_no=h.单据编号) AS 单据状态
FROM dbo.rd_mold_proc_head h WHERE h.产品编号 LIKE N'B-34-04%';
