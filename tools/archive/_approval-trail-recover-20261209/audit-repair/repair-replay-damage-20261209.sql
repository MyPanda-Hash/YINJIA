/* =============================================================================
   repair-replay-damage-20261209.sql
   -----------------------------------------------------------------------------
   用途：把 2026-12-09 13:32「裸 DbSync 整链重放」在**非审批、非角色**部分造成的覆盖，
        按「重放之前」的备份回正。已另行处理的两项不在本脚本内：
          · yj_form_approval（审批留痕）—— 已回灌（台账 #136/#137）
          · yj_user.role_id（用户角色）   —— 已按 12-08 快照恢复（台账 #138）

   本脚本修三样（都是 12-08 快照 vs 重放后实测出来的差集，别的都不动）：
     1) yj_translation  —— i18n-fix-refkey.sql 里 `DELETE FROM yj_translation;` 把词条表清空后
        只重新灌了 9 月基线：实测 en 2320→482、ja 873→89、zh-TW 387→0，总计 -7020 行。
        ⇒ 按 (scope, ref_key, locale) 从备份回灌：缺的补、被改成基线值的改回来。
     2) yj_panel        —— migrate-arch-single-doc / migrate-panel-modules / _bs_part2_meta 把 15 个面板的
        category / detail_key / module_group 改成了老口径；另外插进了一个 demo 面板 BOM（物料清单）。
        ⇒ 15 个面板按备份回正；BOM 面板（备份里没有、且指纹一致）删掉。
     3) yj_field        —— 上面两条同时把 18 个字段的 place 从 query,detail 改成了 detail
        （客户/供应商/数据字典三个档案面板），并给 BOM/EMP/ROUTE/UOM 插了 24 个 demo 字段。
        ⇒ place 按备份回正；24 个 demo 字段（备份里没有）删掉。

   前置：把**重放之前**的备份还原成本机/同实例的 HSDZ_MES_REC_AUDIT（脚本 §0 若发现不存在会自动还原，
        备份路径默认 C:\yinjia\backup\pre-deploy-20261209-002120.bak，可用 @BAK 改）。
   幂等：可重复跑；UPDATE 只动「与备份不同」的行，DELETE 只删「备份里没有、且指纹对得上」的行。
   运行：在目标账套库（HSDZ_MES / HSDZ_MES_TEST）里执行，需 sysadmin 或对该库有写权限：
         sqlcmd -S localhost -E -d HSDZ_MES -b -f 65001 -i repair-replay-damage-20261209.sql
   ============================================================================= */

SET NOCOUNT ON;

DECLARE @SRC sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @BAK nvarchar(400) = N'C:\yinjia\backup\pre-deploy-20261209-002120.bak';

IF DB_NAME() = N'master'
BEGIN
    PRINT N'请在目标账套库里执行本脚本（-d HSDZ_MES），不要连 master。';
    SET NOEXEC ON;
END
GO
SET NOEXEC OFF;   -- 上一段的 NOEXEC 只在本批生效,这里显式复位
GO

/* ═════════ 0. 源库(重放前的备份)不存在就先还原 ═════════ */
DECLARE @SRC sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @BAK nvarchar(400) = N'C:\yinjia\backup\pre-deploy-20261209-002120.bak';
DECLARE @DP nvarchar(400) = CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS nvarchar(400));
IF DB_ID(@SRC) IS NULL
BEGIN
    PRINT N'[0] 还原源库 ' + @SRC + N' ...';
    DECLARE @sql nvarchar(max) =
        N'RESTORE DATABASE ' + QUOTENAME(@SRC) + N' FROM DISK = N''' + @BAK + N''' WITH ' +
        N'MOVE N''ASPSMT'' TO N''' + @DP + @SRC + N'.mdf'', ' +
        N'MOVE N''ASPSMT_log'' TO N''' + @DP + @SRC + N'_log.ldf'', REPLACE, RECOVERY';
    EXEC sp_executesql @sql;
    PRINT N'[0] 源库还原完成';
END
ELSE PRINT N'[0] 源库已存在,跳过还原';
GO

/* ═════════ 1. 词条：按 (scope, ref_key, locale) 回灌 ═════════ */
DECLARE @src sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @before int = (SELECT COUNT(*) FROM dbo.yj_translation);
DECLARE @upd int, @ins int, @sql nvarchar(max);

SET @sql = N'
UPDATE t SET text = s.text, source = s.source
  FROM dbo.yj_translation t
  JOIN ' + QUOTENAME(@src) + N'.dbo.yj_translation s
    ON s.scope = t.scope AND s.ref_key = t.ref_key AND s.locale = t.locale
 WHERE t.text <> s.text OR ISNULL(t.source, '''') <> ISNULL(s.source, '''');';
EXEC sp_executesql @sql; SET @upd = @@ROWCOUNT;

SET @sql = N'
INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
SELECT s.scope, s.ref_key, s.locale, s.text, s.source
  FROM ' + QUOTENAME(@src) + N'.dbo.yj_translation s
 WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t
                    WHERE t.scope = s.scope AND t.ref_key = s.ref_key AND t.locale = s.locale);';
EXEC sp_executesql @sql; SET @ins = @@ROWCOUNT;

DECLARE @after int = (SELECT COUNT(*) FROM dbo.yj_translation);
PRINT N'[1] 词条: 原 ' + CAST(@before AS nvarchar(10)) + N' 行 → 改回 ' + CAST(@upd AS nvarchar(10))
      + N' 行 / 补回 ' + CAST(@ins AS nvarchar(10)) + N' 行 → 现 ' + CAST(@after AS nvarchar(10)) + N' 行';
GO

/* ═════════ 2. 面板：15 个被改口径的按备份回正 ═════════ */
DECLARE @src sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @sql nvarchar(max);
SET @sql = N'
UPDATE p SET category = s.category, detail_key = s.detail_key, module_group = s.module_group
  FROM dbo.yj_panel p
  JOIN ' + QUOTENAME(@src) + N'.dbo.yj_panel s ON s.panel_code = p.panel_code
 WHERE p.panel_code IN (''CGD'',''ERPLG'',''FIELDMGR'',''GFDA'',''KHDA'',''KHDD'',''PROD_MOLD'',
                        ''QC_INSP_REQ'',''QC_OQC_ITEMMAP'',''RD_EXTRA_REC_FILE'',''SAMPLE_REG'',
                        ''STOCK_STATUS'',''WHLOC'',''WLBOM'',''ZDGL'')
   AND (ISNULL(p.category,'''') <> ISNULL(s.category,'''')
        OR ISNULL(p.detail_key,'''') <> ISNULL(s.detail_key,'''')
        OR ISNULL(p.module_group,'''') <> ISNULL(s.module_group,''''));';
EXEC sp_executesql @sql;
PRINT N'[2] 面板口径回正: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 个';
GO

/* ═════════ 3. 字段：18 个 place 被改成 detail 的按备份改回 ═════════ */
DECLARE @src sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @sql nvarchar(max);
SET @sql = N'
UPDATE f SET place = s.place
  FROM dbo.yj_field f
  JOIN ' + QUOTENAME(@src) + N'.dbo.yj_field s
    ON s.panel_code = f.panel_code AND s.col_name = f.col_name AND s.label = f.label
 WHERE f.panel_code IN (''KHDA'',''GFDA'',''YWYDA'',''CKDA'',''ZDGL'')
   AND f.place = ''detail'' AND s.place LIKE ''%query%'';';
EXEC sp_executesql @sql;
PRINT N'[3] 字段 place 回正: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ 4. 删掉重放插进来的 demo 面板/字段（备份里没有才删） ═════════ */
DECLARE @src sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @sql nvarchar(max);

-- 4.1 demo 字段（口径取自 tools/_bs_part2_meta.sql）
SET @sql = N'
DELETE f FROM dbo.yj_field f
 WHERE (   (f.panel_code = ''BOM''  AND f.col_name IN (N''物料清单编码'',N''父件编码'',N''父件名称'',N''虚拟件'',N''版本号'',N''计量单位'',N''生产数量'',N''生产车间'',N''预入仓库'',N''默认BOM'',N''子件编码'',N''子件名称'',N''规格型号'',N''子件计量单位'',N''定额数量'',N''损耗率%'',N''需用数量''))
       OR (f.panel_code = ''EMP''   AND f.col_name IN (N''业务员'',N''证件类型'',N''职务'',N''职称'',N''办公电话''))
       OR (f.panel_code = ''ROUTE'' AND f.col_name IN (N''生产车间''))
       OR (f.panel_code = ''UOM''   AND f.col_name IN (N''主单位'')) )
   AND NOT EXISTS (SELECT 1 FROM ' + QUOTENAME(@src) + N'.dbo.yj_field s
                    WHERE s.panel_code = f.panel_code AND s.col_name = f.col_name);';
EXEC sp_executesql @sql;
PRINT N'[4.1] 删除重放插入的 demo 字段: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

-- 4.2 demo 面板 BOM（备份里没有 + 指纹一致）
SET @sql = N'
DELETE p FROM dbo.yj_panel p
 WHERE p.panel_code = ''BOM'' AND p.line_table = ''bs_bom'' AND p.detail_key = ''children''
   AND NOT EXISTS (SELECT 1 FROM ' + QUOTENAME(@src) + N'.dbo.yj_panel s WHERE s.panel_code = p.panel_code);';
EXEC sp_executesql @sql;
PRINT N'[4.2] 删除重放插入的 demo 面板: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ 5. 自检 ═════════ */
DECLARE @src sysname = N'HSDZ_MES_REC_AUDIT';
DECLARE @sql nvarchar(max);
DECLARE @r1 int, @r2 int, @r3 int;

SET @sql = N'SELECT @x = COUNT(*) FROM ' + QUOTENAME(@src) + N'.dbo.yj_translation s
              WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t
                                 WHERE t.scope=s.scope AND t.ref_key=s.ref_key AND t.locale=s.locale)';
EXEC sp_executesql @sql, N'@x int OUTPUT', @x = @r1 OUTPUT;
SET @sql = N'SELECT @x = COUNT(*) FROM ' + QUOTENAME(@src) + N'.dbo.yj_field s
              WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_field f WHERE f.panel_code=s.panel_code AND f.col_name=s.col_name AND f.label=s.label AND f.place=s.place)';
EXEC sp_executesql @sql, N'@x int OUTPUT', @x = @r2 OUTPUT;
SET @sql = N'SELECT @x = COUNT(*) FROM dbo.yj_panel p WHERE p.panel_code = ''BOM''';
EXEC sp_executesql @sql, N'@x int OUTPUT', @x = @r3 OUTPUT;

select N'[5] 自检' as 项,
       (select count(*) from dbo.yj_translation) as 词条总行数,
       @r1 as 备份里还缺的词条键,
       @r2 as 字段place仍与备份不一致,
       @r3 as BOM面板是否还在_0为已删;
GO
