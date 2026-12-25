-- 其他领料不挂工单。发料进度按关联的有效其他出库行计算，不在申请表里重复记库存。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.bd_other_pick', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.bd_other_pick (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_bd_other_pick PRIMARY KEY,
        申请单号 nvarchar(50) NOT NULL CONSTRAINT uq_bd_other_pick_no UNIQUE,
        申请人 nvarchar(100) NOT NULL,
        部门 nvarchar(200) NOT NULL,
        请求标识 nvarchar(64) NOT NULL,
        请求摘要 nvarchar(64) NOT NULL,
        版本 bigint NOT NULL,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_bd_other_pick_cancel DEFAULT N'N',
        CONSTRAINT uq_bd_other_pick_request UNIQUE(asp_user1, 请求标识)
    );
END;

IF OBJECT_ID(N'dbo.bl_other_pick', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.bl_other_pick (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_bl_other_pick PRIMARY KEY,
        申请id bigint NOT NULL CONSTRAINT fk_bl_other_pick_head REFERENCES dbo.bd_other_pick(id),
        物料编码 nvarchar(200) NOT NULL, 物料名称 nvarchar(200) NOT NULL,
        规格型号 nvarchar(200) NOT NULL, 计量单位 nvarchar(100) NOT NULL,
        申请数量 decimal(18,4) NOT NULL, 撤回数量 decimal(18,4) NOT NULL,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_bl_other_pick_cancel DEFAULT N'N',
        CONSTRAINT uq_bl_other_pick_material UNIQUE(申请id,物料编码),
        CONSTRAINT ck_bl_other_pick_qty CHECK(申请数量>0 AND 撤回数量 BETWEEN 0 AND 申请数量)
    );
END;

IF OBJECT_ID(N'dbo.wo_other_pick_issue', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_other_pick_issue (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_wo_other_pick_issue PRIMARY KEY,
        申请id bigint NOT NULL CONSTRAINT fk_wo_other_pick_issue_head REFERENCES dbo.bd_other_pick(id),
        出库单号 nvarchar(80) NOT NULL CONSTRAINT uq_wo_other_pick_issue_no UNIQUE,
        请求标识 nvarchar(64) NOT NULL, 请求摘要 nvarchar(64) NOT NULL,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_other_pick_issue_cancel DEFAULT N'N',
        CONSTRAINT uq_wo_other_pick_issue_request UNIQUE(申请id,asp_user1,请求标识)
    );
END;

DECLARE @notes TABLE (tbl sysname NOT NULL, col sysname NULL, note nvarchar(200) NOT NULL);
INSERT @notes VALUES
(N'bd_other_pick',NULL,N'手机其他领料申请单头，按登录账号登记，不挂生产工单'),
(N'bd_other_pick',N'申请单号',N'独立申请号，取自 OQ 号池'),
(N'bd_other_pick',N'申请人',N'申请人姓名快照，权限按创建账号判断'),
(N'bd_other_pick',N'部门',N'申请时选择的领料部门名称'),
(N'bd_other_pick',N'版本',N'每次追加、撤回或发料后递增，防止覆盖他人刚完成的操作'),
(N'bl_other_pick',NULL,N'手机其他领料申请明细，同一申请按物料合并，待发数量扣除撤回和有效出库'),
(N'bl_other_pick',N'物料编码',N'商品档案存货编码，也是商品二维码的第二段'),
(N'bl_other_pick',N'物料名称',N'申请时的商品名称'),
(N'bl_other_pick',N'规格型号',N'申请时的规格型号'),
(N'bl_other_pick',N'计量单位',N'申请及发料的计量单位'),
(N'bl_other_pick',N'申请数量',N'首次请领和后续追加数量合计'),
(N'bl_other_pick',N'撤回数量',N'申请人累计撤回的未发数量，不冲回已发数量'),
(N'wo_other_pick_issue',NULL,N'其他领料分次发料回执，每轮生成一张其他出库单'),
(N'wo_other_pick_issue',N'出库单号',N'关联其他出库单编号，单据作废后不再计入已发');
INSERT @notes
SELECT t.tbl, c.col, c.note
FROM (VALUES(N'bd_other_pick'),(N'bl_other_pick'),(N'wo_other_pick_issue')) t(tbl)
CROSS JOIN (VALUES(N'id',N'记录主键'),(N'asp_user1',N'创建账号'),(N'asp_time1',N'创建时间'),
    (N'asp_user2',N'最后修改账号'),(N'asp_time2',N'最后修改时间'),(N'asp_cancel',N'作废标志，Y 为作废'),
    (N'申请id',N'关联其他领料申请单头主键'),(N'请求标识',N'手机提交的防重标识'),
    (N'请求摘要',N'核对重试请求内容是否一致的摘要')) c(col,note)
WHERE COL_LENGTH(N'dbo.'+t.tbl,c.col) IS NOT NULL;

DECLARE @t sysname, @c sysname, @d nvarchar(200), @kind sysname, @obj int, @cid int;
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR SELECT tbl,col,note FROM @notes;
OPEN notes;
FETCH NEXT FROM notes INTO @t,@c,@d;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @obj=OBJECT_ID(N'dbo.'+@t);
    SET @kind=CASE WHEN @c IS NOT NULL THEN N'COLUMN' END;
    SET @cid=CASE WHEN @c IS NULL THEN 0 ELSE COLUMNPROPERTY(@obj,@c,'ColumnId') END;
    IF @cid IS NULL THROW 51001,N'其他领料申请缺少必要的列',1;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@obj
                   AND minor_id=@cid AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@d,N'SCHEMA',N'dbo',N'TABLE',@t,@kind,@c;
    FETCH NEXT FROM notes INTO @t,@c,@d;
END;
CLOSE notes;
DEALLOCATE notes;
IF (SELECT COUNT(*) FROM sys.indexes WHERE is_unique=1 AND name IN
    (N'uq_bd_other_pick_request',N'uq_bl_other_pick_material',N'uq_wo_other_pick_issue_request'))<>3
    THROW 51002,N'其他领料申请防重索引缺失',1;
COMMIT;
GO
-- 在新批次核对已提交的表和中文说明，避免驱动只返回首个更新计数时误报成功。
IF @@TRANCOUNT<>0 OR (SELECT COUNT(*) FROM sys.extended_properties
    WHERE class=1 AND minor_id=0 AND name=N'MS_Description' AND major_id IN
    (OBJECT_ID(N'dbo.bd_other_pick'),OBJECT_ID(N'dbo.bl_other_pick'),OBJECT_ID(N'dbo.wo_other_pick_issue')))<>3
    THROW 51003,N'其他领料申请未完成建表或说明登记',1;
PRINT N'其他领料申请表及防重索引校验通过';
