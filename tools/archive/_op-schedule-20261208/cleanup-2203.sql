DELETE FROM dbo.scjl WHERE sc_no=N'BG-TL-TEST-001';
UPDATE dbo.wo_process_line SET asp_cancel='Y', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE 工单行id=2203 AND ISNULL(asp_cancel,'N')<>'Y';
UPDATE dbo.plang_pc SET asp_cancel='Y', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE plang_id=2203 AND ISNULL(asp_cancel,'N')<>'Y';
UPDATE dbo.plang SET scx=NULL, st_date=NULL, cp_date=NULL, 当前工序=NULL, 当前工序完工量=0, 完工状态=NULL, 完工时间=NULL, [工艺路线]=N'GY-CB-STD', asp_user2=N'op-sched-verify', asp_time2=SYSDATETIME() WHERE id=2203;
SELECT id, [工艺路线], ISNULL(scx,N'') AS scx, 当前工序, 完工状态 FROM dbo.plang WHERE id=2203;
SELECT COUNT(*) AS 残留报工 FROM dbo.scjl WHERE sc_no=N'BG-TL-TEST-001';
SELECT COUNT(*) AS 残留台账 FROM dbo.wo_process_line WHERE 工单行id=2203 AND ISNULL(asp_cancel,'N')<>'Y';
