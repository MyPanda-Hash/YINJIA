/* 夹具(只用于本机测试账套验证,验证后删除)
 * 1) 投料产线两条,生产车间=投料
 * 2) 投料工序 OP-TL,默认车间=投料
 * 3) GY-2026-11-0002 的投料行保持空车间(复刻现场)
 */
SET NOCOUNT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.bs_prod_line WHERE 生产线 = N'投料1')
  INSERT INTO dbo.bs_prod_line (生产线, 生产车间, 产线分组, 日产能, 停用, 排序, asp_user1, asp_time1, asp_cancel)
  VALUES (N'投料1', N'投料', NULL, 10000, 0, 900, N'probe-op-shop-20261208', SYSDATETIME(), N'N');
IF NOT EXISTS (SELECT 1 FROM dbo.bs_prod_line WHERE 生产线 = N'投料2')
  INSERT INTO dbo.bs_prod_line (生产线, 生产车间, 产线分组, 日产能, 停用, 排序, asp_user1, asp_time1, asp_cancel)
  VALUES (N'投料2', N'投料', NULL, 10000, 0, 901, N'probe-op-shop-20261208', SYSDATETIME(), N'N');
IF NOT EXISTS (SELECT 1 FROM dbo.bs_op WHERE 工序编码 = N'OP-TL')
  INSERT INTO dbo.bs_op (工序编码, 工序名称, 默认车间, 关键工序, 加工方式, [标准合格率%], 按辅单位计价, 辅单位, 换算率, 默认工资类型, 计件依据, 是否停用, 备注, asp_user1, asp_time1, asp_cancel)
  VALUES (N'OP-TL', N'投料', N'投料', 0, N'自制', 100, 0, N'件', 1, N'计件', N'合格数量', 0, N'', N'probe-op-shop-20261208', SYSDATETIME(), N'N');
SELECT 生产线, 生产车间, 停用 FROM dbo.bs_prod_line WHERE 生产线 IN (N'投料1', N'投料2');
SELECT 工序编码, 工序名称, 默认车间 FROM dbo.bs_op WHERE 工序编码 = N'OP-TL';
SELECT COUNT(*) AS 投料产线启用数 FROM dbo.bs_prod_line WHERE 生产车间 = N'投料' AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0;
