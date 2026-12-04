/* ============================================================================
   migrate-mix-record-params-20261206.sql
   混料记录 / 《成型配料记录》纸面补齐「工艺参数 + 确认人」(图1 配料记录格式要求)

   用户口径(2026-12-06,给了《配料确认流程》图1「配料记录格式要求」):
     · 序号        自动生
     · 车间        扫码填充
     · 产品编号    扫码填充
     · 配方版本号   扫码生产单后填充配方信息(物料编号/名称/添加比例/应投重量)
     · 物料批次    扫码录入
     · 实投重量    物料放电子秤读取上传
     · 开始时间    手动输入
     · 结束时间    手动输入
     · 转速        手动输入
     · 物料水分    手动输入
     · 确认环节(配料人、确认人)  扫码后根据账户自动填
   并明确:「打印报表的信息要按照图1的要求来」+「混料记录面板改成和打印报表一样的 17 列」。

   改造前这三个格子在纸上是**永远空白**的(MixScanService.docRows 里写死 转速/物料水分/确认人 = "",
   开始/结束时间取的是首笔扫码时间与保存时间,不是人手填的)。

   做的事(幂等):
     ① wo_mixing_list 增 5 列 + 列中文注明:
        [开始时间] datetime NULL  —— 配料开始(手填)
        [结束时间] datetime NULL  —— 配料结束(手填)
        [转速]     nvarchar(30) NULL
        [物料水分] nvarchar(30) NULL
        [确认人]   nvarchar(40) NULL
     ② 混料记录面板(WO_MIXING_LIST)补 5 个只读字段(排到 200 之后,工序顺序与纸面一致);
     ③ en/ja 译名(已有的译名不覆盖);
     ④ 守卫:5 列在、5 个字段在且只读可见、译名在。

   执行(两账套,先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-record-params-20261206.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-record-params-20261206.sql
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

IF OBJECT_ID(N'dbo.wo_mixing_list', N'U') IS NULL
    THROW 51000, N'wo_mixing_list 不存在(请先跑 migrate-wo-mixing-list-20261022.sql)。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    /* ── ① 列 ───────────────────────────────────────────────────────────────── */
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'开始时间') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [开始时间] datetime NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'结束时间') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [结束时间] datetime NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'转速') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [转速] nvarchar(30) NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'物料水分') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [物料水分] nvarchar(30) NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'确认人') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [确认人] nvarchar(40) NULL;

    /* 列中文注明(已存在则更新) */
    DECLARE @cols TABLE (col sysname PRIMARY KEY, cmt nvarchar(300));
    INSERT INTO @cols (col, cmt) VALUES
        (N'开始时间', N'配料开始时间:《成型配料记录》纸面「开始时间」列;手机扫码混料提交前手填(图1 配料记录格式要求)'),
        (N'结束时间', N'配料结束时间:《成型配料记录》纸面「结束时间」列;手机扫码混料提交前手填(图1 配料记录格式要求)'),
        (N'转速',     N'搅拌转速:《成型配料记录》纸面「转速」列;扫码混料提交前手填'),
        (N'物料水分', N'物料水分:《成型配料记录》纸面「物料水分」列;扫码混料提交前手填'),
        (N'确认人',   N'确认人:提交(整单保存)的账号自动写入,配料人为扫码创建人(图1「扫码后根据账户自动填」)');
    DECLARE @c sysname, @m nvarchar(300);
    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT col, cmt FROM @cols;
    OPEN cur; FETCH NEXT FROM cur INTO @c, @m;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.wo_mixing_list')
                      AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_mixing_list'), @c, 'ColumnId')
                      AND name = N'MS_Description')
            EXEC sys.sp_updateextendedproperty N'MS_Description', @m,
                N'SCHEMA', N'dbo', N'TABLE', N'wo_mixing_list', N'COLUMN', @c;
        ELSE
            EXEC sys.sp_addextendedproperty N'MS_Description', @m,
                N'SCHEMA', N'dbo', N'TABLE', N'wo_mixing_list', N'COLUMN', @c;
        FETCH NEXT FROM cur INTO @c, @m;
    END
    CLOSE cur; DEALLOCATE cur;

    /* ── ② 面板字段(混料记录 = 只读报表,20 → 25 个字段) ─────────────────────── */
    DECLARE @fields TABLE (col sysname PRIMARY KEY, label_en nvarchar(120), seq int);
    INSERT INTO @fields (col, label_en, seq) VALUES
        (N'开始时间', N'Start Time', 200),
        (N'结束时间', N'End Time',   210),
        (N'转速',     N'Speed',      220),
        (N'物料水分', N'Moisture',   230),
        (N'确认人',   N'Confirmed By', 240);
    DECLARE @fc sysname, @fen nvarchar(120), @fseq int;
    DECLARE cur2 CURSOR LOCAL FAST_FORWARD FOR SELECT col, label_en, seq FROM @fields;
    OPEN cur2; FETCH NEXT FROM cur2 INTO @fc, @fen, @fseq;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code = N'WO_MIXING_LIST' AND col_name = @fc)
            INSERT INTO dbo.yj_field
              (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
               display_field, place, seq, width, editable, required, hidden, visible)
            VALUES (N'WO_MIXING_LIST', @fc, @fc, @fen,
                    CASE WHEN @fc IN (N'开始时间', N'结束时间') THEN N'日期时间' ELSE N'文本' END,
                    NULL, NULL, NULL, NULL, N'detail', @fseq, 120, 0, 0, 0, 1);
        FETCH NEXT FROM cur2 INTO @fc, @fen, @fseq;
    END
    CLOSE cur2; DEALLOCATE cur2;

    /* ── ③ 译名 ─────────────────────────────────────────────────────────────── */
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'field', t.zh, t.locale, t.txt, 'manual'
      FROM (VALUES (N'开始时间', 'en', N'Start Time'),   (N'开始时间', 'ja', N'開始時間'),
                   (N'结束时间', 'en', N'End Time'),     (N'结束时间', 'ja', N'終了時間'),
                   (N'转速',     'en', N'Speed'),        (N'转速',     'ja', N'回転数'),
                   (N'物料水分', 'en', N'Moisture'),     (N'物料水分', 'ja', N'材料水分'),
                   (N'确认人',   'en', N'Confirmed By'), (N'确认人',   'ja', N'確認者'))
           t(zh, locale, txt)
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation x
                        WHERE x.scope = 'field' AND x.ref_key = t.zh AND x.locale = t.locale);

    /* ── ④ 守卫 ─────────────────────────────────────────────────────────────── */
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'开始时间') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'结束时间') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'转速') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'物料水分') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'确认人') IS NULL
        THROW 51000, N'wo_mixing_list 的 5 个工艺参数列未建全。', 1;
    IF (SELECT COUNT(*) FROM dbo.yj_field
         WHERE panel_code = N'WO_MIXING_LIST' AND col_name IN (N'开始时间', N'结束时间', N'转速', N'物料水分', N'确认人')
           AND editable = 0 AND required = 0 AND hidden = 0 AND visible = 1) <> 5
        THROW 51000, N'混料记录面板缺工艺参数字段(或不是只读可见)。', 1;
    IF (SELECT COUNT(*) FROM dbo.yj_translation
         WHERE scope = 'field' AND ref_key IN (N'开始时间', N'结束时间', N'转速', N'物料水分', N'确认人')
           AND locale = 'en' AND LEN(text) > 0) < 5
        THROW 51000, N'工艺参数字段 en 译名缺失。', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

SELECT p.panel_code, p.panel_name,
       (SELECT COUNT(*) FROM dbo.yj_field f WHERE f.panel_code = p.panel_code) AS 字段数
  FROM dbo.yj_panel p WHERE p.panel_code = N'WO_MIXING_LIST';
SELECT N'RESULT: MIX-RECORD-PARAMS-READY' AS 结果;
