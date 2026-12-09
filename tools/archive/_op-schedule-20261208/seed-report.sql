INSERT INTO dbo.scjl (comm, sc_no, gldh, gxdm, sl, wgzt, gd_id, sc_date, wgsj, asp_cancel, asp_user1, asp_time1)
SELECT TOP 1 N'YJ', N'BG-TL-TEST-001', N'GD-2026-11-0022', N'投料', 50, 'Y', 7024, '2026-12-08', SYSDATETIME(), 'N', N'op-sched-verify', SYSDATETIME()
  FROM dbo.scjl;
SELECT COUNT(*) AS 插入数 FROM dbo.scjl WHERE sc_no=N'BG-TL-TEST-001';
