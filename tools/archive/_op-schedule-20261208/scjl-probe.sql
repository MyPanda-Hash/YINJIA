SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='scjl' AND IS_NULLABLE='NO' ORDER BY ORDINAL_POSITION;
SELECT TOP 5 id, gldh, gxdm, sl, wgzt, gd_id, [批次号], sc_date, kssj, wgsj FROM dbo.scjl WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC;
SELECT id, plang_id, scx, [批次号] FROM dbo.plang_pc WHERE plang_id=2203;
