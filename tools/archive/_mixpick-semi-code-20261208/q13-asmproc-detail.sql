SET NOCOUNT ON;
PRINT '--- 组装工艺清单 AP-2026-11-0011 明细 ---';
SELECT id, 单据编号, 表区, 序号, 物料编号, 物料名, 物料规格, 用量, asp_cancel
FROM dbo.rd_asm_proc_detail WHERE 单据编号 = N'AP-2026-11-0011' ORDER BY 表区, 序号;
GO
PRINT '--- 该单单据状态 ---';
SELECT * FROM dbo.yj_doc_status WHERE doc_no = N'AP-2026-11-0011';
GO
PRINT '--- 以 AP-2026-11 开头的组装工艺清单(近期) ---';
SELECT h.单据编号, h.产品编号, h.版本号 FROM dbo.rd_asm_proc_head h WHERE h.单据编号 LIKE N'AP-2026-11%' ORDER BY h.单据编号 DESC;
