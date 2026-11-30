/* ============================================================
   migrate-saleout-order-no-20261130.sql — 2026-11-30
   销售出库单:表头「销售订单号」按明细行源单号回填(取首个 + `…` 省略)

   ── 背景(用户 2026-11-30 报障)──
   「下拉的销售出库单为什么没有关联销售订单号」——销售出库单选单/左栏那列「销售订单号」全空。
   根因:金蝶 `sal_out_bound` **表头没有订单号字段**,源单只挂在明细行(`src_bill_no` / `src_seq`);
   `deploy/sync-core.mjs` 只把行级源单号落进 `bl_sale_out.源单编号`(隐藏列),表头
   `bd_sale_out.销售订单号` 从来没人写 ⇒ 同步进来的单这一列恒空(MES 自己「销售订单→出库单」
   生单才有值)。

   ── 口径(用户原文 2026-11-30)──
   「多订单号只保留一个订单剩下…省略,但是模糊搜索对省略的订单号也能搜索」
     ① 表头 = 该单**行序最前**的那张订单号(有 行号 按 行号,再按行 id);
     ② 一行多单 ⇒ 追加 `…` 省略(如 `XQ-20260715-01…`);
     ③ 模糊搜索照样命中被省略的单号 —— 后端 keyword 对**明细列**走 EXISTS(含隐藏列 源单编号),
        见 `QueryService.appendDocFilters`;明细行 源单编号 一字不动。
   同步侧同口径:`deploy/sync-core.mjs` 的 `saleOutOrderNo()`(2026-11-30 起新单直接写表头,
   算不出时**不写**该键,避免把 MES 生单自带的销售订单号洗成 NULL)。

   ── 幂等与安全 ──
   · 只填「表头为空」的单据;已有值(MES 生单 / 上次回填)一律不动 ⇒ 重复执行 0 行;
   · 列名全程走 sp_executesql 动态拼串(批编译期不解析列名,缺列不会 207);
   · 测试库可能缺列 ⇒ 三态自检:缺列=提示跳过 / 有列但仍有漏填=RAISERROR 16 / 全填=OK;
   · 只取未作废行(`asp_cancel<>'Y'`),与列表 keyword 的 EXISTS 口径一致。
   ============================================================ */
SET NOCOUNT ON;
GO

-- ══════ ① 回填 ══════
DECLARE @hasTable int = CASE WHEN OBJECT_ID(N'dbo.bd_sale_out') IS NOT NULL
                              AND OBJECT_ID(N'dbo.bl_sale_out') IS NOT NULL THEN 1 ELSE 0 END;
DECLARE @hasHead int = COL_LENGTH(N'dbo.bd_sale_out', N'销售订单号');
DECLARE @hasLine int = COL_LENGTH(N'dbo.bl_sale_out', N'源单编号');
DECLARE @hasSeq int = COL_LENGTH(N'dbo.bl_sale_out', N'行号');
DECLARE @filled int = 0;

IF @hasTable = 0 OR @hasHead IS NULL OR @hasLine IS NULL
BEGIN
    RAISERROR(N'[SKIP] 本库缺 bd_sale_out/bl_sale_out 或 销售订单号/源单编号 列,跳过回填(不影响其它脚本)', 10, 1) WITH NOWAIT;
END
ELSE
BEGIN
    DECLARE @sql nvarchar(max);
    SET @sql = N'
    ;WITH ranked AS (
        SELECT l.单据编号,
               RTRIM(LTRIM(l.源单编号)) AS 订单号,
               ROW_NUMBER() OVER (PARTITION BY l.单据编号 ORDER BY '
               + CASE WHEN @hasSeq IS NULL THEN N'' ELSE N'ISNULL(l.行号, 2147483647), ' END
               + N'l.id) AS rn
        FROM dbo.bl_sale_out l
        WHERE ISNULL(l.源单编号, N'''') <> N''''
          AND ISNULL(l.asp_cancel, N''N'') <> N''Y''
    ), pick AS (
        SELECT 单据编号, 订单号 FROM ranked WHERE rn = 1
    ), cnt AS (
        SELECT 单据编号, COUNT(DISTINCT 订单号) AS n FROM ranked GROUP BY 单据编号
    )
    UPDATE h SET h.销售订单号 = CASE WHEN c.n > 1 THEN p.订单号 + N''…'' ELSE p.订单号 END
    FROM dbo.bd_sale_out h
    JOIN pick p ON p.单据编号 = h.单据编号
    JOIN cnt c ON c.单据编号 = h.单据编号
    WHERE ISNULL(h.销售订单号, N'''') = N'''';
    SELECT @n = @@ROWCOUNT;';
    DECLARE @n int = 0;
    EXEC sp_executesql @sql, N'@n int OUTPUT', @n OUTPUT;
    SET @filled = @n;
    RAISERROR(N'[INFO] 本次回填表头销售订单号 %d 张(只填原本为空的)', 10, 1, @n) WITH NOWAIT;
END
GO

-- ══════ ② 自检(severity 10 = 信息级,DbSync 会打印;16 = 判失败) ══════
DECLARE @hasHead2 int = COL_LENGTH(N'dbo.bd_sale_out', N'销售订单号');
DECLARE @hasLine2 int = COL_LENGTH(N'dbo.bl_sale_out', N'源单编号');
IF OBJECT_ID(N'dbo.bd_sale_out') IS NULL OR OBJECT_ID(N'dbo.bl_sale_out') IS NULL
             OR @hasHead2 IS NULL OR @hasLine2 IS NULL
BEGIN
    RAISERROR(N'SELFCHECK SKIP  bd_sale_out.销售订单号 / bl_sale_out.源单编号 不存在', 10, 1) WITH NOWAIT;
END
ELSE
BEGIN
    DECLARE @left int = 0, @multi int = 0, @hit int = 0;
    DECLARE @sql2 nvarchar(max) = N'
        SELECT @left = (
            SELECT COUNT(*) FROM dbo.bd_sale_out h
            WHERE ISNULL(h.销售订单号, N'''') = N''''
              AND EXISTS (SELECT 1 FROM dbo.bl_sale_out l
                          WHERE l.单据编号 = h.单据编号
                            AND ISNULL(l.源单编号, N'''') <> N''''
                            AND ISNULL(l.asp_cancel, N''N'') <> N''Y'')
        );
        SELECT @multi = (
            SELECT COUNT(*) FROM dbo.bd_sale_out h
            WHERE h.销售订单号 LIKE N''%…''
        );
        SELECT @hit = (
            SELECT COUNT(*) FROM dbo.bd_sale_out h WHERE ISNULL(h.销售订单号, N'''') <> N''''
        );';
    EXEC sp_executesql @sql2, N'@left int OUTPUT, @multi int OUTPUT, @hit int OUTPUT',
         @left OUTPUT, @multi OUTPUT, @hit OUTPUT;
    IF @left = 0
        RAISERROR(N'SELFCHECK OK  bd_sale_out:表头销售订单号有值 %d 张,其中多单省略(…) %d 张,仍有行级源单却表头为空 %d 张', 10, 1, @hit, @multi, @left) WITH NOWAIT;
    ELSE
        RAISERROR(N'SELFCHECK FAIL bd_sale_out:仍有 %d 张「行级有源单编号、表头销售订单号为空」未回填', 16, 1, @left);
END
GO

PRINT N'migrate-saleout-order-no-20261130 完成';
GO
