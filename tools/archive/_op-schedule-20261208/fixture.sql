/* 2026-12-08 投料不排产 API 验证夹具(仅测试库 HSDZ_MES_TEST) */
IF NOT EXISTS (SELECT 1 FROM dbo.bs_prod_line WHERE 生产线=N'投料1')
  INSERT INTO dbo.bs_prod_line (生产线, 生产车间, 日产能, 排序, 停用, asp_user1, asp_time1, asp_cancel)
  VALUES (N'投料1', N'投料', 15000, 1, N'0', N'op-sched-verify', SYSDATETIME(), N'N');
IF NOT EXISTS (SELECT 1 FROM dbo.bs_prod_line WHERE 生产线=N'投料2')
  INSERT INTO dbo.bs_prod_line (生产线, 生产车间, 日产能, 排序, 停用, asp_user1, asp_time1, asp_cancel)
  VALUES (N'投料2', N'投料', 15000, 2, N'0', N'op-sched-verify', SYSDATETIME(), N'N');
IF NOT EXISTS (SELECT 1 FROM dbo.bs_op WHERE 工序名称=N'投料' AND ISNULL(asp_cancel,'N')<>'Y')
  INSERT INTO dbo.bs_op (工序编码, 工序名称, 默认车间, 关键工序, 加工方式, [标准合格率%], 按辅单位计价, 辅单位, 换算率, 默认工资类型, 计件依据, 是否停用, 备注, 状态, asp_user1, asp_time1, asp_cancel, 参与排产)
  VALUES (N'OP-TL', N'投料', N'投料', 0, N'自制', 100, 0, N'件', 1, N'计件', N'合格数量', 0, N'验证夹具:不参与排产', N'启用', N'op-sched-verify', SYSDATETIME(), N'N', 0);
IF NOT EXISTS (SELECT 1 FROM dbo.bs_route WHERE 工艺路线编码=N'GY-TL-TEST' AND ISNULL(asp_cancel,'N')<>'Y')
BEGIN
  INSERT INTO dbo.bs_route (工艺路线编码, 工艺路线名称, 工序编码, 工序名称, 生产车间, 加工顺序, 换算率, 状态, asp_user1, asp_time1, asp_cancel) VALUES
    (N'GY-TL-TEST', N'投料验证路线', N'OP-TL', N'投料', N'投料', 1, 1, N'启用', N'op-sched-verify', SYSDATETIME(), N'N'),
    (N'GY-TL-TEST', N'投料验证路线', N'OP-CX', N'成型', N'成型', 2, 1, N'启用', N'op-sched-verify', SYSDATETIME(), N'N'),
    (N'GY-TL-TEST', N'投料验证路线', N'OP-QT', N'切炭', N'切炭', 3, 1, N'启用', N'op-sched-verify', SYSDATETIME(), N'N'),
    (N'GY-TL-TEST', N'投料验证路线', N'OP-ZZ', N'组装', N'组装', 4, 1, N'启用', N'op-sched-verify', SYSDATETIME(), N'N');
END;
/* 工单行 2203:记录原路线后临时改成验证路线 */
UPDATE dbo.plang SET [工艺路线]=N'GY-TL-TEST', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME()
 WHERE id=2203 AND ISNULL([工艺路线],N'')=N'GY-CB-STD';
SELECT id, pl_no, pl_xc, [工艺路线], ISNULL(scx,N'') AS scx FROM dbo.plang WHERE id=2203;
SELECT 生产线, 生产车间 FROM dbo.bs_prod_line WHERE 生产线 IN (N'投料1',N'投料2');
SELECT 工序名称, 参与排产 FROM dbo.bs_op WHERE 工序名称 IN (N'投料');

