-- 灌料批次和逐框打印流水，不生成库存单据。
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_carb_batch',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_carb_batch (
        id bigint IDENTITY CONSTRAINT pk_wo_carb_batch PRIMARY KEY,
        批次号 nvarchar(40) NOT NULL CONSTRAINT uq_wo_carb_batch_no UNIQUE,
        灌料日期 date NOT NULL, 流水序号 int NOT NULL,
        工单号 nvarchar(60) NOT NULL, 工单行号 int NOT NULL,
        配料批次号 nvarchar(60) NOT NULL, 产品编码 nvarchar(60) NOT NULL,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50), asp_time2 datetime2,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_carb_batch_cancel DEFAULT N'N',
        CONSTRAINT uq_wo_carb_batch_day UNIQUE(灌料日期,流水序号)
    );
    CREATE INDEX ix_wo_carb_batch_line ON dbo.wo_carb_batch(工单号,工单行号,id DESC);
END;
IF OBJECT_ID(N'dbo.wo_frame_label',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_frame_label (
        id bigint IDENTITY CONSTRAINT pk_wo_frame_label PRIMARY KEY,
        单据编号 nvarchar(40) NOT NULL, 框序号 int NOT NULL,
        请求号 nvarchar(80) NOT NULL,
        批次号 nvarchar(40) NOT NULL REFERENCES dbo.wo_carb_batch(批次号),
        混料单号 nvarchar(60) NOT NULL, 半成品件id bigint NOT NULL,
        物料名称 nvarchar(100), 规格型号 nvarchar(120),
        生产日期 date NOT NULL, 二维码内容 nvarchar(200) NOT NULL,
        打印次数 int NOT NULL CONSTRAINT df_wo_frame_label_print DEFAULT 0,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50), asp_time2 datetime2,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_frame_label_cancel DEFAULT N'N',
        CONSTRAINT uq_wo_frame_label_no UNIQUE(单据编号,框序号),
        CONSTRAINT uq_wo_frame_label_request UNIQUE(请求号,框序号)
    );
    CREATE INDEX ix_wo_frame_label_piece ON dbo.wo_frame_label(半成品件id);
END;
DECLARE @notes TABLE(t sysname, c sysname NULL, v nvarchar(200));
INSERT @notes VALUES
(N'wo_carb_batch',NULL,N'灌料碳棒生产批次，按工单行绑定配料批次'),
(N'wo_carb_batch',N'批次号',N'碳棒批次号，灌料日期加连字符和当日全厂流水'),
(N'wo_carb_batch',N'灌料日期',N'首次确认打印的中国当地日期'),
(N'wo_carb_batch',N'流水序号',N'当天灌料批次流水，从一开始'),
(N'wo_carb_batch',N'配料批次号',N'混料记录的配料批次号'),
(N'wo_carb_batch',N'工单号',N'生产工单编号'),
(N'wo_carb_batch',N'工单行号',N'对应生产工单行号'),
(N'wo_carb_batch',N'产品编码',N'工单行与混料标识卡核对后的物料编码'),
(N'wo_frame_label',NULL,N'手机灌料打标流水，每框一行，补打沿用原批次和生产日期'),
(N'wo_frame_label',N'单据编号',N'同一次确认打印共用的打印单号'),
(N'wo_frame_label',N'请求号',N'手机提交标识，防重复建单'),
(N'wo_frame_label',N'框序号',N'本次打印内的框序号'),
(N'wo_frame_label',N'批次号',N'对应灌料碳棒生产批次'),
(N'wo_frame_label',N'生产日期',N'本次确认打印日期，补打不变'),
(N'wo_frame_label',N'混料单号',N'扫码选定的混料记录单号'),
(N'wo_frame_label',N'半成品件id',N'混料称重标识卡对应的件主键'),
(N'wo_frame_label',N'二维码内容',N'物料编码和碳棒批次，用竖线分隔'),
(N'wo_frame_label',N'打印次数',N'已提交打印的次数，含补打，不代表设备回执');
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
COMMIT;
GO
IF COL_LENGTH('dbo.wo_carb_batch',N'配料批次号') IS NULL OR COL_LENGTH('dbo.wo_frame_label',N'请求号') IS NULL
    THROW 51001,N'灌料批次或框标迁移未完成',1;
