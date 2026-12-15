/* migrate-qc-dept-sign-20261215.sql(2026-12-15)
 *
 * 用户报障:「试产申请单(姓名,年月日填写不了),查看其他单据是否有这个问题。」
 *
 * 根因:纸面「相关部门意见」的部门会签区里,每个子区右侧都印着「签名:___ 年 月 日」,
 *   但 DocSheet 在 deptSignBottom 未开启的分支只渲染了纯印刷文本(无 v-model、无输入框);
 *   docSheetConfigs 里 QC_SCP / QC_JJF / QC_BHC / QC_BHZ 的 dept 子区也没有 signKey/dateKey。
 *   结果 = 这四类单据(含展开继承 QC_BHC 的 QC_BHCP)的会签签名/日期一个字也填不了。
 *
 * 本次口径:
 *   · 每个部门会签子区各绑**独立**签名列 + 日期列(性能/工艺各自一份,互不覆盖);
 *   · 全部 editable=1、hidden=1(只上纸面,不进通用表单/列表),place=header;
 *   · 日期列的纸面是「年_月_日」三段,存 'YYYY-MM-DD' 文本(nvarchar(20),同 QC_TC_IN.品质部日期);
 *   · 只加列与字段登记,不回填历史值(之前根本没有这些字段,空就是没填过);
 *   · 幂等:加列 IF COL_LENGTH IS NULL、字段/译名判重;正式库 + 测试库各跑一次。
 *
 * 表 / 字段对照(QC_BHCP 是独立头表 qc_bhc_cp,不是 qc_bhc):
 *   qc_bhc / qc_bhc_cp : 产品开发部性能签名/日期、产品开发部工艺签名/日期、销售部签名/日期
 *   qc_bhz             : 研发部签名/日期、产品开发部签名/日期
 *   qc_jjf             : 产品开发部性能签名/日期、产品开发部工艺签名/日期、品质部签名/日期
 *   qc_scp             : 研发部签名/日期、产品开发部签名/日期、品质部签名/日期
 *
 * 纸面配置在 frontend/src/core/views/docSheetConfigs.js;
 * 渲染在 frontend/src/core/views/DocSheet.vue 的 dept 子区签名行(2026-12-15)。
 */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
PRINT N'== migrate-qc-dept-sign-20261215 ==';
GO

/* ═════════ A. 物理列(动态拼串:同批不解析新列名)+ 中文注明 ═════════ */
DECLARE @cols TABLE (tbl sysname, col sysname, [desc] nvarchar(500));
INSERT INTO @cols (tbl, col, [desc]) VALUES
    (N'qc_bhc',   N'产品开发部性能签名', N'产品开发部-性能意见会签签名(2026-12-15 修正:原先纸面只有装饰文本,填不了)'),
    (N'qc_bhc',   N'产品开发部性能日期', N'产品开发部-性能意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_bhc',   N'产品开发部工艺签名', N'产品开发部-工艺意见会签签名(2026-12-15)'),
    (N'qc_bhc',   N'产品开发部工艺日期', N'产品开发部-工艺意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_bhc',   N'销售部签名',        N'销售部意见会签签名(2026-12-15)'),
    (N'qc_bhc',   N'销售部日期',        N'销售部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_bhc_cp',N'产品开发部性能签名', N'产品开发部-性能意见会签签名(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhc_cp',N'产品开发部性能日期', N'产品开发部-性能意见会签日期(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhc_cp',N'产品开发部工艺签名', N'产品开发部-工艺意见会签签名(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhc_cp',N'产品开发部工艺日期', N'产品开发部-工艺意见会签日期(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhc_cp',N'销售部签名',        N'销售部意见会签签名(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhc_cp',N'销售部日期',        N'销售部意见会签日期(2026-12-15;QC_BHCP 独立头表)'),
    (N'qc_bhz',   N'研发部签名',        N'研发部意见会签签名(2026-12-15)'),
    (N'qc_bhz',   N'研发部日期',        N'研发部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_bhz',   N'产品开发部签名',    N'产品开发部意见会签签名(2026-12-15)'),
    (N'qc_bhz',   N'产品开发部日期',    N'产品开发部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_jjf',   N'产品开发部性能签名', N'产品开发部-性能意见会签签名(2026-12-15)'),
    (N'qc_jjf',   N'产品开发部性能日期', N'产品开发部-性能意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_jjf',   N'产品开发部工艺签名', N'产品开发部-工艺意见会签签名(2026-12-15)'),
    (N'qc_jjf',   N'产品开发部工艺日期', N'产品开发部-工艺意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_jjf',   N'品质部签名',        N'品质部意见会签签名(2026-12-15)'),
    (N'qc_jjf',   N'品质部日期',        N'品质部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_scp',   N'研发部签名',        N'研发部意见会签签名(2026-12-15 试产申请单报障修正)'),
    (N'qc_scp',   N'研发部日期',        N'研发部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_scp',   N'产品开发部签名',    N'产品开发部意见会签签名(2026-12-15)'),
    (N'qc_scp',   N'产品开发部日期',    N'产品开发部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)'),
    (N'qc_scp',   N'品质部签名',        N'品质部意见会签签名(2026-12-15)'),
    (N'qc_scp',   N'品质部日期',        N'品质部意见会签日期(2026-12-15,存 YYYY-MM-DD 文本)');

DECLARE @t sysname, @c sysname, @d nvarchar(500), @sql nvarchar(500), @obj int, @added int = 0;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, col, [desc] FROM @cols ORDER BY tbl, col;
OPEN cur;
FETCH NEXT FROM cur INTO @t, @c, @d;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.' + @t, @c) IS NULL
    BEGIN
        SET @sql = N'ALTER TABLE dbo.' + QUOTENAME(@t) + N' ADD ' + QUOTENAME(@c)
                 + N' nvarchar(' + (CASE WHEN @c LIKE N'%日期' THEN N'20' ELSE N'100' END) + N') NULL;';
        EXEC sp_executesql @sql;
        SET @added = @added + 1;
        PRINT N'[OK] ' + @t + N'.' + @c;
    END
    SET @obj = OBJECT_ID(N'dbo.' + @t);
    IF @obj IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                       WHERE major_id = @obj
                         AND minor_id = COLUMNPROPERTY(@obj, @c, 'ColumnId')
                         AND name = N'MS_Description')
            EXEC sp_addextendedproperty N'MS_Description', @d,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @c;
        ELSE
            EXEC sp_updateextendedproperty N'MS_Description', @d,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @c;
    END
    FETCH NEXT FROM cur INTO @t, @c, @d;
END
CLOSE cur;
DEALLOCATE cur;
PRINT N'[cols] 本轮新增 ' + CAST(@added AS nvarchar(10)) + N' 列(首次 28,复跑 0)';
GO

/* ═════════ B. yj_field 登记(每个会签子区各一份签名/日期;hidden=1 只上纸面) ═════════ */
DECLARE @fields TABLE (panel_code nvarchar(40), col_name nvarchar(100), seq int, width int);
INSERT INTO @fields (panel_code, col_name, seq, width) VALUES
    (N'QC_BHC',  N'产品开发部性能签名', 162, 100),
    (N'QC_BHC',  N'产品开发部性能日期', 163, 110),
    (N'QC_BHC',  N'产品开发部工艺签名', 172, 100),
    (N'QC_BHC',  N'产品开发部工艺日期', 173, 110),
    (N'QC_BHC',  N'销售部签名',        183, 100),
    (N'QC_BHC',  N'销售部日期',        184, 110),
    (N'QC_BHCP', N'产品开发部性能签名', 162, 100),
    (N'QC_BHCP', N'产品开发部性能日期', 163, 110),
    (N'QC_BHCP', N'产品开发部工艺签名', 172, 100),
    (N'QC_BHCP', N'产品开发部工艺日期', 173, 110),
    (N'QC_BHCP', N'销售部签名',        183, 100),
    (N'QC_BHCP', N'销售部日期',        184, 110),
    (N'QC_BHZ',  N'研发部签名',        132, 100),
    (N'QC_BHZ',  N'研发部日期',        133, 110),
    (N'QC_BHZ',  N'产品开发部签名',    142, 100),
    (N'QC_BHZ',  N'产品开发部日期',    143, 110),
    (N'QC_JJF',  N'产品开发部性能签名', 92, 100),
    (N'QC_JJF',  N'产品开发部性能日期', 93, 110),
    (N'QC_JJF',  N'产品开发部工艺签名', 102, 100),
    (N'QC_JJF',  N'产品开发部工艺日期', 103, 110),
    (N'QC_JJF',  N'品质部签名',        112, 100),
    (N'QC_JJF',  N'品质部日期',        113, 110),
    (N'QC_SCP',  N'研发部签名',        102, 100),
    (N'QC_SCP',  N'研发部日期',        103, 110),
    (N'QC_SCP',  N'产品开发部签名',    112, 100),
    (N'QC_SCP',  N'产品开发部日期',    113, 110),
    (N'QC_SCP',  N'品质部签名',        122, 100),
    (N'QC_SCP',  N'品质部日期',        123, 110);

INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
SELECT f.panel_code, f.col_name, f.col_name, N'文本', N'header', f.seq, f.width, 1, 0, 1, 1
  FROM @fields f
 WHERE NOT EXISTS (SELECT 1 FROM yj_field y WHERE y.panel_code = f.panel_code AND y.col_name = f.col_name);

/* 复跑时兜底校正(只动本批 28 个字段;绝不碰其它面板/字段) */
UPDATE y
   SET editable = 1, hidden = 1, visible = 1
  FROM yj_field y JOIN @fields f ON f.panel_code = y.panel_code AND f.col_name = y.col_name
 WHERE y.editable <> 1 OR y.hidden <> 1 OR y.visible <> 1;
GO

/* ═════════ C. 字段译名(AGENTS §2.1:至少 en,zh-TW 一并给) ═════════ */
DECLARE @trans TABLE (ref_key nvarchar(100), en nvarchar(200), tw nvarchar(200));
INSERT INTO @trans (ref_key, en, tw) VALUES
    (N'研发部签名',           N'R&D Dept Signature',                 N'研發部簽名'),
    (N'研发部日期',           N'R&D Dept Date',                      N'研發部日期'),
    (N'产品开发部签名',       N'Product Development Dept Signature', N'產品開發部簽名'),
    (N'产品开发部日期',       N'Product Development Dept Date',      N'產品開發部日期'),
    (N'品质部签名',           N'Quality Dept Signature',             N'品質部簽名'),
    (N'品质部日期',           N'Quality Dept Date',                  N'品質部日期'),
    (N'销售部签名',           N'Sales Dept Signature',               N'銷售部簽名'),
    (N'销售部日期',           N'Sales Dept Date',                    N'銷售部日期'),
    (N'产品开发部性能签名',   N'Product Dev. Performance Signature', N'產品開發部性能簽名'),
    (N'产品开发部性能日期',   N'Product Dev. Performance Date',      N'產品開發部性能日期'),
    (N'产品开发部工艺签名',   N'Product Dev. Process Signature',     N'產品開發部工藝簽名'),
    (N'产品开发部工艺日期',   N'Product Dev. Process Date',          N'產品開發部工藝日期');

INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT N'field', t.ref_key, N'en', t.en, N'manual'
  FROM @trans t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation y WHERE y.scope = N'field' AND y.ref_key = t.ref_key AND y.locale = N'en');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT N'field', t.ref_key, N'zh-TW', t.tw, N'manual'
  FROM @trans t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation y WHERE y.scope = N'field' AND y.ref_key = t.ref_key AND y.locale = N'zh-TW');
GO

/* ═════════ D. 自检:28 列 + 28 字段(editable=1/hidden=1)+ 12 词条 × 2 语种 ═════════ */
DECLARE @fail nvarchar(400) = N'';

DECLARE @expect TABLE (tbl sysname, col sysname);
INSERT INTO @expect (tbl, col) VALUES
    (N'qc_bhc',   N'产品开发部性能签名'), (N'qc_bhc',   N'产品开发部性能日期'),
    (N'qc_bhc',   N'产品开发部工艺签名'), (N'qc_bhc',   N'产品开发部工艺日期'),
    (N'qc_bhc',   N'销售部签名'),        (N'qc_bhc',   N'销售部日期'),
    (N'qc_bhc_cp',N'产品开发部性能签名'), (N'qc_bhc_cp',N'产品开发部性能日期'),
    (N'qc_bhc_cp',N'产品开发部工艺签名'), (N'qc_bhc_cp',N'产品开发部工艺日期'),
    (N'qc_bhc_cp',N'销售部签名'),        (N'qc_bhc_cp',N'销售部日期'),
    (N'qc_bhz',   N'研发部签名'),        (N'qc_bhz',   N'研发部日期'),
    (N'qc_bhz',   N'产品开发部签名'),    (N'qc_bhz',   N'产品开发部日期'),
    (N'qc_jjf',   N'产品开发部性能签名'), (N'qc_jjf',   N'产品开发部性能日期'),
    (N'qc_jjf',   N'产品开发部工艺签名'), (N'qc_jjf',   N'产品开发部工艺日期'),
    (N'qc_jjf',   N'品质部签名'),        (N'qc_jjf',   N'品质部日期'),
    (N'qc_scp',   N'研发部签名'),        (N'qc_scp',   N'研发部日期'),
    (N'qc_scp',   N'产品开发部签名'),    (N'qc_scp',   N'产品开发部日期'),
    (N'qc_scp',   N'品质部签名'),        (N'qc_scp',   N'品质部日期');

DECLARE @missCols nvarchar(400) = N'';
SELECT @missCols = @missCols + N'[' + e.tbl + N'.' + e.col + N'] '
  FROM @expect e
 WHERE COL_LENGTH(N'dbo.' + e.tbl, e.col) IS NULL;
IF @missCols <> N'' SET @fail = @fail + N'缺物理列 ' + @missCols;

DECLARE @fieldN int = (SELECT COUNT(*)
  FROM @expect e
  JOIN yj_field y ON y.panel_code = CASE e.tbl
        WHEN N'qc_bhc' THEN N'QC_BHC' WHEN N'qc_bhc_cp' THEN N'QC_BHCP' WHEN N'qc_bhz' THEN N'QC_BHZ'
        WHEN N'qc_jjf' THEN N'QC_JJF' WHEN N'qc_scp' THEN N'QC_SCP' END
   AND y.col_name = e.col
 WHERE y.editable = 1 AND y.hidden = 1 AND y.visible = 1);
IF @fieldN <> 28 SET @fail = @fail + N'yj_field 就绪 ' + CAST(@fieldN AS nvarchar(10)) + N'/28 ';

DECLARE @transN int = (SELECT COUNT(*) FROM yj_translation
  WHERE scope = N'field' AND locale IN (N'en', N'zh-TW')
    AND ref_key IN (N'研发部签名', N'研发部日期', N'产品开发部签名', N'产品开发部日期',
                    N'品质部签名', N'品质部日期', N'销售部签名', N'销售部日期',
                    N'产品开发部性能签名', N'产品开发部性能日期', N'产品开发部工艺签名', N'产品开发部工艺日期'));
IF @transN < 24 SET @fail = @fail + N'译名 ' + CAST(@transN AS nvarchar(10)) + N'/24 ';

DECLARE @db sysname = DB_NAME();
IF @fail = N''
    RAISERROR(N'[PASS] %s 质量单据部门会签签名/日期已可填(28 列 + 28 字段 + 24 译名)', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s %s', 16, 1, @db, @fail);
GO
