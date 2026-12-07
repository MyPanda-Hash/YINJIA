/* ============================================================================
 * migrate-qc-ship-required-20261208.sql
 * 出货检验(功能 QC_PROC_INSP / 表观 QC_ASM_INSP):纸面红框四项必填
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-07,附现场截图《出货检验表观》YJ-QR-154):
 *   「出货检验（功能）和出货检验（表观）需要能实现红框内的内容必填」
 *   红框 = ① 明细「检验项目」 ② 明细列「本批结果判断」
 *          ③ 表尾「检验结论」 ④ 表尾「处理意见」
 *
 * 实现口径:仍然是**唯一真源 yj_field.required** —— 置 1 后三处必填闸门同时生效,
 * 不需要在组件里另写一套校验:
 *   · 前端 PanelxList.validateInlineDraft(表头 + 逐行明细,保存/提交审批前高亮定位);
 *   · 后端 ButtonService.ensureRequiredFilled / ensureDetailRequiredFilled(保存路径兜底);
 *   · 后端 ButtonService.ensureDocRequiredFilled(提交审批/审核/审批通过按库里数据复核)。
 * 纸面红星由 QcProcInspSheet 读同一份 isRequired 渲染(见该组件 isReq())。
 *
 * ⚠ 数据键 ≠ 纸面标签(踩坑铁律 ①,必须按 col_name 改):
 *     纸面标签        数据键 / 物理列
 *     检验项目        明细.检验项目
 *     本批结果判断    明细.结果判断     (alias 设为「本批结果判断」,让拦截文案对得上纸面)
 *     检验结论        表头.总结论       (alias 设为「检验结论」)
 *     处理意见        表头.处理方式     (alias 设为「处理意见」)
 *
 * 另两条**必要**修正(否则「处理意见」必填形同虚设/误伤明细):
 *   ① QC_PROC_INSP.处理方式 hidden=1 —— requiredEnforced() 明确跳过隐藏字段
 *      (隐藏列界面上没有输入口,拦了就是死结)。但纸面表尾明明有这一格 ⇒ 必须 hidden=0。
 *   ② 两张单 处理方式 原 place='header,detail' —— 它只是表尾那一格;place 含 detail 会让
 *      前端 validateInlineDraft 对**每一行明细**索要处理意见、后端也对行载荷校验。
 *      改为 place='header' 只留表尾一处(现网 qc_proc_insp_detail / qc_asm_insp_detail
 *      的「处理方式」列 0 行有值,无数据损失;该列物理列保留不动)。
 *
 * 幂等:按 panel_code + col_name 窄条件 UPDATE;alias 只在空值时补(不覆盖人工别名);
 *      末尾自检四项 required=1 + 处理方式 place/hidden,失败 RAISERROR。两账套均执行。
 * ========================================================================== */

SET NOCOUNT ON;
GO

/* ---- ① 四项 required=1(两张单 × 四个字段) ---- */
UPDATE yj_field SET required = 1
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'检验项目' AND place LIKE N'%detail%';
PRINT N'[必填] 检验项目 → required=1(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET required = 1
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'结果判断' AND place LIKE N'%detail%';
PRINT N'[必填] 结果判断(本批结果判断) → required=1(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET required = 1
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'总结论' AND place LIKE N'%header%';
PRINT N'[必填] 总结论(检验结论) → required=1(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET required = 1
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'处理方式' AND place LIKE N'%header%';
PRINT N'[必填] 处理方式(处理意见) → required=1(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';
GO

/* ---- ② 处理方式:只留表尾(place 去掉 detail;功能单从隐藏改为可见) ---- */
UPDATE yj_field SET place = N'header'
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'处理方式' AND place LIKE N'%detail%';
PRINT N'[字段] 处理方式 place → header(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET hidden = 0
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'处理方式';
PRINT N'[字段] 处理方式 hidden → 0(纸面表尾有输入口,隐藏字段不参与必填)('
      + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';
GO

/* ---- ③ 显示别名:让必填拦截文案用纸面标签(只在别名为空时补,不覆盖人工别名) ---- */
UPDATE yj_field SET alias = N'检验结论'
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'总结论' AND ISNULL(alias, N'') = N'';
PRINT N'[别名] 总结论 → 检验结论(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET alias = N'本批结果判断'
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'结果判断' AND ISNULL(alias, N'') = N'';
PRINT N'[别名] 结果判断 → 本批结果判断(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';

UPDATE yj_field SET alias = N'处理意见'
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name = N'处理方式' AND ISNULL(alias, N'') = N'';
PRINT N'[别名] 处理方式 → 处理意见(' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行)';
GO

/* ---- ④ 自检:两张单各四项 required=1;处理方式不再落在 detail、不再隐藏 ---- */
IF (SELECT COUNT(*) FROM yj_field
      WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
        AND col_name = N'检验项目' AND place LIKE N'%detail%' AND required = 1) <> 2
    RAISERROR(N'[FAIL] 检验项目 必填未落齐(应两张单各 1 行)', 16, 1);
IF (SELECT COUNT(*) FROM yj_field
      WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
        AND col_name = N'结果判断' AND place LIKE N'%detail%' AND required = 1) <> 2
    RAISERROR(N'[FAIL] 结果判断(本批结果判断) 必填未落齐', 16, 1);
IF (SELECT COUNT(*) FROM yj_field
      WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
        AND col_name = N'总结论' AND place LIKE N'%header%' AND required = 1) <> 2
    RAISERROR(N'[FAIL] 总结论(检验结论) 必填未落齐', 16, 1);
IF (SELECT COUNT(*) FROM yj_field
      WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
        AND col_name = N'处理方式' AND place LIKE N'%header%' AND required = 1) <> 2
    RAISERROR(N'[FAIL] 处理方式(处理意见) 必填未落齐', 16, 1);
IF EXISTS (SELECT 1 FROM yj_field
            WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
              AND col_name = N'处理方式' AND (place LIKE N'%detail%' OR hidden = 1))
    RAISERROR(N'[FAIL] 处理方式 仍有 detail 位置或 hidden=1 —— 会导致逐行误报/必填被跳过', 16, 1);
PRINT N'✅ 出货检验(功能/表观)红框四项必填元数据就绪';

SELECT panel_code, col_name, label, ISNULL(alias, N'') AS alias, place, required, hidden, visible
  FROM yj_field
 WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
   AND col_name IN (N'检验项目', N'结果判断', N'总结论', N'处理方式')
 ORDER BY panel_code, col_name;
GO
