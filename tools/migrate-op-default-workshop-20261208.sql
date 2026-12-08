/* migrate-op-default-workshop-20261208.sql
 *
 * 工序档案「默认车间」下拉改成真实车间,并让「投料」工序的默认车间可维护(2026-12-08 用户口径)。
 *
 * ── 现场报障(原话) ─────────────────────────────────────────────
 * 「这个工序填写车间在哪里?没有办法处理这个默认车间。导致当前的投料无法维护,
 *   这样填写的话导致当前的工序被写死到无法维护。」
 * 截图:工序明细的「默认车间」下拉只有 熔铸/轧制/精整/测试车间(另一套钢铁遗留值),
 *       OP-TL 投料 行显示「请选择」(库里其实存着「成型车间」);排产弹窗的投料行
 *       车间列显示「全部产线」、生产线要逐行手选。
 *
 * ── 根因(两条,缺一不可) ─────────────────────────────────────────
 * ① yj_field:OP.默认车间 的 dict_sql 还是 2026-10-21 之前写死的 4 个钢铁车间,
 *    产线档案真实车间(成型/切炭/组装/投料)选不出来;库里已有的「成型车间」也不在
 *    选项里 ⇒ el-select 找不到匹配项,显示成「请选择」(看起来像"填不进去")。
 *    —— 同类问题 2026-10-21 只修了 ROUTE.生产车间(migrate-route-workshop-options-20261021.sql),
 *       OP 这一列漏了。
 * ② 后端排产判据此前完全不读 bs_op.默认车间(死字段),「投料」又不在 ProcessShop 的
 *    成型/切炭/组装/装箱 表里 ⇒ 永远"全部产线"。代码侧本轮已改为
 *    「固定映射 → 工序档案默认车间 → 不设限」(ProcessTaskService.requiredShop)。
 *
 * ── 本脚本做什么 ───────────────────────────────────────────────
 * ① OP.默认车间的下拉 = 产线档案真实车间 ∪ 工序档案历史值(遗留值照旧可见、可维护;
 *    产线档案改了车间,下拉自动跟随);
 * ② 不改任何业务数据 —— 2026-12-08 用户口径「这个要能修改维护」:投料工序的默认车间由现场
 *    在「基础资料 → 工序」里自己选(生产库已有 投料1/投料2,车间=投料)。本脚本只打印提示。
 *
 * 幂等:①值不同才写;②只打印提示、不写数据。
 * 两账套都执行(先正式 HSDZ_MES、后 HSDZ_MES_TEST)。
 */

-- ① 工序「默认车间」下拉:真实车间 ∪ 历史值(去重、有序)
DECLARE @opShopDict NVARCHAR(MAX) = N'SELECT v FROM ('
    + N' SELECT DISTINCT 生产车间 AS v FROM dbo.bs_prod_line'
    + N'  WHERE ISNULL(asp_cancel,N''N'') <> N''Y'' AND ISNULL(生产车间,N'''') <> N'''''
    + N' UNION'
    + N' SELECT DISTINCT 默认车间 FROM dbo.bs_op'
    + N'  WHERE ISNULL(asp_cancel,N''N'') <> N''Y'' AND ISNULL(默认车间,N'''') <> N'''''
    + N') t ORDER BY v';

UPDATE yj_field
   SET dict_sql = @opShopDict
 WHERE panel_code = 'OP'
   AND col_name = N'默认车间'
   AND (dict_sql IS NULL OR dict_sql <> @opShopDict);

PRINT N'工序 默认车间 下拉 = ' + CAST(@@ROWCOUNT AS NVARCHAR(10)) + N' 行更新(0=已是新口径)';

-- ② 「投料」工序的默认车间**不由本脚本改**(2026-12-08 用户口径:「这个要能修改维护」)
--    —— 现场自己到 基础资料 → 工序 → 投料 → 默认车间 选「投料」(或任何真实车间)即可。
--    这里只提示一句条件具备情况,不替现场做业务决定。
DECLARE @feedLine INT = (SELECT COUNT(*) FROM dbo.bs_prod_line
                         WHERE 生产车间 = N'投料' AND ISNULL(asp_cancel, 'N') <> 'Y'
                           AND ISNULL(停用, 0) = 0);
IF @feedLine > 0
    PRINT N'提示:「投料」车间已有 ' + CAST(@feedLine AS NVARCHAR(10))
        + N' 条启用产线 —— 到「工序」面板把投料工序的默认车间选成「投料」即可(本脚本不改数据)';
ELSE
    PRINT N'提示:本库没有「投料」车间的启用产线(需要的话先在「基础资料 → 生产线」建档)';

-- 自检:默认车间在产线档案里不存在(排产判据认不到,只是提示,不影响下拉可选)
DECLARE @opDead INT = (SELECT COUNT(*) FROM dbo.bs_op o
                        WHERE ISNULL(o.asp_cancel, 'N') <> 'Y'
                          AND ISNULL(o.默认车间, N'') <> N''
                          AND NOT EXISTS (SELECT 1 FROM dbo.bs_prod_line l
                                           WHERE l.生产车间 = o.默认车间 AND ISNULL(l.asp_cancel, 'N') <> 'Y'));
PRINT N'自检:默认车间在产线档案里找不到的工序 = ' + CAST(@opDead AS NVARCHAR(10))
    + N' 行(仅提示:这些工序排产时仍列全部产线,需要人工把默认车间改成真实车间)';

SELECT 工序名称, ISNULL(默认车间, N'') AS 默认车间 FROM dbo.bs_op
 WHERE 工序名称 IN (N'投料', N'成型', N'切炭', N'组装装箱', N'混料') AND ISNULL(asp_cancel, 'N') <> 'Y'
 ORDER BY 工序名称;

PRINT N'migrate-op-default-workshop-20261208 就绪(幂等)';
