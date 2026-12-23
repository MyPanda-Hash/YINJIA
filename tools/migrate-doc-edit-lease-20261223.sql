-- 产品信息表和立项申请以面板、单号定位同一把锁。释放只清空租约，保留版本，防止旧页面覆盖新数据。
-- 每次访问均以完整主键查找，无需按过期时间扫描或另建索引。不回填历史单据。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请在 MES 正式或测试账套执行', 1;

BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.yj_doc_edit_lease', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.yj_doc_edit_lease (
        panel_code nvarchar(80) NOT NULL,
        doc_no nvarchar(100) NOT NULL,
        lease_id nvarchar(64) NULL,
        editor nvarchar(100) NULL,
        expires_at datetime2(3) NULL,
        revision bigint NOT NULL CONSTRAINT df_yj_doc_edit_lease_revision DEFAULT (0),
        asp_user1 nvarchar(50) NULL,
        asp_time1 datetime2 NOT NULL CONSTRAINT df_yj_doc_edit_lease_asp_time1 DEFAULT SYSDATETIME(),
        asp_user2 nvarchar(50) NULL,
        asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_yj_doc_edit_lease_asp_cancel DEFAULT N'N',
        CONSTRAINT pk_yj_doc_edit_lease PRIMARY KEY CLUSTERED (panel_code, doc_no)
    );
END;

DECLARE @object int = OBJECT_ID(N'dbo.yj_doc_edit_lease', N'U');
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes i
    WHERE i.object_id = @object AND i.is_primary_key = 1
      AND INDEX_COL(N'dbo.yj_doc_edit_lease', i.index_id, 1) = N'panel_code'
      AND INDEX_COL(N'dbo.yj_doc_edit_lease', i.index_id, 2) = N'doc_no'
      AND INDEX_COL(N'dbo.yj_doc_edit_lease', i.index_id, 3) IS NULL
)
    THROW 51001, N'单据编辑锁需要面板编码、单据编号联合主键', 1;

DECLARE @notes TABLE (col sysname NULL, note nvarchar(200) NOT NULL);
INSERT @notes VALUES
    (NULL, N'单据独占编辑锁与版本号，每个面板每张单据一行，释放或过期后保留版本号'),
    (N'panel_code', N'面板编码'),
    (N'doc_no', N'单据编号'),
    (N'lease_id', N'本次编辑租约标识，每次重新领取使用新值'),
    (N'editor', N'持有编辑锁的登录账号'),
    (N'expires_at', N'本次租约的到期时间'),
    (N'revision', N'校验并发写入的单据版本号'),
    (N'asp_user1', N'创建记录的账号'),
    (N'asp_time1', N'创建记录的时间'),
    (N'asp_user2', N'最后修改记录的账号'),
    (N'asp_time2', N'最后修改记录的时间'),
    (N'asp_cancel', N'作废标记，Y 已作废，N 有效');
IF EXISTS (SELECT 1 FROM @notes WHERE col IS NOT NULL AND COL_LENGTH(N'dbo.yj_doc_edit_lease', col) IS NULL)
    THROW 51002, N'单据编辑锁缺少必要列', 1;

DECLARE @col sysname, @note nvarchar(200), @kind sysname;
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR
    SELECT col, note FROM @notes n
    WHERE NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
        WHERE ep.class = 1 AND ep.major_id = @object AND ep.name = N'MS_Description'
          AND ep.minor_id = ISNULL(COLUMNPROPERTY(@object, n.col, 'ColumnId'), 0));
OPEN notes;
FETCH NEXT FROM notes INTO @col, @note;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @kind = CASE WHEN @col IS NOT NULL THEN N'COLUMN' END;
    EXEC sys.sp_addextendedproperty N'MS_Description', @note, N'SCHEMA', N'dbo',
        N'TABLE', N'yj_doc_edit_lease', @kind, @col;
    FETCH NEXT FROM notes INTO @col, @note;
END;
CLOSE notes;
DEALLOCATE notes;
COMMIT;
