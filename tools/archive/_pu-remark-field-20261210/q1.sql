SET NOCOUNT ON;
PRINT N'== ① yj_field 里 PU_ORDER 的「备注」登记情况(表头 vs 明细) ==';
SELECT id, panel_code, col_name, label, data_type, place, seq, width,
       editable, required, hidden, visible, ISNULL(dict_sql, N'') AS dict_sql
FROM yj_field
WHERE panel_code IN (N'PU_ORDER', N'SUPPLIER_PU_ORDER') AND col_name = N'备注'
ORDER BY panel_code, place, id;

PRINT N'== ② bl_pu_order 物理列里叫「备注」的列 ==';
SELECT c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.bl_pu_order')
  AND (c.name LIKE N'%备注%' OR c.name LIKE N'%remark%' OR c.name LIKE N'%comment%')
ORDER BY c.column_id;

PRINT N'== ③ 行备注有没有值(全库分布) ==';
SELECT COUNT(*) AS 存活行数,
       SUM(CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(备注, N''))), N'') IS NOT NULL THEN 1 ELSE 0 END) AS 有备注行数
FROM bl_pu_order WHERE ISNULL(asp_cancel, N'N') <> N'Y';

PRINT N'== ④ 最近的采购订单:表头备注 vs 行备注(各取 10 张) ==';
SELECT TOP 10 h.单据编号,
       LEFT(ISNULL(h.备注, N''), 60) AS 表头备注,
       (SELECT COUNT(*) FROM bl_pu_order l WHERE l.单据编号 = h.单据编号
          AND ISNULL(l.asp_cancel, N'N') <> N'Y') AS 行数,
       (SELECT COUNT(*) FROM bl_pu_order l WHERE l.单据编号 = h.单据编号
          AND ISNULL(l.asp_cancel, N'N') <> N'Y'
          AND NULLIF(LTRIM(RTRIM(ISNULL(l.备注, N''))), N'') IS NOT NULL) AS 有行备注的行数
FROM bd_pu_order h
WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
ORDER BY h.单据日期 DESC, h.单据编号 DESC;
