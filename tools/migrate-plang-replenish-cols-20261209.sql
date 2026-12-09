/* migrate-plang-replenish-cols-20261209.sql(2026-12-09):生产工单「补工单」来源三列
 *
 * 用户口径:「当前生产工单最后一个工序完成后产生的产成品入库单和当前的这个生产工单需求量不对应的时候,
 *   需要能增加一个补工单的功能,相当于新建一个工单补充这个工单量」。
 *
 * 落地形态(已确认):补工单 = **独立新工单(新 GD 号)**,不核减原单、不动销售订单占用;
 *   原单只新增「补产数量」参与结案口径(补产计划量 + 已入库 ≥ 排产 ⇒ 原单可结案)。
 *
 * 本次只加三列,不建新表:
 *   · 是否补工单      Y=该行是补产工单(原单为 N/NULL);列表/追溯据此打标;
 *   · 补工单来源工单号 = 被补的原工单号(展示用);
 *   · 补工单来源行id  = 被补的原工单行 plang.id(**唯一权威键**,同单号可多行)。
 * 另建过滤索引(只覆盖补工单行,行数极少),供 PlangClose.closed / syncCloseState 的补产子查询走索引。
 *
 * 幂等可重跑;两账套(HSDZ_MES / HSDZ_MES_TEST)均执行。
 */

IF COL_LENGTH('plang', N'是否补工单') IS NULL
    ALTER TABLE plang ADD [是否补工单] nvarchar(1) NULL;
IF COL_LENGTH('plang', N'补工单来源工单号') IS NULL
    ALTER TABLE plang ADD [补工单来源工单号] nvarchar(50) NULL;
IF COL_LENGTH('plang', N'补工单来源行id') IS NULL
    ALTER TABLE plang ADD [补工单来源行id] bigint NULL;
GO

/* ============ 新增列中文注明(全量部署规范:新增列必须带 MS_Description) ============ */
DECLARE @cols TABLE (tbl sysname, col sysname, cmt nvarchar(300));
INSERT INTO @cols VALUES
 (N'plang', N'是否补工单', N'是否补工单 Y/N(补工单=欠产缺口另建的新工单;原单为 N/NULL)'),
 (N'plang', N'补工单来源工单号', N'补工单来源:被补的原工单号(展示/追溯用)'),
 (N'plang', N'补工单来源行id', N'补工单来源:被补的原工单行 plang.id(唯一权威键;原单结案按此统计补产数量)');
DECLARE @t sysname, @c sysname, @m nvarchar(300);
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, col, cmt FROM @cols;
OPEN cur FETCH NEXT FROM cur INTO @t, @c, @m;
WHILE @@FETCH_STATUS = 0
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                 WHERE ep.major_id = OBJECT_ID(@t) AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(@t), @c, 'ColumnId')
                   AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description', @m, N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @c;
  FETCH NEXT FROM cur INTO @t, @c, @m;
END
CLOSE cur DEALLOCATE cur;
GO

/* ============ 过滤索引:补工单行极少,只索引它们 ============ */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'ix_plang_replenish_src' AND object_id = OBJECT_ID(N'dbo.plang'))
  CREATE INDEX ix_plang_replenish_src ON dbo.plang ([补工单来源行id])
    WHERE [是否补工单] = N'Y';
GO

/* ============ 自检(失败即整个脚本判失败,DbSync 不写登记,修复后重跑) ============ */
IF COL_LENGTH('plang', N'是否补工单') IS NULL
   OR COL_LENGTH('plang', N'补工单来源工单号') IS NULL
   OR COL_LENGTH('plang', N'补工单来源行id') IS NULL
  RAISERROR(N'plang 补工单三列缺失', 16, 1);
ELSE IF NOT EXISTS (SELECT 1 FROM sys.indexes
                    WHERE name = N'ix_plang_replenish_src' AND object_id = OBJECT_ID(N'dbo.plang'))
  RAISERROR(N'补工单过滤索引 ix_plang_replenish_src 未建成', 16, 1);
ELSE PRINT N'plang 补工单三列 + 过滤索引就绪(是否补工单/补工单来源工单号/补工单来源行id)';
GO
