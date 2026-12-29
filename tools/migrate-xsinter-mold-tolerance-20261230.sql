-- X 烧结只调整已有公差字段的取值来源。标准库中“默认”是分组名，seq=0 留给用户指定默认值。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请在 MES 正式或测试账套执行', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=N'RD_X_SINTER')
   OR OBJECT_ID(N'dbo.rd_sinter_tolerance', N'U') IS NULL
   OR COL_LENGTH(N'dbo.rd_sinter_tolerance', N'炭棒外径公差') IS NULL
   OR COL_LENGTH(N'dbo.rd_sinter_tolerance', N'炭棒内径公差') IS NULL
   OR COL_LENGTH(N'dbo.rd_sinter_tolerance', N'停用') IS NULL
BEGIN
    PRINT N'[SKIP] 此账套没有 X 烧结面板或缺少生产模具表及所需列';
    RETURN;
END;

DECLARE @fields TABLE (label nvarchar(30) PRIMARY KEY, lib nvarchar(30) UNIQUE);
INSERT @fields VALUES (N'炭棒外径公差', N'xsinter.od.tol'), (N'炭棒内径公差', N'xsinter.id.tol');
BEGIN TRANSACTION;
IF EXISTS (
    SELECT t.label FROM @fields t
    LEFT JOIN dbo.yj_field f WITH (UPDLOCK,HOLDLOCK)
      ON f.panel_code=N'RD_X_SINTER' AND f.label=t.label
    GROUP BY t.label HAVING COUNT(f.id)<>1 OR COUNT(CASE WHEN f.col_name=t.label THEN 1 END)<>1
)
    THROW 51001, N'X 烧结内外径公差字段缺失、重复或物理列映射异常', 1;

-- 只在字段首次绑定且该专用库完全为空时初始化。重跑不恢复已删条目，不改停用项或用户排序。
DECLARE @seed TABLE (lib nvarchar(30), val nvarchar(max), seq int);
DECLARE @counts TABLE (label nvarchar(30), val nvarchar(max), freq int);
INSERT @counts
EXEC sys.sp_executesql N'
    SELECT v.label, v.val, COUNT(*)
    FROM dbo.rd_sinter_tolerance m
    CROSS APPLY (VALUES
        (N''炭棒外径公差'', LTRIM(RTRIM(m.[炭棒外径公差]))),
        (N''炭棒内径公差'', LTRIM(RTRIM(m.[炭棒内径公差])))
    ) v(label,val)
    WHERE ISNULL(m.[停用],0)=0 AND NULLIF(v.val,N'''') IS NOT NULL
    GROUP BY v.label, v.val';
INSERT @seed
SELECT t.lib, c.val, 10 * ROW_NUMBER() OVER (PARTITION BY t.lib ORDER BY c.freq DESC, c.val)
FROM @counts c JOIN @fields t ON t.label=c.label
JOIN dbo.yj_field f ON f.panel_code=N'RD_X_SINTER' AND f.label=t.label
WHERE (ISNULL(f.data_type,N'')<>N'标准库' OR ISNULL(f.dict_sql,N'')<>t.lib)
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_std_lib l WITH (UPDLOCK,HOLDLOCK) WHERE l.lib_code=t.lib);

DECLARE @expected int=(SELECT COUNT(*) FROM @seed);
INSERT dbo.yj_std_lib (lib_code,item_code,content,seq,enabled,asp_user1,asp_time1)
SELECT lib,N'默认',val,seq,1,N'seed',SYSDATETIME() FROM @seed;
IF @@ROWCOUNT<>@expected
    THROW 51002, N'X 烧结公差标准库初始化行数异常', 1;

UPDATE f SET data_type=N'标准库', dict_sql=t.lib
FROM dbo.yj_field f JOIN @fields t ON f.label=t.label AND f.col_name=t.label
WHERE f.panel_code=N'RD_X_SINTER'
  AND (ISNULL(f.data_type,N'')<>N'标准库' OR ISNULL(f.dict_sql,N'')<>t.lib);
IF @@ROWCOUNT>2
    THROW 51003, N'X 烧结公差字段更新越界', 1;
IF (SELECT COUNT(*) FROM dbo.yj_field f JOIN @fields t ON f.label=t.label
    WHERE f.panel_code=N'RD_X_SINTER' AND f.data_type=N'标准库' AND f.dict_sql=t.lib)<>2
    THROW 51004, N'X 烧结内外径公差标准库绑定失败', 1;
COMMIT;
PRINT N'[PASS] X 烧结公差字段已绑定，新增候选数 '+CONVERT(nvarchar(20),@expected);
