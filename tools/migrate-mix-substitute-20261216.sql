-- 只新增档案和可空的实物追溯列。历史业务行不回填，原料直投沿用原始记录。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID('dbo.bs_mix_substitute','U') IS NULL
BEGIN
    CREATE TABLE dbo.bs_mix_substitute (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_bs_mix_substitute PRIMARY KEY,
        原物料编号 nvarchar(160) NOT NULL, 原物料名 nvarchar(256) NOT NULL,
        替代物料编号 nvarchar(160) NOT NULL, 替代物料名 nvarchar(256) NOT NULL,
        可替代产品 nvarchar(max) NULL, 不可替代产品 nvarchar(max) NULL,
        备注 nvarchar(1000) NULL, 是否启用替代规则 bit NOT NULL,
        asp_user1 nvarchar(50) NULL, asp_time1 datetime2 NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_bs_mix_substitute_cancel DEFAULT N'N',
        CONSTRAINT ck_bs_mix_substitute_pair CHECK (原物料编号<>替代物料编号 AND 原物料编号<>N'' AND 替代物料编号<>N'')
    );
END;
-- 一组有向替代关系只有一条有效档案，同时供扫码按原物料查候选。
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.bs_mix_substitute') AND name='uq_bs_mix_substitute_pair')
    EXEC(N'CREATE UNIQUE INDEX uq_bs_mix_substitute_pair ON dbo.bs_mix_substitute(原物料编号,替代物料编号) WHERE asp_cancel=N''N''');

DECLARE @cols TABLE(tbl sysname, col sysname, typ nvarchar(50), note nvarchar(255));
INSERT @cols VALUES
(N'bs_mix_substitute',N'',NULL,N'成型配方物料替代表，混料与生产领料共用的有向等量替代规则'),
(N'bs_mix_substitute',N'id',NULL,N'替代规则唯一编号'),
(N'bs_mix_substitute',N'原物料编号',NULL,N'配方要求的商品编码'),
(N'bs_mix_substitute',N'原物料名',NULL,N'保存时商品档案对应的原物料名称'),
(N'bs_mix_substitute',N'替代物料编号',NULL,N'允许实际使用的商品编码，限同计量单位'),
(N'bs_mix_substitute',N'替代物料名',NULL,N'保存时商品档案对应的替代物料名称'),
(N'bs_mix_substitute',N'可替代产品',NULL,N'允许替代的工单产品完整编码，逗号分隔，空表示不限'),
(N'bs_mix_substitute',N'不可替代产品',NULL,N'禁止替代的工单产品完整编码，逗号分隔，优先于允许范围'),
(N'bs_mix_substitute',N'备注',NULL,N'工艺说明'),
(N'bs_mix_substitute',N'是否启用替代规则',NULL,N'工艺明确勾选后才可替代'),
(N'wo_mixing_list',N'原物料编号',N'nvarchar(160)',N'替代前配方物料编号，用于分锅抵扣，旧记录为空时取物料编号'),
(N'wo_mixing_list',N'原物料名称',N'nvarchar(256)',N'配方原料名称快照'),
(N'wo_pick_line',N'实领物料编号',N'nvarchar(160)',N'本轮实际领取的物料编号，原物料保留在需求行'),
(N'wo_pick_line',N'实领物料名称',N'nvarchar(256)',N'本轮实际领取的物料名称'),
(N'bl_material_out',N'原物料编号',N'nvarchar(160)',N'生产领料对应的原需求物料编号，出库按实际材料编码'),
(N'bl_material_out',N'原物料名称',N'nvarchar(256)',N'生产领料原需求物料名称快照'),
(N'wo_mixing_list',N'替代规则ID',N'bigint',N'称量时采用的成型配方替代规则编号'),
(N'wo_pick_line',N'替代规则ID',N'bigint',N'本轮领取时采用的成型配方替代规则编号'),
(N'bl_material_out',N'替代规则ID',N'bigint',N'实际出库时采用的成型配方替代规则编号');
DECLARE @t sysname,@c sysname,@ty nvarchar(50),@n nvarchar(255),@ddl nvarchar(500),@obj int,@minor int;
DECLARE descriptions CURSOR LOCAL FAST_FORWARD FOR SELECT tbl,col,typ,note FROM @cols;
OPEN descriptions;
FETCH NEXT FROM descriptions INTO @t,@c,@ty,@n;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @obj=OBJECT_ID(N'dbo.'+@t,'U');
    IF @obj IS NULL PRINT N'跳过当前账套未安装的表 '+@t;
    ELSE
    BEGIN
        IF @ty IS NOT NULL AND COL_LENGTH(N'dbo.'+@t,@c) IS NULL
        BEGIN
            SET @ddl=N'ALTER TABLE dbo.'+QUOTENAME(@t)+N' ADD '+QUOTENAME(@c)+N' '+@ty+N' NULL';
            EXEC sp_executesql @ddl;
        END;
        SET @minor=CASE WHEN @c=N'' THEN 0 ELSE COLUMNPROPERTY(@obj,@c,'ColumnId') END;
        IF @minor IS NULL THROW 51000,N'替代料追溯列缺失',1;
        IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@obj AND minor_id=@minor AND name='MS_Description')
        BEGIN
            IF @minor=0 EXEC sys.sp_addextendedproperty N'MS_Description',@n,N'SCHEMA',N'dbo',N'TABLE',@t;
            ELSE EXEC sys.sp_addextendedproperty N'MS_Description',@n,N'SCHEMA',N'dbo',N'TABLE',@t,N'COLUMN',@c;
        END;
    END;
    FETCH NEXT FROM descriptions INTO @t,@c,@ty,@n;
END;
CLOSE descriptions;
DEALLOCATE descriptions;

DECLARE @p nvarchar(40)=N'MIX_SUBSTITUTE', @name nvarchar(100)=N'成型配方物料替代表';
DECLARE @cfg nvarchar(max)=N'{"archiveHint":"仅限原物料与替代物料单位相同。可替代产品留空表示不限，不可替代产品优先。","refColumns":["存货编码","存货名称","规格型号","计量单位","所属类别"],"showRowNumber":true,"uniqueKeys":[["原物料编号","替代物料编号"]],"detailRefs":{"原物料编号":{"carryTo":"原物料名"},"替代物料编号":{"carryTo":"替代物料名"},"可替代产品":{"joinCodes":true},"不可替代产品":{"joinCodes":true}}}';
IF NOT EXISTS(SELECT 1 FROM dbo.yj_panel WHERE panel_code=@p)
    INSERT dbo.yj_panel(panel_code,panel_name,panel_name_en,category,mode,line_table,pk_col,page_size,detail_key,module_group,config)
    VALUES(@p,@name,N'Molding Formula Material Substitutes',N'基础档案','archive','bs_mix_substitute','id',50,'items',N'数据建模',@cfg);
IF NOT EXISTS(SELECT 1 FROM dbo.yj_panel WHERE panel_code=@p AND mode='archive' AND line_table='bs_mix_substitute')
    THROW 51000,N'成型配方替代表编码已被其他面板占用',1;
UPDATE dbo.yj_panel SET config=STUFF(config,2,0,N'"gridOnly":true,') WHERE panel_code=@p AND config=@cfg;
DECLARE @f TABLE(seq int,label nvarchar(50),en nvarchar(150),ja nvarchar(150),typ nvarchar(10),width int,edit bit,req bit);
INSERT @f VALUES
(10,N'原物料编号',N'Original material code',N'元の材料コード',N'参照',138,1,1),
(20,N'原物料名',N'Original material',N'元の材料名',N'文本',160,0,0),
(30,N'替代物料编号',N'Substitute code',N'代替材料コード',N'参照',142,1,1),
(40,N'替代物料名',N'Substitute material',N'代替材料名',N'文本',160,0,0),
(50,N'可替代产品',N'Allowed products',N'代替可能な製品',N'参照',164,1,0),
(60,N'不可替代产品',N'Excluded products',N'代替不可の製品',N'参照',164,1,0),
(70,N'备注',N'Remarks',N'備考',N'文本',140,1,0),
(80,N'是否启用替代规则',N'Rule enabled',N'代替ルールを有効化',N'是否',164,1,0);
INSERT dbo.yj_field(panel_code,col_name,label,label_en,data_type,ref_panel,ref_field,display_field,place,seq,width,editable,required,hidden,visible)
SELECT @p,label,label,en,typ,CASE WHEN typ=N'参照' THEN 'INV' END,CASE WHEN typ=N'参照' THEN N'存货编码' END,
       CASE WHEN typ=N'参照' THEN N'存货名称' END,'detail',seq,width,edit,req,0,1 FROM @f f
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_field WHERE panel_code=@p AND label=f.label);
UPDATE dbo.yj_field SET place='query,detail'
WHERE panel_code=@p AND place='detail' AND label IN(N'原物料编号',N'原物料名',N'替代物料编号',N'替代物料名',N'是否启用替代规则');
IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code=@p AND label IN (SELECT label FROM @f))<>8
    THROW 51000,N'成型配方替代表字段登记不完整',1;
INSERT @f VALUES (0,@name,N'Molding Formula Material Substitutes',N'成形配合材料代替表',NULL,0,0,0);
INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
SELECT CASE WHEN seq=0 THEN 'panel' ELSE 'field' END,f.label,l.lang,CASE WHEN l.lang='en' THEN f.en ELSE f.ja END,'manual'
FROM @f f CROSS JOIN (VALUES ('en'),('ja')) l(lang)
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_translation t WHERE t.scope=CASE WHEN f.seq=0 THEN 'panel' ELSE 'field' END AND t.ref_key=f.label AND t.locale=l.lang);

-- 保留各账套既有账号分配。工艺专用角色只可读取选料参照、查看配方和维护替代表。
IF NOT EXISTS(SELECT 1 FROM dbo.yj_role WHERE role_code='mix_process')
    INSERT dbo.yj_role(role_code,role_name,remark,is_admin) VALUES('mix_process',N'配方工艺',N'维护成型配方物料替代规则','N');
INSERT dbo.yj_role_panel(role_id,panel_code,can_approve,perms)
SELECT r.id,x.p,'N',x.perms FROM dbo.yj_role r CROSS JOIN
    (VALUES ('MIX_SUBSTITUTE','view,query,add,modify,modlog,del,export'),('INV','view,query'),('MIX_BOM','view,query')) x(p,perms)
WHERE r.role_code='mix_process' AND r.role_name=N'配方工艺'
    AND NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel a WHERE a.role_id=r.id AND a.panel_code=x.p);
IF NOT EXISTS(SELECT 1 FROM dbo.yj_role_panel a JOIN dbo.yj_role r ON a.role_id=r.id WHERE a.panel_code=@p AND r.role_code='mix_process')
    THROW 51000,N'配方工艺角色编码冲突',1;
IF EXISTS(SELECT 1 FROM dbo.yj_menu_node WHERE menu_code='bmat')
    AND NOT EXISTS(SELECT 1 FROM dbo.yj_menu_node WHERE menu_code='mixSubstitute')
    INSERT dbo.yj_menu_node(menu_code,parent_code,title,seq,hidden,is_new,icon,operator,updated_at)
    SELECT 'mixSubstitute','bmat',@name,ISNULL(MAX(seq),0)+1,0,0,'Switch','migration',GETDATE() FROM dbo.yj_menu_node WHERE parent_code='bmat';
COMMIT;
PRINT N'成型配方物料替代表和实物追溯字段已就绪';
