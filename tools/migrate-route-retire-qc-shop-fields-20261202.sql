/* ============================================================================
 * migrate-route-retire-qc-shop-fields-20261202.sql
 * 工艺路线(ROUTE)明细下线「是否质检 / 是否首检 / 生产车间」三个字段
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-02,截图圈的就是这三列):
 *   「这三个部分的存在意义不明确…当前的是否质检和是否首检都不是在这个地方进行处理,
 *     生产车间也不在这里进行处理。这些无用字段可以删除掉。」
 *
 * 口径:
 *   · 是否质检 / 是否首检:质检由「检验计划 / 检验单」流程承载,工艺路线上没有任何读写方
 *     (backend/frontend 全库检索 0 处)⇒ 下线;
 *   · 生产车间:车间是**产线档案**(bs_prod_line.生产车间)的属性,不是工艺路线的输入项
 *     (工序归口车间由 ProcessShop 按工序名判定)⇒ 界面下线;
 *     ⚠ 物理列暂留:ProcessTaskService 生成工序任务时仍按它做历史值兜底解析
 *       (只对 成型/切炭/组装/装箱 以外的未知工序有意义),直接删列会让转工单/排产 500。
 *
 * 做法(照 migrate-qc-insp-drop-tc-20261202.sql 先例):
 *   ① 删除 yj_field 三行 —— 明细表 / 列设置 / 保存都不再出现这三列,也不会再写这三列;
 *   ② 顺带清 yj_field_view 里指向它们的角色显隐覆盖行(否则是孤儿行);
 *   ③ 物理列全部保留留档,列中文注明改为「界面已下线」,免得后人当成漏登记又补回来;
 *   ④ 末尾自检:字段行无残留 / 角色覆盖无残留 / 物理列仍在(缺列只告警,不阻断)。
 *
 * 幂等:DELETE 按窄条件,重复执行 0 行;两账套 HSDZ_MES → HSDZ_MES_TEST 均执行。
 * ⚠ 不要改历史脚本 migrate-route-kingdee-fields.sql 的字节(一改就会被 DbSync 重新执行,
 *   把那三个字段再插回 yj_field);要恢复字段也另写新脚本,别回退本脚本。
 * ========================================================================== */

SET NOCOUNT ON;
GO

/* ---- ① 下线 yj_field 字段行 ---- */
DECLARE @n int;
SELECT @n = COUNT(*) FROM yj_field
 WHERE panel_code = N'ROUTE' AND col_name IN (N'是否质检', N'是否首检', N'生产车间');
IF @n > 0
BEGIN
    DELETE FROM yj_field
     WHERE panel_code = N'ROUTE' AND col_name IN (N'是否质检', N'是否首检', N'生产车间');
    PRINT N'[字段] ROUTE:已下线 ' + CAST(@n AS nvarchar(10)) + N' 行(是否质检 / 是否首检 / 生产车间)';
END
ELSE
    PRINT N'[字段] ROUTE:三个字段已不在(yj_field 无该行,幂等)';
GO

/* ---- ② 清理角色字段视图的显隐覆盖行(只存显隐;字段没了这些行就是孤儿) ---- */
IF OBJECT_ID(N'dbo.yj_field_view', N'U') IS NOT NULL
BEGIN
    DECLARE @m int;
    SELECT @m = COUNT(*) FROM yj_field_view
     WHERE panel_code = N'ROUTE' AND place_kind = N'detail'
       AND col_name IN (N'是否质检', N'是否首检', N'生产车间');
    IF @m > 0
    BEGIN
        DELETE FROM yj_field_view
         WHERE panel_code = N'ROUTE' AND place_kind = N'detail'
           AND col_name IN (N'是否质检', N'是否首检', N'生产车间');
        PRINT N'[视图] 已清角色字段视图覆盖 ' + CAST(@m AS nvarchar(10)) + N' 行';
    END
    ELSE
        PRINT N'[视图] 无角色字段视图覆盖行(幂等)';
END
ELSE
    PRINT N'[视图] 本库无 yj_field_view 表,跳过';
GO

/* ---- ③ 物理列保留留档:列中文注明改成「界面已下线」 ---- */
DECLARE @cols TABLE (col sysname PRIMARY KEY, note nvarchar(400));
INSERT INTO @cols (col, note) VALUES
 (N'是否质检', N'是否质检(界面已下线 2026-12-02):工艺路线不再维护质检标记 —— 质检由检验计划/检验单流程承载;本列不参与任何取数,仅留档历史'),
 (N'是否首检', N'是否首检(界面已下线 2026-12-02):首检由首件检验单流程承载,工艺路线不再维护该标记;本列仅留档历史'),
 (N'生产车间', N'生产车间(界面已下线 2026-12-02):车间是产线档案 bs_prod_line.生产车间 的属性,工艺路线不再录入;ProcessTaskService 生成工序任务时仍对历史值做兜底解析,本列保留勿删');
DECLARE @c sysname, @note nvarchar(400);
DECLARE curA CURSOR LOCAL FAST_FORWARD FOR SELECT col, note FROM @cols;
OPEN curA FETCH NEXT FROM curA INTO @c, @note;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.bs_route', @c) IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE major_id = OBJECT_ID(N'dbo.bs_route')
                      AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bs_route'), @c, 'ColumnId')
                      AND name = N'MS_Description' AND class = 1)
            EXEC sp_updateextendedproperty
                 @name = N'MS_Description', @value = @note,
                 @level0type = N'SCHEMA', @level0name = N'dbo',
                 @level1type = N'TABLE',  @level1name = N'bs_route',
                 @level2type = N'COLUMN', @level2name = @c;
        ELSE
            EXEC sp_addextendedproperty
                 @name = N'MS_Description', @value = @note,
                 @level0type = N'SCHEMA', @level0name = N'dbo',
                 @level1type = N'TABLE',  @level1name = N'bs_route',
                 @level2type = N'COLUMN', @level2name = @c;
        PRINT N'[列] bs_route.' + @c + N' 注明已更新为「界面已下线」';
    END
    FETCH NEXT FROM curA INTO @c, @note;
END
CLOSE curA DEALLOCATE curA;
GO

/* ---- ④ 自检 ---- */
DECLARE @bad nvarchar(400) = N'';
IF EXISTS (SELECT 1 FROM yj_field
            WHERE panel_code = N'ROUTE' AND col_name IN (N'是否质检', N'是否首检', N'生产车间'))
    SET @bad += N'yj_field 字段行仍存在; ';
IF OBJECT_ID(N'dbo.yj_field_view', N'U') IS NOT NULL
   AND EXISTS (SELECT 1 FROM yj_field_view
                WHERE panel_code = N'ROUTE' AND place_kind = N'detail'
                  AND col_name IN (N'是否质检', N'是否首检', N'生产车间'))
    SET @bad += N'角色字段视图覆盖行仍存在; ';
IF @bad <> N''
BEGIN
    RAISERROR(N'[FAIL] migrate-route-retire-qc-shop-fields-20261202: %s', 16, 1, @bad);
    RETURN;
END

DECLARE @detailCnt int;
SELECT @detailCnt = COUNT(*) FROM yj_field WHERE panel_code = N'ROUTE' AND place LIKE N'%detail%';
PRINT N'[信息] ROUTE 明细字段剩余 ' + CAST(@detailCnt AS nvarchar(10)) + N' 个';

DECLARE @miss nvarchar(200) = N'';
IF COL_LENGTH(N'dbo.bs_route', N'是否质检') IS NULL SET @miss += N'是否质检 ';
IF COL_LENGTH(N'dbo.bs_route', N'是否首检') IS NULL SET @miss += N'是否首检 ';
IF COL_LENGTH(N'dbo.bs_route', N'生产车间') IS NULL SET @miss += N'生产车间 ';
IF @miss <> N''
    RAISERROR(N'[WARN] bs_route 缺列(已被人工删除,不影响本次目标): %s', 10, 1, @miss);
ELSE
    RAISERROR(N'[PASS] ROUTE 三个字段已下线(界面/列设置不再出现),物理列保留留档', 10, 1);
GO
