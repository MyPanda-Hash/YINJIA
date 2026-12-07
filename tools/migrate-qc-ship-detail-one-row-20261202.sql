/* migrate-qc-ship-detail-one-row-20261202.sql(2026-12-02)
 *
 * 用户口径(2026-12-02,第 4 条原话):
 *   「出货检验的两个明细表的（内部批次号）保留，后面的检验项目之类的删除只保留检验结论检验意见的内容。
 *     当前这个出货检验明细表的是多个行为一个出货检验单，因为当前的出货检验的多个检验项目导致的。
 *     要求只存在一个行即可就是关联当前的这个出货检验单。」
 *
 * 现状(2026-11-23 建的两张 flat 只读报表):
 *   视图 v_qc_asm_insp_detail / v_qc_proc_insp_detail 都 JOIN 了明细表 qc_*_insp_detail
 *   ⇒ 一行 = 一个检验项目 × 一个内部批次 ⇒ **一张检验单被放大成多行**(实测测试库
 *     表观 390 张单 → 1048 行、功能 429 张单 → 2537 行)。用户要「一张检验单一行」。
 *
 * 落地内容:
 *   0. 前置闸门:四张底表必须在 + 视图要用的物理列逐列点检(两账套 schema 不同源时
 *      给出看得懂的 RAISERROR,而不是让 CREATE VIEW 抛「列名无效」)。
 *   A. 两个视图 CREATE OR ALTER:**只 FROM head**,不再 JOIN 明细表放大行数;
 *      · 内部批次 = 明细聚合去重(STUFF + FOR XML PATH,兼容级别 100 无 STRING_AGG),
 *        明细一个批次都没有时兜底 head.[内部批次清单];
 *      · 只保留 12 列:单据日期、单据编号、工单号、工单行号、客户名称、产品编码、产品名称、
 *        规格型号、批次号、内部批次、检验结论、检验意见 + 隐藏列 工单行id(前端点工单号跳转锚)。
 *      · 检验结论 = head.[总结论];检验意见 = head.[处理方式](纸面表尾「处理意见」绑的就是它),
 *        处理方式空时兜底 head.[备注](2026-12-02 lead 查正式库确认:处理方式有值、备注基本全空)。
 *   B. yj_field:两张明细面板删掉检验项目/检验要求/检验方法/实测数值/结果判断/检验员/检验数量/总结论,
 *      并把字段集收口成上面 12 列(+隐藏 工单行id),带**行数断言**(删后残留必须 0、字段数必须 13)。
 *   C. 视图/列中文注明(MS_Description)。
 *   D. 新字段标签译名(检验结论/检验意见,10 语言;已有 en 不重复插)。
 *   E. 自检(三态:视图缺失=SKIP / 断言不全=PASS 带统计 / 结构不对=FAIL)。
 *
 * 幂等:CREATE OR ALTER VIEW / 批量 UPDATE + NOT EXISTS INSERT / DELETE 后按"残留=0"断言。
 * 兼容级别 100(不能用 STRING_AGG / CONCAT_WS),聚合只用 STUFF(... FOR XML PATH, TYPE)。
 * 两账套:HSDZ_MES(正式)→ HSDZ_MES_TEST(测试),脚本本身不切库。
 * ========================================================================== */
SET NOCOUNT ON;
GO
PRINT N'== migrate-qc-ship-detail-one-row-20261202 ==';
PRINT N'[库] ' + DB_NAME();
GO

/* ═════════ 前置闸门 1:四张底表必须在(视图要用) ═════════ */
IF OBJECT_ID(N'dbo.qc_asm_insp_head', N'U') IS NULL
   OR OBJECT_ID(N'dbo.qc_asm_insp_detail', N'U') IS NULL
   OR OBJECT_ID(N'dbo.qc_proc_insp_head', N'U') IS NULL
   OR OBJECT_ID(N'dbo.qc_proc_insp_detail', N'U') IS NULL
BEGIN
    RAISERROR(N'[FAIL] 缺 qc_asm_insp_head/detail 或 qc_proc_insp_head/detail,本脚本无法继续', 16, 1);
END
ELSE
    PRINT N'[OK] 前置闸门:四张出货检验底表齐全';
GO

/* ═════════ 前置闸门 2:视图要用的物理列必须在 ═════════
   两账套 schema 会不同源(§5⑤-2):先逐列点检,缺列直接给出**看得懂**的 RAISERROR,
   而不是让 CREATE VIEW 抛 "列名无效"。 */
DECLARE @need TABLE (tbl sysname, col sysname);
INSERT INTO @need (tbl, col) VALUES
 (N'qc_asm_insp_head',  N'单据编号'), (N'qc_asm_insp_head', N'单据日期'), (N'qc_asm_insp_head', N'工单号'),
 (N'qc_asm_insp_head',  N'工单行号'), (N'qc_asm_insp_head', N'客户名称'), (N'qc_asm_insp_head', N'产品编码'),
 (N'qc_asm_insp_head',  N'产品名称'), (N'qc_asm_insp_head', N'规格型号'), (N'qc_asm_insp_head', N'批次号'),
 (N'qc_asm_insp_head',  N'内部批次清单'), (N'qc_asm_insp_head', N'总结论'), (N'qc_asm_insp_head', N'处理方式'),
 (N'qc_asm_insp_head',  N'备注'), (N'qc_asm_insp_head', N'asp_cancel'),
 (N'qc_proc_insp_head', N'单据编号'), (N'qc_proc_insp_head', N'单据日期'), (N'qc_proc_insp_head', N'工单号'),
 (N'qc_proc_insp_head', N'工单行号'), (N'qc_proc_insp_head', N'客户名称'), (N'qc_proc_insp_head', N'产品编码'),
 (N'qc_proc_insp_head', N'产品名称'), (N'qc_proc_insp_head', N'规格型号'), (N'qc_proc_insp_head', N'批次号'),
 (N'qc_proc_insp_head', N'内部批次清单'), (N'qc_proc_insp_head', N'总结论'), (N'qc_proc_insp_head', N'处理方式'),
 (N'qc_proc_insp_head', N'备注'), (N'qc_proc_insp_head', N'asp_cancel'),
 (N'qc_asm_insp_detail',  N'单据编号'), (N'qc_asm_insp_detail', N'内部批次'), (N'qc_asm_insp_detail', N'asp_cancel'),
 (N'qc_proc_insp_detail', N'单据编号'), (N'qc_proc_insp_detail', N'内部批次'), (N'qc_proc_insp_detail', N'asp_cancel'),
 (N'plang', N'id'), (N'plang', N'pl_no'), (N'plang', N'pl_xc'), (N'plang', N'asp_cancel');

DECLARE @miss nvarchar(400) = N'', @dbn sysname = DB_NAME();
SELECT @miss = @miss + N' ' + n.tbl + N'.' + n.col + N';'
  FROM @need n
 WHERE COL_LENGTH(N'dbo.' + n.tbl, n.col) IS NULL;
IF @miss <> N''
    RAISERROR(N'[FAIL] %s 缺视图依赖列(两账套 schema 不同源,请先补齐):%s', 16, 1, @dbn, @miss);
ELSE
    PRINT N'[OK] 前置闸门:两个账套所需的头/明细/工单列全部就位';
GO

/* ═════════ A1. 出货检验（功能）明细视图 —— 一单一行 ═════════
   行集合口径:仍然是「有有效明细行的检验单」(与原视图可见的单据集合一致,不多不少);
   只是把「明细放大」换成「明细聚合」,保证一张单恰好一行。 */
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
    /* 内部批次:明细聚合去重(按值排序,结果稳定),明细没填时兜底 head.内部批次清单 */
    CAST(COALESCE(NULLIF(b.[内部批次], N''), NULLIF(h.[内部批次清单], N''), N'') AS nvarchar(1000)) AS [内部批次],
    CAST(ISNULL(h.[总结论], N'') AS nvarchar(40)) AS [检验结论],
    /* 检验意见:纸面表尾「处理意见」= head.处理方式(head.备注 基本全空,仅兜底) */
    CAST(COALESCE(NULLIF(h.[处理方式], N''), NULLIF(h.[备注], N''), N'') AS nvarchar(1000)) AS [检验意见],
    /* 隐藏列:生产工单页的定位锚(plang.id),同 2026-11-23 的跳转契约 */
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

/* ═════════ A2. 出货检验（表观）明细视图 —— 一单一行 ═════════ */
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

/* ═════════ A3. 视图结构断言:14 列、旧列已不在、一张单一行 ═════════ */
DECLARE @dbName sysname = DB_NAME();
DECLARE @bad int = 0, @msg nvarchar(400);

/* 列数 = 14(id + 12 业务列 + 隐藏列 工单行id) */
IF (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_asm_insp_detail')) <> 14
    SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_proc_insp_detail')) <> 14
    SET @bad = @bad + 1;

/* 旧列必须彻底消失(否则面板按 yj_field 拼 SELECT 会撞「列名无效」) */
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验项目') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验要求') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验方法') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'实测数值') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'结果判断') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验员')   IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验数量') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'总结论')   IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验项目') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验要求') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验方法') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'实测数值') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'结果判断') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验员')   IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验数量') IS NOT NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'总结论')   IS NOT NULL SET @bad = @bad + 1;

/* 新列必须在 */
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验结论') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验意见') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'内部批次') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验结论') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验意见') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'内部批次') IS NULL SET @bad = @bad + 1;

/* 一张单一行:总行数 = 去重单据数 = id 去重数 */
IF (SELECT COUNT(*) FROM (SELECT [单据编号], COUNT(*) AS n, COUNT(DISTINCT id) AS ni
                            FROM dbo.v_qc_asm_insp_detail GROUP BY [单据编号]) z WHERE z.n <> 1 OR z.ni <> 1) > 0
    SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM (SELECT [单据编号], COUNT(*) AS n, COUNT(DISTINCT id) AS ni
                            FROM dbo.v_qc_proc_insp_detail GROUP BY [单据编号]) z WHERE z.n <> 1 OR z.ni <> 1) > 0
    SET @bad = @bad + 1;

IF @bad > 0
BEGIN
    SET @msg = N'[FAIL] ' + @dbName + N' 出货检验明细视图结构断言失败(命中 ' + CAST(@bad AS nvarchar(10)) + N' 项)';
    RAISERROR(@msg, 16, 1);
END
ELSE
    RAISERROR(N'[OK] %s 两张明细视图已改为一单一行(14 列:12 业务列 + id + 隐藏 工单行id)', 10, 1, @dbName);
GO

/* ═════════ A4. 数据口径统计(只打印,不硬断言:正式/测试库数据量不同) ═════════ */
SELECT N'ASM' AS 面板,
       (SELECT COUNT(*) FROM dbo.v_qc_asm_insp_detail) AS 视图行数,
       (SELECT COUNT(DISTINCT [单据编号]) FROM dbo.v_qc_asm_insp_detail) AS 单据数,
       (SELECT COUNT(*) FROM dbo.v_qc_asm_insp_detail WHERE [内部批次] <> N'') AS 内部批次有值,
       (SELECT COUNT(*) FROM dbo.v_qc_asm_insp_detail WHERE [检验结论] <> N'') AS 检验结论有值,
       (SELECT COUNT(*) FROM dbo.v_qc_asm_insp_detail WHERE [检验意见] <> N'') AS 检验意见有值
UNION ALL
SELECT N'PROC',
       (SELECT COUNT(*) FROM dbo.v_qc_proc_insp_detail),
       (SELECT COUNT(DISTINCT [单据编号]) FROM dbo.v_qc_proc_insp_detail),
       (SELECT COUNT(*) FROM dbo.v_qc_proc_insp_detail WHERE [内部批次] <> N''),
       (SELECT COUNT(*) FROM dbo.v_qc_proc_insp_detail WHERE [检验结论] <> N''),
       (SELECT COUNT(*) FROM dbo.v_qc_proc_insp_detail WHERE [检验意见] <> N'');
GO

/* ═════════ B. yj_field 收口:只留 12 业务列 + 隐藏 工单行id ═════════ */
DECLARE @dbName sysname = DB_NAME();
DECLARE @canonical TABLE (col_name sysname PRIMARY KEY);
INSERT INTO @canonical (col_name) VALUES
 (N'单据日期'), (N'单据编号'), (N'工单号'), (N'工单行号'), (N'客户名称'), (N'产品编码'), (N'产品名称'),
 (N'规格型号'), (N'批次号'), (N'内部批次'), (N'检验结论'), (N'检验意见'), (N'工单行id');

/* B1. 删除不在白名单里的旧列(检验项目/检验要求/检验方法/实测数值/结果判断/检验员/检验数量/总结论 等) */
DECLARE @del int = 0;
DELETE f
  FROM yj_field f
 WHERE f.panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
   AND NOT EXISTS (SELECT 1 FROM @canonical c WHERE c.col_name = f.col_name);
SET @del = @@ROWCOUNT;
PRINT N'[yj_field] 删除旧列(检验项目/检验要求/…/总结论 等) ' + CAST(@del AS nvarchar(10)) + N' 行';

/* B2. 规范字段登记(幂等:先 UPDATE 已有,再 INSERT 缺失) */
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

/* 两张面板各 UPDATE 一次再 INSERT 一次,避免 3 段 repeat */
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

/* B3. 行数断言:每张面板必须恰好 13 个字段(12 可见 + 1 隐藏),且可见明细列 = 12 且顺序正确 */
DECLARE @bad int = 0, @nAsm int, @nProc int, @nVis int;
SELECT @bad = @bad + COUNT(*) FROM yj_field
 WHERE panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
   AND NOT EXISTS (SELECT 1 FROM @canonical c WHERE c.col_name = yj_field.col_name);
IF @bad > 0
    RAISERROR(N'[FAIL] %s yj_field 仍有白名单外的旧列 %d 行', 16, 1, @dbName, @bad);

SELECT @nAsm = COUNT(*) FROM yj_field WHERE panel_code = N'QC_ASM_INSP_DETAIL';
SELECT @nProc = COUNT(*) FROM yj_field WHERE panel_code = N'QC_PROC_INSP_DETAIL';
IF @nAsm <> 13 OR @nProc <> 13
    RAISERROR(N'[FAIL] %s 明细面板字段数不是 13(表观=%d,功能=%d)', 16, 1, @dbName, @nAsm, @nProc);

SELECT @nVis = COUNT(*) FROM yj_field WHERE panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
       AND visible = 1 AND hidden = 0 AND place LIKE '%detail%';
IF @nVis <> 24
    RAISERROR(N'[FAIL] %s 两张明细面板的可见明细列合计不是 24(每张 12),实际 %d', 16, 1, @dbName, @nVis);

PRINT N'[OK] ' + @dbName + N' yj_field 收口完成:两张面板各 13 字段(12 可见明细列 + 隐藏 工单行id)';
GO

/* ═════════ C. 视图/列中文注明 ═════════ */
/* C1. 视图级说明:旧文案写的是"一行=一个检验项目×内部批次",必须改写 */
IF EXISTS (SELECT 1 FROM sys.extended_properties
            WHERE major_id = OBJECT_ID(N'dbo.v_qc_asm_insp_detail') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_updateextendedproperty N'MS_Description',
        N'出货检验（表观）明细表:**一行 = 一张出货检验单**(qc_asm_insp_head),明细按内部批次聚合去重摊平;只读报表,供查询/导出/打印(2026-12-02 改为一单一行)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_asm_insp_detail';
ELSE
    EXEC sp_addextendedproperty N'MS_Description',
        N'出货检验（表观）明细表:**一行 = 一张出货检验单**(qc_asm_insp_head),明细按内部批次聚合去重摊平;只读报表,供查询/导出/打印(2026-12-02 改为一单一行)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_asm_insp_detail';

IF EXISTS (SELECT 1 FROM sys.extended_properties
            WHERE major_id = OBJECT_ID(N'dbo.v_qc_proc_insp_detail') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_updateextendedproperty N'MS_Description',
        N'出货检验（功能）明细表:**一行 = 一张出货检验单**(qc_proc_insp_head),明细按内部批次聚合去重摊平;只读报表,供查询/导出/打印(2026-12-02 改为一单一行)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_proc_insp_detail';
ELSE
    EXEC sp_addextendedproperty N'MS_Description',
        N'出货检验（功能）明细表:**一行 = 一张出货检验单**(qc_proc_insp_head),明细按内部批次聚合去重摊平;只读报表,供查询/导出/打印(2026-12-02 改为一单一行)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_proc_insp_detail';
GO

/* C2. 列级说明(内部批次/检验结论/检验意见):存在则更新,不存在则新增 —— 用动态串按视图循环 */
DECLARE @v sysname, @c sysname, @cmt nvarchar(500), @obj int, @cid int;
DECLARE cv CURSOR LOCAL FAST_FORWARD FOR
    SELECT v.v, c.c FROM (SELECT N'v_qc_asm_insp_detail' AS v UNION ALL SELECT N'v_qc_proc_insp_detail') v
    CROSS JOIN (SELECT N'内部批次' AS c UNION ALL SELECT N'检验结论' UNION ALL SELECT N'检验意见') c;
OPEN cv;
FETCH NEXT FROM cv INTO @v, @c;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @obj = OBJECT_ID(N'dbo.' + @v);
    SET @cid = COLUMNPROPERTY(@obj, @c, 'ColumnId');
    SET @cmt = CASE @c
        WHEN N'内部批次' THEN N'内部批次号:该检验单有效明细行的内部批次去重聚合(按值排序,逗号分隔);明细未填时取表头[内部批次清单]'
        WHEN N'检验结论' THEN N'检验结论:取表头[总结论](合格/不合格)'
        ELSE N'检验意见:取表头[处理方式](纸面表尾「处理意见」),处理方式为空时取表头[备注]'
    END;
    IF @obj IS NOT NULL AND @cid IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE major_id = @obj AND minor_id = @cid AND name = N'MS_Description')
            EXEC sp_updateextendedproperty N'MS_Description', @cmt,
                N'SCHEMA', N'dbo', N'VIEW', @v, N'COLUMN', @c;
        ELSE
            EXEC sp_addextendedproperty N'MS_Description', @cmt,
                N'SCHEMA', N'dbo', N'VIEW', @v, N'COLUMN', @c;
    END
    FETCH NEXT FROM cv INTO @v, @c;
END
CLOSE cv; DEALLOCATE cv;
PRINT N'[OK] 视图/列中文注明已刷新';
GO

/* ═════════ D. 新字段标签译名(检验结论/检验意见,10 语言) ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('field', N'检验结论', 'en',    N'Inspection Conclusion'),
 ('field', N'检验结论', 'zh-TW', N'檢驗結論'),
 ('field', N'检验结论', 'ja',    N'検査結論'),
 ('field', N'检验结论', 'ko',    N'검사 결론'),
 ('field', N'检验结论', 'es',    N'Conclusión de inspección'),
 ('field', N'检验结论', 'fr',    N'Conclusion d''inspection'),
 ('field', N'检验结论', 'de',    N'Prüfergebnis'),
 ('field', N'检验结论', 'ru',    N'Заключение проверки'),
 ('field', N'检验结论', 'vi',    N'Kết luận kiểm tra'),
 ('field', N'检验结论', 'th',    N'ผลสรุปการตรวจสอบ'),
 ('field', N'检验意见', 'en',    N'Inspection Opinion'),
 ('field', N'检验意见', 'zh-TW', N'檢驗意見'),
 ('field', N'检验意见', 'ja',    N'検査意見'),
 ('field', N'检验意见', 'ko',    N'검사 의견'),
 ('field', N'检验意见', 'es',    N'Opinión de inspección'),
 ('field', N'检验意见', 'fr',    N'Avis d''inspection'),
 ('field', N'检验意见', 'de',    N'Prüfmeinung'),
 ('field', N'检验意见', 'ru',    N'Мнение проверки'),
 ('field', N'检验意见', 'vi',    N'Ý kiến kiểm tra'),
 ('field', N'检验意见', 'th',    N'ความเห็นการตรวจสอบ');

INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
PRINT N'[yj_translation] 新增译名 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ E. 自检(三态) ═════════ */
DECLARE @db sysname = DB_NAME();
DECLARE @vOk int = 0, @fOk int = 0, @tOk int = 0, @oneRow int = 0;

IF OBJECT_ID(N'dbo.v_qc_asm_insp_detail', N'V') IS NOT NULL
   AND OBJECT_ID(N'dbo.v_qc_proc_insp_detail', N'V') IS NOT NULL
    SET @vOk = 1;

/* 12 业务列 + 隐藏列 都在 */
IF @vOk = 1
   AND COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验结论') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验意见') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验结论') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验意见') IS NOT NULL
   AND COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'检验项目') IS NULL
   AND COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'检验项目') IS NULL
    SET @vOk = 2;

/* 一张单一行 */
IF @vOk = 2
   AND (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_asm_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) = 0
   AND (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_proc_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) = 0
    SET @oneRow = 1;

/* 字段:每面板 13 行,且恰好 12 个可见明细列 */
SELECT @fOk = COUNT(*) FROM (
    SELECT panel_code FROM yj_field
     WHERE panel_code IN (N'QC_ASM_INSP_DETAIL', N'QC_PROC_INSP_DETAIL')
       AND visible = 1 AND hidden = 0 AND place LIKE '%detail%'
     GROUP BY panel_code HAVING COUNT(*) = 12) z;

SELECT @tOk = COUNT(*) FROM yj_translation
 WHERE scope = 'field' AND ref_key IN (N'检验结论', N'检验意见');

IF @vOk = 0
    RAISERROR(N'[SKIP] %s 两张出货检验明细视图不存在(请先执行 migrate-qc-insp-detail-panels-20261123.sql)', 10, 1, @db);
ELSE IF @vOk = 2 AND @oneRow = 1 AND @fOk = 2 AND @tOk >= 20
    RAISERROR(N'[PASS] %s 出货检验两张明细表已改为「一单一行」+ 12 列收口 + %d 条译名', 10, 1, @db, @tOk);
ELSE
    RAISERROR(N'[FAIL] %s 视图=%d/2, 一单一行=%d, 字段面板=%d/2, 译名=%d/20', 16, 1, @db, @vOk, @oneRow, @fOk, @tOk);
GO
