SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET NOCOUNT ON;
DELETE FROM bl_pu_print WHERE [单据编号] LIKE N'MP-T26%';
DELETE FROM bd_pu_print WHERE [单据编号] LIKE N'MP-T26%';
INSERT INTO bd_pu_print ([单据编号],[单据日期],[采购订单号],[供应商编码],[打印版式],[打印人],[打印时间],[打印次数],[行数],[数量合计],[金额合计],asp_user1,asp_time1,asp_cancel)
VALUES (N'MP-T26-0001', CONVERT(date,'2026-12-15'), N'YJ-20261012-09', N'YJ-AJ', N'无金额', N'admin', CONVERT(datetime2,'2026-12-15 09:30:00'), 1, 1, 500, NULL, N'admin', SYSDATETIME(), 'N'),
       (N'MP-T26-0002', CONVERT(date,'2026-12-15'), N'YJ-20260930-02', N'YJ-AJ', N'无金额', N'admin', CONVERT(datetime2,'2026-12-15 09:30:00'), 1, 2, 800, NULL, N'admin', SYSDATETIME(), 'N'),
       (N'MP-T26-0003', CONVERT(date,'2026-12-15'), N'YJ-20261012-11', N'YJ-KBL', N'无金额', N'admin', CONVERT(datetime2,'2026-12-15 10:00:00'), 1, 1, 300, NULL, N'admin', SYSDATETIME(), 'N');
INSERT INTO bl_pu_print ([单据编号],[采购订单行id],[行号],[物料编码],[物料名称],[规格型号],[单位],[订单数量],[打印数量],[赠品数量],[备注],asp_user1,asp_time1,asp_cancel)
VALUES (N'MP-T26-0001', 4834, N'1', N'YJ-AJ-009', N'测试物料A', N'规格A', N'kg', 5000, 500, 0, N'', N'admin', SYSDATETIME(), 'N'),
       (N'MP-T26-0002', 4904, N'3', N'YJ-AJ-009', N'测试物料A', N'规格A', N'kg', 5000, 300, 0, N'', N'admin', SYSDATETIME(), 'N'),
       (N'MP-T26-0002', 4905, N'4', N'YJ-AJ-018', N'测试物料B', N'规格B', N'kg', 1500, 500, 0, N'', N'admin', SYSDATETIME(), 'N'),
       (N'MP-T26-0003', 4827, N'1', N'YJ-KBL-002', N'测试物料C', N'规格C', N'kg', 900, 300, 0, N'', N'admin', SYSDATETIME(), 'N');
SELECT [单据编号] AS mp, ISNULL([合并批次], N'(空)') AS batch FROM bd_pu_print WHERE [单据编号] LIKE N'MP-T26%';
