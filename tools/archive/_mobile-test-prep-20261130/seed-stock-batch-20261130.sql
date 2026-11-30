/* ============================================================
   为"材料码标签上的批号"补一笔真实库存(2026-11-30,服务器测试账套 HSDZ_MES_TEST)

   背景(用户口径):「扫物料二维码的时候,报错,是因为这个物料还没有入库吗?还是二维码规则的限制。
                    这两个可能的问题,都要解决。」
   · 事实:三个采购件的库存都是 **批号为空/其它批号** 的老结存 ——
     标签上印的批次 `20261130` 在 `kucun` 里根本不存在,所以手机扫码会提示
     「码里这一批在库存里没有找到」(不影响继续,但看着像报错;真要按批领/过账就差这一笔)。
   · 本脚本=按标签批次**补一笔其他入库**:`inh` 写一条流水(流水是真源)+ `kucun` 同键同量
     (结存缓存),两者数量一致,满足「结存 == Σ流水」的静态检查口径。
   · 单价取最近一次采购入库单价(没有就 0),金额=数量×单价。

   幂等:(物料,仓库,批号) 已存在就不再插。只动这三行,不碰老结存。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行', 16, 1);
    RETURN;
END

DECLARE @lot nvarchar(50) = N'20261130';
DECLARE @user nvarchar(100) = N'seed';
DECLARE @docDate datetime = CONVERT(date, GETDATE());

DECLARE @seed TABLE (wzdm nvarchar(200), ckdm nvarchar(50), qty decimal(18,4), price decimal(18,6), rid bigint, no nvarchar(50));
INSERT INTO @seed VALUES
    (N'YJ-XWR-031', N'YCL-01', 3000, 0.070000, 9000001, N'SEED-20261130-01'),  -- 白色无纺布80g(组装用)
    (N'YJ-XH-002',  N'CK00006', 1000, 23.000000, 9000002, N'SEED-20261130-02'), -- 鑫恒酸洗(80-250)(混料用)
    (N'YJ-ZX-003',  N'CK00006',  500, 12.000000, 9000003, N'SEED-20261130-03'); -- M2-D胶粉(混料用)

DECLARE @w nvarchar(200), @c nvarchar(50), @q decimal(18,4), @p decimal(18,6), @rid bigint, @no nvarchar(50);
DECLARE @whName nvarchar(100), @invName nvarchar(400), @invSpec nvarchar(400), @unit nvarchar(40), @comm nvarchar(10);

DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT wzdm, ckdm, qty, price, rid, no FROM @seed;
OPEN cur;
FETCH NEXT FROM cur INTO @w, @c, @q, @p, @rid, @no;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.kucun WHERE wzdm = @w AND ckdm = @c AND ISNULL(lot_no,N'') = @lot)
    BEGIN
        PRINT N'[跳过] ' + @w + N' / ' + @c + N' / ' + @lot + N' 已有结存';
    END
    ELSE
    BEGIN
        SELECT @whName = ISNULL(仓库名称,N''), @comm = ISNULL((SELECT TOP 1 comm FROM dbo.kucun WHERE wzdm=@w), N'0')
        FROM dbo.bs_wh WHERE 仓库编码 = @c;
        SELECT @invName = ISNULL(存货名称,N''), @invSpec = ISNULL(规格型号,N''), @unit = ISNULL(计量单位,N'')
        FROM dbo.bs_inv WHERE 存货编码 = @w;
        IF @whName IS NULL SET @whName = @c;

        /* ① 流水(真源):src=3 其他入库,rid 用固定的 9000001~3 段 */
        INSERT INTO dbo.inh (src, rid, 单据编号, 单据类型, 单据日期, 物料编码, 物料名称, 规格型号, 计量单位,
                             仓库编码, 仓库名称, 批号, 数量, 单价, 金额, 含税金额, 经手人,
                             asp_user1, asp_time1, asp_cancel)
        VALUES (3, @rid, @no, N'其他入库单', @docDate, @w, @invName, @invSpec, @unit,
                @c, @whName, @lot, @q, @p, @q * @p, @q * @p, @user,
                @user, GETDATE(), 'N');

        /* ② 结存(缓存):同键同量 */
        INSERT INTO dbo.kucun (comm, wzdm, ckdm, lot_no, in_date, rkl, rkl2, ckl, ckl2, yl, yl2,
                               price, total_je, update_date, asp_user1, asp_time1, asp_cancel)
        VALUES (ISNULL(@comm, '0'), @w, @c, @lot, GETDATE(), @q, 0, 0, 0, @q, 0,
                @p, @q * @p, GETDATE(), @user, GETDATE(), 'N');

        PRINT N'[入库] ' + @w + N' / ' + @c + N' / ' + @lot + N'  +' + CAST(@q AS nvarchar(20));
    END
    FETCH NEXT FROM cur INTO @w, @c, @q, @p, @rid, @no;
END
CLOSE cur; DEALLOCATE cur;

/* 自检:结存 == Σ流水 */
PRINT N'=== 自检 ===';
SELECT k.wzdm AS 物料, k.ckdm AS 仓库, k.lot_no AS 批号, k.yl AS 结存,
       (SELECT ISNULL(SUM(i.数量),0) FROM dbo.inh i
         WHERE i.物料编码 = k.wzdm AND i.仓库编码 = k.ckdm AND ISNULL(i.批号,N'') = ISNULL(k.lot_no,N'')
           AND ISNULL(i.asp_cancel,'N') <> 'Y') AS 入库流水合计,
       (SELECT ISNULL(SUM(o.数量),0) FROM dbo.outh o
         WHERE o.物料编码 = k.wzdm AND o.仓库编码 = k.ckdm AND ISNULL(o.批号,N'') = ISNULL(k.lot_no,N'')
           AND ISNULL(o.asp_cancel,'N') <> 'Y') AS 出库流水合计
FROM dbo.kucun k
WHERE k.lot_no = @lot AND k.wzdm IN (N'YJ-XWR-031', N'YJ-XH-002', N'YJ-ZX-003')
ORDER BY k.wzdm;
