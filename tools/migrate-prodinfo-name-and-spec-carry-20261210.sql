/* ============================================================
   migrate-prodinfo-name-and-spec-carry-20261210.sql — 2026-12-10
   产品信息表「产品名称」上纸面 + 规格书带入口径修正（存量回填）

   用户口径（2026-12-10）：
     ① 「产品信息表这里需要能增加产品名称，这个产品名称能自动填入到对应的规格书中
        （当规格书创建的时候）」；
     ② 「规格书中产品类别带入的就是当前的产品信息表中的产品功能类别的信息，
        同样当前客户名称能带入的时候顺带把客户编码也带入了」。

   本脚本只补**空值**，不改已填内容，幂等（重复执行 0 行）：
     ① 产品信息表：客户编码空、客户名称有值 ⇒ 按客户档案(dm_kh)补编码
        （客户编码列 2026-11-06 才加，老单只有客户名称）；
     ② 规格书：产品类别空 ⇒ 产品信息表「产品功能类别」（空才回落同名「产品类别」）
        —— 规格书没有「产品功能类别」字段，封面那格叫「产品类别」，与前端
        RD_SPEC_DOC.prodPick.map 的 from:['产品功能类别','产品类别'] 同序；
     ③ 规格书：客户编码空 ⇒ 产品信息表同列（①补出来的编码也在这条被带过去）；
     ④ 规格书：名称空 ⇒ 产品信息表「产品名称」。

   纸面/代码同批改动（不在本脚本）：
     · frontend/src/core/views/recordSheetConfigs.js：RD_PROD_INFO 一区加「产品名称」整行；
     · backend ButtonService.createSpecDraftFromProduct：产品类别取 产品功能类别、补 客户编码。

   两个账套都要执行（先正式 HSDZ_MES、后测试 HSDZ_MES_TEST）。
   ============================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51100, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END
GO

IF OBJECT_ID(N'dbo.rd_spec_doc_head', N'U') IS NULL
   OR OBJECT_ID(N'dbo.rd_prod_info_head', N'U') IS NULL
BEGIN
    THROW 51101, N'rd_spec_doc_head / rd_prod_info_head 不存在:本脚本只做存量回填,请先核对基线。', 1;
END
GO

BEGIN TRAN;

DECLARE @nProdCust int = 0, @nCat int = 0, @nCust int = 0, @nName int = 0, @n int = 0;

/* ── ① 产品信息表：客户编码空 + 客户名称有值 ⇒ 按客户档案补编码 ── */
IF COL_LENGTH(N'dbo.rd_prod_info_head', N'客户编码') IS NOT NULL
BEGIN
    EXEC sp_executesql N'
        UPDATE p SET [客户编码] = k.dm
        FROM dbo.rd_prod_info_head p
        JOIN dbo.dm_kh k ON k.mc = p.[客户名称]
        WHERE ISNULL(p.asp_cancel, N''N'') <> N''Y''
          AND ISNULL(p.[客户编码], N'''') = N''''
          AND ISNULL(p.[客户名称], N'''') <> N''''
          AND ISNULL(k.dm, N'''') <> N'''';
        SET @n = @@ROWCOUNT;',
        N'@n int OUTPUT', @n OUTPUT;
    SET @nProdCust = @n;
END
ELSE PRINT N'[SKIP] rd_prod_info_head.[客户编码] 不存在（测试库结构陈旧），跳过 ①';

/* ── ② 规格书：产品类别空 ⇒ 产品功能类别（空才回落同名 产品类别） ── */
UPDATE h SET [产品类别] = src.[类别]
FROM dbo.rd_spec_doc_head h
CROSS APPLY (
    SELECT TOP 1 COALESCE(
               NULLIF(LTRIM(RTRIM(p.[产品功能类别])), N''),
               NULLIF(LTRIM(RTRIM(p.[产品类别])), N'')
           ) AS [类别]
    FROM dbo.rd_prod_info_head p
    WHERE p.[产品编号] = h.[产品编号]
      AND ISNULL(p.asp_cancel, N'N') <> N'Y'
    ORDER BY p.id DESC
) src
WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
  AND ISNULL(h.[产品类别], N'') = N''
  AND NULLIF(LTRIM(RTRIM(src.[类别])), N'') IS NOT NULL;
SET @nCat = @@ROWCOUNT;

/* ── ③ 规格书：客户编码空 ⇒ 产品信息表同列 ── */
IF COL_LENGTH(N'dbo.rd_spec_doc_head', N'客户编码') IS NOT NULL
   AND COL_LENGTH(N'dbo.rd_prod_info_head', N'客户编码') IS NOT NULL
BEGIN
    EXEC sp_executesql N'
        UPDATE h SET [客户编码] = src.[编码]
        FROM dbo.rd_spec_doc_head h
        CROSS APPLY (
            SELECT TOP 1 p.[客户编码] AS [编码]
            FROM dbo.rd_prod_info_head p
            WHERE p.[产品编号] = h.[产品编号]
              AND ISNULL(p.asp_cancel, N''N'') <> N''Y''
            ORDER BY p.id DESC
        ) src
        WHERE ISNULL(h.asp_cancel, N''N'') <> N''Y''
          AND ISNULL(h.[客户编码], N'''') = N''''
          AND ISNULL(src.[编码], N'''') <> N'''';
        SET @n = @@ROWCOUNT;',
        N'@n int OUTPUT', @n OUTPUT;
    SET @nCust = @n;
END
ELSE PRINT N'[SKIP] 规格书/产品信息表缺 [客户编码] 列，跳过 ③';

/* ── ④ 规格书：名称空 ⇒ 产品信息表 产品名称 ── */
UPDATE h SET [名称] = src.[产品名称]
FROM dbo.rd_spec_doc_head h
CROSS APPLY (
    SELECT TOP 1 p.[产品名称]
    FROM dbo.rd_prod_info_head p
    WHERE p.[产品编号] = h.[产品编号]
      AND ISNULL(p.asp_cancel, N'N') <> N'Y'
    ORDER BY p.id DESC
) src
WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
  AND ISNULL(h.[名称], N'') = N''
  AND ISNULL(src.[产品名称], N'') <> N'';
SET @nName = @@ROWCOUNT;

/* ── 自检：回填条件已不存在（同一口径再查一遍，必须 0 行）── */
DECLARE @badCat int = (
    SELECT COUNT(*)
    FROM dbo.rd_spec_doc_head h
    CROSS APPLY (
        SELECT TOP 1 COALESCE(
                   NULLIF(LTRIM(RTRIM(p.[产品功能类别])), N''),
                   NULLIF(LTRIM(RTRIM(p.[产品类别])), N'')
               ) AS [类别]
        FROM dbo.rd_prod_info_head p
        WHERE p.[产品编号] = h.[产品编号]
          AND ISNULL(p.asp_cancel, N'N') <> N'Y'
        ORDER BY p.id DESC
    ) src
    WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
      AND ISNULL(h.[产品类别], N'') = N''
      AND NULLIF(LTRIM(RTRIM(src.[类别])), N'') IS NOT NULL
);

DECLARE @badName int = (
    SELECT COUNT(*)
    FROM dbo.rd_spec_doc_head h
    CROSS APPLY (
        SELECT TOP 1 p.[产品名称]
        FROM dbo.rd_prod_info_head p
        WHERE p.[产品编号] = h.[产品编号]
          AND ISNULL(p.asp_cancel, N'N') <> N'Y'
        ORDER BY p.id DESC
    ) src
    WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
      AND ISNULL(h.[名称], N'') = N''
      AND ISNULL(src.[产品名称], N'') <> N''
);

DECLARE @badCust int = 0;
IF COL_LENGTH(N'dbo.rd_spec_doc_head', N'客户编码') IS NOT NULL
   AND COL_LENGTH(N'dbo.rd_prod_info_head', N'客户编码') IS NOT NULL
BEGIN
    EXEC sp_executesql N'
        SELECT @n = COUNT(*)
        FROM dbo.rd_spec_doc_head h
        CROSS APPLY (
            SELECT TOP 1 p.[客户编码]
            FROM dbo.rd_prod_info_head p
            WHERE p.[产品编号] = h.[产品编号]
              AND ISNULL(p.asp_cancel, N''N'') <> N''Y''
            ORDER BY p.id DESC
        ) src
        WHERE ISNULL(h.asp_cancel, N''N'') <> N''Y''
          AND ISNULL(h.[客户编码], N'''') = N''''
          AND ISNULL(src.[客户编码], N'''') <> N'''';',
        N'@n int OUTPUT', @badCust OUTPUT;
END

PRINT N'[回填] 产品信息表 客户编码=' + CAST(@nProdCust AS nvarchar(20))
    + N' / 规格书 产品类别=' + CAST(@nCat AS nvarchar(20))
    + N' / 规格书 客户编码=' + CAST(@nCust AS nvarchar(20))
    + N' / 规格书 名称=' + CAST(@nName AS nvarchar(20));

IF @badCat + @badName + @badCust > 0
BEGIN
    ROLLBACK;
    THROW 51102, N'回填后仍有可带值但为空的规格书（产品类别/名称/客户编码），已整体回滚。', 1;
END

COMMIT;
PRINT N'[PASS] 规格书带入口径存量回填完成（幂等；重复执行影响 0 行）。';
