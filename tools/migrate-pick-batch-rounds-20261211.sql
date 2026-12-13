/* ============================================================
   migrate-pick-batch-rounds-20261211.sql — 扫码领料:分批生单 + 混料多轮领料

   方案文档(唯一依据):
     docs/development/扫码领料-用料表可编辑-分批生单-方案-20261210.md  (v4.4)

   用户口径(2026-12-10 / 12-11,五轮澄清后收敛):
     ①「扫码能获取当前的这个产品的对应 BOM 表就可以了」⇒ 只读用料表,不做打印纸样;
     ②「生成领料单的时候能够看到这个,然后可以修改当前本批次的内容」⇒ 生单前可编辑;
     ③「能在其他领料里面搜索到对应的物料即可,不用在这个生产领料这里处理」⇒ 非 BOM 料不进本页;
     ④「损耗量……能超额领取就不管」⇒ 需求不含损耗量,超领放行;
     ⑤「分批……相当于增加了一个领料台账」⇒ 组装每批一张台账(批次号);
     ⑥「混料不是生成多张混料单……一张完整领料单,他们应该可以多次领料」⇒ 混料一张单多轮领;
     ⑦「退料还是根据工单行唯一确定」+「退料应该也能多次退」⇒ 退料按工单行聚合;
     ⑧「两张单没法被同时查看到,只能显示第一次生成的领料单种类」⇒ 列表/工单视角必须列全部单。

   ------------------------------------------------------------
   ★ 本脚本做的 7 件事(全部幂等)
   ------------------------------------------------------------
   1. wo_pick_doc + 批次号 INT NOT NULL DEFAULT 1         —— 组装"第 N 批";
   2. wo_pick_doc + 生产数量 DECIMAL(18,4) NULL           —— 本批按多少件算需求(§3.5);
   3. wo_pick_doc + BOM单据编号 / BOM版本号               —— 本批依据的 BOM 快照(§3.5);
   4. wo_pick_doc + 完成方式 NVARCHAR(20) NULL            —— 提交 / 领满 / 结单(§2.4.2 回退要区分);
   5. wo_pick_line + 已提交数量 DECIMAL(18,4) DEFAULT 0   —— 混料多轮累计(组装用不到);
   6. 新表 wo_pick_round                                  —— 混料每轮:轮次/单号/数量/幂等键;
   7. 重建 UX_wo_pick_doc_wo = (工单号,工单行号,领料类型,批次号) WHERE 状态 <> '已作废'
                                                           —— 支持同类型多批 + 修既存"作废重开撞键";
   另:存量回填(混料旧单的轮次/已提交数量/完成方式)+ 旧组装台账生产数量**不回填**(§3.5 定死)。

   ------------------------------------------------------------
   ★ 为什么旧组装台账的「生产数量」不回填(评审问,方案 §3.5 定死)
   ------------------------------------------------------------
   迁移前的组装台账没有这一列,而且**无法可靠反推**:老单只存了 wo_pick_line.需求数量,
   当时用哪个 pl_sl 算的没有留痕(排产后来可能改过)。用「需求量 ÷ 单件用量」反推,
   BOM 若改过用量,反推出来的数就是错的 ⇒ 宁可显式 NULL + 人工确认:
     · 运行时按 COALESCE(生产数量, pl_sl) 计 = "整单占满" ⇒ 默认本批生产数量 = 0,
       不会出现"下一批默认又是完整 pl_sl"导致重复领;
     · 页面对这类批次标「历史批次·未记录生产数量」;
     · 现场要以部分量再开一批 ⇒ 手工填本批生产数量;要把剩余量放出来 ⇒ 先作废旧批次。
   本脚本末尾 PRINT 统计并列出 生产数量 IS NULL 的旧组装单号,供人工核对。

   ------------------------------------------------------------
   ★ 与库存/批次追溯的关系(AGENTS §2.4 红线)
   ------------------------------------------------------------
   本脚本**不碰任何库存表**:不改 kucun / inh / outh / v_stock_* / StockLedgerService 口径,
   只加台账列与一张轮次台账。库存仍以金蝶为准、MES 不做数量硬闸(警示放行 + log.warn)。
   故不改变 `docs/development/上线前必验-库存批次追溯.md` §五 的任何验收口径。

   幂等:列/表/索引/注明全部判存在;回填按"还没有轮次行"判重;可重复执行。
   两账套都执行(先正式 HSDZ_MES、后测试 HSDZ_MES_TEST),已登记 tools/db-migrations.txt。
   ============================================================ */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO

/* ══════════════ 1. wo_pick_doc 加 5 列 ══════════════
   ⚠ AGENTS §5 ⑤:改列必须用 sp_executesql **动态拼串** ——
     `IF COL_LENGTH(...) IS NOT NULL BEGIN ... END` 挡不住批编译期列名解析(列不存在照样 207)。*/
IF COL_LENGTH('dbo.wo_pick_doc', N'批次号') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_doc ADD 批次号 int NOT NULL
    CONSTRAINT DF_wo_pick_doc_batch DEFAULT 1 WITH VALUES;
  PRINT N'[ADD] wo_pick_doc.批次号';
END
GO
IF COL_LENGTH('dbo.wo_pick_doc', N'生产数量') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_doc ADD 生产数量 decimal(18,4) NULL;
  PRINT N'[ADD] wo_pick_doc.生产数量';
END
GO
IF COL_LENGTH('dbo.wo_pick_doc', N'BOM单据编号') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_doc ADD BOM单据编号 nvarchar(60) NULL;
  PRINT N'[ADD] wo_pick_doc.BOM单据编号';
END
GO
IF COL_LENGTH('dbo.wo_pick_doc', N'BOM版本号') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_doc ADD BOM版本号 nvarchar(40) NULL;
  PRINT N'[ADD] wo_pick_doc.BOM版本号';
END
GO
IF COL_LENGTH('dbo.wo_pick_doc', N'完成方式') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_doc ADD 完成方式 nvarchar(20) NULL;
  PRINT N'[ADD] wo_pick_doc.完成方式';
END
GO

/* ══════════════ 2. wo_pick_line 加「已提交数量」 ══════════════
   语义:混料多轮领料的**累计已提交**量(每轮提交后累加,出库单作废/弃审时回退)。
   组装每批一张单,用不到这一列(恒 0)。实领数量仍是"本轮录入值"(§3.3.2)。*/
IF COL_LENGTH('dbo.wo_pick_line', N'已提交数量') IS NULL
BEGIN
  ALTER TABLE dbo.wo_pick_line ADD 已提交数量 decimal(18,4) NOT NULL
    CONSTRAINT DF_wo_pick_line_submitted DEFAULT 0 WITH VALUES;
  PRINT N'[ADD] wo_pick_line.已提交数量';
END
GO

/* ══════════════ 3. 新表:混料领料轮次台账 wo_pick_round ══════════════
   为什么需要(方案 §3.3.1):台账 wo_pick_doc 只有**一个**领料单号,而且是在生成台账那一刻
   从号池预**留**的;混料要能反复领 ⇒ 每次提交都得有一个自己的号、自己的一张材料出库单。
   多轮就必然要多张号 ⇒ 用这张表逐轮记 轮次/单号/数量/幂等键。
   ⚠ 不把多张单号拼进台账(仓库里 plang.ll_no2 已是这种"单号串",400 字上限、只留最近几张,
     查询和打印都别扭 —— 不再复制这个写法)。*/
IF OBJECT_ID('dbo.wo_pick_round','U') IS NULL
CREATE TABLE dbo.wo_pick_round (
  id          int IDENTITY(1,1) NOT NULL CONSTRAINT PK_wo_pick_round PRIMARY KEY,
  -- 台账id → wo_pick_doc.id(不用 FK:本仓库单据类表一律无外键,保持一致)
  台账id       int            NOT NULL,
  -- 轮次:同一台账内 1,2,3…(唯一;不因作废重排,避免单号/轮次错位)
  轮次         int            NOT NULL,
  -- 本轮对应的材料出库单号(bd_material_out.单据编号)—— 每轮一张,单独可打印/跳转
  领料单号     nvarchar(120)  NOT NULL,
  -- 本轮出库数量合计(只有本次的量,不是累计)
  数量合计     decimal(18,4)  NOT NULL CONSTRAINT DF_wo_pick_round_qty DEFAULT 0,
  -- 幂等键(客户端 roundToken = 台账id + uuid):防连点/重试/断网重发重复建单(§3.3.2)
  幂等键       nvarchar(80)   NULL,
  提交人       nvarchar(50)   NULL,
  提交时间     datetime2      NULL CONSTRAINT DF_wo_pick_round_at DEFAULT SYSDATETIME(),
  -- 审计列(AGENTS:单据类表必须带 asp_user1/2 + asp_time1/2 + asp_cancel)
  asp_user1   nvarchar(100)  NULL,
  asp_time1   datetime2      NULL,
  asp_user2   nvarchar(100)  NULL,
  asp_time2   datetime2      NULL,
  asp_cancel  char(1)        NOT NULL CONSTRAINT DF_wo_pick_round_cancel DEFAULT 'N'
);
GO

-- 同一台账的轮次唯一(回退不重排轮次,只置 asp_cancel='Y')
IF OBJECT_ID('dbo.wo_pick_round','U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_wo_pick_round_seq' AND object_id = OBJECT_ID('dbo.wo_pick_round'))
  CREATE UNIQUE INDEX UX_wo_pick_round_seq ON dbo.wo_pick_round(台账id, 轮次);
GO
-- 幂等键唯一(过滤索引:允许空值)—— 重复请求直接返回已建的那一轮,不再建单/不再累加
IF OBJECT_ID('dbo.wo_pick_round','U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_wo_pick_round_token' AND object_id = OBJECT_ID('dbo.wo_pick_round'))
  CREATE UNIQUE INDEX UX_wo_pick_round_token ON dbo.wo_pick_round(台账id, 幂等键)
      WHERE 幂等键 IS NOT NULL;
GO
-- 按单号反查(扫码定位第 5 段、列表"查询单据"输任意一轮单号都要找得到)
IF OBJECT_ID('dbo.wo_pick_round','U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_wo_pick_round_no' AND object_id = OBJECT_ID('dbo.wo_pick_round'))
  CREATE INDEX IX_wo_pick_round_no ON dbo.wo_pick_round(领料单号);
GO

/* ══════════════ 4. 重建唯一索引:支持同类型多批 + 作废重开 ══════════════
   旧索引 = (工单号,工单行号,领料类型) 且 has_filter=0 ⇒ 同类型只能一张、作废后重开会撞键。
   新索引 = (工单号,工单行号,领料类型,批次号) WHERE 状态 <> '已作废'。
   先取证:存量在旧键上必须唯一(否则建新索引也会失败 —— 列进来只会更宽松,理论上不会,
   但批次号是 WITH VALUES 补的 1,所以同一旧键的多行会撞新键 ⇒ 必须先查)。*/
IF OBJECT_ID('dbo.wo_pick_doc','U') IS NOT NULL
BEGIN
  DECLARE @dup int;
  SELECT @dup = COUNT(*) FROM (
    SELECT 工单号, 工单行号, ISNULL(领料类型, N'组装') AS k, ISNULL(批次号, 1) AS b
      FROM dbo.wo_pick_doc WHERE 状态 <> N'已作废'
     GROUP BY 工单号, 工单行号, ISNULL(领料类型, N'组装'), ISNULL(批次号, 1)
    HAVING COUNT(*) > 1) t;
  IF @dup > 0
    RAISERROR(N'[FAIL] wo_pick_doc 在 (工单号,工单行号,领料类型,批次号) 上已有 %d 组重复,不能建唯一索引,请先人工处理', 16, 1, @dup);
END
GO

IF OBJECT_ID('dbo.wo_pick_doc','U') IS NOT NULL
   AND EXISTS (SELECT 1 FROM sys.indexes
                WHERE name = 'UX_wo_pick_doc_wo' AND object_id = OBJECT_ID('dbo.wo_pick_doc')
                  AND (has_filter = 0
                       OR (SELECT COUNT(*) FROM sys.index_columns ic
                            WHERE ic.object_id = OBJECT_ID('dbo.wo_pick_doc')
                              AND ic.index_id = (SELECT index_id FROM sys.indexes
                                                  WHERE name = 'UX_wo_pick_doc_wo'
                                                    AND object_id = OBJECT_ID('dbo.wo_pick_doc'))
                              AND ic.is_included_column = 0) <> 4))
BEGIN
  DROP INDEX UX_wo_pick_doc_wo ON dbo.wo_pick_doc;
  PRINT N'[DROP] 旧 UX_wo_pick_doc_wo(3 列 / 无过滤)';
END
GO
IF OBJECT_ID('dbo.wo_pick_doc','U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_wo_pick_doc_wo' AND object_id = OBJECT_ID('dbo.wo_pick_doc'))
BEGIN
  CREATE UNIQUE INDEX UX_wo_pick_doc_wo ON dbo.wo_pick_doc(工单号, 工单行号, 领料类型, 批次号)
      WHERE 状态 <> N'已作废';
  PRINT N'[CREATE] UX_wo_pick_doc_wo(工单号,工单行号,领料类型,批次号) WHERE 状态 <> ''已作废''';
END
GO

/* ══════════════ 5. 中文注明(表级 + 列级,幂等;AGENTS 硬规范) ══════════════ */
DECLARE @c TABLE (tbl sysname, col sysname, descr nvarchar(500));
INSERT INTO @c (tbl, col, descr) VALUES
 (N'wo_pick_doc', N'批次号',      N'组装分批的批号(1,2,3…);同一工单行同一领料类型可以有第 1/2/3 批,各自一张台账。混料恒 1(混料是"一张单多轮领")'),
 (N'wo_pick_doc', N'生产数量',    N'本批生产数量(按多少件算本批需求);默认 = 排产数量 − 未作废批次的生产数量合计。老组装台账为 NULL ⇒ 运行时按整单占满计'),
 (N'wo_pick_doc', N'BOM单据编号', N'本批依据的 BOM 单据编号快照(组装物料清单 AP-…;临时工单用料为空)'),
 (N'wo_pick_doc', N'BOM版本号',   N'本批依据的 BOM 版本号快照(可追溯"这批按哪版领的")'),
 (N'wo_pick_doc', N'完成方式',    N'完成方式:提交(组装批次/迁移前老混料单=提交即完成)/ 领满(混料领满自动完成)/ 结单(混料手工结单)。回退时据此区分自动与手工:领满可自动重开,结单不自动重开'),
 (N'wo_pick_line', N'已提交数量', N'混料多轮领料的累计已提交量(每轮提交后累加,出库单作废时回退);组装每批一张单用不到,恒 0'),
 (N'wo_pick_round', N'id',        N'主键(自增;一行 = 混料台账的一次提交)'),
 (N'wo_pick_round', N'台账id',    N'所属台账(→ wo_pick_doc.id;同一台账每轮一行)'),
 (N'wo_pick_round', N'轮次',      N'轮次(同一台账内 1,2,3…;作废不重排,只置 asp_cancel=Y)'),
 (N'wo_pick_round', N'领料单号',  N'本轮的材料出库单号(= bd_material_out.单据编号,每轮一张、可单独打印与跳转)'),
 (N'wo_pick_round', N'数量合计',  N'本轮出库数量合计(只有本次的量,不是累计)'),
 (N'wo_pick_round', N'幂等键',    N'客户端 roundToken(台账id+uuid):防连点/重试/断网重发重复建单;唯一'),
 (N'wo_pick_round', N'提交人',    N'本轮提交人'),
 (N'wo_pick_round', N'提交时间',  N'本轮提交时间'),
 (N'wo_pick_round', N'asp_user1', N'创建人(审计列)'),
 (N'wo_pick_round', N'asp_time1', N'创建时间(审计列)'),
 (N'wo_pick_round', N'asp_user2', N'最后修改人(审计列)'),
 (N'wo_pick_round', N'asp_time2', N'最后修改时间(审计列)'),
 (N'wo_pick_round', N'asp_cancel',N'作废标记(N=有效;Y=该轮出库单已作废,数量已回退)');

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE major_id = OBJECT_ID(N'dbo.wo_pick_round') AND minor_id = 0 AND name = N'MS_Description')
  EXEC sp_addextendedproperty N'MS_Description',
       N'手机扫码·生产领料 混料领料轮次台账:一行 = 混料台账的一次提交(轮次/单号/数量/幂等键);混料"一张单反复领"靠它,不参与库存增减',
       N'SCHEMA', N'dbo', N'TABLE', N'wo_pick_round';

DECLARE @tbln sysname, @coln sysname, @d nvarchar(500);
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, col, descr FROM @c;
OPEN cur;
FETCH NEXT FROM cur INTO @tbln, @coln, @d;
WHILE @@FETCH_STATUS = 0
BEGIN
  IF COL_LENGTH(N'dbo.' + @tbln, @coln) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                      WHERE major_id = OBJECT_ID(N'dbo.' + @tbln)
                        AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @tbln), @coln, 'ColumnId')
                        AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description', @d,
         N'SCHEMA', N'dbo', N'TABLE', @tbln, N'COLUMN', @coln;
  FETCH NEXT FROM cur INTO @tbln, @coln, @d;
END
CLOSE cur; DEALLOCATE cur;
GO

/* ══════════════ 6. 存量回填(混料旧单;幂等) ══════════════
   老混料单是"一次提交即完成",所以补 1 条轮次(轮次=1,单号=台账.领料单号),
   已提交数量 = 该物料在那张材料出库单上的数量合计;完成方式 = 提交。
   找不到对应出库单的历史异常单:已提交数量退回用 实领数量 兜底(>0 时),
   并把单号 PRINT 出来供人工核对(列表上"已提交 N 次"对这类显示「—」而不是 0 次)。*/
INSERT INTO dbo.wo_pick_round (台账id, 轮次, 领料单号, 数量合计, 幂等键, 提交人, 提交时间,
                                asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)
SELECT d.id, 1, d.领料单号,
       ISNULL((SELECT SUM(ISNULL(l.数量,0)) FROM dbo.bl_material_out l
                WHERE l.单据编号 = d.领料单号 AND ISNULL(l.asp_cancel,'N') <> 'Y'), 0),
       NULL, d.提交人, ISNULL(d.提交时间, d.创建时间),
       N'migration', SYSDATETIME(), N'migration', SYSDATETIME(), 'N'
  FROM dbo.wo_pick_doc d
 WHERE ISNULL(d.领料类型, N'组装') = N'混料'
   AND d.领料单号 IS NOT NULL AND LTRIM(RTRIM(d.领料单号)) <> N''
   AND EXISTS (SELECT 1 FROM dbo.bd_material_out h WHERE h.单据编号 = d.领料单号)
   AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_round r WHERE r.台账id = d.id);
DECLARE @n1 int = @@ROWCOUNT;
PRINT N'[INFO] 混料轮次回填(有出库单的):' + CAST(@n1 AS varchar(10));
GO

-- 已提交数量:按 台账×物料 从材料出库单明细汇总(只补混料的、且当前还是 0 的行)
UPDATE x
   SET x.已提交数量 = ISNULL(s.qty, 0)
  FROM dbo.wo_pick_line x
  JOIN dbo.wo_pick_doc d ON d.id = x.单头id
 OUTER APPLY (SELECT SUM(ISNULL(l.数量,0)) AS qty
                FROM dbo.bl_material_out l
               WHERE l.单据编号 = d.领料单号 AND l.材料编码 = x.物料编码
                 AND ISNULL(l.asp_cancel,'N') <> 'Y') s
 WHERE ISNULL(d.领料类型, N'组装') = N'混料'
   AND ISNULL(x.asp_cancel,'N') <> 'Y'
   AND ISNULL(x.已提交数量, 0) = 0
   AND ISNULL(s.qty, 0) > 0;
DECLARE @n2 int = @@ROWCOUNT;
PRINT N'[INFO] 混料已提交数量回填(按出库明细):' + CAST(@n2 AS varchar(10));
GO

-- 找不到出库单的老混料单:已提交数量退回实领数量兜底(>0 时),单号点名打印
UPDATE x SET x.已提交数量 = ISNULL(x.实领数量, 0)
  FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id
 WHERE ISNULL(d.领料类型, N'组装') = N'混料'
   AND ISNULL(x.asp_cancel,'N') <> 'Y'
   AND ISNULL(x.已提交数量, 0) = 0 AND ISNULL(x.实领数量, 0) > 0
   AND NOT EXISTS (SELECT 1 FROM dbo.bd_material_out h WHERE h.单据编号 = d.领料单号);
DECLARE @n3 int = @@ROWCOUNT;
PRINT N'[INFO] 混料已提交数量兜底(用实领数量):' + CAST(@n3 AS varchar(10));
GO

-- 完成方式:老单都是"提交即完成"
UPDATE dbo.wo_pick_doc SET 完成方式 = N'提交'
 WHERE 状态 = N'已完成' AND (完成方式 IS NULL OR LTRIM(RTRIM(完成方式)) = N'');
DECLARE @n4 int = @@ROWCOUNT;
PRINT N'[INFO] 完成方式回填为「提交」:' + CAST(@n4 AS varchar(10));
GO

/* ---------- 旧组装台账的生产数量:不回填,只统计点名(§3.5 定死) ---------- */
DECLARE @nullCnt int, @list nvarchar(max);
SELECT @nullCnt = COUNT(*), @list = ISNULL(STRING_AGG(CAST(领料单号 AS nvarchar(120)), N', '), N'')
  FROM dbo.wo_pick_doc
 WHERE ISNULL(领料类型, N'组装') = N'组装' AND 生产数量 IS NULL AND 状态 <> N'已作废';
PRINT N'[INFO] 旧组装台账 生产数量 IS NULL(按整单占满计,不回填):' + CAST(ISNULL(@nullCnt,0) AS varchar(10)) + N' 张';
IF @nullCnt > 0 PRINT N'        单号:' + @list;
GO

/* ══════════════ 7. 三态自检(存在=通过 / 不存在 或 形态不符=RAISERROR) ══════════════ */
DECLARE @fail int = 0;

IF COL_LENGTH('dbo.wo_pick_doc', N'批次号') IS NULL OR COL_LENGTH('dbo.wo_pick_doc', N'生产数量') IS NULL
   OR COL_LENGTH('dbo.wo_pick_doc', N'BOM单据编号') IS NULL OR COL_LENGTH('dbo.wo_pick_doc', N'BOM版本号') IS NULL
   OR COL_LENGTH('dbo.wo_pick_doc', N'完成方式') IS NULL
BEGIN RAISERROR(N'[FAIL] wo_pick_doc 缺列:批次号/生产数量/BOM单据编号/BOM版本号/完成方式', 16, 1); SET @fail = 1; END

IF COL_LENGTH('dbo.wo_pick_line', N'已提交数量') IS NULL
BEGIN RAISERROR(N'[FAIL] wo_pick_line 缺列:已提交数量', 16, 1); SET @fail = 1; END

IF OBJECT_ID('dbo.wo_pick_round','U') IS NULL
BEGIN RAISERROR(N'[FAIL] 缺表 wo_pick_round', 16, 1); SET @fail = 1; END

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_wo_pick_doc_wo' AND object_id = OBJECT_ID('dbo.wo_pick_doc')
                AND has_filter = 1 AND filter_definition LIKE N'%已作废%'
                AND (SELECT COUNT(*) FROM sys.index_columns ic
                      WHERE ic.object_id = OBJECT_ID('dbo.wo_pick_doc')
                        AND ic.index_id = (SELECT index_id FROM sys.indexes
                                            WHERE name = 'UX_wo_pick_doc_wo' AND object_id = OBJECT_ID('dbo.wo_pick_doc'))
                        AND ic.is_included_column = 0) = 4)
BEGIN RAISERROR(N'[FAIL] UX_wo_pick_doc_wo 形态不符:应为 (工单号,工单行号,领料类型,批次号) WHERE 状态<>''已作废''', 16, 1); SET @fail = 1; END

DECLARE @idxCnt int = (SELECT COUNT(*) FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.wo_pick_round')
                        AND name IN (N'PK_wo_pick_round', N'UX_wo_pick_round_seq', N'UX_wo_pick_round_token', N'IX_wo_pick_round_no'));
IF @idxCnt <> 4
BEGIN RAISERROR(N'[FAIL] wo_pick_round 索引 %d/4(缺 PK/UX_seq/UX_token/IX_no)', 16, 1, @idxCnt); SET @fail = 1; END

-- 列级中文注明:本轮新增的 6 个列 + 轮次表 12 列
DECLARE @descCnt int = (SELECT COUNT(*) FROM sys.extended_properties
                         WHERE name = N'MS_Description' AND minor_id > 0
                           AND ((major_id = OBJECT_ID(N'dbo.wo_pick_doc')
                                 AND minor_id IN (COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'批次号', 'ColumnId'),
                                                  COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'生产数量', 'ColumnId'),
                                                  COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'BOM单据编号', 'ColumnId'),
                                                  COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'BOM版本号', 'ColumnId'),
                                                  COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_doc'), N'完成方式', 'ColumnId')))
                                OR (major_id = OBJECT_ID(N'dbo.wo_pick_line')
                                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_line'), N'已提交数量', 'ColumnId'))
                                OR major_id = OBJECT_ID(N'dbo.wo_pick_round')));
IF @descCnt < 19
BEGIN RAISERROR(N'[FAIL] 中文注明 %d/19(wo_pick_doc 5 + wo_pick_line 1 + wo_pick_round 13)', 16, 1, @descCnt); SET @fail = 1; END

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE major_id = OBJECT_ID(N'dbo.wo_pick_round') AND minor_id = 0 AND name = N'MS_Description')
BEGIN RAISERROR(N'[FAIL] wo_pick_round 缺表级中文注明', 16, 1); SET @fail = 1; END

IF @fail = 0
  PRINT N'[PASS] 扫码领料分批:wo_pick_doc 5 列 / wo_pick_line 1 列 / wo_pick_round 表+4 索引 / 唯一索引已带批次号与作废过滤 / 注明齐备;存量回填完成';
GO
