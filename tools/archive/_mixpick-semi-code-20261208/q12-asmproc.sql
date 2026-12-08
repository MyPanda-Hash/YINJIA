SET NOCOUNT ON;
PRINT '--- A. RD_ASM_PROC 面板头行表 ---';
SELECT panel_code, panel_name, head_table, line_table FROM dbo.yj_panel WHERE panel_code = N'RD_ASM_PROC';
GO
PRINT '--- B. 组装工艺清单 AP-2026-11-0011 表头 ---';
SELECT * FROM dbo.rd_asm_proc_head WHERE 单据编号 = N'AP-2026-11-0011';
