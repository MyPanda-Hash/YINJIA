SET NOCOUNT ON;
PRINT N'== A) 全部 yj_field: panel=PU_ORDER, place 含 detail, label/col 含「备注」 ==';
SELECT id, col_name, label, data_type, place, seq, width, editable, required, hidden, visible
FROM yj_field WHERE panel_code = N'PU_ORDER'
  AND place LIKE N'%detail%'
  AND (col_name LIKE N'%备注%' OR label LIKE N'%备注%');

PRINT N'== B) PU_ORDER 明细全部字段(看「备注」在不在里面,按 seq) ==';
SELECT id, col_name, label, data_type, place, seq, visible, hidden
FROM yj_field WHERE panel_code = N'PU_ORDER' AND place LIKE N'%detail%'
ORDER BY seq, id;

PRINT N'== C) 行备注样例全文(取 8 行有值的) ==';
SELECT TOP 8 l.单据编号, l.行号, l.物料编码, LEFT(l.[备注], 120) AS 行备注
FROM bl_pu_order l
WHERE ISNULL(l.asp_cancel, N'N') <> N'Y'
  AND NULLIF(LTRIM(RTRIM(ISNULL(l.[备注], N''))), N'') IS NOT NULL
ORDER BY l.id DESC;

PRINT N'== D) 表头备注样例(看是不是空) ==';
SELECT TOP 8 单据编号, LEFT(ISNULL([备注], N''), 120) AS 表头备注, 数据来源, asp_user1
FROM bd_pu_order
WHERE ISNULL(asp_cancel, N'N') <> N'Y'
ORDER BY id DESC;
