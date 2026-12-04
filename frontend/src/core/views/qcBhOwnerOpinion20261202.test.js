/**
 * qcBhOwnerOpinion20261202.test.js —— 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP)三项需求的回归钉子
 *
 * 【用户原话(六条需求里的第 1、2、3 条)】
 *   ① 「新建的出货检验单表头要有客户名称」——否则判不合格自动生成的处理单客户名称是空的;
 *   ② 「表头的责任人不自动带当前用户,自己填写;底部的责任人为当前账号,但是要能修改」;
 *   ③ 「处理意见要能填写;提交审批之后只显示勾选的那一条和后面填的文字」。
 *
 * 【钉住的东西】
 *   · 客户名称:出货检验(功能/表观)两个 head 组装方法都把工单行的客户名称写进表头
 *     (数据源 PLANG_COLS 已 LEFT JOIN dm_kh);手工「选生产工单」那条路(QcProcInspController)
 *     同样 JOIN dm_kh 取客户名;处理单靠 shipInspNgGenerate 的同名字段复制拿到;
 *     手工选「出货检验单号」参照时靠后端 refMap 同名带回(本单 客户名称 可编辑 ⇒ 参与带回);
 *   · 责任人:表头「责任人」= 纯业务值(不预填、提交不刷新、save 照常收);
 *     底部落款第一格 label「责任人」+ key「落款责任人」(独立列,建单预填当前账号姓名、可改);
 *     QC_DOC_PREPARER 登记的是「落款责任人」⇒ 两级审批名单(keySet)不变;
 *   · 处理意见:section 配置 checksNote/checksRoOnly;DocSheet 编辑态 = 4 选项 + 文本域,
 *     只读态 = 只渲染已勾选那一条 + 其后文字;其它面板的 checks 行为一字不动。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')
const BTN = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const AUTO = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/QcInspAutoService.java', import.meta.url), 'utf8')
const CTRL = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/QcProcInspController.java', import.meta.url), 'utf8')
const PANEL_CFG = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PanelConfigService.java', import.meta.url), 'utf8')
const SQL = readFileSync(new URL('../../../../tools/migrate-qc-bh-owner-opinion-20261202.sql', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

const BH = ['QC_BHC', 'QC_BHCP']
const sectionOf = (code, key) => qcSheetCfgs[code].rows.find((r) => r.kind === 'section' && r.key === key)
const headerCells = (code) => (qcSheetCfgs[code].rows || []).flatMap((r) => r.cells || [])

test('① 客户名称:出货检验(功能/表观)表头带客户名称 → 处理单同名复制/参照带回', () => {
  // 数据源:工单行取数已 LEFT JOIN dm_kh 取客户名
  assert.match(AUTO, /LEFT JOIN dbo\.dm_kh dk ON dk\.dm = p\.khdm/, 'PLANG_COLS 必须按 khdm 关联客户档案')
  assert.match(AUTO, /ISNULL\(dk\.mc,N''\) AS 客户名称/, 'PLANG_COLS 必须带回客户名称')
  // 两个 head 组装方法都要写 客户名称(否则新建的出货检验表头是空的)
  // 2026-12-04:功能的报工触发单头 procInspHead 已随报工出单路径删除,现役的是
  //   「建工单即出」的 procInspHeadForRow(表观仍是 asmInspHead);断言改指向现役方法,
  //   钉子本身(客户名称必须落到表头)不变。
  for (const fn of ['procInspHeadForRow', 'asmInspHead']) {
    const re = new RegExp(`private Map<String, Object> ${fn}\\([\\s\\S]*?head\\.put\\("客户名称", custName\\)`)
    assert.match(AUTO, re, `${fn} 必须把工单行客户名称写进表头(需求①的根因)`)
    assert.match(AUTO, new RegExp(`${fn}\\([\\s\\S]*?String custName = str\\(p\\.get\\("客户名称"\\)\\)`),
      `${fn} 的客户名称必须取自工单行 p`)
  }
  // 手工「选生产工单」建制程检验单那条路:JOIN dm_kh 取名并落表头
  assert.match(CTRL, /LEFT JOIN dbo\.dm_kh dk ON dk\.dm = p\.khdm/, 'fromWoLine 必须 JOIN 客户档案')
  assert.match(CTRL, /AS khmc/, 'fromWoLine 必须取 dm_kh.mc')
  assert.match(CTRL, /head\.put\("客户名称", custName\)/, 'fromWoLine 必须把客户名称写进表头')
  // 下游:处理单从上源表头同名复制(已有能力,回归钉子)
  assert.match(BTN, /head\.put\("客户名称", nz\(h\.get\("客户名称"\)\)\)/, 'shipInspNgGenerate 必须同名复制客户名称')
  // 手工选「出货检验单号」时同名带回:refMap 同名字段自动映射(本单 客户名称 可编辑才参与)
  assert.match(PANEL_CFG, /out\.add\(Map\.of\("from", sibling\.label\(\), "to", sibling\.label\(\)\)\)/,
    '参照同名带回的机制必须在(buildRefMap)')
  assert.match(PANEL_CFG, /if \(!sibling\.editable\(\)\) continue;/, '只读回执字段不参与带回 ⇒ 客户名称必须可编辑')
  for (const code of BH) {
    const cell = headerCells(code).find((c) => c.key === '客户名称')
    assert.ok(cell, `${code} 纸面缺「客户名称」格`)
    assert.match(SQL, /WHERE panel_code IN \(N'QC_BHC', N'QC_BHCP'\) AND col_name = N'责任人'/,
      '迁移必须把这两张单的表头「责任人」保持可编辑(客户名称同批不动,但仍需表头可填)')
  }
})

test('② 责任人:表头纯业务值 + 底部独立落款列(两格彻底分开)', () => {
  for (const code of BH) {
    const cells = headerCells(code)
    assert.ok(cells.some((c) => c.key === '责任人'), `${code} 表头「责任人」格必须保留(用户自己填)`)
    const cfg = qcSheetCfgs[code]
    assert.equal(cfg.signCells[0].label, '责任人', `${code} 底部落款第一格印「责任人」`)
    assert.equal(cfg.signCells[0].key, '落款责任人', `${code} 底部落款必须绑独立列「落款责任人」`)
    assert.notEqual(cfg.signCells[0].key, '责任人', `${code} 底部落款不得再绑表头业务格`)
    // 审核 / 批准 两格照旧(审批流落值,别顺手改)
    assert.deepEqual(cfg.signCells.map((c) => c.key), ['落款责任人', '审核人', '审批人'])
  }
  // 自制物料处理单(QC_BHZ)不在本次范围:落款第一格仍绑「责任人」(别误伤)
  assert.equal(qcSheetCfgs.QC_BHZ.signCells[0].key, '责任人', 'QC_BHZ 不在本次范围,不得跟着改')

  // 后端:编制格列名改成落款责任人 ⇒ save 剥离/预填/提交刷值全部作用在落款列上
  assert.match(BTN, /Map\.entry\("QC_BHC", "落款责任人"\)/, 'QC_DOC_PREPARER 必须登记 QC_BHC=落款责任人')
  assert.match(BTN, /Map\.entry\("QC_BHCP", "落款责任人"\)/, 'QC_DOC_PREPARER 必须登记 QC_BHCP=落款责任人')
  for (const code of BH) {
    assert.doesNotMatch(BTN, new RegExp(`Map\\.entry\\("${code}", "责任人"\\)`),
      `${code} 的编制格不得再指向表头业务格「责任人」`)
  }
  // 落款格可手改(仍留在预填型名单)⇒ save 收下用户改的值、提交只在为空时兜底
  const editable = BTN.match(/PREPARER_EDITABLE_PANELS\s*=\s*([\s\S]*?);/)
  assert.ok(editable, '缺 PREPARER_EDITABLE_PANELS')
  for (const code of BH) {
    assert.ok(editable[1].includes(`"${code}"`), `${code} 落款格必须可手改(留在 PREPARER_EDITABLE_PANELS)`)
  }
  assert.match(BTN, /boolean editable = !preparerEditableColOf\(def\.code\(\)\)\.isBlank\(\);/,
    '提交审批必须按编制格类型分流')
  assert.match(BTN, /if \(!editable \|\| signCellOf\(def, no, prep\)\.isBlank\(\)\)/,
    '预填型编制格只能"为空才"兜底写提交人(用户改过的不许被抹掉)')

  // 表头「责任人」不再被预填:它不在责任人预填名单,也不在编制格映射里
  const respOwner = BTN.match(/RESP_OWNER_PREFILL\s*=\s*([\s\S]*?);/)
  assert.ok(respOwner, '缺 RESP_OWNER_PREFILL')
  for (const code of BH) {
    assert.ok(!respOwner[1].includes(`"${code}"`), `${code} 表头「责任人」不得再预填当前用户`)
  }
  // 建单预填走 preparerEditableColOf(= QC_DOC_PREPARER 列的列) ⇒ 落到落款责任人,不是表头责任人
  assert.match(BTN, /String preCol = preparerEditableColOf\(def\.code\(\)\);/, '空白草稿分支缺落款格预填')
  assert.match(BTN, /String preCol2 = preparerEditableColOf\(def\.code\(\)\);/, '保存分支缺落款格预填')
})

test('③ 处理意见:可填写 + 只读态只留勾选项与其后文字', () => {
  for (const code of BH) {
    const row = sectionOf(code, '处理意见')
    assert.ok(row, `${code} 缺「四．不合格品处理意见」章节`)
    assert.deepEqual(row.checks, ['返工达到规定要求', '让步使用', '报废', '筛选合格品留用'],
      `${code} 处理意见仍是四选一`)
    assert.equal(row.checksNote, '处理意见说明', `${code} 处理意见必须带可填写说明列`)
    assert.equal(row.checksNoteMax, 1000, `${code} 说明上限必须与 nvarchar(1000) 对齐`)
    assert.equal(row.checksRoOnly, true, `${code} 只读态必须只渲染已勾选项`)
  }
  // 其它带 checks 的章节不受影响(没有 checksRoOnly ⇒ 行为照旧)
  const others = Object.entries(qcSheetCfgs)
    .flatMap(([code, cfg]) => (cfg.rows || []).filter((r) => r.kind === 'section' && r.checks && r.key !== '处理意见')
      .map((r) => [code, r.key]))
  assert.ok(others.length > 0, '应有其它带 checks 的章节用于验证不误伤')
  for (const [code, key] of others) {
    const row = sectionOf(code, key)
    if (code === 'QC_BHCP') continue // QC_BHCP 展开继承 QC_BHC 的 rows
    assert.notEqual(row.checksRoOnly, true, `${code}「${key}」不得跟着改成只读态只显示勾选项`)
  }
  // 渲染层真的按开关渲染(只改配置不改渲染层 = 白改)
  assert.match(VUE, /v-if="row\.checks && !\(row\.checksRoOnly && !editable\)"/, 'DocSheet 缺 checksRoOnly 开关')
  assert.match(VUE, /v-else-if="row\.checks && row\.checksRoOnly"[\s\S]{0,200}?☑ \{\{ tt\(String\(head\[row\.key\]\)\) \}\}/,
    '只读态必须只渲染已勾选那一条')
  assert.match(VUE, /v-if="row\.checksNote && editable" v-model="head\[row\.checksNote\]"/,
    '编辑态必须有可填写的说明文本域')
  assert.match(VUE, /v-else-if="row\.checksNote && head\[row\.checksNote\]"[\s\S]{0,160}?:field-key="String\(row\.checksNote\)"/,
    '只读态必须回显勾选项后面的文字')
  // 文本域的占位文案要有静态英文包(AGENTS §2.1)
  assert.match(EN, /'补充说明（选填）':/, '新增 UI 文案必须有 en 译名')
})

test('④ 迁移纪律:两账套可跑、幂等、带译名与中文注明', () => {
  assert.match(SQL, /IF COL_LENGTH\(N'dbo\.qc_\w+', N'(落款责任人|处理意见说明)'\) IS NULL/,
    '加列必须 IF COL_LENGTH 判空(幂等)')
  assert.match(SQL, /IF NOT EXISTS \(SELECT 1 FROM yj_field WHERE panel_code/, '字段登记必须判重')
  assert.match(SQL, /sp_addextendedproperty N'MS_Description'/, '新列必须写中文注明(AGENTS §2.2)')
  assert.match(SQL, /INSERT INTO yj_translation \(scope, ref_key, locale, text, source\)/,
    '新字段必须有译名(AGENTS §2.1)')
  assert.match(SQL, /RAISERROR\(N'\[PASS\]/, '脚本必须带自检')
  assert.match(SQL, /UPDATE qc_bhc SET \[落款责任人\] = \[责任人\]/, '存量单底部落款不得凭空变空(回填)')
  for (const code of ['QC_BHC', 'QC_BHCP']) {
    assert.match(SQL, new RegExp(`VALUES \\(N'${code}', N'落款责任人', N'落款责任人', N'文本', N'header', 116, 100, 1, 0, 1, 1\\)`),
      `${code}.落款责任人 必须登记为 hidden=1 + editable=1(只作落款格、但用户能改)`)
    assert.match(SQL, new RegExp(`VALUES \\(N'${code}', N'处理意见说明', N'处理意见说明', N'文本', N'header', 151, 200, 1, 0, 0, 1\\)`),
      `${code}.处理意见说明 必须登记为纸面可填写格`)
  }
})
