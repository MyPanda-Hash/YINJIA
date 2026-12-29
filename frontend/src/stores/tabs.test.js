/**
 * 页签身份键(tabKey)单测 —— 2026-11-11「页签名字反复横跳」的防线。
 *
 * 现场:PanelxList 补页签时传了 route.fullPath(?code=/?docNo=),页签 path 与菜单那条不同 ⇒
 *   · tabs.open 去不了重 ⇒ 页签栏出现两个同名页签;
 *   · 面板"按自己的路径找页签改标题"找不到/找错 ⇒ 显示的名字与内容对不上。
 * 规则:身份只取路径,query 一律剥掉(path 里带 ?/# 也一并剥)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { tabKey } from './tabs.js'

test('tabKey:剥掉 query / hash,只留路径', () => {
  assert.equal(tabKey('/panelx/list/SO_ORDER'), '/panelx/list/SO_ORDER')
  assert.equal(tabKey('/panelx/list/SO_ORDER?code=SO-0001'), '/panelx/list/SO_ORDER')
  assert.equal(tabKey('/panelx/list/PU_ORDER?docNo=YJ-1&focus=2'), '/panelx/list/PU_ORDER')
  assert.equal(tabKey('/panelx/list/SO_ORDER#detail'), '/panelx/list/SO_ORDER')
  assert.equal(tabKey('/panelx/list/SO_ORDER?code=x#detail'), '/panelx/list/SO_ORDER')
})

test('tabKey:空值不抛异常(菜单/路由偶发 undefined 时不至于把页签搞崩)', () => {
  assert.equal(tabKey(undefined), '')
  assert.equal(tabKey(null), '')
  assert.equal(tabKey(''), '')
})

/**
 * 首页页签不变量(2026-11-30 用户报障「明明已经到桌面了,上面还是显示是退料单」)。
 *
 * 两条防线:
 *   ① 谁也不能把首页那条页签**改名**(以前 tabs.open 只按 path 认页签,传个面板标题就能改掉);
 *   ② 首页页签**不在列表里时自动补回**(否则桌面变成一条"名字来自面板"的普通页签,
 *      页签栏看起来就停在上一张单上)。
 */
import { createPinia, setActivePinia } from 'pinia'
import { useTabsStore } from './tabs.js'
import { isMobileMode, MOBILE_HOME } from '../business/mobileMode.js'

test('地址直达的独立表单和工单草稿能从页签返回，关闭其他页签也保留目标', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const form = { path: '/panelx/form/PU_ORDER', params: { panelCode: 'PU_ORDER' }, meta: { title: '表单' }, query: { code: 'PO1' } }
  const draft = { path: '/prod/plan/workOrderCreate', params: {}, meta: { code: 'workOrderCreate', title: '新增生产工单' }, query: { draftId: '17', kind: '临时' } }
  tabs.activateRoute(form)
  tabs.activateRoute(draft)
  assert.deepEqual(tabs.locationFor(form.path), { path: form.path, query: form.query })
  tabs.closeOthers(draft.path)
  assert.deepEqual(tabs.locationFor(draft.path), { path: draft.path, query: draft.query })
  tabs.sync({ path: draft.path, query: { draftId: '18' } })
  assert.deepEqual(tabs.locationFor(draft.path).query, { draftId: '18' })
})

test('返回打开的面板不重放新增动作，直达单号仍可用', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const route = { path: '/panelx/list/PU_ORDER', params: { panelCode: 'PU_ORDER' }, meta: {}, query: { new: '1', docNo: 'PO2' } }
  tabs.activateRoute(route)
  assert.deepEqual(tabs.locationFor(route.path).query, { docNo: 'PO2' })
  assert.equal(route.query.new, '1')
})

/** 当前端的首页(桌面 = 我的桌面 / 手机 = 手机扫码),与 stores/tabs.js 的 homeTab() 同口径 */
function homeOf() {
  return isMobileMode() ? { title: '手机扫码', path: MOBILE_HOME } : { title: '我的桌面', path: '/dashboard' }
}

test('首页页签不许被面板标题改名(open 传 path=/dashboard + 面板名)', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const home = homeOf()
  tabs.open({ path: home.path, title: '暂收退料单' })
  const t = tabs.tabs.find((x) => x.path === home.path)
  assert.ok(t, '首页页签必须还在')
  assert.equal(t.title, home.title, '标题以 homeTab() 为准,不能被面板名覆盖')
  assert.equal(t.affix, true, '仍然常驻、不可关闭')
  assert.equal(tabs.active, home.path)
})

test('首页页签丢了(只剩一条面板页签)时,setActive(首页) 会自动补回且排在第一位', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const home = homeOf()
  // 模拟现场那种损坏状态:页签列表只剩一条面板页签,active 也指着它
  tabs.tabs = [{ title: '暂收退料单', path: '/panelx/list/QC_RETURN', query: {}, affix: false }]
  tabs.active = '/panelx/list/QC_RETURN'
  tabs.setActive(home.path) // 路由已经到桌面 ⇒ PortalLayout 会调它
  assert.equal(tabs.tabs[0].path, home.path, '首页页签补回第一位')
  assert.equal(tabs.tabs[0].title, home.title)
  assert.equal(tabs.tabs[0].affix, true)
  assert.equal(tabs.active, home.path, '活动页签跟着到桌面')
  assert.ok(tabs.tabs.some((t) => t.path === '/panelx/list/QC_RETURN'), '原来的面板页签不该被删掉')
})

test('首页页签不可关闭:close/closeOthers/closeAll 之后它都在', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const home = homeOf()
  tabs.open({ title: '暂收退料单', path: '/panelx/list/QC_RETURN' })
  tabs.close(home.path)
  assert.ok(tabs.tabs.some((t) => t.path === home.path), 'close(首页) 不生效')

  tabs.closeOthers('/panelx/list/QC_RETURN')
  assert.deepEqual(tabs.tabs.map((t) => t.path), [home.path, '/panelx/list/QC_RETURN'], '关闭其他后 首页 + 本页签')

  tabs.closeAll()
  assert.deepEqual(tabs.tabs.map((t) => t.path), [home.path])
  assert.equal(tabs.active, home.path)
})
