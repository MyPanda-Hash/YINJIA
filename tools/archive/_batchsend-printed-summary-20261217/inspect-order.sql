SET NOCOUNT ON;
SELECT * FROM bd_pu_label WHERE [采购订单号] = N'YJ-20260320-02';
SELECT * FROM bl_pu_label WHERE [单据编号] = N'MQ-2026-11-0001';
SELECT * FROM bd_pu_order WHERE [单据编号] = N'YJ-20260320-02';
SELECT * FROM bl_pu_order WHERE [单据编号] = N'YJ-20260320-02';
SELECT * FROM yj_doc_status WHERE panel_code = N'PU_ORDER' AND doc_no = N'YJ-20260320-02';
