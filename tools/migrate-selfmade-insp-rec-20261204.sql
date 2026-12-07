/* migrate-selfmade-insp-rec-20261204.sql(2026-12-04)
 *
 * 用户口径(2026-12-04):自制物料录入(材料名/主批次/若干子批次)→ 保存即自动产生一张
 *   「检验数据记录(自制)」→ 检验人员带入检验项、填数量/结果 → 审批通过 → 合格数量>0 生成
 *   「产成品入库单」草稿;检验结论=不合格 生成「不合格品处理单(自制物料)」草稿。
 *   契约文件:_scratch/selfmade-insp-20261204/SPEC.md §2(DB 部分)。
 *
 * 本脚本 = 数据库部分(A~H):
 *   A. 新建《检验数据记录(自制)》表对:qc_self_insp_rec(头) + qc_self_insp_rec_detail(行)
 *      —— 结构照来料记录 qc_insp_rec / qc_insp_rec_detail,加 主批次/送检·合格·不合格数量/
 *         入库单号/不合格品处理单号/来源单号 等链路列。
 *   B. qc_bhz(不合格品处理单(自制物料))补「检验数据记录单号」:检验记录判不合格时回填 ZZJY 单号,
 *      弃审联动据此定位下游草稿(COL_LENGTH + sp_executesql 动态拼串)。
 *   C. yj_panel 登记 QC_SELF_INSP_REC(doc 面板,单号前缀 ZZJY,20 条/页,所属 品质管理,
 *      config={"approvalNotify":["fm"]} 与来料记录一致)。
 *   D. yj_field:header 22 行 + query 10 行 + detail 24 行(label=col_name);标准库
 *      qc.insp_item / qc.insp_verdict / qc.insp_disposal,参照源 INV(与来料记录同款)。
 *      QC_BHZ 补登记「检验数据记录单号」(header, seq 151, 只读隐藏)。
 *   E. yj_role_panel:从 QC_INSP_REC 复制全部角色行(role_id / can_approve / perms 原样)。
 *   F. 多语言:面板名 10 个 locale;字段标签只补全库缺 en 的(本批全部已有 en,靠 NOT EXISTS 兜底)。
 *   G. 中文注明:两表表级 + 关键列 MS_Description;qc_bhz 新列补注明。
 *   H. 三态自检(对象不存在=提示跳过 / 存在但没改成功=RAISERROR severity 16 / 成功=[PASS])。
 *
 * 幂等:表/列/面板/字段/授权/译名全部守卫,可重复执行。
 * 两账套:先 HSDZ_MES,后 HSDZ_MES_TEST(严禁在其它库执行)。
 * ========================================================================== */
SET NOCOUNT ON;
GO

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END
GO

IF OBJECT_ID(N'dbo.yj_panel', N'U') IS NULL OR OBJECT_ID(N'dbo.yj_field', N'U') IS NULL
BEGIN
    THROW 51001, N'缺 yj_panel / yj_field:连错库了?本脚本只跑 HSDZ_MES / HSDZ_MES_TEST。', 1;
END
GO

IF OBJECT_ID(N'dbo.qc_insp_rec', N'U') IS NULL
BEGIN
    THROW 51002, N'缺来料记录表 qc_insp_rec:授权复制(QC_INSP_REC→QC_SELF_INSP_REC)与字段宽度口径都依赖它,请先核对库结构。', 1;
END
GO

PRINT N'== migrate-selfmade-insp-rec-20261204 ==';
GO

/* ═════════ A1. 检验数据记录(自制) 头表 ═════════
   结构照 qc_insp_rec(来料记录),按 SPEC §2.1 增补:主批次/送检·合格·不合格数量/
   入库单号/不合格品处理单号/来源单号。审计四件套 + asp_cancel + 备用1..20 照规范。 */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
CREATE TABLE dbo.qc_self_insp_rec (
    [id]                   int IDENTITY(1,1) NOT NULL,
    [单据编号]             nvarchar(120) NOT NULL,
    [单据日期]             nvarchar(40)  NULL,
    [物料名称]             nvarchar(400) NULL,
    [物料编码]             nvarchar(200) NULL,
    [主批次]               nvarchar(200) NULL,
    [物料批次]             nvarchar(200) NULL,
    [检验日期]             nvarchar(40)  NULL,
    [送检数量]             decimal(18,4) NULL,
    [合格数量]             decimal(18,4) NULL,
    [不合格数量]           decimal(18,4) NULL,
    [文件编码]             nvarchar(60)  NULL,
    [检验依据]             nvarchar(60)  NULL,
    [检验结论]             nvarchar(1000) NULL,
    [处理意见]             nvarchar(2000) NULL,
    [检验人]               nvarchar(100) NULL,
    [表单审核人]           nvarchar(100) NULL,
    [备注]                 nvarchar(1000) NULL,
    [计量单位]             nvarchar(100) NULL,
    [结果列数]             int           NULL,
    [入库单号]             nvarchar(400) NULL,
    [不合格品处理单号]     nvarchar(400) NULL,
    [来源单号]             nvarchar(200) NULL,
    [asp_user1]            nvarchar(100) NULL,
    [asp_time1]            datetime2     NULL,
    [asp_user2]            nvarchar(100) NULL,
    [asp_time2]            datetime2     NULL,
    [asp_cancel]           char(1)       NULL CONSTRAINT DF_qc_self_insp_rec_cancel DEFAULT ('N'),
    [备用1]  nvarchar(1000) NULL, [备用2]  nvarchar(1000) NULL, [备用3]  nvarchar(1000) NULL,
    [备用4]  nvarchar(1000) NULL, [备用5]  nvarchar(1000) NULL, [备用6]  nvarchar(1000) NULL,
    [备用7]  nvarchar(1000) NULL, [备用8]  nvarchar(1000) NULL, [备用9]  nvarchar(1000) NULL,
    [备用10] nvarchar(1000) NULL, [备用11] nvarchar(1000) NULL, [备用12] nvarchar(1000) NULL,
    [备用13] nvarchar(1000) NULL, [备用14] nvarchar(1000) NULL, [备用15] nvarchar(1000) NULL,
    [备用16] nvarchar(1000) NULL, [备用17] nvarchar(1000) NULL, [备用18] nvarchar(1000) NULL,
    [备用19] nvarchar(1000) NULL, [备用20] nvarchar(1000) NULL,
    CONSTRAINT PK_qc_self_insp_rec PRIMARY KEY CLUSTERED ([id])
);
GO

/* ═════════ A2. 检验数据记录(自制) 行表 ═════════
   照 qc_insp_rec_detail:检验项/检测标准/检验方法/结果1..20/单项判定 + 审计四件套 + 备用列池。 */
IF OBJECT_ID(N'dbo.qc_self_insp_rec_detail', N'U') IS NULL
CREATE TABLE dbo.qc_self_insp_rec_detail (
    [id]                   int IDENTITY(1,1) NOT NULL,
    [单据编号]             nvarchar(120) NOT NULL,
    [检验项]               nvarchar(400) NULL,
    [检测标准]             nvarchar(1000) NULL,
    [检验方法]             nvarchar(2000) NULL,
    [结果1]  nvarchar(400) NULL, [结果2]  nvarchar(400) NULL, [结果3]  nvarchar(400) NULL,
    [结果4]  nvarchar(400) NULL, [结果5]  nvarchar(400) NULL, [结果6]  nvarchar(400) NULL,
    [结果7]  nvarchar(400) NULL, [结果8]  nvarchar(400) NULL, [结果9]  nvarchar(400) NULL,
    [结果10] nvarchar(400) NULL, [结果11] nvarchar(400) NULL, [结果12] nvarchar(400) NULL,
    [结果13] nvarchar(400) NULL, [结果14] nvarchar(400) NULL, [结果15] nvarchar(400) NULL,
    [结果16] nvarchar(400) NULL, [结果17] nvarchar(400) NULL, [结果18] nvarchar(400) NULL,
    [结果19] nvarchar(400) NULL, [结果20] nvarchar(400) NULL,
    [单项判定]             nvarchar(40)  NULL,
    [asp_user1]            nvarchar(100) NULL,
    [asp_time1]            datetime2     NULL,
    [asp_user2]            nvarchar(100) NULL,
    [asp_time2]            datetime2     NULL,
    [asp_cancel]           char(1)       NULL CONSTRAINT DF_qc_self_insp_rec_detail_cancel DEFAULT ('N'),
    [备用1]  nvarchar(1000) NULL, [备用2]  nvarchar(1000) NULL, [备用3]  nvarchar(1000) NULL,
    [备用4]  nvarchar(1000) NULL, [备用5]  nvarchar(1000) NULL, [备用6]  nvarchar(1000) NULL,
    [备用7]  nvarchar(1000) NULL, [备用8]  nvarchar(1000) NULL, [备用9]  nvarchar(1000) NULL,
    [备用10] nvarchar(1000) NULL, [备用11] nvarchar(1000) NULL, [备用12] nvarchar(1000) NULL,
    [备用13] nvarchar(1000) NULL, [备用14] nvarchar(1000) NULL, [备用15] nvarchar(1000) NULL,
    [备用16] nvarchar(1000) NULL, [备用17] nvarchar(1000) NULL, [备用18] nvarchar(1000) NULL,
    [备用19] nvarchar(1000) NULL, [备用20] nvarchar(1000) NULL,
    CONSTRAINT PK_qc_self_insp_rec_detail PRIMARY KEY CLUSTERED ([id])
);
GO

/* ═════════ A3. 索引(SPEC §2.1;等值过滤列:来源单号=幂等定位,单据编号=头行关联) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.qc_self_insp_rec') AND name = N'IX_qc_self_insp_rec_src')
    CREATE INDEX IX_qc_self_insp_rec_src ON dbo.qc_self_insp_rec ([来源单号]);
GO

IF OBJECT_ID(N'dbo.qc_self_insp_rec_detail', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.qc_self_insp_rec_detail') AND name = N'IX_qc_self_insp_rec_detail_no')
    CREATE INDEX IX_qc_self_insp_rec_detail_no ON dbo.qc_self_insp_rec_detail ([单据编号]);
GO

/* ═════════ B. qc_bhz 补链列「检验数据记录单号」═════════
   ⚠ 批编译期列名:必须 COL_LENGTH 守卫 + sp_executesql 动态拼串(§5⑤.1)。 */
IF OBJECT_ID(N'dbo.qc_bhz', N'U') IS NULL
    PRINT N'[SKIP] 本账套无 qc_bhz(不合格品处理单(自制物料)头表),跳过补列 —— 三态之一:对象不存在。';
ELSE IF COL_LENGTH(N'dbo.qc_bhz', N'检验数据记录单号') IS NULL
BEGIN
    EXEC sp_executesql N'ALTER TABLE dbo.qc_bhz ADD [检验数据记录单号] nvarchar(200) NULL;';
    PRINT N'[ADD] qc_bhz.检验数据记录单号 nvarchar(200) NULL';
END
ELSE
    PRINT N'[OK] qc_bhz.检验数据记录单号 已存在,跳过。';
GO

/* B2. 三态收口:表存在但列没加上 = 失败(单独批次,拿得到最新元数据)
   ⚠ RAISERROR 的替换参数只吃常量/变量,写 DB_NAME() 会报「Incorrect syntax near 'DB_NAME'」 ⇒ 先取变量 */
DECLARE @bhzdb sysname = DB_NAME();
IF OBJECT_ID(N'dbo.qc_bhz', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.qc_bhz', N'检验数据记录单号') IS NULL
BEGIN
    RAISERROR(N'[FAIL] %s qc_bhz 存在但「检验数据记录单号」补列未生效', 16, 1, @bhzdb);
END
GO

/* ═════════ C. 面板登记(doc;单号前缀 ZZJY;所属 品质管理) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC')
INSERT INTO yj_panel (panel_code, panel_name, panel_name_en, category, mode, head_table, line_table,
                      group_col, pk_col, code_col, prefix, date_col, page_size, detail_key, module_group, config)
VALUES (N'QC_SELF_INSP_REC', N'检验数据记录（自制）', N'In-house Inspection Data Record', N'单据', N'doc',
        N'qc_self_insp_rec', N'qc_self_insp_rec_detail', N'单据编号', N'id', N'单据编号', N'ZZJY',
        N'单据日期', 20, N'items', N'品质管理', N'{"approvalNotify":["fm"]}');

/* 幂等收口:已存在也拉回口径(含 config,与来料记录 QC_INSP_REC 等价) */
UPDATE yj_panel
   SET panel_name = N'检验数据记录（自制）', panel_name_en = N'In-house Inspection Data Record',
       category = N'单据', mode = N'doc',
       head_table = N'qc_self_insp_rec', line_table = N'qc_self_insp_rec_detail',
       group_col = N'单据编号', pk_col = N'id', code_col = N'单据编号', prefix = N'ZZJY',
       date_col = N'单据日期', page_size = 20, detail_key = N'items', module_group = N'品质管理',
       config = N'{"approvalNotify":["fm"]}'
 WHERE panel_code = N'QC_SELF_INSP_REC';
GO

/* ═════════ D. 字段登记(col_name = 物理列;label = col_name) ═════════
   place 口径:header→头表、detail→行表、仅 query→头行任一(体检 05 按 place 判)。
   物理列不存在时**不插字段**(否则就是元数据漂移,体检 05 FAIL),由 H 自检报错。 */
DECLARE @f TABLE (
    tbl          varchar(8),    -- head / line
    place        varchar(60),
    seq          int,
    col_name     nvarchar(128),
    data_type    nvarchar(20),
    dict_sql     nvarchar(500) NULL,
    ref_panel    varchar(40)   NULL,
    ref_field    nvarchar(128) NULL,
    display_field nvarchar(128) NULL,
    width        int,
    editable     bit,
    required     bit,
    hidden       bit,
    visible      bit
);

/* —— header(22 行,SPEC §2.3;宽度参照来料记录) —— */
INSERT INTO @f (tbl, place, seq, col_name, data_type, dict_sql, ref_panel, ref_field, display_field, width, editable, required, hidden, visible) VALUES
 ('head', 'header',  10, N'单据编号',         N'文本',   NULL, NULL,   NULL,       NULL,       140, 0, 1, 0, 1),
 ('head', 'header',  20, N'单据日期',         N'日期',   NULL, NULL,   NULL,       NULL,       120, 1, 1, 0, 1),
 ('head', 'header',  30, N'物料名称',         N'参照',   NULL, N'INV', N'存货名称', N'存货名称', 180, 1, 1, 0, 1),
 ('head', 'header',  40, N'物料编码',         N'参照',   NULL, N'INV', N'存货编码', N'存货名称', 140, 1, 0, 0, 1),
 ('head', 'header',  45, N'主批次',           N'文本',   NULL, NULL,   NULL,       NULL,       130, 1, 0, 0, 1),
 ('head', 'header',  50, N'物料批次',         N'文本',   NULL, NULL,   NULL,       NULL,       130, 0, 0, 0, 1),
 ('head', 'header',  60, N'检验日期',         N'日期',   NULL, NULL,   NULL,       NULL,       120, 1, 1, 0, 1),
 ('head', 'header',  70, N'送检数量',         N'小数',   NULL, NULL,   NULL,       NULL,       100, 1, 0, 0, 1),
 ('head', 'header',  80, N'合格数量',         N'小数',   NULL, NULL,   NULL,       NULL,       100, 1, 1, 0, 1),
 ('head', 'header',  90, N'不合格数量',       N'小数',   NULL, NULL,   NULL,       NULL,       100, 1, 0, 0, 1),
 ('head', 'header', 100, N'文件编码',         N'文本',   NULL, NULL,   NULL,       NULL,       120, 0, 0, 0, 1),
 ('head', 'header', 110, N'检验依据',         N'文本',   NULL, NULL,   NULL,       NULL,       120, 0, 0, 0, 1),
 ('head', 'header', 120, N'检验结论',         N'标准库', N'qc.insp_verdict', NULL, NULL, NULL, 300, 1, 1, 0, 1),
 ('head', 'header', 130, N'处理意见',         N'标准库', N'qc.insp_disposal', NULL, NULL, NULL, 300, 1, 1, 0, 1),
 ('head', 'header', 140, N'检验人',           N'文本',   NULL, NULL,   NULL,       NULL,       100, 0, 0, 0, 1),
 ('head', 'header', 145, N'表单审核人',       N'文本',   NULL, NULL,   NULL,       NULL,       100, 1, 0, 1, 1),
 ('head', 'header', 148, N'结果列数',         N'整数',   NULL, NULL,   NULL,       NULL,        60, 1, 0, 1, 0),
 ('head', 'header', 149, N'入库单号',         N'文本',   NULL, NULL,   NULL,       NULL,       160, 0, 0, 1, 0),
 ('head', 'header', 150, N'不合格品处理单号', N'文本',   NULL, NULL,   NULL,       NULL,       160, 0, 0, 1, 0),
 ('head', 'header', 151, N'来源单号',         N'文本',   NULL, NULL,   NULL,       NULL,       140, 0, 0, 1, 0),
 ('head', 'header', 155, N'备注',             N'文本',   NULL, NULL,   NULL,       NULL,       200, 1, 0, 0, 1),
 ('head', 'header', 158, N'计量单位',         N'文本',   NULL, NULL,   NULL,       NULL,        80, 1, 0, 1, 0);

/* —— query(10 行) —— */
INSERT INTO @f (tbl, place, seq, col_name, data_type, dict_sql, ref_panel, ref_field, display_field, width, editable, required, hidden, visible) VALUES
 ('head', 'query',  5, N'单据编号',   N'文本',   NULL, NULL,   NULL,       NULL,       140, 0, 0, 0, 1),
 ('head', 'query', 10, N'物料名称',   N'参照',   NULL, N'INV', N'存货名称', N'存货名称', 160, 0, 0, 0, 1),
 ('head', 'query', 20, N'物料编码',   N'参照',   NULL, N'INV', N'存货编码', N'存货名称', 140, 0, 0, 0, 1),
 ('head', 'query', 25, N'主批次',     N'文本',   NULL, NULL,   NULL,       NULL,       130, 0, 0, 0, 1),
 ('head', 'query', 30, N'物料批次',   N'文本',   NULL, NULL,   NULL,       NULL,       130, 0, 0, 0, 1),
 ('head', 'query', 40, N'检验日期',   N'日期',   NULL, NULL,   NULL,       NULL,       120, 0, 0, 0, 1),
 ('head', 'query', 45, N'合格数量',   N'小数',   NULL, NULL,   NULL,       NULL,       100, 0, 0, 0, 1),
 ('head', 'query', 50, N'检验结论',   N'标准库', N'qc.insp_verdict', NULL, NULL, NULL, 160, 0, 0, 0, 1),
 ('head', 'query', 55, N'入库单号',   N'文本',   NULL, NULL,   NULL,       NULL,       160, 0, 0, 0, 1),
 ('head', 'query', 60, N'检验人',     N'文本',   NULL, NULL,   NULL,       NULL,       100, 0, 0, 0, 1);

/* —— detail(24 行:检验项/检测标准/检验方法/结果1..20/单项判定) —— */
INSERT INTO @f (tbl, place, seq, col_name, data_type, dict_sql, ref_panel, ref_field, display_field, width, editable, required, hidden, visible) VALUES
 ('line', 'detail', 10, N'检验项',   N'标准库', N'qc.insp_item', NULL, NULL, NULL, 180, 1, 1, 0, 1),
 ('line', 'detail', 20, N'检测标准', N'文本',   NULL, NULL, NULL, NULL, 240, 1, 0, 0, 1),
 ('line', 'detail', 25, N'检验方法', N'文本',   NULL, NULL, NULL, NULL, 160, 1, 0, 0, 1),
 ('line', 'detail', 31, N'结果1',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 32, N'结果2',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 33, N'结果3',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 34, N'结果4',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 35, N'结果5',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 36, N'结果6',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 37, N'结果7',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 38, N'结果8',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 39, N'结果9',  N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 40, N'结果10', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 41, N'结果11', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 42, N'结果12', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 43, N'结果13', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 44, N'结果14', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 45, N'结果15', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 46, N'结果16', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 47, N'结果17', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 48, N'结果18', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 49, N'结果19', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 50, N'结果20', N'文本', NULL, NULL, NULL, NULL, 60, 1, 0, 0, 1),
 ('line', 'detail', 60, N'单项判定', N'下拉框', N'SELECT v FROM (VALUES (N''合格''),(N''不合格'')) AS t(v)', NULL, NULL, NULL, 110, 1, 1, 0, 1);

INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                      display_field, place, seq, width, editable, required, hidden, visible)
SELECT N'QC_SELF_INSP_REC', f.col_name, f.col_name, NULL, f.data_type, f.dict_sql, f.ref_panel, f.ref_field,
       f.display_field, f.place, f.seq, f.width, f.editable, f.required, f.hidden, f.visible
  FROM @f f
 WHERE COL_LENGTH(CASE WHEN f.tbl = 'head' THEN N'dbo.qc_self_insp_rec' ELSE N'dbo.qc_self_insp_rec_detail' END,
                  f.col_name) IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = N'QC_SELF_INSP_REC' AND x.col_name = f.col_name);
GO

/* D2. QC_BHZ(不合格品处理单(自制物料))补登记「检验数据记录单号」:
   只由后端自制造检验链路回填,前端不得覆盖 ⇒ 只读 + 隐藏(不参与列表/查询)。 */
IF EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_BHZ')
   AND COL_LENGTH(N'dbo.qc_bhz', N'检验数据记录单号') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'检验数据记录单号')
INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                      display_field, place, seq, width, editable, required, hidden, visible)
VALUES (N'QC_BHZ', N'检验数据记录单号', N'检验数据记录单号', NULL, N'文本', NULL, NULL, NULL,
        NULL, 'header', 151, 200, 0, 0, 1, 0);
GO

/* ═════════ E. 授权(照来料记录 QC_INSP_REC 的全部角色行逐角色复制) ═════════ */
INSERT INTO yj_role_panel (role_id, panel_code, can_approve, perms)
SELECT r.role_id, N'QC_SELF_INSP_REC', r.can_approve, r.perms
  FROM yj_role_panel r
 WHERE r.panel_code = N'QC_INSP_REC'
   AND NOT EXISTS (SELECT 1 FROM yj_role_panel x WHERE x.panel_code = N'QC_SELF_INSP_REC' AND x.role_id = r.role_id);

/* 三态之一:源面板在本账套不存在(陈旧快照)→ 提示跳过,不算失败 */
IF NOT EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_INSP_REC')
    PRINT N'[SKIP] 本账套无 QC_INSP_REC 角色行(源面板不存在),授权未复制 —— 请人工核对权限矩阵。';
GO

/* ═════════ F. 多语言 ═════════
   面板名 10 个 locale(与 yj_locale 启用清单一致:en/zh-TW/ja/ko/es/fr/de/ru/vi/th)。
   字段标签:SPEC §2.5 只补全库缺 en 的;本批 27 个标签全库已有 en(检验数据记录单号 已有),
   INSERT 用 NOT EXISTS 兜底,重跑无副作用。 */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(200), locale varchar(10), text nvarchar(500));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('panel', N'检验数据记录（自制）', 'en',    N'In-house Inspection Data Record'),
 ('panel', N'检验数据记录（自制）', 'zh-TW', N'檢驗數據記錄（自制）'),
 ('panel', N'检验数据记录（自制）', 'ja',    N'検査データ記録（自家製造）'),
 ('panel', N'检验数据记录（自制）', 'ko',    N'검사 데이터 기록(자체 제조)'),
 ('panel', N'检验数据记录（自制）', 'es',    N'Registro de datos de inspección (fabricación propia)'),
 ('panel', N'检验数据记录（自制）', 'fr',    N'Registre des données d''inspection (fabrication interne)'),
 ('panel', N'检验数据记录（自制）', 'de',    N'Prüfdatenaufzeichnung (Eigenfertigung)'),
 ('panel', N'检验数据记录（自制）', 'ru',    N'Запись данных контроля (собственное производство)'),
 ('panel', N'检验数据记录（自制）', 'vi',    N'Bản ghi dữ liệu kiểm tra (tự sản xuất)'),
 ('panel', N'检验数据记录（自制）', 'th',    N'บันทึกข้อมูลการตรวจสอบ (ผลิตเอง)'),
 ('field', N'检验数据记录单号',      'en',    N'Inspection Data Record No.');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
GO

/* ═════════ G. 中文注明(表 + 关键列) ═════════ */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.qc_self_insp_rec') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'检验数据记录(自制)头表——面板 QC_SELF_INSP_REC(2026-12-04);主批次一张(子批次只在备注汇总);单据号前缀 ZZJY;送检/合格/不合格数量;审批通过按合格数量生成产成品入库单、检验结论=不合格生成不合格品处理单(自制物料)',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_self_insp_rec';
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.qc_self_insp_rec_detail') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'检验数据记录(自制)行表——面板 QC_SELF_INSP_REC 明细(检验项=标准库 qc.insp_item | 检测标准 | 检验方法 | 结果1..20 | 单项判定;检验项由「来料检验要求」按物料编码带入)',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_self_insp_rec_detail';
GO

/* G2. 列级注明(两表关键列)。守卫带 ep.class = 1(规范 §3.1:class 混装,漏了会与索引 minor_id 撞车) */
DECLARE @c TABLE (tbl sysname, col sysname, [desc] nvarchar(400));
INSERT INTO @c (tbl, col, [desc]) VALUES
 (N'qc_self_insp_rec', N'单据编号',             N'单据编号(前缀 ZZJY,号池取号;一张记录一单)'),
 (N'qc_self_insp_rec', N'单据日期',             N'单据日期'),
 (N'qc_self_insp_rec', N'物料名称',             N'物料名称(= 自制料制程记录的材料名)'),
 (N'qc_self_insp_rec', N'物料编码',             N'物料编码(按物料名称精确匹配 bs_inv;0 或多行留空)'),
 (N'qc_self_insp_rec', N'主批次',               N'主批次(记录粒度:主批次一张,子批次只在备注汇总)'),
 (N'qc_self_insp_rec', N'物料批次',             N'物料批次(= 主批次;产成品入库单批号来源)'),
 (N'qc_self_insp_rec', N'检验日期',             N'检验日期'),
 (N'qc_self_insp_rec', N'送检数量',             N'送检数量;校验 合格+不合格 ≤ 送检'),
 (N'qc_self_insp_rec', N'合格数量',             N'合格数量(必填;>0 才生成产成品入库单,实收数量来源)'),
 (N'qc_self_insp_rec', N'不合格数量',           N'不合格数量;校验 0 ≤ 合格 ≤ 送检'),
 (N'qc_self_insp_rec', N'检验结论',             N'检验结论(标准库 qc.insp_verdict;=不合格 生成不合格品处理单)'),
 (N'qc_self_insp_rec', N'处理意见',             N'处理意见(标准库 qc.insp_disposal;带入不合格品处理单问题描述)'),
 (N'qc_self_insp_rec', N'表单审核人',           N'表单审核人(纸面签名格;审批流按 approvalNotify 通知 fm)'),
 (N'qc_self_insp_rec', N'结果列数',             N'结果列数(纸面结果列 1..20 的显示列数)'),
 (N'qc_self_insp_rec', N'入库单号',             N'入库单号(后端审批通过自动生成的产成品入库单,前端不得覆盖)'),
 (N'qc_self_insp_rec', N'不合格品处理单号',     N'不合格品处理单号(后端自动生成,前端不得覆盖)'),
 (N'qc_self_insp_rec', N'来源单号',             N'来源单号(自制料制程记录单据编号;幂等定位键)'),
 (N'qc_self_insp_rec', N'检验人',               N'检验人'),
 (N'qc_self_insp_rec', N'备注',                 N'备注(含子批次汇总:子批次:261025-1、261025-2)'),
 (N'qc_self_insp_rec_detail', N'单据编号',      N'单据编号(→ qc_self_insp_rec.单据编号)'),
 (N'qc_self_insp_rec_detail', N'检验项',        N'检验项(标准库 qc.insp_item;由来料检验要求按物料编码带入)'),
 (N'qc_self_insp_rec_detail', N'检测标准',      N'检测标准'),
 (N'qc_self_insp_rec_detail', N'检验方法',      N'检验方法'),
 (N'qc_self_insp_rec_detail', N'单项判定',      N'单项判定(合格/不合格)');

DECLARE @i int = 1, @n int = (SELECT COUNT(*) FROM @c), @tbl sysname, @col sysname, @desc nvarchar(400), @minor int;
WHILE @i <= @n
BEGIN
    SELECT @tbl = tbl, @col = col, @desc = [desc]
      FROM (SELECT ROW_NUMBER() OVER (ORDER BY tbl, col) AS rn, tbl, col, [desc] FROM @c) x
     WHERE x.rn = @i;
    SET @minor = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @tbl), @col, 'ColumnId');
    IF @minor IS NOT NULL
       AND EXISTS (SELECT 1 FROM sys.extended_properties ep
                   WHERE ep.class = 1 AND ep.major_id = OBJECT_ID(N'dbo.' + @tbl)
                     AND ep.minor_id = @minor AND ep.name = N'MS_Description')
    BEGIN
        /* 已有注明:按脚本口径刷新(改文案后重跑能生效,不留旧描述) */
        EXEC sp_updateextendedproperty @name = N'MS_Description', @value = @desc,
             @level0type = N'SCHEMA', @level0name = N'dbo',
             @level1type = N'TABLE',  @level1name = @tbl,
             @level2type = N'COLUMN', @level2name = @col;
    END
    ELSE IF @minor IS NOT NULL
    BEGIN
        EXEC sp_addextendedproperty @name = N'MS_Description', @value = @desc,
             @level0type = N'SCHEMA', @level0name = N'dbo',
             @level1type = N'TABLE',  @level1name = @tbl,
             @level2type = N'COLUMN', @level2name = @col;
    END
    SET @i += 1;
END
GO

/* G3. qc_bhz 新列补注明(列存在才写;class=1 守卫) */
IF OBJECT_ID(N'dbo.qc_bhz', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.qc_bhz', N'检验数据记录单号') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                   WHERE ep.class = 1 AND ep.major_id = OBJECT_ID(N'dbo.qc_bhz')
                     AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_bhz'), N'检验数据记录单号', 'ColumnId')
                     AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'检验数据记录单号(→ qc_self_insp_rec.单据编号;检验结论=不合格时后端自动生成本单并回填)',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_bhz', N'COLUMN', N'检验数据记录单号';
GO

/* ═════════ H. 三态自检 ═════════
   · 对象不存在(表/面板/新列)         → RAISERROR 16(不能静默通过)
   · 存在但字段/授权/译名没改成功      → RAISERROR 16
   · 全部就绪                          → [PASS]                               */
DECLARE @db sysname = DB_NAME();
DECLARE @t1 int = CASE WHEN OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NOT NULL THEN 1 ELSE 0 END;
DECLARE @t2 int = CASE WHEN OBJECT_ID(N'dbo.qc_self_insp_rec_detail', N'U') IS NOT NULL THEN 1 ELSE 0 END;
DECLARE @hc int = (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.qc_self_insp_rec'));
DECLARE @dc int = (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.qc_self_insp_rec_detail'));
DECLARE @p  int = (SELECT COUNT(*) FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC' AND mode = N'doc' AND prefix = N'ZZJY');
DECLARE @fh int = (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC' AND place = N'header');
DECLARE @fq int = (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC' AND place = N'query');
DECLARE @fd int = (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC' AND place = N'detail');
DECLARE @fr int = (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_SELF_INSP_REC');
DECLARE @src int = (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_INSP_REC');
DECLARE @tr int = (SELECT COUNT(*) FROM yj_translation WHERE scope = 'panel' AND ref_key = N'检验数据记录（自制）');
DECLARE @bhz int = CASE WHEN OBJECT_ID(N'dbo.qc_bhz', N'U') IS NULL THEN 0
                        WHEN COL_LENGTH(N'dbo.qc_bhz', N'检验数据记录单号') IS NULL THEN 2 ELSE 1 END;
DECLARE @bhzf int = CASE WHEN @bhz = 1 AND EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'检验数据记录单号') THEN 1 ELSE 0 END;
DECLARE @cfg nvarchar(400) = (SELECT ISNULL(config, N'') FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC');

IF @t1 = 0 OR @t2 = 0
    RAISERROR(N'[FAIL] %s 新表缺失:qc_self_insp_rec=%d qc_self_insp_rec_detail=%d', 16, 1, @db, @t1, @t2);
ELSE IF @hc <> 48 OR @dc <> 51
    RAISERROR(N'[FAIL] %s 表结构不完整或已被改过:列数 qc_self_insp_rec=%d(期望48) detail=%d(期望51)', 16, 1, @db, @hc, @dc);
ELSE IF @p = 0
    RAISERROR(N'[FAIL] %s yj_panel 未登记 QC_SELF_INSP_REC(mode=doc/prefix=ZZJY)', 16, 1, @db);
ELSE IF @cfg NOT LIKE N'%"approvalNotify"%'
    RAISERROR(N'[FAIL] %s 面板 config 未写入 approvalNotify:%s', 16, 1, @db, @cfg);
ELSE IF @fh < 22 OR @fq < 10 OR @fd < 24
    RAISERROR(N'[FAIL] %s 字段登记不全:header=%d(期望22) query=%d(期望10) detail=%d(期望24)', 16, 1, @db, @fh, @fq, @fd);
ELSE IF @fr = 0 AND @src > 0
    RAISERROR(N'[FAIL] %s yj_role_panel 未从 QC_INSP_REC 复制到任何角色行(源面板有 %d 行)', 16, 1, @db, @src);
ELSE IF @tr < 10
    RAISERROR(N'[FAIL] %s 面板名译名不全:%d/10 locale', 16, 1, @db, @tr);
ELSE IF @bhz = 2
    RAISERROR(N'[FAIL] %s qc_bhz 存在但缺「检验数据记录单号」列', 16, 1, @db);
ELSE IF @bhz = 1 AND @bhzf = 0
    RAISERROR(N'[FAIL] %s qc_bhz 有列但未登记 yj_field(检验数据记录单号)', 16, 1, @db);
ELSE
    RAISERROR(N'[PASS] %s 检验数据记录（自制）已就绪:2 表(%d/%d 列) + 面板 + 字段 %d/%d/%d + 角色 %d + 译名 %d + qc_bhz 列状态 %d', 10, 1,
              @db, @hc, @dc, @fh, @fq, @fd, @fr, @tr, @bhz);
GO
