/**
 * qcSignPerSection20261201.test.js —— 2026-12-01 质量单据五张纸面截图的**回归钉子**
 *
 * 【用户原话(五张截图，红框批注)】
 *   ① 不合格品处理单(制程)：「这个不合格处理单中的不合格报告去除掉。」
 *   ② 不合格品处理单(自制物料)：「这些责任人都要可以单独填写。」
 *   ③ 紧急放行通知单：「这些内容都要可以勾选。放行通知单中的编制要为当前帐号的姓名。责任人要能修改」
 *   ④ 生产异常分析报告：「签名需要修改」
 *   ⑤ 试产材料使用申请单：「试产申请单的责任人要可以编写每个独立，编制为当前账号姓名。」
 *
 * 【钉住的东西】
 *   · QC_BHC 纸面不再有「不合格报告单号」格(字段行下线、物理列与历史值保留);
 *   · QC_BHZ / QC_SCP / QC_SCY 各章节落款各绑**独立**列(可手填、互不影响);
 *   · QC_JJF / QC_SCP 底部「编制」绑独立只读列「编制人」(建单预填当前账号姓名、提交刷成提交人),
 *     「责任人」恢复为可手改的业务值(editable=1 且 save() 不剥离);
 *   · 部门意见「同意使用/不同意使用」由纸面装饰改成真控件(checksKey → 独立结论列);
 *   · DocSheet 渲染层真的按 checksKey 绑定并响应点击(只改元数据不改渲染层 = 白改)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')
const JAVA = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const SQL = readFileSync(
  new URL('../../../../tools/migrate-qc-sign-per-section-20261201.sql', import.meta.url), 'utf8')

const sectionsOf = (code) => qcSheetCfgs[code].rows.filter((r) => r.kind === 'section')
const deptSubs = (code) => qcSheetCfgs[code].rows.filter((r) => r.kind === 'dept').flatMap((r) => r.subs || [])

test('① 不合格品处理单(制程)去掉「不合格报告单号」:纸面没有这一格,迁移删字段行', () => {
  for (const code of ['QC_BHC', 'QC_BHCP']) {
    const cells = (qcSheetCfgs[code].rows || []).flatMap((r) => r.cells || [])
    assert.ok(!cells.some((c) => c.key === '不合格报告单号'), `${code} 纸面不得再有「不合格报告单号」格`)
  }
  assert.match(SQL, /DELETE FROM yj_field WHERE panel_code IN \(N'QC_BHC', N'QC_BHCP'\) AND col_name = N'不合格报告单号'/,
    '迁移必须删掉字段登记行(纸面才彻底不出现)')
  assert.doesNotMatch(SQL, /DROP COLUMN \[?不合格报告单号/, '物理列与历史值必须保留(同批号下线口径)')
})

test('② 不合格品处理单(自制物料):五处落款各绑独立责任人列', () => {
  const keys = sectionsOf('QC_BHZ').filter((r) => r.signKey).map((r) => r.signKey)
  assert.deepEqual(keys, ['问题描述责任人', '原因分析责任人', '性能验证责任人', '处理意见责任人', '改善效果验证责任人'])
  for (const k of keys) {
    assert.match(SQL, new RegExp(`qc_bhz[\\s\\S]{0,40}\\[${k}\\]`), `迁移缺 qc_bhz.[${k}]`)
    assert.match(SQL, new RegExp(`VALUES \\(N'QC_BHZ', N'${k}'[\\s\\S]{0,80}?N'header'[\\s\\S]{0,40}?, 1, 0, 0, 1\\)`),
      `迁移必须登记 QC_BHZ.${k}(place=header, editable=1, visible=1)`)
  }
})

test('③ 紧急放行通知单:编制=编制人(只读)、责任人可改、部门意见可勾选', () => {
  const cfg = qcSheetCfgs.QC_JJF
  assert.equal(cfg.signCells[0].label, '编制')
  assert.equal(cfg.signCells[0].key, '编制人', '编制格必须绑独立列「编制人」')
  assert.doesNotMatch(JAVA, /Map\.entry\("QC_JJF", "责任人"\)/, '编制格不得再绑责任人')
  assert.match(JAVA, /Map\.entry\("QC_JJF", "编制人"\)/, 'QC_DOC_PREPARER 必须登记 QC_JJF=编制人')
  assert.match(SQL, /UPDATE yj_field SET editable = 1\s+WHERE panel_code IN \(N'QC_JJF', N'QC_SCP'\) AND col_name = N'责任人'/,
    '责任人必须恢复可编辑(否则填了也存不进去)')
  assert.match(SQL, /VALUES \(N'QC_JJF', N'编制人', N'编制人', N'文本', N'header', 131, 120, 0, 0, 0, 1\)/,
    '编制人必须登记为只读落款(editable=0)')
  for (const sub of deptSubs('QC_JJF')) {
    assert.ok(sub.checksKey, `QC_JJF 部门意见「${sub.label || sub.key}」缺 checksKey`)
  }
  assert.match(JAVA, /RESP_OWNER_PREFILL\s*=\s*[\s\S]{0,80}?"QC_JJF"/, 'QC_JJF 必须在责任人预填名单')
  assert.match(JAVA, /private void prefillRespOwner\(/, '缺责任人预填补丁')
  // 建单/首次保存两处都要补(空白草稿分支会直接 return)—— 至少出现两次
  const calls = JAVA.match(/prefillRespOwner\(def, no, user\);/g) || []
  assert.ok(calls.length >= 2, `prefillRespOwner 调用点必须 ≥2(建单 + 保存末尾),当前 ${calls.length}`)
})

test('④ 生产异常分析报告:五处签名各绑独立列(可手填),编制仍绑编制人', () => {
  const keys = sectionsOf('QC_SCY').filter((r) => r.sign === '签名').map((r) => r.signKey)
  assert.deepEqual(keys, ['异常描述签名', '原因分析签名', '改善对策签名', '效果跟踪签名', '品质部意见签名'])
  assert.equal(qcSheetCfgs.QC_SCY.signCells[0].key, '编制人', '底部「编制」仍绑编制人(自动落值)')
  for (const k of keys) {
    assert.match(SQL, new RegExp(`VALUES \\(N'QC_SCY', N'${k}'[\\s\\S]{0,80}?N'header'[\\s\\S]{0,40}?, 1, 0, 0, 1\\)`),
      `迁移必须登记 QC_SCY.${k}(可编辑)`)
  }
})

test('⑤ 试产材料使用申请单:两处责任人独立 + 编制=编制人', () => {
  const cfg = qcSheetCfgs.QC_SCP
  const keys = sectionsOf('QC_SCP').filter((r) => r.sign === '责任人').map((r) => r.signKey)
  assert.deepEqual(keys, ['材料来源描述责任人', '测试结果责任人'])
  assert.equal(cfg.signCells[0].key, '编制人', '编制格必须绑独立列「编制人」')
  assert.doesNotMatch(JAVA, /Map\.entry\("QC_SCP", "责任人"\)/, '编制格不得再绑责任人')
  assert.match(JAVA, /Map\.entry\("QC_SCP", "编制人"\)/, 'QC_DOC_PREPARER 必须登记 QC_SCP=编制人')
  assert.match(JAVA, /PREPARER_CREATOR_PREFILL\s*=\s*[\s\S]{0,160}?"QC_SCP"/, 'QC_SCP 必须在编制格创建人预填名单')
  assert.doesNotMatch(JAVA, /PREPARER_EDITABLE_PANELS =\s*\n?\s*java\.util\.Set\.of\([^)]*"QC_SCP"/,
    'QC_SCP 不得再留在「编制格可改」名单(否则编制人变成可手改)')
  for (const k of keys) {
    assert.match(SQL, new RegExp(`VALUES \\(N'QC_SCP', N'${k}'[\\s\\S]{0,80}?N'header'`), `迁移缺 QC_SCP.${k}`)
  }
})

test('⑥ 部门意见勾选:渲染层真的按 checksKey 绑定(不是只改配置)', () => {
  // 四个面板的部门会签勾选都要有 checksKey(独立结论列,不覆盖意见正文)
  for (const code of ['QC_BHC', 'QC_BHZ', 'QC_JJF', 'QC_SCP']) {
    const subs = deptSubs(code).filter((s) => s.checks)
    assert.ok(subs.length > 0, `${code} 没有部门会签勾选可测`)
    for (const sub of subs) {
      assert.ok(sub.checksKey, `${code}「${sub.label || sub.key}」的勾选缺 checksKey`)
      assert.notEqual(sub.checksKey, sub.key, `${code}「${sub.label || sub.key}」勾选值不得写进意见正文列`)
    }
  }
  // DocSheet:值走 head[sub.checksKey]、点击走 setCheck、勾选态用 ☑、未配置时保持装饰态
  assert.match(VUE, /sub\.checksKey && head\[sub\.checksKey\] === o/, 'DocSheet 必须回显勾选态')
  assert.match(VUE, /@click="sub\.checksKey && setCheck\(sub\.checksKey, o\)"/, 'DocSheet 必须可点击勾选')
  assert.match(VUE, /class="q-checks" :class="\{ deco: !sub\.checksKey \}"/, '未配 checksKey 的旧面板保持装饰态')
  // 结论列必须落库(否则点了保存就丢)
  for (const k of ['产品开发部性能意见结论', '产品开发部工艺意见结论', '销售部意见结论',
    '研发部意见结论', '产品开发部意见结论', '品质部意见结论']) {
    assert.ok(SQL.includes(`N'${k}'`), `迁移缺结论列 ${k}`)
  }
})

test('⑦ 迁移纪律:两账套可跑、幂等、带译名与中文注明', () => {
  assert.match(SQL, /IF COL_LENGTH\(N'dbo\.qc_\w+', N'[^']+'\) IS NULL/, '加列必须 IF COL_LENGTH 判空(幂等)')
  assert.match(SQL, /IF NOT EXISTS \(SELECT 1 FROM yj_field WHERE panel_code/, '字段登记必须判重')
  assert.match(SQL, /sp_addextendedproperty N'MS_Description'/, '新列必须写中文注明')
  assert.match(SQL, /INSERT INTO yj_translation \(scope, ref_key, locale, text, source\)/, '新字段必须有译名(AGENTS §2.1)')
  assert.match(SQL, /RAISERROR\(N'\[PASS\]/, '脚本必须带自检')
  const MIG = readFileSync(new URL('../../../../tools/db-migrations.txt', import.meta.url), 'utf8')
  assert.ok(MIG.includes('migrate-qc-sign-per-section-20261201.sql'), '迁移必须登记进 db-migrations.txt')
})
