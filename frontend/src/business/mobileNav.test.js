/**
 * mobileNav.test.js — 手机端导航纯逻辑单测(2026-12-02)
 *
 * 用户口径:「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
 *   并且每个面版的导航加入图标,方便工人操作。」
 *
 * 这里钉住三件事(改菜单/改手机端排版时最容易踩的地方):
 *   ① 手机端**只留**「手机扫码」这一支 —— 别的模块(研发/采购/财务…)一律不出现;
 *   ② 分组与顺序 = 菜单真源,面板平铺成「分组 → 面板」,每块都在;
 *   ③ **每个面板都有图标** —— 缺 icon 时界面会退化成默认 'Grid',工人就认不出来了。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { menuTree, filterMenuTree } from './menus.js'
import { MOBILE_MENU_CODE, mobileNavTree, mobileSections } from './mobileNav.js'

const mobileRoot = menuTree.find((n) => n.code === MOBILE_MENU_CODE)

test('菜单里确有「手机扫码」这一支,且没有改 code(改了这一支就找不到了)', () => {
  assert.ok(mobileRoot, '业务(mobileNav)按 code=mobileScan 认这一支')
  assert.equal(mobileRoot.title, '手机扫码')
  assert.ok(mobileRoot.icon, '一级目录自己也要有图标(手机扫码首页标题用)')
})

test('mobileNavTree:只留手机扫码,别的模块整支丢弃', () => {
  const out = mobileNavTree(menuTree)
  assert.equal(out.length, 1, '手机端只允许一个一级目录')
  assert.equal(out[0].code, MOBILE_MENU_CODE)
  // 反面证据:整棵菜单里确实还有别的模块 —— 不能因为"反正只有一支"就放过这个断言
  assert.ok(menuTree.some((n) => n.code !== MOBILE_MENU_CODE), '基线菜单应含多个一级目录')
  assert.ok(!out.some((n) => n.code === 'rd'), '研发管理不能出现在手机端导航里')
})

test('mobileNavTree:树里没有这一支时返回空数组,不回落整棵树', () => {
  const noMobile = menuTree.filter((n) => n.code !== MOBILE_MENU_CODE)
  assert.deepEqual(mobileNavTree(noMobile), [], '否则等于把全部模块塞回工人手机')
  assert.deepEqual(mobileNavTree(null), [])
})

test('mobileSections:四个分组,顺序与菜单一致', () => {
  const secs = mobileSections(mobileNavTree(menuTree))
  // 2026-12-05:第三组「自制料制程拍照」(与实验室记录同一套骨架,对象是 RD_SELFMADE 制程记录)
  assert.deepEqual(secs.map((s) => s.title), ['生产扫码登记', '实验室记录手机登记', '自制料制程拍照', '成型品质'])
  assert.deepEqual(secs.map((s) => s.code), ['prodScanReg', 'labMobile', 'selfmadePhoto', 'mobileMoldQuality'])
})

test('mobileSections:面板清单 = 菜单真源(不缺、不多、顺序不变)', () => {
  const secs = mobileSections(mobileNavTree(menuTree))
  const flat = secs.flatMap((s) => s.items)
  // 与 menus.js 里「手机扫码」这一支的叶子逐项对齐
  const bom = flat.filter(m => m.code === 'mobileWoBomSheet')
  assert.equal(bom.length, 1)
  assert.equal(bom[0].panelCode, 'MOBILE_WO_BOM_SHEET')
  assert.equal(bom[0].path, '/panelx/list/MOBILE_WO_BOM_SHEET')
  const expected = []
  for (const g of mobileRoot.children || []) {
    for (const leaf of g.children || []) expected.push(leaf.code)
  }
  assert.deepEqual(flat.map((m) => m.code), expected)
  assert.equal(flat.length, 22)
  assert.deepEqual(flat.filter(m => m.code === 'mobileFirstInsp' || m.code === 'mobileLinePatrol')
    .map(m => m.panelCode), ['MOBILE_FIRST_INSP', 'MOBILE_LINE_PATROL'])
  assert.ok(flat.every((m) => m.path && m.path.startsWith('/')), '每块都得能跳转')
})

test('mobileSections:每个面板都有图标(工人靠图标认面板)', () => {
  const secs = mobileSections(mobileNavTree(menuTree))
  const missing = secs.flatMap((s) => s.items).filter((m) => !m.icon).map((m) => m.title)
  assert.deepEqual(missing, [], `这些面板缺图标:${missing.join(' / ')}`)
  assert.ok(secs.every((s) => s.icon), '分组标题也要有图标')
})

test('mobileSections:也接受直接传「手机扫码」节点(左栏拿到的是数组,首页也是)', () => {
  const byNode = mobileSections(mobileRoot)
  const byTree = mobileSections(mobileNavTree(menuTree))
  assert.deepEqual(byNode.map((s) => s.code), byTree.map((s) => s.code))
})

test('mobileSections:按权限过滤后只剩授权的面板(与左栏/守卫同源)', () => {
  // 只给「生产领料 + 工序报工」两张的查看权
  const visible = ['MOBILE_PICK', 'MOBILE_REPORT']
  const filtered = filterMenuTree(menuTree, visible, false, {})
  const secs = mobileSections(mobileNavTree(filtered))
  const flat = secs.flatMap((s) => s.items)
  assert.deepEqual(flat.map((m) => m.panelCode), visible)
  assert.deepEqual(secs.map((s) => s.code), ['prodScanReg'], '实验室记录整组无权 ⇒ 整个小标题都不出现')
})

test('mobileSections:一张都没授权时返回空(首页给"请联系管理员授权"的空态)', () => {
  const filtered = filterMenuTree(menuTree, [], false, {})
  assert.deepEqual(mobileSections(mobileNavTree(filtered)), [])
})

test('手机扫码每个入口单独授权，单选只出现对应入口，电脑权限不带出手机菜单', () => {
  const pages = tree => mobileSections(mobileNavTree(tree)).flatMap(g => g.items)
  const mobile = pages(menuTree)
  for (const item of mobile) {
    const allowed = pages(filterMenuTree(menuTree, [item.panelCode], false))
    assert.deepEqual(allowed.map(m => m.path), [item.path])
  }
  const desktop = ['OTHER_OUT', 'MATERIAL_RET', 'WO_BOM_SHEET', 'RD_SPIKE_WATER', 'RD_EQUIP_USE',
    'RD_INSTR_USE', 'RD_SELFMADE', 'QC_FIRST_INSP', 'QC_LINE_PATROL']
  assert.deepEqual(pages(filterMenuTree(menuTree, desktop, false)), [])
})
