UPDATE dbo.plang SET [工艺路线]=N'GY-TL-TEST', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE id=2208 AND ISNULL([工艺路线],N'')=N'GY-2026-11-0001';
SELECT id, pl_no, pl_xc, [工艺路线], ISNULL(scx,N'') AS scx FROM dbo.plang WHERE id=2208;
