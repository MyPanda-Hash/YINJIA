/* ============================================================================
 * migrate-dept-align-kingdee-20261130.sql
 *
 * 目的:把「基础数据 > 部门」的部门档案 bs_dept 对齐**银嘉金蝶真实账套**的部门档案 ——
 *       金蝶里没有的部门,删除。
 *
 * 取证(2026-11-30,服务器 HSDZ_MES 实测):
 *   · 金蝶真实账套 GET /jdy/v2/bd/department = 26 个部门:
 *       100000(惠州市银嘉环保科技有限公司) + BM00001~BM00024 + BM00099(样品);
 *     这 26 个在 MES 里**全部存在**(bs_dept.外部数据ID 非空),因此本脚本不插行。
 *   · MES 多出来的 20 行 = 外部数据ID IS NULL 的模板遗留(还有重复行):
 *       D01 总经办 ×2、D02 销售一部 ×2、D03 销售二部 ×2、D04 国际部 ×2、
 *       D05 1#车间 / 熔铸车间、D06 2#车间 / 轧制车间、D07 3#车间 ×2 / 精整车间、
 *       D08 测试车间、D09 质检部、D10 仓储部 ×3;
 *     都是"铝型材/机加工"模板的另一家公司组织(熔铸/轧制/精整),与银嘉(炭棒)无关。
 *   · 删除前核查引用(全库按 *部门* / *dept* / *车间* 列扫值):
 *       - 冇任何表把 D01~D10 或这些部门名当**键**引用(职员 bs_emp / 单据 / 班组 / 设备
 *         的部门列都取 BM 编码或"成型/切炭/组装"这类车间名);
 *       - bs_route / bs_op / bs_wc / bs_team / bs_equip / rd_mold_proc_head 里有**文本值**
 *         (熔铸车间/轧制车间/精整车间/测试车间、D01/D05/D07),全部是模板演示行;
 *         这些列不是外键,删档案后原文照显,只是参照下拉不再列这些候选。
 *       - 取证脚本与备份:tools/archive/_dept-align-20261130/(含整行 JSON 备份)。
 *
 * 幂等:只删「外部数据ID IS NULL 且 部门编码 in (D01..D10)」;重跑删 0 行。
 * 三态自检:① 无 bs_dept ⇒ 提示跳过;② 删完仍有 D 系列 ⇒ RAISERROR 16 失败;
 *           ③ 金蝶 26 个编码缺口 / 其它非金蝶部门 ⇒ RAISERROR 10 只提示,不拦。
 * 两账套都执行(先正式库 HSDZ_MES,后测试库 HSDZ_MES_TEST)。
 * ========================================================================== */

/* bs_dept 上有筛选索引 ux_bs_dept_ext_id(WHERE 外部数据ID IS NOT NULL),
 * 删除必须 QUOTED_IDENTIFIER ON —— 否则报「DELETE 失败,因为下列 SET 选项的设置不正确」。
 * 单独一个批次先设好,再执行脚本主体(DbSync 按 GO 切批,手工 sqlcmd -I 也等效)。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

SET NOCOUNT ON;

IF OBJECT_ID('dbo.bs_dept') IS NULL
BEGIN
    RAISERROR(N'[SKIP] 本库没有 dbo.bs_dept(部门档案表),无需处理', 10, 1);
    RETURN;
END

DECLARE @before int = (SELECT COUNT(*) FROM dbo.bs_dept);
DECLARE @del int = 0;

DELETE FROM dbo.bs_dept
 WHERE 外部数据ID IS NULL
   AND 部门编码 IN (N'D01', N'D02', N'D03', N'D04', N'D05',
                    N'D06', N'D07', N'D08', N'D09', N'D10');
SET @del = @@ROWCOUNT;

/* ---- 自检 ②:删完不应再有任何「外部数据ID 为空」的 D 系列遗留 ---- */
IF EXISTS (SELECT 1 FROM dbo.bs_dept WHERE 外部数据ID IS NULL AND 部门编码 LIKE N'D0[0-9]')
    RAISERROR(N'[FAIL] 仍有遗留部门(D 系列)未删净,请人工核查', 16, 1);

/* ---- 自检 ③:金蝶 26 个部门编码是否都在(缺=同步问题,本脚本不补,只提示) ---- */
DECLARE @kd TABLE (code nvarchar(20) PRIMARY KEY);
INSERT INTO @kd (code) VALUES
 (N'100000'),(N'BM00001'),(N'BM00002'),(N'BM00003'),(N'BM00004'),(N'BM00005'),(N'BM00006'),
 (N'BM00007'),(N'BM00008'),(N'BM00009'),(N'BM00010'),(N'BM00011'),(N'BM00012'),(N'BM00013'),
 (N'BM00014'),(N'BM00015'),(N'BM00016'),(N'BM00017'),(N'BM00018'),(N'BM00019'),(N'BM00020'),
 (N'BM00021'),(N'BM00022'),(N'BM00023'),(N'BM00024'),(N'BM00099');

DECLARE @missing int = (SELECT COUNT(*) FROM @kd k
                         WHERE NOT EXISTS (SELECT 1 FROM dbo.bs_dept d WHERE d.部门编码 = k.code));
IF @missing > 0
    RAISERROR(N'[INFO] 有 %d 个金蝶真实账套的部门在 MES 里缺失(属同步问题,本脚本不插行)', 10, 1, @missing);

/* ---- 自检 ③:除金蝶 26 个之外是否还有别人手工加的部门(有则不动,只提示) ---- */
DECLARE @extra int = (SELECT COUNT(*) FROM dbo.bs_dept d
                       WHERE NOT EXISTS (SELECT 1 FROM @kd k WHERE k.code = d.部门编码));
IF @extra > 0
    RAISERROR(N'[INFO] 还有 %d 个非金蝶编码的部门(非 D 系列,本脚本不动)', 10, 1, @extra);

DECLARE @after int = (SELECT COUNT(*) FROM dbo.bs_dept);
DECLARE @kdInDb int = (SELECT COUNT(*) FROM dbo.bs_dept d WHERE EXISTS (SELECT 1 FROM @kd k WHERE k.code = d.部门编码));
RAISERROR(N'[OK] bs_dept 处理前 %d 行 → 删除 %d 行 → 现有 %d 行(其中金蝶部门 %d 个)',
          10, 1, @before, @del, @after, @kdInDb);
