-- 2026-12-15 只读取证:服务器上单张生单 / 合单生单 的批次号与数量是否落地
-- 生产库 HSDZ_MES
SELECT TOP 10 h.[单据编号] AS docNo, h.[批次号] AS batchNo, h.[采购订单号] AS poNo,
       h.asp_time1, s.canceled, s.shr, l.[物料编码] AS itemCode, l.[数量] AS qty, l.[批次号] AS lineBatch
FROM sl_recv h
JOIN yj_doc_status s ON s.doc_no = h.[单据编号] AND s.panel_code = 'QC_RECV'
JOIN sl_recv_detail l ON l.[单据编号] = h.[单据编号]
WHERE h.asp_time1 >= '2026-12-15 10:20:00'
ORDER BY h.id DESC, l.id;

-- 打印材料码撞号闸旧实现的错误表(采购订单头表没有「批次号」列)
SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'bd_pu_order' AND COLUMN_NAME LIKE N'%批次%';
