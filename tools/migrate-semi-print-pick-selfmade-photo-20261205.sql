/* ============================================================================
 * migrate-semi-print-pick-selfmade-photo-20261205.sql
 * 手机扫码 · 三个新模块的库底（半成品打印 / 半成品领料 / 自制料制程拍照）
 * ----------------------------------------------------------------------------
 * 用户口径（2026-12-05，原话）：
 *   ① 「半成品打印：就是在混料提交后，要根据混料单据号保存，就跳转到半成品打印对应单据的界面。
 *      也可以后面进入到半成品打未印单据进行，进入对应单据，进行称重后打印。」
 *   ② 「半成品领料：只要做一个记录就行，和其他领料一样，但是不用打印。只要扫码对应的二维码，
 *      就可以提交领走（是半成品仓实际不入库）。但是要有一个和混料记录一样的记录表在电脑端。」
 *   ③ 「自制料制成拍照录入：和已有开放的开发模板里的一样……多个子批次号可以按顺序拍照
 *      （需要在电脑上新增并且已经保存，登录手机后才可以看到，一个子批次号有正反两面要照，
 *      然后再到下一个。并且要方便拍错修改）。」
 *
 * 本脚本做四件事（全部幂等）：
 *   ① 建 `wo_semi_print` 半成品打印记录 —— **一行 = 一件半成品**（一次称重 + 一张标签）。
 *      单据身份 = **混料单号**（用户口径「根据混料单据号保存」，不另发单号）。
 *   ② 建 `wo_semi_pick` 半成品领料记录 —— 一行 = 领走的一件；单据身份 = 领料记录号。
 *   ③ 登记只读报表面板 `SEMI_PICK_LIST`（电脑端「记录表」，形态与混料记录同一种：
 *      flat 直连表 + 查询条 + 导出），并补 en 译名与只读授权。
 *   ④ `rd_selfmade_detail` 加两列 `正面照片` / `反面照片`（附件），并在 `RD_SELFMADE`
 *      面板登记为**明细字段** —— 手机端拍照走既有附件服务（锚点 `正面照片-<行id>`），
 *      服务端据此只回填那一行（见 AttachmentService#syncHeadField 的明细行分支）。
 *
 * 幂等：OBJECT_ID / COL_LENGTH / NOT EXISTS / 窄条件 UPDATE + 行数守卫 + 末尾三态自检。
 * 两账套都要执行：先 HSDZ_MES，后 HSDZ_MES_TEST。
 * ========================================================================== */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST，禁止在其他数据库执行。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    /* ══════════════ ① 半成品打印记录 wo_semi_print ══════════════ */
    IF OBJECT_ID(N'dbo.wo_semi_print', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.wo_semi_print (
            id           bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_wo_semi_print PRIMARY KEY,
            [混料单号]    nvarchar(60)  NOT NULL,
            [工单号]      nvarchar(60)  NULL,
            [工单行号]    int           NULL,
            [序号]        int           NULL,
            [产品编码]    nvarchar(60)  NULL,
            [产品名称]    nvarchar(100) NULL,
            [规格型号]    nvarchar(120) NULL,
            [计量单位]    nvarchar(30)  NULL,
            [批次号]      nvarchar(60)  NULL,
            [重量]        decimal(18,8) NOT NULL CONSTRAINT DF_wo_semi_print_重量 DEFAULT ((0)),
            [二维码内容]  nvarchar(120) NULL,
            [领料单号]    nvarchar(60)  NULL,
            [来源]        nvarchar(30)  NULL,
            asp_user1    nvarchar(20)  NULL CONSTRAINT DF_wo_semi_print_u1 DEFAULT (N''),
            asp_time1    datetime      NULL CONSTRAINT DF_wo_semi_print_t1 DEFAULT (GETDATE()),
            asp_user2    nvarchar(20)  NULL CONSTRAINT DF_wo_semi_print_u2 DEFAULT (N''),
            asp_time2    datetime      NULL,
            asp_cancel   char(1)       NULL CONSTRAINT DF_wo_semi_print_cancel DEFAULT ('N'),
            asp_print    int           NULL CONSTRAINT DF_wo_semi_print_print DEFAULT ((0))
        );
        CREATE INDEX IX_wo_semi_print_mix ON dbo.wo_semi_print([混料单号]);
        CREATE INDEX IX_wo_semi_print_code ON dbo.wo_semi_print([产品编码], [批次号]);
        PRINT N'① 已建 wo_semi_print';
    END
    ELSE PRINT N'① wo_semi_print 已存在，跳过';

    /* ══════════════ ② 半成品领料记录 wo_semi_pick ══════════════ */
    IF OBJECT_ID(N'dbo.wo_semi_pick', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.wo_semi_pick (
            id           bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_wo_semi_pick PRIMARY KEY,
            [单据编号]    nvarchar(60)  NOT NULL,
            [序号]        int           NULL,
            [混料单号]    nvarchar(60)  NULL,
            [工单号]      nvarchar(60)  NULL,
            [工单行号]    int           NULL,
            [半成品编码]  nvarchar(60)  NULL,
            [半成品名称]  nvarchar(100) NULL,
            [规格型号]    nvarchar(120) NULL,
            [计量单位]    nvarchar(30)  NULL,
            [批次号]      nvarchar(60)  NULL,
            [重量]        decimal(18,8) NULL CONSTRAINT DF_wo_semi_pick_重量 DEFAULT ((0)),
            [打印记录id]  bigint        NULL,
            [二维码内容]  nvarchar(120) NULL,
            [备注]        nvarchar(500) NULL,
            asp_user1    nvarchar(20)  NULL CONSTRAINT DF_wo_semi_pick_u1 DEFAULT (N''),
            asp_time1    datetime      NULL CONSTRAINT DF_wo_semi_pick_t1 DEFAULT (GETDATE()),
            asp_user2    nvarchar(20)  NULL CONSTRAINT DF_wo_semi_pick_u2 DEFAULT (N''),
            asp_time2    datetime      NULL,
            asp_cancel   char(1)       NULL CONSTRAINT DF_wo_semi_pick_cancel DEFAULT ('N')
        );
        CREATE INDEX IX_wo_semi_pick_no ON dbo.wo_semi_pick([单据编号]);
        PRINT N'② 已建 wo_semi_pick';
    END
    ELSE PRINT N'② wo_semi_pick 已存在，跳过';

    /* ══════════════ ③ 表/列中文注明（AGENTS：新建表必须带 MS_Description） ══════════════ */
    DECLARE @tblCmt TABLE (tbl sysname PRIMARY KEY, cmt nvarchar(400));
    INSERT INTO @tblCmt VALUES
      (N'wo_semi_print', N'半成品打印记录（手机扫码·半成品打印）。一行=一件半成品：一次称重对应一张标签；单据身份=混料单号。'),
      (N'wo_semi_pick',  N'半成品领料记录（手机扫码·半成品领料）。一行=领走的一件半成品；只做记录，不做过账（半成品仓实际不入库）。');
    DECLARE @t sysname, @tc nvarchar(400);
    DECLARE curT CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, cmt FROM @tblCmt;
    OPEN curT; FETCH NEXT FROM curT INTO @t, @tc;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF OBJECT_ID(N'dbo.' + @t, N'U') IS NOT NULL
        BEGIN
            IF EXISTS (SELECT 1 FROM sys.extended_properties
                        WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.' + @t) AND minor_id = 0
                          AND name = N'MS_Description')
                EXEC sys.sp_updateextendedproperty N'MS_Description', @tc,
                    N'SCHEMA', N'dbo', N'TABLE', @t;
            ELSE
                EXEC sys.sp_addextendedproperty N'MS_Description', @tc,
                    N'SCHEMA', N'dbo', N'TABLE', @t;
        END
        FETCH NEXT FROM curT INTO @t, @tc;
    END
    CLOSE curT; DEALLOCATE curT;

    DECLARE @colCmt TABLE (tbl sysname, col sysname, cmt nvarchar(200), PRIMARY KEY (tbl, col));
    INSERT INTO @colCmt (tbl, col, cmt) VALUES
      (N'wo_semi_print', N'混料单号',   N'混料单号（PL…）—— 本批半成品的打印单据身份'),
      (N'wo_semi_print', N'工单号',     N'生产工单号'),
      (N'wo_semi_print', N'工单行号',   N'工单显示行号'),
      (N'wo_semi_print', N'序号',       N'单据内件号（第几件半成品）'),
      (N'wo_semi_print', N'产品编码',   N'半成品存货编码（=工单产品编码）'),
      (N'wo_semi_print', N'产品名称',   N'半成品名称'),
      (N'wo_semi_print', N'规格型号',   N'规格型号'),
      (N'wo_semi_print', N'计量单位',   N'计量单位'),
      (N'wo_semi_print', N'批次号',     N'半成品批次号（取工单批号 lot_no）'),
      (N'wo_semi_print', N'重量',       N'本件称重重量（电子秤或手填）'),
      (N'wo_semi_print', N'二维码内容', N'标签二维码内容（存货编码|批次号，与半成品条码同构）'),
      (N'wo_semi_print', N'领料单号',   N'被半成品领料领走时回填的领料记录单号'),
      (N'wo_semi_print', N'来源',       N'来源（MIX=混料提交后自动跳转，MANUAL=从菜单进入）'),
      (N'wo_semi_print', N'asp_user1',  N'创建人'),
      (N'wo_semi_print', N'asp_time1',  N'创建时间'),
      (N'wo_semi_print', N'asp_user2',  N'最后修改人'),
      (N'wo_semi_print', N'asp_time2',  N'最后修改时间'),
      (N'wo_semi_print', N'asp_cancel', N'删除标记'),
      (N'wo_semi_print', N'asp_print',  N'本件标签打印次数'),
      (N'wo_semi_pick',  N'单据编号',   N'半成品领料记录号（BL+yyMMdd+4 位流水）'),
      (N'wo_semi_pick',  N'序号',       N'单据内行号'),
      (N'wo_semi_pick',  N'混料单号',   N'来源混料单号（PL…）'),
      (N'wo_semi_pick',  N'工单号',     N'生产工单号'),
      (N'wo_semi_pick',  N'工单行号',   N'工单显示行号'),
      (N'wo_semi_pick',  N'半成品编码', N'半成品存货编码'),
      (N'wo_semi_pick',  N'半成品名称', N'半成品名称'),
      (N'wo_semi_pick',  N'规格型号',   N'规格型号'),
      (N'wo_semi_pick',  N'计量单位',   N'计量单位'),
      (N'wo_semi_pick',  N'批次号',     N'半成品批次号'),
      (N'wo_semi_pick',  N'重量',       N'本件重量（取半成品打印记录的称重，取不到为 0）'),
      (N'wo_semi_pick',  N'打印记录id', N'对应的半成品打印记录 id（wo_semi_print.id，未匹配为空）'),
      (N'wo_semi_pick',  N'二维码内容', N'扫到的原始码内容'),
      (N'wo_semi_pick',  N'备注',       N'备注'),
      (N'wo_semi_pick',  N'asp_user1',  N'创建人（领走人）'),
      (N'wo_semi_pick',  N'asp_time1',  N'创建时间'),
      (N'wo_semi_pick',  N'asp_user2',  N'最后修改人'),
      (N'wo_semi_pick',  N'asp_time2',  N'最后修改时间'),
      (N'wo_semi_pick',  N'asp_cancel', N'删除标记');
    DECLARE @ct sysname, @cc sysname, @cm nvarchar(200);
    DECLARE curC CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, col, cmt FROM @colCmt;
    OPEN curC; FETCH NEXT FROM curC INTO @ct, @cc, @cm;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF COL_LENGTH(N'dbo.' + @ct, @cc) IS NOT NULL
        BEGIN
            IF EXISTS (SELECT 1 FROM sys.extended_properties
                        WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.' + @ct)
                          AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @ct), @cc, 'ColumnId')
                          AND name = N'MS_Description')
                EXEC sys.sp_updateextendedproperty N'MS_Description', @cm,
                    N'SCHEMA', N'dbo', N'TABLE', @ct, N'COLUMN', @cc;
            ELSE
                EXEC sys.sp_addextendedproperty N'MS_Description', @cm,
                    N'SCHEMA', N'dbo', N'TABLE', @ct, N'COLUMN', @cc;
        END
        FETCH NEXT FROM curC INTO @ct, @cc, @cm;
    END
    CLOSE curC; DEALLOCATE curC;
    PRINT N'③ 表/列中文注明已写入';

    /* ══════════════ ④ 半成品领料记录 · 电脑端报表面板 SEMI_PICK_LIST ══════════════ */
    DECLARE @panel sysname = N'SEMI_PICK_LIST';
    DECLARE @panelName nvarchar(120) = N'半成品领料记录';
    DECLARE @panelEn nvarchar(400) = N'Semi-finished Issue Records';

    IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code = @panel)
        INSERT INTO dbo.yj_panel
          (panel_code, panel_name, panel_name_en, category, mode, line_table, head_table, group_col,
           pk_col, code_col, prefix, date_col, page_size, detail_key, module_group)
        VALUES (@panel, @panelName, @panelEn, N'报表', 'flat', N'wo_semi_pick', NULL, NULL,
                N'id', NULL, NULL, N'asp_time1', 100, N'items', N'生产过程');

    DECLARE @fields TABLE (
        seq int, col sysname, label nvarchar(120), dtype nvarchar(40),
        width int, place nvarchar(60), en nvarchar(400), PRIMARY KEY (col));
    INSERT INTO @fields (seq, col, label, dtype, width, place, en) VALUES
      ( 10, N'单据编号',   N'单据编号',   N'文本',     150, N'query,detail', N'Issue No.'),
      ( 20, N'序号',       N'序号',       N'整数',      70, N'detail',       N'Seq'),
      ( 30, N'半成品编码', N'半成品编码', N'文本',     150, N'query,detail', N'Semi-finished Code'),
      ( 40, N'半成品名称', N'半成品名称', N'文本',     200, N'query,detail', N'Semi-finished Name'),
      ( 50, N'规格型号',   N'规格型号',   N'文本',     140, N'detail',       N'Spec'),
      ( 60, N'计量单位',   N'计量单位',   N'文本',      90, N'detail',       N'Unit'),
      ( 70, N'批次号',     N'批次号',     N'文本',     140, N'query,detail', N'Batch No.'),
      ( 80, N'重量',       N'重量',       N'小数',     110, N'detail',       N'Weight'),
      ( 90, N'混料单号',   N'混料单号',   N'文本',     150, N'query,detail', N'Mixing Doc No.'),
      (100, N'工单号',     N'工单号',     N'文本',     150, N'query,detail', N'Work Order No.'),
      (110, N'工单行号',   N'工单行号',   N'整数',      90, N'detail',       N'WO Line No.'),
      (120, N'二维码内容', N'二维码内容', N'文本',     180, N'detail',       N'QR Content'),
      (130, N'备注',       N'备注',       N'文本',     200, N'detail',       N'Remark'),
      (140, N'asp_user1',  N'领料人',     N'文本',     100, N'query,detail', N'Issued By'),
      (150, N'asp_time1',  N'领料时间',   N'日期时间', 170, N'query,detail', N'Issued At');

    UPDATE f
       SET f.label = s.label, f.label_en = s.en, f.data_type = s.dtype,
           f.place = s.place, f.seq = s.seq, f.width = s.width,
           f.editable = 0, f.required = 0, f.hidden = 0, f.visible = 1
      FROM dbo.yj_field f JOIN @fields s ON s.col = f.col_name
     WHERE f.panel_code = @panel;

    INSERT INTO dbo.yj_field
      (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
       display_field, place, seq, width, editable, required, hidden, visible)
    SELECT @panel, s.col, s.label, s.en, s.dtype, NULL, NULL, NULL,
           NULL, s.place, s.seq, s.width, 0, 0, 0, 1
      FROM @fields s
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_field f
                        WHERE f.panel_code = @panel AND f.col_name = s.col);

    DELETE f FROM dbo.yj_field f
     WHERE f.panel_code = @panel
       AND NOT EXISTS (SELECT 1 FROM @fields s WHERE s.col = f.col_name);

    /* 译名（新增面板/字段必须带 en 译名 —— AGENTS §2.1） */
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'panel', @panelName, 'en', @panelEn, 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation
                        WHERE scope='panel' AND ref_key=@panelName AND locale='en');
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT DISTINCT 'field', s.label, 'en', s.en, 'manual' FROM @fields s
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation x
                        WHERE x.scope='field' AND x.ref_key = s.label AND x.locale='en');

    /* 授权：按「混料记录」等价补授（只读 view/query[/export]），管理员恒可 */
    INSERT INTO dbo.yj_role_panel (role_id, panel_code, perms, can_approve)
    SELECT r.id, @panel,
           CASE WHEN r.is_admin = 'Y' OR EXISTS (
                     SELECT 1 FROM dbo.yj_role_panel s
                      WHERE s.role_id = r.id AND s.panel_code = N'WO_MIXING_LIST'
                        AND ',' + REPLACE(ISNULL(s.perms, ''), ' ', '') + ',' LIKE '%,export,%')
                THEN 'view,query,export' ELSE 'view,query' END,
           'N'
      FROM dbo.yj_role r
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel t
                        WHERE t.role_id = r.id AND t.panel_code = @panel)
       AND (r.is_admin = 'Y' OR EXISTS (
                SELECT 1 FROM dbo.yj_role_panel s
                 WHERE s.role_id = r.id AND s.panel_code = N'WO_MIXING_LIST'));
    PRINT N'④ 面板 SEMI_PICK_LIST 已登记';

    /* ══════════════ ⑤ rd_selfmade_detail 正/反面照片两列 + 明细字段登记 ══════════════ */
    IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'正面照片') IS NULL
    BEGIN
        ALTER TABLE dbo.rd_selfmade_detail ADD [正面照片] nvarchar(500) NULL;
        PRINT N'⑤ 已加列 rd_selfmade_detail.正面照片';
    END
    IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'反面照片') IS NULL
    BEGIN
        ALTER TABLE dbo.rd_selfmade_detail ADD [反面照片] nvarchar(500) NULL;
        PRINT N'⑤ 已加列 rd_selfmade_detail.反面照片';
    END
    IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'正面照片') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                        WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.rd_selfmade_detail')
                          AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.rd_selfmade_detail'), N'正面照片', 'ColumnId')
                          AND name = N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description', N'手机拍照：子批次正面照片文件名（、分隔，附件服务回填）',
            N'SCHEMA', N'dbo', N'TABLE', N'rd_selfmade_detail', N'COLUMN', N'正面照片';
    IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'反面照片') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                        WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.rd_selfmade_detail')
                          AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.rd_selfmade_detail'), N'反面照片', 'ColumnId')
                          AND name = N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description', N'手机拍照：子批次反面照片文件名（、分隔，附件服务回填）',
            N'SCHEMA', N'dbo', N'TABLE', N'rd_selfmade_detail', N'COLUMN', N'反面照片';

    IF NOT EXISTS (SELECT 1 FROM dbo.yj_field
                    WHERE panel_code = N'RD_SELFMADE' AND label = N'正面照片')
        INSERT INTO dbo.yj_field
          (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
           display_field, place, seq, width, editable, required, hidden, visible)
        VALUES (N'RD_SELFMADE', N'正面照片', N'正面照片', N'Front Photo', N'附件', NULL, NULL, NULL,
                NULL, N'detail', 45, 160, 1, 0, 0, 1);
    IF NOT EXISTS (SELECT 1 FROM dbo.yj_field
                    WHERE panel_code = N'RD_SELFMADE' AND label = N'反面照片')
        INSERT INTO dbo.yj_field
          (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
           display_field, place, seq, width, editable, required, hidden, visible)
        VALUES (N'RD_SELFMADE', N'反面照片', N'反面照片', N'Back Photo', N'附件', NULL, NULL, NULL,
                NULL, N'detail', 48, 160, 1, 0, 0, 1);

    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'field', N'正面照片', 'en', N'Front Photo', 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation WHERE scope='field' AND ref_key=N'正面照片' AND locale='en');
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'field', N'反面照片', 'en', N'Back Photo', 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation WHERE scope='field' AND ref_key=N'反面照片' AND locale='en');
    PRINT N'⑤ 自制料两列 + 明细字段已登记';

    /* ══════════════ ⑥ 页面级虚拟面板的授权行（SEMI_PRINT / SEMI_PICK） ══════════════
     * 页面码定义在 PagePanelRegistry（后端启动即生效），但非管理员要靠 yj_role_panel 授权行才进得去。
     * 授法与「扫码混料」(MIX_SCAN) 等价：有 MIX_SCAN 可见权的角色，一并拿到这两页。
     */
    DECLARE @pageGrant TABLE (code sysname, perms nvarchar(200), PRIMARY KEY (code));
    INSERT INTO @pageGrant (code, perms) VALUES
        (N'SEMI_PRINT', N'view,query,weigh,print'),
        (N'SEMI_PICK',  N'view,query,pick');
    INSERT INTO dbo.yj_role_panel (role_id, panel_code, perms, can_approve)
    SELECT r.id, g.code, g.perms, 'N'
      FROM @pageGrant g CROSS JOIN dbo.yj_role r
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel t
                        WHERE t.role_id = r.id AND t.panel_code = g.code)
       AND (r.is_admin = 'Y' OR EXISTS (
                SELECT 1 FROM dbo.yj_role_panel s
                 WHERE s.role_id = r.id AND s.panel_code = N'MIX_SCAN'));
    PRINT N'⑥ 页面码授权行已补';

    /* ══════════════ ⑥b 页面码/面板的中文名译名（AGENTS §2.1：新增面板必须带 en） ══════════════ */
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'panel', N'半成品打印', 'en', N'Semi-finished Printing', 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation WHERE scope='panel' AND ref_key=N'半成品打印' AND locale='en');
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'panel', N'半成品领料', 'en', N'Semi-finished Issue', 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation WHERE scope='panel' AND ref_key=N'半成品领料' AND locale='en');
    PRINT N'⑥b 页面码译名已写入';

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/* ══════════════ ⑦ 三态自检（不存在=报错；存在但不对=报错；对=通过） ══════════════ */
DECLARE @bad nvarchar(400) = N'';
IF OBJECT_ID(N'dbo.wo_semi_print', N'U') IS NULL SET @bad += N'wo_semi_print 缺失;';
IF OBJECT_ID(N'dbo.wo_semi_pick', N'U') IS NULL SET @bad += N'wo_semi_pick 缺失;';
IF OBJECT_ID(N'dbo.rd_selfmade_detail', N'U') IS NULL SET @bad += N'rd_selfmade_detail 缺失;';
IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'正面照片') IS NULL SET @bad += N'正面照片 列缺失;';
IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'反面照片') IS NULL SET @bad += N'反面照片 列缺失;';
IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code = N'SEMI_PICK_LIST') SET @bad += N'SEMI_PICK_LIST 面板缺失;';
IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'SEMI_PICK_LIST') <> 15 SET @bad += N'SEMI_PICK_LIST 字段数≠15;';
IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'RD_SELFMADE'
        AND label IN (N'正面照片', N'反面照片') AND data_type = N'附件' AND place LIKE '%detail%') <> 2
    SET @bad += N'RD_SELFMADE 正/反面照片明细字段未就绪;';
IF @bad <> N'' RAISERROR(@bad, 16, 1);
ELSE PRINT N'semi/selfmade 自检通过';
GO

/* ══════════════ ⑧ 结果自述 ══════════════ */
SELECT N'wo_semi_print'  AS 对象, (SELECT COUNT(*) FROM dbo.wo_semi_print) AS 行数
UNION ALL SELECT N'wo_semi_pick', (SELECT COUNT(*) FROM dbo.wo_semi_pick)
UNION ALL SELECT N'SEMI_PICK_LIST 字段', (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'SEMI_PICK_LIST')
UNION ALL SELECT N'SEMI_PICK_LIST 授权', (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE panel_code = N'SEMI_PICK_LIST')
UNION ALL SELECT N'RD_SELFMADE 照片字段', (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'RD_SELFMADE'
                                             AND label IN (N'正面照片', N'反面照片'));
SELECT N'RESULT: SEMI-PRINT-PICK-SELFMADE-PHOTO-READY' AS 结果;
GO
