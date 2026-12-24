-- 仅在扫灌料框标报工时填写，普通报工及历史记录保留 NULL。
-- 同一碳棒批次可对应多个框标，关联到批次，不从框序号猜测实际用框。
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.scjl',N'U') IS NULL
   OR COL_LENGTH(N'dbo.wo_carb_batch',N'批次号') IS NULL
   OR COL_LENGTH(N'dbo.wo_frame_label',N'二维码内容') IS NULL
    THROW 51001,N'请先核对生产记录和灌料框标基础表',1;

BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.scjl',N'碳棒批次') IS NULL
    ALTER TABLE dbo.scjl ADD [碳棒批次] nvarchar(40) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.scjl')
    AND name=N'碳棒批次' AND system_type_id=TYPE_ID(N'nvarchar') AND max_length=80 AND is_nullable=1)
    THROW 51002,N'生产记录的碳棒批次列定义不符',1;

IF OBJECT_ID(N'dbo.fk_scjl_carb_batch',N'F') IS NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.scjl WITH CHECK ADD CONSTRAINT fk_scjl_carb_batch
        FOREIGN KEY ([碳棒批次]) REFERENCES dbo.wo_carb_batch([批次号]);';

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID(N'dbo.scjl')
    AND minor_id=COLUMNPROPERTY(OBJECT_ID(N'dbo.scjl'),N'碳棒批次','ColumnId') AND name=N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description',N'报工时所扫灌料框标的碳棒批次，关联工单行及配料批次，普通报工为空',
        N'SCHEMA',N'dbo',N'TABLE',N'scjl',N'COLUMN',N'碳棒批次';
COMMIT;
