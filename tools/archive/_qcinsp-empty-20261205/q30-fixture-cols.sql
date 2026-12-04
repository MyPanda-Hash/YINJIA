SET NOCOUNT ON;
SELECT name, type FROM sys.objects WHERE name IN ('sl_recv','sl_recv_detail','qc_insp','qc_insp_detail','bd_purchase_in','bl_purchase_in','bd_qc_return','bl_qc_return') ORDER BY name;
SELECT c.name AS 列, c.is_nullable FROM sys.columns c WHERE c.object_id = OBJECT_ID('bd_purchase_in') AND c.name IN ('id','单据编号','单据日期','单据状态','供应商','供应商编码','采购订单号','批次号','来源单号','外部单据号','是否已转ERP') ORDER BY c.name;
SELECT c.name AS 列, c.is_nullable FROM sys.columns c WHERE c.object_id = OBJECT_ID('bl_purchase_in') AND c.name IN ('id','单据编号','物料编码','物料名称','数量','合格数量','批次号','采购订单行号','是否赠品','特采') ORDER BY c.name;
