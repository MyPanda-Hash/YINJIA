SELECT id, pl_no, pl_xc, [工艺路线], scx, st_date, cp_date, 当前工序, 完工状态 FROM dbo.plang WHERE id=2203;
SELECT 工序, 工序序, 计划生产线, 实际生产线, 计划数量, 计划开工日期, 计划完工日期, 状态, asp_cancel FROM dbo.wo_process_line WHERE 工单行id=2203 ORDER BY 工序序;
