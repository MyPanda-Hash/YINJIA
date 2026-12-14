-- 成品分仓、同仓移位与销售备货。独立于金蝶覆盖的 kucun。
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRAN;
IF COL_LENGTH('dbo.wo_finish_label_detail',N'码文') IS NULL
    ALTER TABLE dbo.wo_finish_label_detail ADD 码文 nvarchar(1200) NULL;

IF OBJECT_ID('dbo.bs_finish_bin_scope','U') IS NULL
CREATE TABLE dbo.bs_finish_bin_scope(
 id bigint IDENTITY PRIMARY KEY, 仓库编码 nvarchar(100) NOT NULL UNIQUE, 启用日期 date NOT NULL,
 asp_user1 nvarchar(50),asp_time1 datetime2 DEFAULT SYSDATETIME(),asp_user2 nvarchar(50),asp_time2 datetime2,
 asp_cancel nvarchar(1) NOT NULL DEFAULT N'N'
);
-- 以首次迁移当日为试点切换日，不追扣历史销售。重跑不改变边界。
IF EXISTS(SELECT 1 FROM dbo.bs_wh WHERE 仓库编码=N'CP-02')
 AND NOT EXISTS(SELECT 1 FROM dbo.bs_finish_bin_scope WHERE 仓库编码=N'CP-02')
 INSERT dbo.bs_finish_bin_scope(仓库编码,启用日期,asp_user1) VALUES(N'CP-02',CONVERT(date,SYSDATETIME()),N'迁移');

IF OBJECT_ID('dbo.bd_finish_bin','U') IS NULL
CREATE TABLE dbo.bd_finish_bin(
 id bigint IDENTITY PRIMARY KEY,单据编号 nvarchar(50) NOT NULL UNIQUE,单据日期 datetime2 NOT NULL DEFAULT SYSDATETIME(),
 请求号 nvarchar(80) NOT NULL UNIQUE,操作类型 nvarchar(20) NOT NULL,入库单号 nvarchar(100),ERP单号 nvarchar(100),
 原作业单号 nvarchar(50),请求摘要 nvarchar(64) NOT NULL,
 asp_user1 nvarchar(50) NOT NULL,asp_time1 datetime2 DEFAULT SYSDATETIME(),asp_user2 nvarchar(50),asp_time2 datetime2,
 asp_cancel nvarchar(1) NOT NULL DEFAULT N'N'
);
IF OBJECT_ID('dbo.bl_finish_bin','U') IS NULL
BEGIN
 CREATE TABLE dbo.bl_finish_bin(
 id bigint IDENTITY PRIMARY KEY,单据编号 nvarchar(50) NOT NULL REFERENCES dbo.bd_finish_bin(单据编号),
 入库单号 nvarchar(100),入库行id bigint,工单号 nvarchar(100),工单行号 int,
 产品编码 nvarchar(200) NOT NULL,产品名称 nvarchar(500),规格型号 nvarchar(500),计量单位 nvarchar(100),
 批次号 nvarchar(200) NOT NULL,仓库编码 nvarchar(100) NOT NULL,仓库 nvarchar(200) NOT NULL,
 调出仓位 nvarchar(200),调入仓位 nvarchar(200),数量 decimal(18,4) NOT NULL CHECK(数量>0),
 销售行id bigint,销售出库单号 nvarchar(100),出库行号 int,销售订单号 nvarchar(100),订单行号 int,箱码 nvarchar(64),
 asp_user1 nvarchar(50) NOT NULL,asp_time1 datetime2 DEFAULT SYSDATETIME(),asp_user2 nvarchar(50),asp_time2 datetime2,
 asp_cancel nvarchar(1) NOT NULL DEFAULT N'N'
 );
 CREATE INDEX IX_finish_source ON dbo.bl_finish_bin(入库行id,单据编号);
 CREATE INDEX IX_finish_product ON dbo.bl_finish_bin(产品编码,仓库编码);
 CREATE INDEX IX_finish_sale ON dbo.bl_finish_bin(销售行id);
 CREATE INDEX IX_finish_box ON dbo.bl_finish_bin(箱码) WHERE 箱码 IS NOT NULL;
END;
DECLARE @desc TABLE(t sysname, col sysname NULL, note nvarchar(200));
INSERT @desc VALUES ('bs_finish_bin_scope',NULL,N'成品仓位管理启用范围与期初边界'),
 ('bd_finish_bin',NULL,N'成品分仓、移位和扫码出库作业单头'),
 ('bl_finish_bin',NULL,N'成品仓位作业明细，保留批次和源单行快照'),
 ('wo_finish_label_detail',N'码文',N'含工单行、产品、批次、装箱量与唯一箱码的打印原文');
INSERT @desc SELECT t.name,c.name,CASE c.name WHEN N'销售行id' THEN N'金蝶下拉的销售出库明细主键'
 WHEN N'入库行id' THEN N'原产成品入库单明细主键' WHEN N'启用日期' THEN N'从当日单据开始统计销售备货'
 WHEN N'请求摘要' THEN N'同一请求号重复提交校验值' ELSE N'成品仓位作业 '+c.name END
 FROM sys.tables t JOIN sys.columns c ON t.object_id=c.object_id WHERE t.name IN ('bd_finish_bin','bl_finish_bin','bs_finish_bin_scope');
DECLARE @t sysname,@c sysname,@v nvarchar(200);
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR SELECT * FROM @desc;
OPEN notes;
FETCH NEXT FROM notes INTO @t,@c,@v;
WHILE @@FETCH_STATUS=0
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.'+@t)
 AND minor_id=ISNULL(COLUMNPROPERTY(OBJECT_ID('dbo.'+@t),@c,'ColumnId'),0) AND name='MS_Description')
 BEGIN
  IF @c IS NULL EXEC sys.sp_addextendedproperty N'MS_Description',@v,'SCHEMA','dbo','TABLE',@t;
  ELSE EXEC sys.sp_addextendedproperty N'MS_Description',@v,'SCHEMA','dbo','TABLE',@t,'COLUMN',@c;
 END;
 FETCH NEXT FROM notes INTO @t,@c,@v;
END;
CLOSE notes;
DEALLOCATE notes;
COMMIT;
GO
-- 直接从同步镜像派生应发，重拉、改量、删行均不重复挂账。无真实批次时按销售出库行抵销。
CREATE OR ALTER VIEW dbo.v_finish_demand AS
 SELECT d.id 销售行id,h.单据编号 销售出库单号,d.行号 出库行号,d.源单编号 销售订单号,d.源单行号 订单行号,
  d.仓库编码,w.仓库名称 仓库,d.存货编码 产品编码,d.存货名称 产品名称,d.规格型号,
  COALESCE(NULLIF(d.基本单位名称,''),d.计量单位) 计量单位,NULLIF(NULLIF(d.批号,N'PC0000'),'') 指定批次,
  CAST(COALESCE(NULLIF(TRY_CAST(d.基本数量 AS decimal(18,4)),0),d.数量) AS decimal(18,4)) 应发数量,h.单据日期
 FROM dbo.bl_sale_out d JOIN dbo.bd_sale_out h ON h.单据编号=d.单据编号
 JOIN dbo.bs_finish_bin_scope s ON s.仓库编码=d.仓库编码 AND s.asp_cancel='N' AND h.单据日期>=s.启用日期
 JOIN dbo.bs_wh w ON w.仓库编码=s.仓库编码
 WHERE h.单据状态=N'已审核' AND h.业务类型=N'普通销售' AND NULLIF(h.外部数据ID,'') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM dbo.yj_doc_status z WHERE z.panel_code='SALE_OUT' AND z.doc_no=h.单据编号
   AND (z.canceled='Y' OR z.stopped='Y' OR z.erp_close_state IN ('D','Z')))
 AND ISNULL(d.仓位编码,'')='' AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y' AND d.数量>0;
GO
CREATE OR ALTER VIEW dbo.v_finish_jobs AS
 SELECT d.*,h.操作类型,h.单据日期,h.原作业单号,h.ERP单号
 FROM dbo.bl_finish_bin d JOIN dbo.bd_finish_bin h ON h.单据编号=d.单据编号
 WHERE d.asp_cancel='N' AND h.asp_cancel='N';
GO
-- 从原始作业双向展开，按入库来源保留可追溯的实际库位余量。
CREATE OR ALTER VIEW dbo.v_finish_position AS
 SELECT d.仓库编码,d.仓库,d.产品编码,MAX(d.产品名称) 产品名称,MAX(d.规格型号) 规格型号,d.计量单位,
 d.批次号,p.仓位,d.入库行id,d.入库单号,d.工单号,d.工单行号,MIN(d.单据日期) 上架时间,
 CAST(SUM(p.变动) AS decimal(18,4)) 现存量
 FROM dbo.v_finish_jobs d CROSS APPLY (VALUES(d.调入仓位,d.数量),(d.调出仓位,-d.数量)) p(仓位,变动)
 WHERE p.仓位 IS NOT NULL AND p.仓位<>N'备货仓'
 GROUP BY d.仓库编码,d.仓库,d.产品编码,d.计量单位,d.批次号,p.仓位,d.入库行id,d.入库单号,d.工单号,d.工单行号
 HAVING SUM(p.变动)<>0;
GO
CREATE OR ALTER VIEW dbo.v_finish_stage AS
 WITH picked AS (
 SELECT 销售行id,仓库编码,产品编码,计量单位,MAX(仓库) 仓库,MAX(产品名称) 产品名称,MAX(规格型号) 规格型号,
 MAX(销售出库单号) 销售出库单号,MAX(出库行号) 出库行号,MAX(销售订单号) 销售订单号,MAX(订单行号) 订单行号,
 SUM(CASE WHEN 调入仓位=N'备货仓' THEN 数量 ELSE -数量 END) 已拣数量
 FROM dbo.v_finish_jobs WHERE 销售行id IS NOT NULL GROUP BY 销售行id,仓库编码,产品编码,计量单位)
 SELECT COALESCE(s.销售行id,p.销售行id) 销售行id,COALESCE(s.仓库编码,p.仓库编码) 仓库编码,
 COALESCE(s.产品编码,p.产品编码) 产品编码,COALESCE(s.产品名称,p.产品名称) 产品名称,
 COALESCE(s.规格型号,p.规格型号) 规格型号,COALESCE(s.计量单位,p.计量单位) 计量单位,COALESCE(s.仓库,p.仓库) 仓库,
 COALESCE(s.销售出库单号,p.销售出库单号) 销售出库单号,COALESCE(s.出库行号,p.出库行号) 出库行号,
 COALESCE(s.销售订单号,p.销售订单号) 销售订单号,COALESCE(s.订单行号,p.订单行号) 订单行号,
 s.指定批次,s.单据日期,ISNULL(s.应发数量,0) 应发数量,CAST(ISNULL(p.已拣数量,0) AS decimal(18,4)) 已拣数量,
 ISNULL(s.应发数量,0)-CAST(ISNULL(p.已拣数量,0) AS decimal(18,4)) 待拣数量
 FROM dbo.v_finish_demand s FULL JOIN picked p ON s.销售行id=p.销售行id AND s.仓库编码=p.仓库编码
 AND s.产品编码=p.产品编码 AND s.计量单位=p.计量单位;
GO
CREATE OR ALTER VIEW dbo.v_finish_receipt AS
 SELECT d.id 入库行id,h.单据编号 入库单号,h.ERP单号,h.单据日期,h.加工单号 工单号,h.工单行号,
 d.产品编码,d.产品名称,d.规格型号,d.计量单位,d.基本单位名称,d.批号 批次号,w.仓库编码,w.仓库名称 仓库,
 d.实收数量,CAST(ISNULL(a.分配量,0) AS decimal(18,4)) 已分数量,
 CAST(d.实收数量-CAST(ISNULL(a.分配量,0) AS decimal(18,4)) AS decimal(18,4)) 待分数量
 FROM dbo.bd_finish_in h JOIN dbo.bl_finish_in d ON h.单据编号=d.单据编号
 JOIN dbo.yj_doc_status st ON st.doc_no=h.单据编号 AND st.panel_code='FINISH_IN'
 OUTER APPLY(SELECT SUM(CASE WHEN j.操作类型=N'分仓' THEN j.数量 ELSE -j.数量 END) 分配量
 FROM dbo.v_finish_jobs j WHERE j.入库行id=d.id AND j.操作类型 IN (N'分仓',N'撤销分仓')) a
 OUTER APPLY(SELECT MIN(仓库编码) 仓库编码 FROM dbo.bs_wh WHERE 仓库名称=COALESCE(NULLIF(d.仓库,''),h.仓库)
 AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0 HAVING COUNT(*)=1) wm
 JOIN dbo.bs_wh w ON w.仓库编码=wm.仓库编码
 WHERE h.是否已转ERP=N'是' AND NULLIF(h.ERP单号,'') IS NOT NULL AND st.shr IS NOT NULL
 AND ISNULL(st.stopped,'N')<>'Y' AND ISNULL(st.erp_close_state,'') NOT IN ('D','Z')
 AND ISNULL(st.canceled,'N')<>'Y' AND ISNULL(st.deleting,'N')<>'Y' AND ISNULL(st.pending,'N')<>'Y'
 AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y';
GO
CREATE OR ALTER VIEW dbo.v_finish_stock AS
 WITH balances AS (
 SELECT 仓库编码,仓库,产品编码,MAX(产品名称) 产品名称,MAX(规格型号) 规格型号,计量单位,批次号,仓位,
 CAST(SUM(现存量) AS decimal(18,4)) 现存量,NULL 销售出库单号,NULL 出库行号,NULL 销售订单号,NULL 订单行号,NULL 入库单号
 FROM dbo.v_finish_position GROUP BY 仓库编码,仓库,产品编码,计量单位,批次号,仓位 HAVING SUM(现存量)<>0
 UNION ALL
 SELECT 仓库编码,仓库,产品编码,产品名称,规格型号,计量单位,ISNULL(指定批次,N'待匹配'),N'备货仓',
 -待拣数量,销售出库单号,出库行号,销售订单号,订单行号,NULL FROM dbo.v_finish_stage WHERE 待拣数量<>0
 UNION ALL
 SELECT r.仓库编码,r.仓库,r.产品编码,r.产品名称,r.规格型号,r.计量单位,r.批次号,N'待分仓',r.待分数量,
 NULL,NULL,NULL,NULL,r.入库单号 FROM dbo.v_finish_receipt r
 JOIN dbo.bs_finish_bin_scope s ON s.仓库编码=r.仓库编码 AND s.asp_cancel='N'
 WHERE r.待分数量>0 AND r.单据日期>=s.启用日期)
 SELECT ROW_NUMBER() OVER(ORDER BY 仓库编码,产品编码,批次号,仓位,销售出库单号,出库行号,入库单号) id,N'N' asp_cancel,b.* FROM balances b;
GO
CREATE OR ALTER VIEW dbo.v_finish_bin_head AS
 SELECT h.*,h.asp_user1 操作人 FROM dbo.bd_finish_bin h WHERE 操作类型 IN (N'分仓',N'撤销分仓');
GO
CREATE OR ALTER VIEW dbo.v_finish_bin_detail AS
 SELECT * FROM dbo.bl_finish_bin WHERE 销售行id IS NULL AND (调出仓位 IS NULL OR 调入仓位 IS NULL);
GO
CREATE OR ALTER VIEW dbo.v_finish_pick_log AS
 SELECT j.*,j.asp_user1 操作人 FROM dbo.v_finish_jobs j WHERE 操作类型 IN (N'拣货',N'撤销拣货');
GO
CREATE OR ALTER VIEW dbo.v_finish_move_log AS
 SELECT j.*,j.asp_user1 操作人 FROM dbo.v_finish_jobs j WHERE 操作类型 IN (N'移位',N'撤销移位');
GO
SET XACT_ABORT ON;
BEGIN TRAN;
INSERT dbo.yj_panel(panel_code,panel_name,category,mode,line_table,head_table,group_col,pk_col,code_col,prefix,date_col,page_size,detail_key,module_group,panel_name_en)
SELECT p.code,p.title,IIF(p.code='FINISH_BIN',N'库存核算',N'报表'),IIF(p.code='FINISH_BIN','doc','flat'),p.details,
 IIF(p.code='FINISH_BIN','v_finish_bin_head',NULL),IIF(p.code='FINISH_BIN',N'单据编号',NULL),'id',
 IIF(p.code='FINISH_BIN',N'单据编号',NULL),IIF(p.code='FINISH_BIN','FB',NULL),
 IIF(p.code='FINISH_STOCK',NULL,N'单据日期'),50,'items',N'WMS管理',p.en
FROM (VALUES ('FINISH_BIN',N'成品单分仓','v_finish_bin_detail','Finished goods putaway'),
('FINISH_STOCK',N'成品批次仓位明细','v_finish_stock','Finished stock by lot and bin'),
('FINISH_PICK_LOG',N'成品扫码出库记录','v_finish_pick_log','Finished goods picking log'),
('FINISH_MOVE_LOG',N'扫码调拨仓位记录','v_finish_move_log','Bin transfer log')) p(code,title,details,en)
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_panel y WHERE y.panel_code=p.code);
INSERT dbo.yj_translation(scope,ref_key,locale,text,source)
SELECT t.sc,t.k,l.lang,l.val,'manual' FROM (VALUES
('panel',N'成品单分仓',N'Finished goods putaway',N'完成品棚入れ伝票'),
('panel',N'成品扫码出库',N'Scan finished goods out',N'完成品スキャン出庫'),
('panel',N'扫码调拨仓位',N'Scan bin transfer',N'棚間スキャン移動'),
('panel',N'成品扫码出库记录',N'Finished goods picking log',N'完成品出庫履歴'),
('panel',N'扫码调拨仓位记录',N'Bin transfer log',N'棚間移動履歴'),
('panel',N'成品批次仓位明细',N'Finished stock by lot and bin',N'完成品ロット別棚在庫'),
('field',N'仓位分单',N'Allocate bins',N'棚別に分割'),
('field',N'批次仓位',N'Lots and bins',N'ロットと棚'),
('field',N'单据编号',N'Document no.',N'伝票番号'),
('field',N'单据日期',N'Document date',N'伝票日'),
('field',N'入库单号',N'Receipt no.',N'入庫番号'),
('field',N'ERP单号',N'ERP no.',N'ERP番号'),
('field',N'操作类型',N'Operation',N'操作種別'),
('field',N'操作人',N'Operator',N'担当者'),
('field',N'原作业单号',N'Original job',N'元作業番号'),
('field',N'工单号',N'Work order',N'製造指図番号'),
('field',N'工单行号',N'Work order line',N'指図行番号'),
('field',N'产品编码',N'Product code',N'製品コード'),
('field',N'产品名称',N'Product',N'製品名'),
('field',N'规格型号',N'Specification',N'規格'),
('field',N'计量单位',N'Unit',N'単位'),
('field',N'批次号',N'Lot no.',N'ロット番号'),
('field',N'仓库编码',N'Warehouse code',N'倉庫コード'),
('field',N'仓库',N'Warehouse',N'倉庫'),
('field',N'仓位',N'Bin',N'棚番'),
('field',N'调出仓位',N'From bin',N'出庫棚'),
('field',N'调入仓位',N'To bin',N'入庫棚'),
('field',N'数量',N'Qty',N'数量'),
('field',N'销售出库单号',N'Shipment no.',N'売上出庫番号'),
('field',N'出库行号',N'Shipment line',N'出庫行番号'),
('field',N'销售订单号',N'Sales order',N'受注番号'),
('field',N'订单行号',N'Order line',N'受注行番号'),
('field',N'箱码',N'Carton ID',N'箱コード'),
('field',N'现存量',N'On hand',N'現在庫'),
('field',N'备货仓',N'Staging',N'出荷準備棚'),
('field',N'待分仓',N'Awaiting putaway',N'棚入れ待ち'),
('field',N'待匹配',N'Unassigned',N'未割当'),
('field',N'分仓',N'Putaway',N'棚入れ'),
('field',N'移位',N'Transfer',N'棚移動'),
('field',N'拣货',N'Pick',N'ピッキング'),
('field',N'撤销分仓',N'Reverse putaway',N'棚入れ取消'),
('field',N'撤销移位',N'Reverse transfer',N'棚移動取消'),
('field',N'撤销拣货',N'Reverse pick',N'ピッキング取消'),
('field',N'撤销作业',N'Reverse job',N'作業取消')) t(sc,k,en,ja)
CROSS APPLY (VALUES('en',t.en),('ja',t.ja)) l(lang,val)
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_translation x WHERE x.scope=t.sc AND x.ref_key=t.k AND x.locale=l.lang);
INSERT dbo.yj_field(panel_code,col_name,label,data_type,place,seq,width,editable,required,hidden,visible,label_en)
SELECT f.code,f.k,f.k,f.typ,f.pos,f.n,CASE WHEN f.k LIKE N'%号' THEN 175 ELSE 140 END,0,0,0,1,
 (SELECT TOP 1 text FROM dbo.yj_translation WHERE scope='field' AND ref_key=f.k AND locale='en')
FROM (VALUES
('FINISH_BIN',N'单据编号',N'文本','query,header',10),
('FINISH_BIN',N'单据日期',N'日期','query,header',20),
('FINISH_BIN',N'入库单号',N'文本','query,header',30),
('FINISH_BIN',N'ERP单号',N'文本','query,header',40),
('FINISH_BIN',N'操作人',N'文本','query,header',50),
('FINISH_BIN',N'操作类型',N'文本','query,header',60),
('FINISH_BIN',N'原作业单号',N'文本','query,header',70),
('FINISH_BIN',N'工单号',N'文本','query,detail',210),
('FINISH_BIN',N'工单行号',N'小数','query,detail',220),
('FINISH_BIN',N'产品编码',N'文本','query,detail',230),
('FINISH_BIN',N'产品名称',N'文本','query,detail',240),
('FINISH_BIN',N'规格型号',N'文本','query,detail',250),
('FINISH_BIN',N'计量单位',N'文本','query,detail',260),
('FINISH_BIN',N'批次号',N'文本','query,detail',270),
('FINISH_BIN',N'仓库',N'文本','query,detail',280),
('FINISH_BIN',N'仓库编码',N'文本','query,detail',290),
('FINISH_BIN',N'调入仓位',N'文本','query,detail',300),
('FINISH_BIN',N'调出仓位',N'文本','query,detail',310),
('FINISH_BIN',N'数量',N'小数','query,detail',320),
('FINISH_STOCK',N'仓库编码',N'文本','query,detail',210),
('FINISH_STOCK',N'仓库',N'文本','query,detail',220),
('FINISH_STOCK',N'产品编码',N'文本','query,detail',230),
('FINISH_STOCK',N'产品名称',N'文本','query,detail',240),
('FINISH_STOCK',N'规格型号',N'文本','query,detail',250),
('FINISH_STOCK',N'批次号',N'文本','query,detail',260),
('FINISH_STOCK',N'仓位',N'文本','query,detail',270),
('FINISH_STOCK',N'现存量',N'小数','query,detail',280),
('FINISH_STOCK',N'计量单位',N'文本','query,detail',290),
('FINISH_STOCK',N'销售出库单号',N'文本','query,detail',300),
('FINISH_STOCK',N'出库行号',N'小数','query,detail',310),
('FINISH_STOCK',N'销售订单号',N'文本','query,detail',320),
('FINISH_STOCK',N'订单行号',N'小数','query,detail',330),
('FINISH_STOCK',N'入库单号',N'文本','query,detail',340),
('FINISH_PICK_LOG',N'单据编号',N'文本','query,detail',210),
('FINISH_PICK_LOG',N'单据日期',N'日期','query,detail',220),
('FINISH_PICK_LOG',N'操作类型',N'文本','query,detail',230),
('FINISH_PICK_LOG',N'产品编码',N'文本','query,detail',240),
('FINISH_PICK_LOG',N'产品名称',N'文本','query,detail',250),
('FINISH_PICK_LOG',N'批次号',N'文本','query,detail',260),
('FINISH_PICK_LOG',N'仓库',N'文本','query,detail',270),
('FINISH_PICK_LOG',N'调出仓位',N'文本','query,detail',280),
('FINISH_PICK_LOG',N'调入仓位',N'文本','query,detail',290),
('FINISH_PICK_LOG',N'数量',N'小数','query,detail',300),
('FINISH_PICK_LOG',N'计量单位',N'文本','query,detail',310),
('FINISH_PICK_LOG',N'销售出库单号',N'文本','query,detail',320),
('FINISH_PICK_LOG',N'出库行号',N'小数','query,detail',330),
('FINISH_PICK_LOG',N'销售订单号',N'文本','query,detail',340),
('FINISH_PICK_LOG',N'订单行号',N'小数','query,detail',350),
('FINISH_PICK_LOG',N'箱码',N'文本','query,detail',360),
('FINISH_PICK_LOG',N'入库单号',N'文本','query,detail',370),
('FINISH_PICK_LOG',N'工单号',N'文本','query,detail',380),
('FINISH_PICK_LOG',N'工单行号',N'小数','query,detail',390),
('FINISH_PICK_LOG',N'操作人',N'文本','query,detail',400),
('FINISH_PICK_LOG',N'原作业单号',N'文本','query,detail',410),
('FINISH_MOVE_LOG',N'单据编号',N'文本','query,detail',210),
('FINISH_MOVE_LOG',N'单据日期',N'日期','query,detail',220),
('FINISH_MOVE_LOG',N'操作类型',N'文本','query,detail',230),
('FINISH_MOVE_LOG',N'产品编码',N'文本','query,detail',240),
('FINISH_MOVE_LOG',N'产品名称',N'文本','query,detail',250),
('FINISH_MOVE_LOG',N'批次号',N'文本','query,detail',260),
('FINISH_MOVE_LOG',N'仓库',N'文本','query,detail',270),
('FINISH_MOVE_LOG',N'调出仓位',N'文本','query,detail',280),
('FINISH_MOVE_LOG',N'调入仓位',N'文本','query,detail',290),
('FINISH_MOVE_LOG',N'数量',N'小数','query,detail',300),
('FINISH_MOVE_LOG',N'计量单位',N'文本','query,detail',310),
('FINISH_MOVE_LOG',N'入库单号',N'文本','query,detail',320),
('FINISH_MOVE_LOG',N'工单号',N'文本','query,detail',330),
('FINISH_MOVE_LOG',N'工单行号',N'小数','query,detail',340),
('FINISH_MOVE_LOG',N'操作人',N'文本','query,detail',350),
('FINISH_MOVE_LOG',N'原作业单号',N'文本','query,detail',360)) f(code,k,typ,pos,n)
WHERE NOT EXISTS(SELECT 1 FROM dbo.yj_field x WHERE x.panel_code=f.code AND x.col_name=f.k);
COMMIT;
