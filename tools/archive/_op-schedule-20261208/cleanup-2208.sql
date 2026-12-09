SELECT id, pl_no, [工艺路线], ISNULL(scx,N'') AS scx FROM dbo.plang WHERE id=2208;
UPDATE dbo.wo_process_line SET asp_cancel='Y', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE 工单行id=2208 AND ISNULL(asp_cancel,'N')<>'Y';
UPDATE dbo.plang_pc SET asp_cancel='Y', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE plang_id=2208 AND ISNULL(asp_cancel,'N')<>'Y';
UPDATE dbo.plang SET [工艺路线]=N'GY-2026-11-0001', scx=NULL, st_date=NULL, cp_date=NULL, 当前工序=NULL, 当前工序完工量=0, 完工状态=NULL, 完工时间=NULL, asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE id=2208;
SELECT id, pl_no, [工艺路线], ISNULL(scx,N'') AS scx FROM dbo.plang WHERE id=2208;
