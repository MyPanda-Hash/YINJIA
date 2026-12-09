SET NOCOUNT ON;
PRINT '== saved doc ==';
SELECT h.单据编号, h.材料名, h.主批次, d.序号, d.子批次, d.数量
FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.单据编号 = h.单据编号
WHERE h.单据编号 = N'ZL-2026-12-0004' AND ISNULL(d.asp_cancel,'N') <> 'Y'
ORDER BY TRY_CAST(d.序号 AS int);

PRINT '== query sql with 总数量 (same as QueryService.selfmadeRows) ==';
SELECT d.id AS 明细id, d.序号, h.单据编号, h.材料名, h.主批次, d.子批次, d.数量,
       (SELECT SUM(ISNULL(x.数量, 0)) FROM rd_selfmade_detail x
         WHERE x.单据编号 = h.单据编号 AND ISNULL(x.asp_cancel, 'N') <> 'Y') AS 总数量
FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.单据编号 = h.单据编号
WHERE h.单据编号 = N'ZL-2026-12-0004' AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(d.asp_cancel,'N') <> 'Y'
ORDER BY TRY_CAST(d.序号 AS int);
