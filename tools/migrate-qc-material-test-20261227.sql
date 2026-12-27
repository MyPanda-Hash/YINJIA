-- 品质管理 > 质量单据 > 委托测试单。一个供应商的一种新物料可记录多项测试。
-- 未建档时手填名称和规格，编码可空。只登记单据和只读汇总，不触发审批或写入商品档案。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @panel varchar(40) = 'QC_MATERIAL_TEST';
IF EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=@panel AND
           (ISNULL(head_table,'') <> 'qc_material_test_head' OR ISNULL(line_table,'') <> 'qc_material_test_detail'))
   OR EXISTS (SELECT 1 FROM dbo.yj_panel WHERE prefix='WTC' AND panel_code<>@panel)
    THROW 51000, N'委托测试单面板或单号前缀已被占用，请核对后再执行', 1;

IF OBJECT_ID(N'dbo.qc_material_test_head', N'U') IS NULL
    CREATE TABLE dbo.qc_material_test_head (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_qc_material_test_head PRIMARY KEY,
        单据编号 nvarchar(50) NOT NULL CONSTRAINT uq_qc_material_test_head_no UNIQUE,
        单据日期 date NULL, 申请人 nvarchar(100) NULL, 紧急程度 nvarchar(20) NULL,
        物料名称 nvarchar(200) NULL, 规格型号 nvarchar(200) NULL, 拟用物料编码 nvarchar(100) NULL,
        供应商名称 nvarchar(200) NULL, 样品数量 decimal(18,4) NULL, 样品单位 nvarchar(30) NULL,
        测试目的 nvarchar(2000) NULL, 期望完成日期 date NULL,
        测试负责人 nvarchar(100) NULL, 测试日期 date NULL,
        评估结论 nvarchar(20) NULL, 评估意见 nvarchar(2000) NULL, 单据状态 nvarchar(20) NULL,
        asp_user1 nvarchar(50) NULL, asp_time1 datetime2 NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NULL CONSTRAINT df_qc_material_test_head_cancel DEFAULT N'N'
    );

IF OBJECT_ID(N'dbo.qc_material_test_detail', N'U') IS NULL
    CREATE TABLE dbo.qc_material_test_detail (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_qc_material_test_detail PRIMARY KEY,
        单据编号 nvarchar(50) NOT NULL, 行号 int NULL,
        测试项目 nvarchar(200) NULL, 测试方法 nvarchar(2000) NULL, 测试标准 nvarchar(2000) NULL,
        测试结果 nvarchar(2000) NULL, 单项判定 nvarchar(20) NULL, 备注 nvarchar(2000) NULL,
        asp_user1 nvarchar(50) NULL, asp_time1 datetime2 NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NULL CONSTRAINT df_qc_material_test_detail_cancel DEFAULT N'N'
    );

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.qc_material_test_detail')
               AND name=N'ix_qc_material_test_detail_no')
    CREATE INDEX ix_qc_material_test_detail_no ON dbo.qc_material_test_detail (单据编号, id);

-- 与其他文书面板共用字段管理的备用列池。
DECLARE @tabs TABLE (tbl sysname PRIMARY KEY, title nvarchar(200));
INSERT @tabs VALUES
    (N'qc_material_test_head', N'采购新物料委托测试单表头，记录供应商、送样信息及品质评估'),
    (N'qc_material_test_detail', N'采购新物料委托测试单明细，每行记录一项测试要求和实测结果');
DECLARE @i int=1, @ddl nvarchar(max)=N'';
WHILE @i<=20
BEGIN
    SELECT @ddl+=N'ALTER TABLE dbo.'+QUOTENAME(tbl)+N' ADD '+QUOTENAME(CONCAT(N'备用',@i))+N' nvarchar(500) NULL;'
      FROM @tabs WHERE COL_LENGTH(N'dbo.'+tbl,CONCAT(N'备用',@i)) IS NULL;
    SET @i+=1;
END;
IF LEN(@ddl)>0 EXEC sys.sp_executesql @ddl;

-- 扩展属性只补缺失项，保留管理员维护的说明。
DECLARE @table sysname, @col sysname, @description nvarchar(300);
DECLARE descriptions CURSOR LOCAL FAST_FORWARD FOR
    SELECT t.tbl,c.name,CASE
        WHEN c.name IS NULL THEN t.title
        WHEN c.name=N'id' THEN N'记录主键'
        WHEN c.name=N'单据编号' THEN N'委托测试单编号，头行关联键，号池前缀 WTC'
        WHEN c.name=N'拟用物料编码' THEN N'采购拟用编码，未建档时可空，不关联商品档案'
        WHEN c.name=N'评估结论' THEN N'品质对本次送样的综合评估，独立于单项判定'
        WHEN c.name=N'单据状态' THEN N'面板单据状态，按引擎统一状态显示'
        WHEN c.name=N'asp_user1' THEN N'创建人' WHEN c.name=N'asp_time1' THEN N'创建时间'
        WHEN c.name=N'asp_user2' THEN N'最后修改人' WHEN c.name=N'asp_time2' THEN N'最后修改时间'
        WHEN c.name=N'asp_cancel' THEN N'软删除标记，Y 表示已删除'
        WHEN c.name LIKE N'备用%' THEN N'自定义字段'+c.name
        ELSE N'委托测试单'+c.name END
    FROM @tabs t
    CROSS APPLY (SELECT column_id, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.'+t.tbl)
                 UNION ALL SELECT 0,NULL) c
    WHERE NOT EXISTS (SELECT 1 FROM sys.extended_properties p WHERE p.class=1 AND p.name=N'MS_Description'
                      AND p.major_id=OBJECT_ID(N'dbo.'+t.tbl) AND p.minor_id=c.column_id);
OPEN descriptions;
FETCH NEXT FROM descriptions INTO @table,@col,@description;
WHILE @@FETCH_STATUS=0
BEGIN
    IF @col IS NULL
        EXEC sys.sp_addextendedproperty N'MS_Description',@description,N'SCHEMA',N'dbo',N'TABLE',@table;
    ELSE
        EXEC sys.sp_addextendedproperty N'MS_Description',@description,N'SCHEMA',N'dbo',N'TABLE',@table,N'COLUMN',@col;
    FETCH NEXT FROM descriptions INTO @table,@col,@description;
END;
CLOSE descriptions;
DEALLOCATE descriptions;

IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=@panel)
    INSERT dbo.yj_panel (panel_code,panel_name,category,mode,line_table,head_table,group_col,pk_col,code_col,
                         prefix,date_col,page_size,detail_key,module_group,config)
    VALUES (@panel,N'委托测试单',N'单据','doc',N'qc_material_test_detail',N'qc_material_test_head',
            N'单据编号',N'id',N'单据编号','WTC',N'单据日期',20,N'items',N'品质管理',N'{"headDefaults":{"紧急程度":"普通"}}');

DECLARE @result nvarchar(200)=N'SELECT v FROM (VALUES (N''合格''),(N''不合格'')) AS t(v)',
        @urgency nvarchar(200)=N'SELECT v FROM (VALUES (N''普通''),(N''加急'')) AS t(v)';
DECLARE @fields TABLE (
    label nvarchar(50) PRIMARY KEY, place varchar(30), seq int, width int, dtype nvarchar(20),
    editable bit, required bit, dict_sql nvarchar(200), en nvarchar(100), ja nvarchar(100)
);
INSERT @fields VALUES
    (N'单据编号','query,header',10,165,N'文本',0,1,NULL,N'Document No.',N'伝票番号'),
    (N'单据日期','query,header',20,115,N'日期',1,1,NULL,N'Document Date',N'伝票日付'),
    (N'申请人','query,header',30,110,N'文本',1,1,NULL,N'Applicant',N'申請者'),
    (N'紧急程度','query,header',40,90,N'下拉框',1,0,@urgency,N'Priority',N'緊急度'),
    (N'物料名称','query,header',50,175,N'文本',1,1,NULL,N'Material Name',N'品目名'),
    (N'规格型号','query,header',60,155,N'文本',1,0,NULL,N'Specification / Model',N'規格・型式'),
    (N'拟用物料编码','query,header',70,150,N'文本',1,0,NULL,N'Proposed Material Code',N'予定品目コード'),
    (N'供应商名称','query,header',80,200,N'文本',1,1,NULL,N'Supplier Name',N'仕入先名'),
    (N'样品数量','header',90,105,N'小数',1,0,NULL,N'Sample Quantity',N'サンプル数量'),
    (N'样品单位','header',100,90,N'文本',1,0,NULL,N'Sample Unit',N'サンプル単位'),
    (N'测试目的','header',110,200,N'多行文本',1,1,NULL,N'Test Purpose',N'試験目的'),
    (N'期望完成日期','query,header',120,130,N'日期',1,0,NULL,N'Requested Completion Date',N'完了希望日'),
    (N'测试负责人','query,header',130,110,N'文本',1,0,NULL,N'Test Lead',N'試験責任者'),
    (N'测试日期','query,header',140,110,N'日期',1,0,NULL,N'Test Date',N'試験日'),
    (N'评估结论','query,header',150,110,N'下拉框',1,0,@result,N'Evaluation Result',N'評価結果'),
    (N'评估意见','header',160,220,N'多行文本',1,0,NULL,N'Evaluation Comments',N'評価所見'),
    (N'单据状态','query,header',170,100,N'文本',0,0,NULL,N'Document Status',N'伝票状態'),
    (N'行号','detail',10,65,N'整数',0,0,NULL,N'Line No.',N'行番号'),
    (N'测试项目','detail',20,170,N'多行文本',1,0,NULL,N'Test Item',N'試験項目'),
    (N'测试方法','detail',30,210,N'多行文本',1,0,NULL,N'Test Method',N'試験方法'),
    (N'测试标准','detail',40,210,N'多行文本',1,0,NULL,N'Test Standard',N'試験基準'),
    (N'测试结果','detail',50,210,N'多行文本',1,0,NULL,N'Test Result',N'試験結果'),
    (N'单项判定','detail',60,120,N'下拉框',1,0,@result,N'Item Verdict',N'項目判定'),
    (N'备注','detail',70,220,N'多行文本',1,0,NULL,N'Notes',N'備考');
INSERT dbo.yj_field (panel_code,col_name,label,data_type,place,seq,width,editable,required,dict_sql,hidden,visible)
SELECT @panel,label,label,dtype,place,seq,width,editable,required,dict_sql,
       CASE WHEN label=N'行号' THEN 1 ELSE 0 END,CASE WHEN label=N'行号' THEN 0 ELSE 1 END
FROM @fields f
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_field y WHERE y.panel_code=@panel AND y.col_name=f.label);

;WITH words AS (
    SELECT 'field' AS scope,label,en,ja FROM @fields
    UNION ALL SELECT 'panel',N'委托测试单',N'Material Test Request',N'試験依頼書'
)
INSERT dbo.yj_translation (scope,ref_key,locale,text,source)
SELECT w.scope,w.label,v.locale,v.translation,'manual'
FROM words w CROSS APPLY (VALUES ('en',w.en),('ja',w.ja)) v(locale,translation)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t
                  WHERE t.scope=w.scope AND t.ref_key=w.label AND t.locale=v.locale);

-- 采购与品质可共同维护，不开放审核权限。重跑不覆盖已配置的权限。
INSERT dbo.yj_role_panel (role_id,panel_code,can_approve,perms)
SELECT r.id,@panel,'N',CASE WHEN r.is_admin='Y' THEN 'view,query,add,modify,modlog,del,export,print,field'
                             ELSE 'view,query,add,modify,modlog,export,print' END
FROM dbo.yj_role r
WHERE (r.is_admin='Y' OR r.role_code IN (N'caigou',N'cggl',N'zhiliangshenhe',N'zhiliangjiance',N'检验科',N'pzgl',N'pzsh',N'jiance'))
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel rp WHERE rp.role_id=r.id AND rp.panel_code=@panel);

-- 有历史菜单快照时锚定在「试产材料使用申请单」后面，无快照时由 menus.js 决定顺序。
IF EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code='qcDoc')
   AND NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code='qcMaterialTest')
    INSERT dbo.yj_menu_node (menu_code,parent_code,title,seq,hidden,is_new,icon)
    SELECT 'qcMaterialTest','qcDoc',N'委托测试单',COALESCE(MAX(CASE WHEN menu_code='qcScp' THEN seq END),MAX(seq),0),
           0,0,'DocumentAdd' FROM dbo.yj_menu_node WHERE parent_code='qcDoc';

IF EXISTS (
    SELECT 1 FROM @fields f
    LEFT JOIN dbo.yj_field y ON y.panel_code=@panel AND y.col_name=f.label AND y.label=f.label
    WHERE y.id IS NULL OR COL_LENGTH(CASE WHEN f.place='detail' THEN 'dbo.qc_material_test_detail'
                                         ELSE 'dbo.qc_material_test_head' END,f.label) IS NULL
)
    THROW 51001, N'委托测试单字段登记与头行表不匹配', 1;
IF EXISTS (SELECT 1 FROM @tabs t WHERE NOT EXISTS (
    SELECT 1 FROM sys.extended_properties WHERE class=1 AND name=N'MS_Description'
    AND major_id=OBJECT_ID(N'dbo.'+t.tbl) AND minor_id=0))
    THROW 51002, N'委托测试单缺少表说明', 1;
COMMIT TRANSACTION;
