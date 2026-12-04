/* ============================================================================
 * migrate-qc-catalog-result-stdlib-20261202.sql
 * 待检验目录「是否合格」→ 标准库维护 + 完成检验必填
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-02):
 *   「合不合格用标准库来维护。可以增加，并且是必填才能完成。」
 *
 * 现状(改前实测,两账套一致):QC_CATALOG.是否合格 的 query / detail 两行都是
 *   data_type=下拉框,dict_sql 里写死一段 VALUES(合格 / 不合格) —— 想加一个取值
 *   (如「让步接收」「待复检」)只能改脚本,且下拉里没有任何维护入口。
 *
 * 本脚本(幂等,两账套执行):
 *   ① QC_CATALOG.是否合格(query + detail)data_type → 标准库、dict_sql → qc.catalog_result
 *      ⇒ 候选来自 yj_std_lib(PanelConfigService.fieldSpec 下发 stdLib + options),
 *        界面「⧉ 标准库维护」里可新增 / 停用条目,改完下拉立刻变(不需要改代码);
 *   ② yj_std_lib 播 2 条:合格(seq 10)/ 不合格(seq 20)—— **只在库为空时播**,
 *      不复活用户删过/停用过的条目;
 *   ③ 译名兜底:字段名「是否合格」的 en(已有则跳过)。
 *
 * 必填为什么不在 yj_field.required 上开:
 *   该标志驱动的是**保存 / 查询弹窗**的必填校验,而「是否合格」是「完成检验」这个
 *   **按钮动作**的参数(目录行本身不可手工编辑)。打开它会让查询条件、单据保存都被
 *   要求填判定。所以必填落在动作上:
 *     · 前端 QcCatalogSheet.vue 的 doComplete() 先挡一次(弹窗里红星 + 提示);
 *     · 服务端 QcCatalogService.completeRow() 硬拦空值(绕过按钮直接调接口也拦)。
 *
 * 历史值不动:已完成的目录行 是否合格 原值照旧;老值(若曾手填)纸面按原值回显。
 * ========================================================================== */

SET NOCOUNT ON;
GO

/* ---- ① 是否合格:下拉框 → 标准库 ---- */
UPDATE yj_field
   SET data_type = N'标准库', dict_sql = N'qc.catalog_result'
 WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格';
PRINT N'[字段] QC_CATALOG.是否合格 → 标准库 qc.catalog_result(query + detail)';
GO

/* ---- ② 标准库条目:合格 / 不合格(库为空才播) ---- */
IF NOT EXISTS (SELECT 1 FROM yj_std_lib
                WHERE lib_code = N'qc.catalog_result' AND ISNULL(asp_cancel, 'N') <> 'Y')
BEGIN
    INSERT INTO yj_std_lib (lib_code, item_code, content, seq, enabled, asp_user1)
    VALUES (N'qc.catalog_result', N'默认', N'合格',   10, 1, N'migration'),
           (N'qc.catalog_result', N'默认', N'不合格', 20, 1, N'migration');
    PRINT N'[标准库] qc.catalog_result 播种 2 条(合格 / 不合格)';
END
ELSE PRINT N'[标准库] qc.catalog_result 已有条目,跳过播种';
GO

/* ---- ③ 译名兜底(字段名;取值是数据键,不翻译) ---- */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'是否合格' AND locale = N'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES (N'field', N'是否合格', N'en', N'Qualified', N'manual');
GO

/* ---- ④ 自检(三态:缺对象=报错,字段没切干净=报错) ---- */
IF OBJECT_ID(N'dbo.yj_std_lib') IS NULL OR OBJECT_ID(N'dbo.yj_field') IS NULL
    RAISERROR(N'缺少 yj_field / yj_std_lib,本脚本不适用于该账套', 16, 1);

IF (SELECT COUNT(*) FROM yj_field
     WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格'
       AND data_type = N'标准库' AND dict_sql = N'qc.catalog_result') <> 2
    RAISERROR(N'QC_CATALOG.是否合格(query+detail)未全部切到标准库 qc.catalog_result', 16, 1);

IF (SELECT COUNT(*) FROM yj_std_lib
     WHERE lib_code = N'qc.catalog_result' AND enabled = 1 AND ISNULL(asp_cancel, 'N') <> 'Y') < 2
    RAISERROR(N'qc.catalog_result 启用条目不足 2 条', 16, 1);
GO

SELECT label, place, data_type, ISNULL(dict_sql, N'') AS dict_sql, required, editable
  FROM yj_field WHERE panel_code = N'QC_CATALOG' AND label = N'是否合格' ORDER BY place;
SELECT lib_code, item_code, content, enabled, seq
  FROM yj_std_lib WHERE lib_code = N'qc.catalog_result' ORDER BY seq, id;
PRINT N'✅ 待检验目录「是否合格」已改为标准库维护(合格 / 不合格,可在界面增删)';
GO
