SELECT id, scx, 当前工序, 当前工序完工量, 完工状态 FROM dbo.plang WHERE id=2203;
SELECT 工序, 计划生产线, 实际生产线, 状态 FROM dbo.wo_process_line WHERE 工单行id=2203 AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 工序序;
