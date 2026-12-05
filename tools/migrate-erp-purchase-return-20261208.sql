-- =====================================================================================
-- migrate-erp-purchase-return-20261208.sql — 金蝶「采购退货单」明细镜像(退货回冲数据源)
--
-- 用户口径(2026-12-08):
--   「能不能实现采购退货单退货后会回写退货数量到已退回里面，让采购订单生单可以正常生单，不被退货影响。」
--
-- 背景(取证见 tools/archive/_pi-2026120006-erp-check-20261208/README.md):
--   · PI-2026-12-0006 转ERP 建出 CGRK-20261201-03915 并被人工审核,12-03 又在金蝶做了整张
--     采购退货 CGTH-20261203-00129(12-04 审核)⇒ 金蝶侧库存净额 0、订单行 in_qty 回 0、
--     un_out_qty 回到 1050(额度已退回订单);
--   · 但 MES 的 form_flow_link 占用仍停在 1064 ⇒ 剩余 = 1050 − 1064 + 0 = −14 被截成 0,
--     现场表现为「已生单 1064 / 剩余 0 / 可送上限 511 / 可加入」,重新送货后生不了单;
--   · 根因:BatchService.returnedByOrderLine 的「已退回」只查 MES 暂收退回单 QC_RETURN,
--     金蝶里直接做的采购退货单 MES 从来不拉 ⇒ ret 恒 0,退货回冲这条链是断的。
--
-- 本脚本做的事(幂等,可重复执行):
--   A. 建 erp_pur_ret_line:金蝶采购退货单明细镜像,一行 = 一张退货单的一个明细行,
--      带「中转解析」出来的采购订单号 + 采购订单行号(金蝶退货行本身不带订单号,
--      只能靠 退货行 → 源入库单 → 入库单明细.src_bill_no 中转,实测有源单的行 93.2% 可解);
--   B. 唯一索引 (退货单号,行号) —— 同步按它 upsert,保行 id 稳定;
--   C. 表/关键列 MS_Description 中文注明(AGENTS.md §2.2 硬约束);
--   D. 末尾自检:表 + 4 个关键列 + 描述齐备,否则 RAISERROR。
--
-- 执行:tools\DbSync(两账套 HSDZ_MES → HSDZ_MES_TEST 各跑一次)
-- 回退:DROP TABLE dbo.erp_pur_ret_line;(同步器与 returnedByOrderLine 对缺表已降级为"当 0 处理")
-- =====================================================================================
SET NOCOUNT ON;
GO

/* ══════════════════ A. 金蝶采购退货单明细镜像 ══════════════════ */
IF OBJECT_ID(N'dbo.erp_pur_ret_line', N'U') IS NULL
CREATE TABLE dbo.erp_pur_ret_line (
    [id] int IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [退货单号] nvarchar(50) NOT NULL,            -- 金蝶 pur_ret.bill_no(如 CGTH-20261203-00129)
    [行号] int NOT NULL,                         -- 金蝶 pur_ret 明细 seq(1 起)
    [退货日期] date NULL,                         -- 金蝶 bill_date
    [供应商编码] nvarchar(60) NULL,                -- 金蝶 supplier_number
    [供应商] nvarchar(200) NULL,                   -- 金蝶 supplier_name
    [物料编码] nvarchar(60) NOT NULL,              -- 金蝶 material_number
    [物料名称] nvarchar(200) NULL,                 -- 金蝶 material_name
    [退货数量] decimal(18,4) NOT NULL,             -- 金蝶 qty(退货数量)
    [仓库编码] nvarchar(100) NULL,                 -- 金蝶 stock_number
    [仓库名称] nvarchar(200) NULL,                 -- 金蝶 stock_name
    -- 中转键:金蝶采购退货行只有「源入库单号 + 源入库行号」,没有采购订单号
    [源入库单号] nvarchar(50) NULL,               -- 金蝶 src_bill_no(被退的采购入库单,如 CGRK-20261201-03915)
    [源入库行号] int NULL,                        -- 金蝶 src_seq
    -- 解析结果:退货行 → 源入库单 → 该入库行挂的采购订单(scanner 写;解不出留 NULL)
    [采购订单号] nvarchar(50) NULL,               -- 中转解出的采购订单号(如 YJ-20261123-05)
    [采购订单行号] nvarchar(50) NULL,             -- 中转解出的采购订单行号(= 回冲匹配键)
    [解析状态] nvarchar(20) NULL,                 -- 已解析 / 无源单(手工退) / 解不出 / 源单不存在
    [金蝶单据状态] nvarchar(4) NOT NULL,          -- 同步时恒为 C(只镜像已审核);弃审/作废后该行由同步器删除
    [审核时间] datetime2 NULL,                    -- 金蝶 audit_time
    [备注] nvarchar(500) NULL,                    -- 金蝶 remark(转ERP 推过去的带 " [MES:PI-xxxx]")
    [同步时间] datetime2 NOT NULL,
    asp_user1 nvarchar(50) NULL, asp_time1 datetime2 NULL,
    asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL, asp_cancel nvarchar(1) NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ux_erp_pur_ret_line_no_seq' AND object_id = OBJECT_ID(N'dbo.erp_pur_ret_line'))
    CREATE UNIQUE INDEX ux_erp_pur_ret_line_no_seq ON dbo.erp_pur_ret_line([退货单号], [行号]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_erp_pur_ret_line_po' AND object_id = OBJECT_ID(N'dbo.erp_pur_ret_line'))
    CREATE INDEX ix_erp_pur_ret_line_po ON dbo.erp_pur_ret_line([采购订单号], [采购订单行号]);
GO

/* ══════════════════ C. 中文注明 ══════════════════ */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.erp_pur_ret_line') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'金蝶采购退货单明细镜像(一行=一张退货单的一个明细行):由 deploy/pur-ret-sync.mjs 同步已审核(bill_status=C)的 pur_ret,并把「退货行→源入库单→采购订单行」中转解析结果写进 采购订单号/采购订单行号;BatchService.returnedByOrderLine 据此把退货数量回冲进采购订单生单的「已退回」。弃审/作废的退货单由同步器删除。表结构见 migrate-erp-purchase-return-20261208.sql',
        N'SCHEMA', N'dbo', N'TABLE', N'erp_pur_ret_line';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.erp_pur_ret_line')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.erp_pur_ret_line'), N'采购订单行号', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'退货回冲的匹配键(与采购订单明细的 行号 同口径);NULL=解不出(该行不参与回冲,避免错回冲)',
        N'SCHEMA', N'dbo', N'TABLE', N'erp_pur_ret_line', N'COLUMN', N'采购订单行号';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.erp_pur_ret_line')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.erp_pur_ret_line'), N'源入库单号', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'被退的那张金蝶采购入库单号(src_bill_no)。金蝶退货行不带采购订单号,必须先经它中转才能定位到采购订单行;为空=有人在金蝶里手工开的退货单,挂不上订单',
        N'SCHEMA', N'dbo', N'TABLE', N'erp_pur_ret_line', N'COLUMN', N'源入库单号';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.erp_pur_ret_line')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.erp_pur_ret_line'), N'解析状态', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'已解析=解出采购订单行,参与回冲;无源单=退货行没有源入库单(手工退);解不出=有源单但该行没挂订单;源单不存在=金蝶查不到源入库单',
        N'SCHEMA', N'dbo', N'TABLE', N'erp_pur_ret_line', N'COLUMN', N'解析状态';
GO

/* ══════════════════ D. 自检(三态:不存在=RAISERROR) ══════════════════ */
IF OBJECT_ID(N'dbo.erp_pur_ret_line', N'U') IS NULL
    RAISERROR(N'[FAIL] erp_pur_ret_line 建表失败', 16, 1);
ELSE
BEGIN
    DECLARE @miss nvarchar(400) = N'';
    IF COL_LENGTH(N'dbo.erp_pur_ret_line', N'退货单号') IS NULL SET @miss += N'退货单号 ';
    IF COL_LENGTH(N'dbo.erp_pur_ret_line', N'采购订单行号') IS NULL SET @miss += N'采购订单行号 ';
    IF COL_LENGTH(N'dbo.erp_pur_ret_line', N'退货数量') IS NULL SET @miss += N'退货数量 ';
    IF COL_LENGTH(N'dbo.erp_pur_ret_line', N'解析状态') IS NULL SET @miss += N'解析状态 ';
    IF @miss <> N'' RAISERROR(N'[FAIL] erp_pur_ret_line 缺列: %s', 16, 1, @miss);
    ELSE PRINT N'[PASS] erp_pur_ret_line 表 + 关键列齐备';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.erp_pur_ret_line') AND minor_id = 0 AND name = N'MS_Description')
    RAISERROR(N'[FAIL] erp_pur_ret_line 缺 MS_Description 中文注明', 16, 1);
ELSE
    PRINT N'[PASS] MS_Description 中文注明齐备';
GO
