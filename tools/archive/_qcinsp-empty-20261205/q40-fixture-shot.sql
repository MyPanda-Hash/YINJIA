SET NOCOUNT ON;
DECLARE @sl nvarchar(60)=N'SL-2026-99-0021', @ij nvarchar(60)=N'IJ-2026-99-0022', @pi nvarchar(60)=N'PI-2026-99-0023';
IF EXISTS (SELECT 1 FROM dbo.sl_recv WHERE 单据编号=@sl) BEGIN PRINT N'[SKIP] 已存在'; RETURN; END

INSERT INTO dbo.sl_recv (单据编号, 单据日期, 单据状态, 供应商, 供应商代码, 采购订单号, 批次号, 业务员, asp_user1, asp_time1)
VALUES (@sl, CAST(GETDATE() AS date), N'草稿', N'灵寿县德航矿产品有限公司', N'YJ-XC', N'YJ-20261125-06', N'20261205', N'hyl', N'hyl', SYSDATETIME());
INSERT INTO dbo.sl_recv_detail (单据编号, 物料编码, 物料名称, 规格型号, 数量, 批次号, 采购订单行号, 计量单位, asp_user1, asp_time1)
VALUES (@sl, N'Y-XC-2040', N'方解石(20-40目）', N'高纯度', 100, N'20261205', N'1', N'kg', N'hyl', SYSDATETIME());

INSERT INTO dbo.qc_insp (单据编号, 单据日期, 单据状态, 供应商, 供应商代码, 采购订单号, 批次号, 暂收单号, 检验类型, 检验员, asp_user1, asp_time1)
VALUES (@ij, CAST(GETDATE() AS date), N'草稿', N'灵寿县德航矿产品有限公司', N'YJ-XC', N'YJ-20261125-06', N'20261205', @sl, N'抽检', N'hyl', N'hyl', SYSDATETIME());
INSERT INTO dbo.qc_insp_detail (单据编号, 物料编码, 物料名称, 规格型号, 送检数量, 合格数量, 不合格数量, 批次号, 特采, asp_user1, asp_time1)
VALUES (@ij, N'Y-XC-2040', N'方解石(20-40目）', N'高纯度', 100, 90, 10, N'20261205', 0, N'hyl', SYSDATETIME());

INSERT INTO dbo.bd_purchase_in (单据编号, 单据日期, 单据状态, 供应商, 供应商编码, 采购订单号, 批次号, 来源单号, asp_user1, asp_time1)
VALUES (@pi, CAST(GETDATE() AS date), N'草稿', N'灵寿县德航矿产品有限公司', N'YJ-XC', N'YJ-20261125-06', N'20261205', @ij, N'hyl', SYSDATETIME());

INSERT INTO dbo.form_flow_link (source_panel_code, source_form_no, source_line_key, target_panel_code, target_form_no, target_line_key, link_status, inventory_code, source_quantity, linked_quantity, batch_no, create_by, create_time)
VALUES (N'QC_RECV', @sl, @sl + N'#' + CAST((SELECT id FROM dbo.sl_recv_detail WHERE 单据编号=@sl) AS nvarchar(20)),
        N'QC_INSP', @ij, @ij + N'#' + CAST((SELECT id FROM dbo.qc_insp_detail WHERE 单据编号=@ij) AS nvarchar(20)),
        N'ACTIVE', N'Y-XC-2040', 100, 100, N'20261205', N'hyl', SYSDATETIME()),
       (N'QC_INSP', @ij, @ij + N'#' + CAST((SELECT id FROM dbo.qc_insp_detail WHERE 单据编号=@ij) AS nvarchar(20)),
        N'PURCHASE_IN', @pi, NULL, N'ACTIVE', N'Y-XC-2040', 100, 100, N'20261205', N'hyl', SYSDATETIME());

SELECT N'【fixture 已建】' AS k, @sl AS 暂收单, @ij AS 检验单, @pi AS 采购入库单,
       (SELECT COUNT(*) FROM dbo.form_flow_link WHERE source_form_no IN (@sl,@ij)) AS 链路数;
