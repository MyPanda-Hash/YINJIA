/* migrate-qc-insp-detail-one-row-restore-20261207.sql(2026-12-07)
 *
 * 事故:出货检验两张明细表在生产(两账套)整片变成「服务异常 … error code [207];列名 '检验结论' 无效」。
 *
 * 根因(2026-12-07 实测,详见 tools/archive/_qc-proc-insp-detail-207-20261207/README.md):
 *   `migrate-qc-insp-detail-panels-resync-20261207.sql`(= 迁移链补记那条,commit 92d71ecce)
 *   按**2026-11-23 的旧列**重建了两个视图(检验项目/检验要求/…/总结论,无 检验结论/检验意见),
 *   并用 NOT EXISTS 把 12-02 已删掉的 8 个旧字段重新插回 yj_field —— 但它**不删** 12-02 加的
 *   检验结论/检验意见。结果 yj_field(13 + 8 = 21 行)指向的新列在视图里不存在 ⇒ 207。
 *   该脚本在 2026-12-07 11:03 被跑到正式 + 测试账套(已记账,见 yj_schema_log),把 12-02 的
 *   「一单一行」口径整代回退。
 *
 * 本脚本 = 把 12-02 的口径重新落一遍,可重跑(幂等),并且**放在迁移链最后**,
 *   即使旧脚本再次被重放,链尾也能把状态拉回「一单一行」。
 *   ⚠ 之后如再改这两个视图,必须同时处理 `migrate-qc-insp-detail-panels-resync-20261207.sql`,
 *     否则它一被重放(改字节即触发)就会再退回 19 列。
 *
 * 内容:
 *   A. 两个视图 CREATE OR ALTER = 一单一行(12 业务列 + id + 隐藏 工单行id);
 *   B. yj_field 收口:删掉白名单外的旧列、补齐 13 个规范字段、断言「每张面板恰好 13 行 / 12 可见明细列」;
 *   C. 译名保底(检验结论/检验意见/工单行id 的 en);
 *   D. 三态自检。
 * 两账套:HSDZ_MES / HSDZ_MES_TEST。
 * ========================================================================== */
SET NOCOUNT ON;
GO
PRINT N'== migrate-qc-insp-detail-one-row-restore-20261207 ==';
PRINT N'[库] ' + DB_NAME();
GO

/* ═════════ A1. 出货检验（功能）明细视图:一单一行 ═════════ */
CREATE OR ALTER VIEW dbo.v_qc_proc_insp_detail AS
SELECT
    CAST(ROW_NUMBER() OVER (ORDER BY h.[单据日期] DESC, h.id DESC) AS bigint) AS id,
    h.[单据日期],
    h.[单据编号],
    ISNULL(h.[工单号], N'')            AS [工单号],
    ISNULL(h.[工单行号], 0)            AS [工单行号],
    ISNULL(h.[客户名称], N'')          AS [客户名称],
    ISNULL(h.[产品编码], N'')          AS [产品编码],
    ISNULL(h.[产品名称], N'')          AS [产品名称],
    ISNULL(h.[规格型号], N'')          AS [规格型号],
    ISNULL(h.[批次号], N'')            AS [批次号],
    CAST(COALESCE(NULLIF(b.[内部批次], N''), NULLIF(h.[内部批次清单], N''), N'') AS nvarchar(1000)) AS [内部批次],
    CAST(ISNULL(h.[总结论], N'') AS nvarchar(40)) AS [检验结论],
    CAST(COALESCE(NULLIF(h.[处理方式], N''), NULLIF(h.[备注], N''), N'') AS nvarchar(1000)) AS [检验意见],
    wo.[工单行id]
  FROM dbo.qc_proc_insp_head h
  OUTER APPLY (
      SELECT STUFF((SELECT N',' + x.[内部批次]
                      FROM (SELECT DISTINCT ISNULL(d.[内部批次], N'') AS [内部批次]
                              FROM dbo.qc_proc_insp_detail d
                             WHERE d.[单据编号] = h.[单据编号]
                               AND ISNULL(d.asp_cancel, N'N') <> N'Y'
                               AND ISNULL(d.[内部批次], N'') <> N'') x
                     ORDER BY x.[内部批次]
                       FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, N'') AS [内部批次]
  ) b
  OUTER APPLY (
      SELECT TOP 1 p.id AS [工单行id]
        FROM dbo.plang p
       WHERE p.pl_no = h.[工单号]
         AND p.pl_xc = h.[工单行号]
         AND ISNULL(p.asp_cancel, N'N') <> N'Y'
       ORDER BY p.id DESC
  ) wo
 WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
   AND EXISTS (SELECT 1 FROM dbo.qc_proc_insp_detail d
                WHERE d.[单据编号] = h.[单据编号] AND ISNULL(d.asp_cancel, N'N') <> N'Y');
GO

/* ═════════ A2. 出货检验（表观）明细视图:一单一行 ═════════ */
CREATE OR ALTER VIEW dbo.v_qc_asm_insp_detail AS
SELECT
    CAST(ROW_NUMBER() OVER (ORDER BY h.[单据日期] DESC, h.id DESC) AS bigint) AS id,
    h.[单据日期],
    h.[单据编号],
    ISNULL(h.[工单号], N'')            AS [工单号],
    ISNULL(h.[工单行号], 0)            AS [工单行号],
    ISNULL(h.[客户名称], N'')          AS [客户名称],
    ISNULL(h.[产品编码], N'')          AS [产品编码],
    ISNULL(h.[产品名称], N'')          AS [产品名称],
    ISNULL(h.[规格型号], N'')          AS [规格型号],
    ISNULL(h.[批次号], N'')            AS [批次号],
    CAST(COALESCE(NULLIF(b.[内部批次], N''), NULLIF(h.[内部批次清单], N''), N'') AS nvarchar(1000)) AS [内部批次],
    CAST(ISNULL(h.[总结论], N'') AS nvarchar(40)) AS [检验结论],
    CAST(COALESCE(NULLIF(h.[处理方式], N''), NULLIF(h.[备注], N''), N'') AS nvarchar(1000)) AS [检验意见],
    wo.[工单行id]
  FROM dbo.qc_asm_insp_head h
  OUTER APPLY (
      SELECT STUFF((SELECT N',' + x.[内部批次]
                      FROM (SELECT DISTINCT ISNULL(d.[内部批次], N'') AS [内部批次]
                              FROM dbo.qc_asm_insp_detail d
                             WHERE d.[单据编号] = h.[单据编号]
                               AND ISNULL(d.asp_cancel, N'N') <> N'Y'
                               AND ISNULL(d.[内部批次], N'') <> N'') x
                     ORDER BY x.[内部批次]
                       FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, N'') AS [内部批次]
  ) b
  OUTER APPLY (
      SELECT TOP 1 p.id AS [工单行id]
        FROM dbo.plang p
       WHERE p.pl_no = h.[工单号]
         AND p.pl_xc = h.[工单行号]
         AND ISNULL(p.asp_cancel, N'N') <> N'Y'
       ORDER BY p.id DESC
  ) wo
 WHERE ISNULL(h.asp_cancel, N'N') <> N'Y'
   AND EXISTS (SELECT 1 FROM dbo.qc_asm_insp_detail d
                WHERE d.[单据编号] = h.[单据编号] AND ISNULL(d.asp_cancel, N'N') <> N'Y');
GO

/* ═════════ A3. 视图结构断言 ═════════ */
DECLARE @dbName sysname = DB_NAME(), @bad int = 0;
IF (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_proc_insp_detail')) <> 14 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_asm_insp_detail')) <> 14 SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验结论') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验结论') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验项目') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验项目') IS NOT NULL SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_proc_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) > 0 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_asm_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) > 0 SET @bad = @bad + 1;
IF @bad > 0
    RAISERROR(N'[FAIL] %s 两张明细视图不是「一单一行」14 列(命中 %d 项)', 16, 1, @dbName, @bad);
ELSE
    RAISERROR(N'[OK] %s 明细视图已回正:一单一行 / 14 列 / 无旧列', 10, 1, @dbName);
GO

/* ═════════ B. yj_field 收口(删旧列 + 规范 13 字段) ═════════ */
DECLARE @dbName sysname = DB_NAME();
DECLARE @canonical TABLE (col_name sysname PRIMARY KEY);
INSERT INTO @canonical (col_name) VALUES
 (N'单据日期'), (N'单据编号'), (N'工单号'), (N'工单行号'), (N'客户名称'), (N'产品编码'), (N'产品名称'),
 (N'规格型号'), (N'批次号'), (N'内部批次'), (N'检验结论'), (N'检验意见'), (N'工单行id');

DECLARE @del int = 0;
DELETE f FROM yj_field f
 WHERE f.panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
   AND NOT EXISTS (SELECT 1 FROM @canonical c WHERE c.col_name = f.col_name);
SET @del = @@ROWCOUNT;
PRINT N'[yj_field] 删除旧列(检验项目/检验要求/…/总结论) ' + CAST(@del AS nvarchar(10)) + N' 行';

DECLARE @f TABLE (col_name sysname PRIMARY KEY, label_en nvarchar(120), data_type nvarchar(40),
                  place varchar(60), seq int, width int, visible bit, hidden bit, editable bit);
INSERT INTO @f (col_name, label_en, data_type, place, seq, width, visible, hidden, editable) VALUES
 (N'单据日期', N'Document Date',     N'日期', N'query,detail',  10, 110, 1, 0, 0),
 (N'单据编号', N'Document No.',      N'文本', N'query,detail',  20, 160, 1, 0, 0),
 (N'工单号',   N'Work Order No.',    N'文本', N'query,detail',  30, 150, 1, 0, 0),
 (N'工单行号', N'Work Order Line',   N'整数', N'detail',        40,  85, 1, 0, 0),
 (N'客户名称', N'Customer',          N'文本', N'query,detail',  50, 200, 1, 0, 0),
 (N'产品编码', N'Product Code',      N'文本', N'query,detail',  60, 130, 1, 0, 0),
 (N'产品名称', N'Product Name',      N'文本', N'query,detail',  70, 200, 1, 0, 0),
 (N'规格型号', N'Specification',     N'文本', N'detail',        80, 160, 1, 0, 0),
 (N'批次号',   N'Batch No.',         N'文本', N'query,detail',  90, 120, 1, 0, 0),
 (N'内部批次', N'Internal Batch',    N'文本', N'query,detail', 100, 160, 1, 0, 0),
 (N'检验结论', N'Inspection Conclusion', N'文本', N'query,detail', 110, 110, 1, 0, 0),
 (N'检验意见', N'Inspection Opinion',    N'文本', N'query,detail', 120, 220, 1, 0, 0),
 (N'工单行id', N'Work Order Line ID', N'整数', N'detail',       910,  90, 0, 1, 0);

UPDATE f
   SET label = s.col_name, label_en = s.label_en, data_type = s.data_type, place = s.place,
       seq = s.seq, width = s.width, visible = s.visible, hidden = s.hidden, editable = s.editable
  FROM yj_field f JOIN @f s ON s.col_name = f.col_name
 WHERE f.panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
   AND (f.label <> s.col_name OR ISNULL(f.label_en, N'') <> s.label_en OR f.data_type <> s.data_type
        OR ISNULL(f.place, '') <> s.place OR f.seq <> s.seq OR ISNULL(f.width, 0) <> s.width
        OR f.visible <> s.visible OR f.hidden <> s.hidden OR f.editable <> s.editable);
PRINT N'[yj_field] 规范化更新 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                      display_field, place, seq, width, editable, required, hidden, visible)
SELECT p.panel_code, s.col_name, s.col_name, s.label_en, s.data_type, NULL, NULL, NULL,
       NULL, s.place, s.seq, s.width, s.editable, 0, s.hidden, s.visible
  FROM @f s
 CROSS JOIN (SELECT N'QC_ASM_INSP_DETAIL' AS panel_code UNION ALL SELECT N'QC_PROC_INSP_DETAIL') p
 WHERE NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = p.panel_code AND x.col_name = s.col_name);
PRINT N'[yj_field] 缺失字段补登记 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

DECLARE @bad int = 0, @nAsm int, @nProc int, @nVis int;
SELECT @nAsm = COUNT(*) FROM yj_field WHERE panel_code = N'QC_ASM_INSP_DETAIL';
SELECT @nProc = COUNT(*) FROM yj_field WHERE panel_code = N'QC_PROC_INSP_DETAIL';
IF @nAsm <> 13 OR @nProc <> 13 SET @bad = @bad + 1;
SELECT @nVis = COUNT(*) FROM yj_field WHERE panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
       AND visible = 1 AND hidden = 0 AND place LIKE '%detail%';
IF @nVis <> 24 SET @bad = @bad + 1;
IF @bad > 0
    RAISERROR(N'[FAIL] %s 明细面板字段数不对(表观=%d,功能=%d,可见明细列=%d)', 16, 1, @dbName, @nAsm, @nProc, @nVis);
ELSE
    RAISERROR(N'[OK] %s yj_field 收口:两张面板各 13 字段(12 可见 + 隐藏 工单行id)', 10, 1, @dbName);
GO

/* ═════════ C. 译名保底(已有不重复插) ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('field', N'检验结论', 'en', N'Inspection Conclusion'),
 ('field', N'检验意见', 'en', N'Inspection Opinion'),
 ('field', N'工单行id', 'en', N'Work Order Line ID');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
PRINT N'[yj_translation] 补译名 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ D. 三态自检 ═════════ */
DECLARE @db sysname = DB_NAME();
IF OBJECT_ID(N'dbo.v_qc_proc_insp_detail', N'V') IS NULL
   OR OBJECT_ID(N'dbo.v_qc_asm_insp_detail', N'V') IS NULL
    RAISERROR(N'[SKIP] %s 明细视图不存在', 10, 1, @db);
ELSE IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验结论') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验结论') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验项目') IS NULL
   AND (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_proc_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) = 0
   AND (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_asm_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) = 0
   AND (SELECT COUNT(*) FROM yj_field WHERE panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')) = 26
    RAISERROR(N'[PASS] %s 出货检验两张明细表 = 一单一行(14 列) + 字段 13+13', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s 出货检验明细表自检未通过', 16, 1, @db);
GO
