-- 组装成品标示卡。只记录打码与补打，不回写入库单、工单或库存。
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_finish_label_head',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_finish_label_head (
        id bigint IDENTITY CONSTRAINT pk_wo_finish_label_head PRIMARY KEY,
        单据编号 nvarchar(40) NOT NULL UNIQUE,
        请求号 uniqueidentifier NOT NULL UNIQUE,
        入库单号 nvarchar(80) NOT NULL, 入库行id bigint NOT NULL,
        工单号 nvarchar(80) NOT NULL, 工单行号 int NOT NULL,
        产品编码 nvarchar(120) NOT NULL, 产品名称 nvarchar(240) NOT NULL,
        批号 nvarchar(120) NOT NULL, 炭棒尺寸 nvarchar(80) NOT NULL,
        炭棒日期 date NOT NULL, 组装日期 date NOT NULL,
        每箱数量 int NOT NULL CHECK(每箱数量>0),
        本次数量 int NOT NULL CHECK(本次数量>0),
        纸张 nvarchar(10) NOT NULL, 带二维码 bit NOT NULL,
        asp_user1 nvarchar(80) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(80), asp_time2 datetime2,
        asp_cancel char(1) NOT NULL DEFAULT 'N'
    );
    CREATE INDEX ix_finish_label_source ON dbo.wo_finish_label_head (入库单号,产品编码,批号) INCLUDE (本次数量,asp_cancel);
END;
IF OBJECT_ID(N'dbo.wo_finish_label_detail',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_finish_label_detail (
        id bigint IDENTITY CONSTRAINT pk_wo_finish_label_detail PRIMARY KEY,
        单据编号 nvarchar(40) NOT NULL REFERENCES dbo.wo_finish_label_head(单据编号),
        箱序号 int NOT NULL, 箱码 nvarchar(64) NOT NULL UNIQUE,
        装箱数量 int NOT NULL CHECK (装箱数量>0),
        打印次数 int NOT NULL DEFAULT 1,
        asp_user1 nvarchar(80) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(80), asp_time2 datetime2,
        asp_cancel char(1) NOT NULL DEFAULT 'N',
        CONSTRAINT uq_finish_label_box UNIQUE(单据编号,箱序号)
    );
END;
DECLARE @notes TABLE(t sysname, c sysname NULL, v nvarchar(200));
INSERT @notes VALUES
(N'wo_finish_label_head',NULL,N'产成品装箱打码记录，一次确认一条，按入库单、产品和批号累计'),
(N'wo_finish_label_head',N'id',N'打码记录主键'),
(N'wo_finish_label_head',N'单据编号',N'打码记录编号，补打时沿用'),
(N'wo_finish_label_head',N'请求号',N'首次打码操作的唯一请求号，防重复提交'),
(N'wo_finish_label_head',N'入库单号',N'产成品入库单编号'),
(N'wo_finish_label_head',N'入库行id',N'首次打印时对应的入库明细行主键快照'),
(N'wo_finish_label_head',N'工单号',N'来源加工单号'),
(N'wo_finish_label_head',N'工单行号',N'来源工单行序号'),
(N'wo_finish_label_head',N'产品编码',N'标示卡编号，取自入库明细'),
(N'wo_finish_label_head',N'产品名称',N'标示卡品名快照'),
(N'wo_finish_label_head',N'批号',N'入库批号快照'),
(N'wo_finish_label_head',N'炭棒尺寸',N'操作员核对的炭棒尺寸'),
(N'wo_finish_label_head',N'炭棒日期',N'操作员确认的炭棒生产日期'),
(N'wo_finish_label_head',N'组装日期',N'本批产品的组装完工日期'),
(N'wo_finish_label_head',N'每箱数量',N'标准整箱件数'),
(N'wo_finish_label_head',N'本次数量',N'本次分装件数，含尾箱'),
(N'wo_finish_label_head',N'纸张',N'首次打印纸宽和纸高，单位毫米'),
(N'wo_finish_label_head',N'带二维码',N'首次打印是否显示箱码，原版同样保留内部箱码'),
(N'wo_finish_label_detail',NULL,N'成品标示卡逐箱记录，同一箱补打使用原码'),
(N'wo_finish_label_detail',N'id',N'箱记录主键'),
(N'wo_finish_label_detail',N'单据编号',N'对应成品打码记录编号'),
(N'wo_finish_label_detail',N'箱序号',N'同一入库单产品批号内的箱序号'),
(N'wo_finish_label_detail',N'箱码',N'全局唯一的成品外箱二维码内容，含本箱件数'),
(N'wo_finish_label_detail',N'装箱数量',N'该箱实际件数，尾箱按余数记录'),
(N'wo_finish_label_detail',N'打印次数',N'已交给本机预览或站点的次数，含补打，不等同于设备出纸回执');
DECLARE @t sysname,@c sysname,@v nvarchar(200),@kind sysname;
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR SELECT t,c,v FROM @notes;
OPEN notes;
FETCH NEXT FROM notes INTO @t,@c,@v;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @kind=CASE WHEN @c IS NOT NULL THEN N'COLUMN' END;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID(N'dbo.'+@t)
        AND minor_id=ISNULL(COLUMNPROPERTY(OBJECT_ID(N'dbo.'+@t),@c,'ColumnId'),0) AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@v,N'SCHEMA',N'dbo',N'TABLE',@t,@kind,@c;
    FETCH NEXT FROM notes INTO @t,@c,@v;
END;
CLOSE notes;
DEALLOCATE notes;

-- 独立手机页只登记译名，具体岗位权限由管理员配置。
INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
SELECT 'panel',N'成品打码',x.locale,x.txt,'manual'
FROM (VALUES ('en',N'Finished product labels'),('ja',N'完成品ラベル発行')) x(locale,txt)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation y WHERE y.scope='panel' AND y.ref_key=N'成品打码' AND y.locale=x.locale);
IF COL_LENGTH(N'dbo.wo_finish_label_head',N'请求号') IS NULL OR COL_LENGTH(N'dbo.wo_finish_label_detail',N'箱码') IS NULL
    THROW 51001,N'成品打码记录结构不完整',1;
COMMIT;
GO
