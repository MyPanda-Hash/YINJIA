-- 工单行 → 混料主单 → 每锅 PL 记录 → wo_mixing_list 物料行 → 逐秤流水。
-- 单据编号及半成品关联保留。历史不推测称重次数、配方比例或原料批号。
SET NOCOUNT ON;
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.wo_mixing_list', N'U') IS NULL
BEGIN
    PRINT N'无混料记录表，跳过';
    RETURN;
END;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_mix_job_head',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_mix_job_head (
        id bigint IDENTITY PRIMARY KEY,
        混料主单号 AS (N'HL'+CONVERT(nvarchar(20),id)) PERSISTED,
        工单号 nvarchar(60) NOT NULL, 工单行号 int NOT NULL,
        asp_user1 nvarchar(50), asp_time1 datetime2, asp_user2 nvarchar(50), asp_time2 datetime2,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_mix_job_head_cancel DEFAULT N'N',
        CONSTRAINT uq_wo_mix_job_head_line UNIQUE (工单号,工单行号)
    );
END;
IF OBJECT_ID(N'dbo.wo_mix_job_detail',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_mix_job_detail (
        id bigint IDENTITY PRIMARY KEY,
        主单id bigint NOT NULL REFERENCES dbo.wo_mix_job_head(id),
        混料记录号 nvarchar(60) NOT NULL,
        锅次 int NOT NULL,
        asp_user1 nvarchar(50), asp_time1 datetime2, asp_user2 nvarchar(50), asp_time2 datetime2,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_mix_job_detail_cancel DEFAULT N'N',
        CONSTRAINT uq_wo_mix_job_detail_record UNIQUE (混料记录号),
        CONSTRAINT uq_wo_mix_job_detail_pot UNIQUE (主单id,锅次)
    );
END;
IF OBJECT_ID(N'dbo.wo_mix_weigh',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_mix_weigh (
        id bigint IDENTITY PRIMARY KEY,
        混料行id bigint NOT NULL REFERENCES dbo.wo_mixing_list(id),
        称量重量 decimal(18,4) NOT NULL,
        物料批次 nvarchar(60) NULL,
        请求号 nvarchar(80) NULL,
        原有汇总 bit NOT NULL CONSTRAINT df_wo_mix_weigh_legacy DEFAULT 0,
        asp_user1 nvarchar(50), asp_time1 datetime2, asp_user2 nvarchar(50), asp_time2 datetime2,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_mix_weigh_cancel DEFAULT N'N',
        CONSTRAINT ck_wo_mix_weigh_quantity CHECK (称量重量>0)
    );
    CREATE INDEX ix_wo_mix_weigh_line ON dbo.wo_mix_weigh(混料行id,id);
    CREATE UNIQUE INDEX uq_wo_mix_weigh_request ON dbo.wo_mix_weigh(请求号) WHERE 请求号 IS NOT NULL;
END;
IF COL_LENGTH('dbo.wo_mixing_list',N'配方比例快照') IS NULL
    ALTER TABLE dbo.wo_mixing_list ADD 配方比例快照 nvarchar(100) NULL;
IF COL_LENGTH('dbo.wo_mixing_list',N'重量单位') IS NULL
    ALTER TABLE dbo.wo_mixing_list ADD 重量单位 nvarchar(30) NULL;

-- 只为有效已提交记录建关联。同一锅的空白合计行不单独建主单。
EXEC sys.sp_executesql N'
;WITH src AS (
    SELECT 工单号, 工单行号, MIN(asp_time1) AS t, MIN(asp_user1) AS u
    FROM dbo.wo_mixing_list
    WHERE 标记=N''Y'' AND ISNULL(asp_cancel,N''N'')<>N''Y'' AND NULLIF(RTRIM(单据编号),N'''') IS NOT NULL
      AND NULLIF(RTRIM(工单号),N'''') IS NOT NULL AND 工单行号 IS NOT NULL
    GROUP BY 工单号,工单行号
)
INSERT dbo.wo_mix_job_head(工单号,工单行号,asp_user1,asp_time1)
SELECT 工单号,工单行号,u,t FROM src s
WHERE NOT EXISTS(SELECT 1 FROM dbo.wo_mix_job_head h WHERE h.工单号=s.工单号 AND h.工单行号=s.工单行号);
;WITH pots AS (
    SELECT h.id AS hid, l.单据编号 AS no, MIN(l.id) AS firstId, MIN(l.asp_time1) AS t, MIN(l.asp_user1) AS u,
           MAX(l.混料批次) AS pot
    FROM dbo.wo_mixing_list l
    JOIN dbo.wo_mix_job_head h ON h.工单号=l.工单号 AND h.工单行号=l.工单行号
    WHERE l.标记=N''Y'' AND ISNULL(l.asp_cancel,N''N'')<>N''Y'' AND NULLIF(RTRIM(l.单据编号),N'''') IS NOT NULL
    GROUP BY h.id,l.单据编号
), ranked AS (
    SELECT *, ROW_NUMBER() OVER(PARTITION BY hid ORDER BY firstId) AS rn,
           COUNT(*) OVER(PARTITION BY hid,pot) AS samePot,
           MAX(ISNULL(pot,0)) OVER(PARTITION BY hid) AS lastPot FROM pots
)
INSERT dbo.wo_mix_job_detail(主单id,混料记录号,锅次,asp_user1,asp_time1)
SELECT hid,no,CASE WHEN pot>0 AND samePot=1 THEN pot ELSE lastPot+rn END,u,t
FROM ranked r WHERE NOT EXISTS(SELECT 1 FROM dbo.wo_mix_job_detail d WHERE d.混料记录号=r.no);
';

DECLARE @comments TABLE (tbl sysname, col sysname NULL, note nvarchar(300));
INSERT @comments VALUES
(N'wo_mix_job_head',NULL,N'混料主单，每个工单行唯一，跨日续锅沿用'),
(N'wo_mix_job_head',N'id',N'主单主键'),
(N'wo_mix_job_head',N'混料主单号',N'稳定的主单编号，HL 加主键'),
(N'wo_mix_job_head',N'工单号',N'生产工单号'),
(N'wo_mix_job_head',N'工单行号',N'生产工单明细行号'),
(N'wo_mix_job_detail',NULL,N'混料主单的分锅记录，一锅一个独立的 PL 号'),
(N'wo_mix_job_detail',N'id',N'分锅记录主键'),
(N'wo_mix_job_detail',N'主单id',N'关联混料主单主键'),
(N'wo_mix_job_detail',N'混料记录号',N'原 PL 单据编号，称重、确认与标识卡均按此号关联'),
(N'wo_mix_job_detail',N'锅次',N'工单行内累计锅次'),
(N'wo_mix_weigh',NULL,N'扫码混料逐秤流水，保留撤回记录'),
(N'wo_mix_weigh',N'id',N'逐秤流水主键'),
(N'wo_mix_weigh',N'混料行id',N'对应混料记录物料行主键'),
(N'wo_mix_weigh',N'称量重量',N'单次电子秤确认量，单位同物料行'),
(N'wo_mix_weigh',N'物料批次',N'本次确认的原料批次号'),
(N'wo_mix_weigh',N'请求号',N'同一秤重试去重的请求标识'),
(N'wo_mix_weigh',N'原有汇总',N'升级前的草稿累计量，不能作为单次称重计算次数'),
(N'wo_mixing_list',N'配方比例快照',N'提交时的混料清单原始添加比例，历史未知留空'),
(N'wo_mixing_list',N'重量单位',N'本锅物料用量计量单位快照');
DECLARE @t sysname, @c sysname, @v nvarchar(300), @kind sysname;
DECLARE descriptions CURSOR LOCAL FAST_FORWARD FOR SELECT tbl,col,note FROM @comments;
OPEN descriptions;
FETCH NEXT FROM descriptions INTO @t,@c,@v;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @kind=CASE WHEN @c IS NOT NULL THEN N'COLUMN' END;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=OBJECT_ID(N'dbo.'+@t)
        AND minor_id=ISNULL(COLUMNPROPERTY(OBJECT_ID(N'dbo.'+@t),@c,'ColumnId'),0) AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@v,N'SCHEMA',N'dbo',N'TABLE',@t,@kind,@c;
    FETCH NEXT FROM descriptions INTO @t,@c,@v;
END;
CLOSE descriptions;
DEALLOCATE descriptions;
IF COL_LENGTH(N'dbo.wo_mixing_list',N'配方比例快照') IS NULL OR COL_LENGTH(N'dbo.wo_mixing_list',N'重量单位') IS NULL
    THROW 51000,N'混料比例和单位快照缺失',1;
COMMIT;
GO
-- 独立批次复核，避免前一批 JDBC 只取到首个更新计数而漏报后续错误。
IF OBJECT_ID('dbo.wo_mixing_list','U') IS NOT NULL AND
  (OBJECT_ID('dbo.wo_mix_job_head','U') IS NULL OR OBJECT_ID('dbo.wo_mix_job_detail','U') IS NULL
   OR OBJECT_ID('dbo.wo_mix_weigh','U') IS NULL OR COL_LENGTH('dbo.wo_mixing_list',N'配方比例快照') IS NULL
   OR COL_LENGTH('dbo.wo_mixing_list',N'重量单位') IS NULL)
    THROW 51001,N'混料主单或称量追溯迁移未完成',1;
