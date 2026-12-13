DELETE x FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id WHERE d.工单号 = N'GD-2026-12-0017';
DELETE FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0017';
DELETE FROM dbo.wo_pick_round WHERE 台账id NOT IN (SELECT id FROM dbo.wo_pick_doc);
SELECT COUNT(*) AS docs FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0017';
