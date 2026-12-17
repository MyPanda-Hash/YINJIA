SET NOCOUNT ON;
SELECT * FROM bl_pu_order WHERE [单据编号] = N'YJ-20261012-07';
SELECT h.[单据编号] AS label_no FROM bd_pu_label h WHERE h.[采购订单号] = N'YJ-20261012-07';
