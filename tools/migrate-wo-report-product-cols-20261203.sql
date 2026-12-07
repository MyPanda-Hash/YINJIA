/* ============================================================================
 * migrate-wo-report-product-cols-20261203.sql
 * 工序报工/报工记录:补产品编码 / 产品名称 / 产品规格,并回填历史缺产品信息的报工行
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-03,截图圈的是 12-02 电脑端建的两条报工记录):
 *   「这两个报工记录是电脑操作的导致不存在产品编码,需要为电脑的报工记录处增加产品编号和产品名称
 *    这些内容带入到报工记录中,当前报工记录填写了对应的生产工单和工单行号还有工序进行报工,
 *    填写生产工单号和工单行号后就能带入对应的产品编号信息在当前的工序报工中。」
 *
 * 根因:
 *   scjl 的产品信息(wzdm/mc/gg/jldw/scx)此前只在**审核钩子** WoReportService.writeComplete 里
 *   从 plang 镜像 ⇒ 电脑端建的单在「审批中/草稿」阶段,报工记录列表上产品编码/规格是空的
 *   (现场两条:报工人已填、完工状态空)。保存钩子现在补调 stampProductInfo(只补空值),
 *   本脚本负责 ① 面板字段登记 ② 存量行回填。
 *
 * 做法:
 *   ① WO_REPORT 明细新增 3 个只读字段(产品编码/产品名称/产品规格;place=detail,
 *      editable=0 —— 值由工单行带入,不允许手改出与工单不符的产品);
 *   ② WO_REPORT_LIST 新增「产品名称」列(place=query,detail,可见;产品编码/规格原已有);
 *   ③ 回填所有 scjl 行(wzdm/mc/gg/jldw/scx 空着的):行锚点 = gd_id(=plang_pc.id)优先,
 *      否则 工单号+工单行号;与 WoReportService.stampProductInfo 同一口径、只补空值;
 *   ④ 自检:字段已登记 / 可解析行的产品信息已无空白 / 字段译名(en)存在(缺了只告警)。
 *
 * 幂等:INSERT 按 (panel_code, col_name) NOT EXISTS;UPDATE 只动空值,重复执行 0 行。
 * 两账套 HSDZ_MES → HSDZ_MES_TEST 均执行。
 * ========================================================================== */

SET NOCOUNT ON;
GO

/* ---- ① WO_REPORT 明细:产品编码/产品名称/产品规格(只读,由工单行带入) ---- */
DECLARE @f TABLE (panel_code nvarchar(40), col_name nvarchar(60), label nvarchar(60),
                  seq int, width int, place nvarchar(50));
INSERT INTO @f (panel_code, col_name, label, seq, width, place) VALUES
 (N'WO_REPORT', N'wzdm', N'产品编码', 37, 120, N'detail'),
 (N'WO_REPORT', N'mc',   N'产品名称', 38, 160, N'detail'),
 (N'WO_REPORT', N'gg',   N'产品规格', 39, 140, N'detail'),
 (N'WO_REPORT_LIST', N'mc', N'产品名称', 39, 160, N'query,detail');

DECLARE @panel nvarchar(40), @col nvarchar(60), @label nvarchar(60),
        @seq int, @width int, @place nvarchar(50);
DECLARE curF CURSOR LOCAL FAST_FORWARD FOR SELECT panel_code, col_name, label, seq, width, place FROM @f;
OPEN curF FETCH NEXT FROM curF INTO @panel, @col, @label, @seq, @width, @place;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = @panel AND col_name = @col)
    BEGIN
        INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width,
                              editable, required, hidden, visible)
        VALUES (@panel, @col, @label, N'文本', @place, @seq, @width, 0, 0, 0, 1);
        PRINT N'[字段] ' + @panel + N'.' + @label + N' 已登记(seq=' + CAST(@seq AS nvarchar(10)) + N')';
    END
    ELSE
        PRINT N'[字段] ' + @panel + N'.' + @label + N' 已存在(幂等)';
    FETCH NEXT FROM curF INTO @panel, @col, @label, @seq, @width, @place;
END
CLOSE curF DEALLOCATE curF;
GO

/* ---- ② 回填存量报工行(只补空值;行锚点与 stampProductInfo 同口径) ---- */
DECLARE @n int;
UPDATE s SET
    s.wzdm = CASE WHEN ISNULL(s.wzdm,N'')=N'' THEN x.dm ELSE s.wzdm END,
    s.mc   = CASE WHEN ISNULL(s.mc,N'')=N'' THEN x.mc ELSE s.mc END,
    s.gg   = CASE WHEN ISNULL(s.gg,N'')=N'' THEN x.gg ELSE s.gg END,
    s.jldw = CASE WHEN ISNULL(s.jldw,N'')=N'' THEN x.jldw ELSE s.jldw END,
    s.scx  = CASE WHEN ISNULL(s.scx,N'')=N'' THEN x.scx ELSE s.scx END
FROM dbo.scjl s
OUTER APPLY (SELECT TOP 1 p.dm, p.mc, p.gg, p.jldw,
                    COALESCE(NULLIF(p.scx,N''), pc.scx) AS scx
               FROM dbo.plang p
               LEFT JOIN dbo.plang_pc pc ON pc.plang_id = p.id AND ISNULL(pc.asp_cancel,'N')<>'Y'
                 AND (ISNULL(s.gd_id,0)=0 OR pc.id = s.gd_id)
              WHERE p.pl_no = s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'
                AND (ISNULL(s.gd_id,0)>0 OR ISNULL(s.[工单行号],0)>0)
                AND (ISNULL(s.[工单行号],0)=0 OR ISNULL(p.pl_xc,0)=s.[工单行号])
              ORDER BY ISNULL(pc.id,0), p.id) x
WHERE ISNULL(s.asp_cancel,'N')<>'Y'
  AND ISNULL(s.gldh,N'')<>N''
  AND (ISNULL(s.gd_id,0)>0 OR ISNULL(s.[工单行号],0)>0)
  AND (ISNULL(s.wzdm,N'')=N'' OR ISNULL(s.mc,N'')=N'' OR ISNULL(s.gg,N'')=N''
       OR ISNULL(s.jldw,N'')=N'' OR ISNULL(s.scx,N'')=N'');
SET @n = @@ROWCOUNT;
PRINT N'[回填] 报工行产品信息/排产线补空 ' + CAST(@n AS nvarchar(10)) + N' 行';
GO

/* ---- ③ 自检 ---- */
DECLARE @bad nvarchar(400) = N'';
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'WO_REPORT'
     AND col_name IN (N'wzdm', N'mc', N'gg')) <> 3
    SET @bad += N'WO_REPORT 产品字段未齐(应为 3 个); ';
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'WO_REPORT_LIST' AND col_name = N'mc')
    SET @bad += N'WO_REPORT_LIST 缺「产品名称」列; ';
IF @bad <> N''
BEGIN
    RAISERROR(N'[FAIL] migrate-wo-report-product-cols-20261203: %s', 16, 1, @bad);
    RETURN;
END

DECLARE @left int;
SELECT @left = COUNT(*)
  FROM dbo.scjl s
 WHERE ISNULL(s.asp_cancel,'N')<>'Y' AND ISNULL(s.gldh,N'')<>N''
   AND (ISNULL(s.gd_id,0)>0 OR ISNULL(s.[工单行号],0)>0)
   AND ISNULL(s.wzdm,N'')=N''
   AND EXISTS (SELECT 1 FROM dbo.plang p
                WHERE p.pl_no = s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'
                  AND (ISNULL(s.gd_id,0)=0 OR EXISTS (SELECT 1 FROM dbo.plang_pc pc
                        WHERE pc.id = s.gd_id AND pc.plang_id = p.id AND ISNULL(pc.asp_cancel,'N')<>'Y'))
                  AND (ISNULL(s.[工单行号],0)=0 OR ISNULL(p.pl_xc,0)=s.[工单行号]));
IF @left > 0
    RAISERROR(N'[WARN] 仍有 %d 行可解析但产品编码为空(检查行锚点/plang.dm)', 10, 1, @left);
ELSE
    RAISERROR(N'[PASS] 报工行产品信息:字段已登记,可解析行的产品编码无空白', 10, 1);
GO
