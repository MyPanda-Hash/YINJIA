/* ============================================================================
   migrate-mix-bom-overage-20261208.sql
   混料物料清单(bs_mix_bom / MIX_BOM)增加「超额数量%」+「理论最高灌料重量g」,
   并把已有清单的「单支含量g」按「理论最高灌料重量g × 添加比例」重算

   用户口径(2026-12-08,原话):
     「1.在当前这个混料物料清单中增加一个可以调整超额数量默认为百分之3
      2.按照当前的理论最高灌料重量*各个物料的比例得出的最终的单只比例重量,
        然后再乘订单数。可以先查看当前的混料计算方式。」

   为什么要有这条迁移:
     · 混料物料清单原来只是把烧结工艺清单「成型配方」的「单支物料含量」原样抄过来
       (B-34-04 那张抄的是 58.27…,合计 149.4 = 配方引擎的**干重**合计);
       用户要的口径是「理论最高灌料重量(160.3)× 各物料比例」= 单支实际要投的克数,
       两者差一个水分/密度口径,不是同一个数。
     · 归档入口(ProcBomArchiveSyncService.syncSinterProc)从本版起按新口径重算;
       但**已经归档**的清单不会自动重算,现场也不会为了改一个数重新走一遍归档 ⇒
       本脚本按「来源单号」把 rd_mold_proc_head.理论最高灌料重量g 回填到清单,
       并重算单支含量g。
     · 「超额数量%」是**可在清单表头调整**的领料余量(默认 3%),领料/扫码混料时
       按 `单支含量g × (1 + 超额数量%/100) × 订单数量` 出应投量;
       它不写进单支含量g本身(单支含量g 是物料的物理含量,不是领料余量)。

   范围与口径:
     ① 只处理 **烧结工艺清单 RD_MOLD_PROC**(它有「理论最高灌料重量g」);
        X烧结工艺清单没有这一列 ⇒ 其清单保留源单的「单支含量g」,只补 超额数量 默认值。
     ② 只认**已归档 + 未作废**的烧结单(yj_doc_status.archived='Y' 且 canceled<>'Y'),
        与归档同步取数一致;源单号为空/查不到的清单不动(手工维护或历史脏数据,不猜)。
     ③ 添加比例支持 `39.00%` / `39%` / `0.39` / `39` 四种写法(含 % 或 >1 按百分数解释)。
     ④ 理论最高灌料重量为空/非正数、添加比例解析不出的行:单支含量g **保持原值**
        (宁可不动,也不写 0 把料算没)。
     ⑤ 行级操作:同一张清单独表 doc 模式,表头值落在每行;超额数量只补空值,不覆盖
        (现场已把 3% 改成 5% 的,重跑迁移不会被改回 3%)。
     ⑥ 幂等:重跑结果一致;末尾打印前后对比与守卫。
     ⑦ 两账套都执行(先正式 HSDZ_MES,后测试 HSDZ_MES_TEST)。

   执行(两账套,先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-overage-20261208.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-overage-20261208.sql

   ⚠ 本脚本注释里不写「斜杠 + 星号」相邻组合(T-SQL 块注释可嵌套,会被当成嵌套注释起始)。
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

IF OBJECT_ID(N'dbo.bs_mix_bom', N'U') IS NULL
    THROW 51000, N'bs_mix_bom 不存在(请先跑 migrate-mix-bom-20261118.sql)。', 1;

/* ── ① 表结构:两列 + 超额数量默认值 ─────────────────────────────────────────
   ⚠ 这里必须单独一批(GO)。同一批里 ALTER TABLE ADD 列、后面的 UPDATE 又按名字引用
   新列,SQL Server 在**编译期**就会报 "Invalid column name"(批内看不到刚加的列)。 */
IF COL_LENGTH('dbo.bs_mix_bom', N'理论最高灌料重量g') IS NULL
    ALTER TABLE dbo.bs_mix_bom ADD 理论最高灌料重量g nvarchar(50) NULL;

IF COL_LENGTH('dbo.bs_mix_bom', N'超额数量') IS NULL
    ALTER TABLE dbo.bs_mix_bom ADD 超额数量 nvarchar(20) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints
                WHERE parent_object_id = OBJECT_ID(N'dbo.bs_mix_bom')
                  AND name = N'df_bs_mix_bom_overage')
    ALTER TABLE dbo.bs_mix_bom
        ADD CONSTRAINT df_bs_mix_bom_overage DEFAULT (N'3') FOR 超额数量;
GO

/* ── ②~⑨ 数据回填 / 元数据 / 译名 / 自查(列已存在,本批可安全引用) ───────── */
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @pourFilled int = 0, @contentRecalc int = 0, @overFilled int = 0;
DECLARE @blankOver int = 0, @badContent int = 0;

BEGIN TRY
    BEGIN TRANSACTION;

    /* ── ② 中文注明(已有不覆盖) ───────────────────────────────────────────── */
    IF COL_LENGTH('dbo.bs_mix_bom', N'理论最高灌料重量g') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                        JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
                       WHERE ep.major_id = OBJECT_ID(N'dbo.bs_mix_bom') AND ep.name = N'MS_Description'
                         AND c.name = N'理论最高灌料重量g')
        EXEC sp_addextendedproperty N'MS_Description',
            N'理论最高灌料重量g(归档时从 rd_mold_proc_head 同名列带入;单支含量g = 本值 × 添加比例;X烧结工艺清单无此列,留空)',
            N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom', N'COLUMN', N'理论最高灌料重量g';

    IF COL_LENGTH('dbo.bs_mix_bom', N'超额数量') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                        JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
                       WHERE ep.major_id = OBJECT_ID(N'dbo.bs_mix_bom') AND ep.name = N'MS_Description'
                         AND c.name = N'超额数量')
        EXEC sp_addextendedproperty N'MS_Description',
            N'超额数量%(可调整的领料余量,默认 3;应投量 = 单支含量g × (1 + 本值/100) × 订单数量)',
            N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom', N'COLUMN', N'超额数量';

    /* ── ③ 超额数量:空值补 3(不覆盖已有值) ───────────────────────────────── */
    UPDATE dbo.bs_mix_bom
       SET 超额数量 = N'3'
     WHERE ISNULL(asp_cancel, N'N') <> N'Y'
       AND (超额数量 IS NULL OR LTRIM(RTRIM(超额数量)) = N'');
    SET @overFilled = @@ROWCOUNT;

    /* ── ④ 回填 理论最高灌料重量g(烧结工艺清单 RD_MOLD_PROC 来源) ─────────── */
    IF OBJECT_ID(N'dbo.rd_mold_proc_head', N'U') IS NOT NULL
    BEGIN
        ;WITH src AS (
            SELECT h.单据编号 AS no,
                   ISNULL(h.理论最高灌料重量g, N'') AS pour
              FROM dbo.rd_mold_proc_head h
              JOIN dbo.yj_doc_status s
                ON s.panel_code = N'RD_MOLD_PROC' AND s.doc_no = h.单据编号
             WHERE ISNULL(s.archived, N'N') = 'Y'
               AND ISNULL(s.canceled, N'N') <> 'Y'
               AND ISNULL(h.asp_cancel, N'N') <> 'Y'
               AND ISNULL(h.理论最高灌料重量g, N'') <> N''
        )
        UPDATE b
           SET b.理论最高灌料重量g = src.pour
          FROM dbo.bs_mix_bom b
          JOIN src ON src.no = b.来源单号
         WHERE ISNULL(b.asp_cancel, N'N') <> N'Y'
           -- 已经有同值的不重复写;值不同则覆盖(源单是唯一出处)
           AND ISNULL(b.理论最高灌料重量g, N'') <> src.pour;
        SET @pourFilled = @@ROWCOUNT;
    END
    ELSE
        PRINT N'[SKIP] rd_mold_proc_head 不存在,本库跳过理论最高灌料重量回填';

    /* ── ⑤ 重算 单支含量g = 理论最高灌料重量g × 添加比例 ───────────────────── */
    IF OBJECT_ID(N'dbo.rd_mold_proc_head', N'U') IS NOT NULL
    BEGIN
        ;WITH src AS (
            SELECT h.单据编号 AS no,
                   ISNULL(h.理论最高灌料重量g, N'') AS pour
              FROM dbo.rd_mold_proc_head h
              JOIN dbo.yj_doc_status s
                ON s.panel_code = N'RD_MOLD_PROC' AND s.doc_no = h.单据编号
             WHERE ISNULL(s.archived, N'N') = 'Y'
               AND ISNULL(s.canceled, N'N') <> 'Y'
               AND ISNULL(h.asp_cancel, N'N') <> 'Y'
               AND ISNULL(h.理论最高灌料重量g, N'') <> N''
        )
        UPDATE b
           SET b.单支含量g = CONVERT(nvarchar(50),
                                CAST(CAST(ROUND(p.pour * r.ratio, 2) AS decimal(18,2)) AS nvarchar(50)))
          FROM dbo.bs_mix_bom b
          JOIN src ON src.no = b.来源单号
          CROSS APPLY (SELECT TRY_CAST(REPLACE(src.pour, N' ', N'') AS decimal(18,4)) AS pour) p
          CROSS APPLY (SELECT CASE
                                  WHEN CHARINDEX(N'%', b.添加比例) > 0
                                    OR CHARINDEX(N'％', b.添加比例) > 0
                                  THEN TRY_CAST(REPLACE(REPLACE(REPLACE(b.添加比例, N'%', N''), N'％', N''), N' ', N'') AS decimal(18,6)) / 100.0
                                  WHEN TRY_CAST(REPLACE(b.添加比例, N' ', N'') AS decimal(18,6)) > 1
                                  THEN TRY_CAST(REPLACE(b.添加比例, N' ', N'') AS decimal(18,6)) / 100.0
                                  ELSE TRY_CAST(REPLACE(b.添加比例, N' ', N'') AS decimal(18,6))
                              END AS ratio) r
         WHERE ISNULL(b.asp_cancel, N'N') <> N'Y'
           AND p.pour IS NOT NULL AND p.pour > 0
           AND r.ratio IS NOT NULL AND r.ratio > 0
           AND ISNULL(b.添加比例, N'') <> N'';
        SET @contentRecalc = @@ROWCOUNT;
    END

    /* ── ⑥ 面板字段(表头;超额数量可编辑,理论最高灌料重量只读) ──────────── */
    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'MIX_BOM' AND col_name = N'理论最高灌料重量g')
        INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                              display_field, place, seq, width, editable, required, hidden, visible)
        VALUES ('MIX_BOM', N'理论最高灌料重量g', N'理论最高灌料重量g', N'Theoretical Max Fill Weight (g)',
                N'文本', NULL, NULL, NULL, NULL, N'header', 75, 130, 0, 0, 0, 1);

    UPDATE yj_field
       SET label = N'理论最高灌料重量g', label_en = N'Theoretical Max Fill Weight (g)',
           place = N'header', seq = 75, width = 130, editable = 0, required = 0, hidden = 0, visible = 1
     WHERE panel_code = 'MIX_BOM' AND col_name = N'理论最高灌料重量g';

    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'MIX_BOM' AND col_name = N'超额数量')
        INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                              display_field, place, seq, width, editable, required, hidden, visible)
        VALUES ('MIX_BOM', N'超额数量', N'超额数量%', N'Excess Quantity (%)',
                N'文本', NULL, NULL, NULL, NULL, N'header', 80, 110, 1, 0, 0, 1);

    UPDATE yj_field
       SET label = N'超额数量%', label_en = N'Excess Quantity (%)',
           place = N'header', seq = 80, width = 110, editable = 1, required = 0, hidden = 0, visible = 1
     WHERE panel_code = 'MIX_BOM' AND col_name = N'超额数量';

    /* ── ⑦ 新建默认值:新单表头自动带 超额数量% = 3 ─────────────────────────── */
    UPDATE yj_panel
       SET config = JSON_MODIFY(CASE WHEN ISJSON(config) = 1 THEN config ELSE N'{}' END,
                                '$.headDefaults."超额数量%"', N'3')
     WHERE panel_code = 'MIX_BOM';

    /* ── ⑧ 译名(两个标签 × 10 语言;已有即跳过) ───────────────────────────── */
    DECLARE @tr TABLE (scope nvarchar(20), ref_key nvarchar(200), locale nvarchar(10), text nvarchar(500));
    INSERT INTO @tr (scope, ref_key, locale, text) VALUES
     ('field', N'超额数量%', 'en', N'Excess Quantity (%)'),
     ('field', N'超额数量%', 'ja', N'超過数量%'),
     ('field', N'超额数量%', 'ko', N'초과 수량%'),
     ('field', N'超额数量%', 'es', N'Cantidad en exceso (%)'),
     ('field', N'超额数量%', 'fr', N'Quantité excédentaire (%)'),
     ('field', N'超额数量%', 'de', N'Überschussmenge (%)'),
     ('field', N'超额数量%', 'ru', N'Избыточное количество (%)'),
     ('field', N'超额数量%', 'vi', N'Số lượng vượt (%)'),
     ('field', N'超额数量%', 'th', N'ปริมาณส่วนเกิน (%)'),
     ('field', N'超额数量%', 'zh-TW', N'超額數量%'),
     ('field', N'理论最高灌料重量g', 'en', N'Theoretical Max Fill Weight (g)'),
     ('field', N'理论最高灌料重量g', 'ja', N'理論最高充填重量g'),
     ('field', N'理论最高灌料重量g', 'ko', N'이론적 최대 충전 무게 g'),
     ('field', N'理论最高灌料重量g', 'es', N'Peso de llenado máximo teórico g'),
     ('field', N'理论最高灌料重量g', 'fr', N'Poids théorique maximum d''irrigation g'),
     ('field', N'理论最高灌料重量g', 'de', N'Theoretisch höchstes Bewässerungsgewicht g'),
     ('field', N'理论最高灌料重量g', 'ru', N'Теоретический максимальный вес полива g'),
     ('field', N'理论最高灌料重量g', 'vi', N'Trọng lượng rót cao nhất theo lý thuyết g'),
     ('field', N'理论最高灌料重量g', 'th', N'น้ำหนักบรรจุสูงสุดตามทฤษฎี g'),
     ('field', N'理论最高灌料重量g', 'zh-TW', N'理論最高灌料重量g');

    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
      FROM @tr t
     WHERE NOT EXISTS (SELECT 1 FROM yj_translation y
                        WHERE y.scope = t.scope AND y.ref_key = t.ref_key AND y.locale = t.locale);

    -- 存量 en 译名历史值是中文(「理论最高灌料重量g」),本节顺手更正;其余语言缺失的已由上面补齐
    UPDATE yj_translation
       SET text = N'Theoretical Max Fill Weight (g)'
     WHERE scope = 'field' AND ref_key = N'理论最高灌料重量g' AND locale = 'en'
       AND text <> N'Theoretical Max Fill Weight (g)';

    /* ── ⑨ 自查 ─────────────────────────────────────────────────────────────── */
    SELECT @blankOver = COUNT(*) FROM dbo.bs_mix_bom
     WHERE ISNULL(asp_cancel, N'N') <> N'Y'
       AND (超额数量 IS NULL OR LTRIM(RTRIM(超额数量)) = N'');

    -- 有理论最高灌料重量的行,单支含量g 必须是可解析的数(不是空的/文本)
    SELECT @badContent = COUNT(*) FROM dbo.bs_mix_bom
     WHERE ISNULL(asp_cancel, N'N') <> N'Y'
       AND ISNULL(理论最高灌料重量g, N'') <> N''
       AND TRY_CAST(REPLACE(REPLACE(单支含量g, N'g', N''), N' ', N'') AS decimal(18,4)) IS NULL;

    PRINT N'[INFO] 超额数量补默认值行数:' + CONVERT(nvarchar(20), @overFilled)
        + N';理论最高灌料重量回填行数:' + CONVERT(nvarchar(20), @pourFilled)
        + N';单支含量g 重算行数:' + CONVERT(nvarchar(20), @contentRecalc);
    PRINT N'[CHECK] 超额数量仍为空:' + CONVERT(nvarchar(20), @blankOver)
        + N';有理论最高灌料重量但单支含量g 不是数字:' + CONVERT(nvarchar(20), @badContent);

    IF @blankOver > 0
        THROW 51000, N'迁移后仍有「超额数量」为空的行:检查 UPDATE 条件或默认值约束', 1;
    IF @badContent > 0
        THROW 51000, N'有「理论最高灌料重量g」的行「单支含量g」不是数字:检查添加比例/重算 SQL', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/* ── 结果预览:最近 10 张清单的每行(便于现场核对 62.52/40.08/44.88/12.82) ── */
SELECT TOP 10 b.单据编号, b.产品编号, b.行序, b.物料名称, b.添加比例,
              b.单支含量g, b.理论最高灌料重量g, b.超额数量
  FROM dbo.bs_mix_bom b
 WHERE ISNULL(b.asp_cancel, N'N') <> N'Y'
 ORDER BY b.单据编号 DESC, b.行序;
SELECT N'RESULT: MIX-BOM-OVERAGE-READY' AS 结果;
