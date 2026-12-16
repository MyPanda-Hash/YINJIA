import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { desktopHome } from './desktopHome.js'
import { useTabsStore } from '../stores/tabs.js'

test('无桌面权限且能看采购订单时，登录入口和唯一常驻页签同为采购订单', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const home = desktopHome({ visiblePanels: ['RD_APPROVAL', 'PU_ORDER'] })
  assert.deepEqual(home, { path: '/panelx/list/PU_ORDER', title: '采购订单' })
  tabs.setAccountHome(home)
  tabs.open({ title: '立项申请', path: '/panelx/list/RD_APPROVAL' })
  tabs.closeAll()
  assert.deepEqual(tabs.tabs, [{ ...home, affix: true }])
  assert.equal(tabs.active, home.path)
  tabs.setAccountHome(desktopHome({ visiblePanels: ['DASHBOARD', 'PU_ORDER'] }))
  assert.deepEqual(tabs.tabs.map(t => t.path), ['/dashboard'])
  assert.equal(tabs.active, '/dashboard')
})

test('尊重桌面、供应商和角色授权，不把无采购权限的账号送到采购页', () => {
  assert.equal(desktopHome({ isAdmin: true }), null)
  assert.equal(desktopHome({ supplierCode: 'supplier', visiblePanels: ['PU_ORDER'] }), null)
  assert.equal(desktopHome({ visiblePanels: ['RD_APPROVAL'] }).path, '/panelx/list/RD_APPROVAL')
  assert.equal(desktopHome({ visiblePanels: ['WO_BOM_SHEET'] }).path, '/prod/plan/woBomSheet')
  const override = [{ path: '/panelx/list/PU_ORDER', panelCode: 'PU_ORDER', title: '采购工作台' }]
  assert.equal(desktopHome({ visiblePanels: ['PU_ORDER'] }, override).title, '采购工作台')
})

test('空权限和全部隐藏的账号停在提示页，关闭全部页签也不打开桌面', () => {
  setActivePinia(createPinia())
  const tabs = useTabsStore()
  const empty = { path: '/no-menu', title: '暂无可用菜单' }
  assert.deepEqual(desktopHome({ visiblePanels: [] }), empty)
  assert.deepEqual(desktopHome({ visiblePanels: ['PU_ORDER'] }, []), empty)
  tabs.setAccountHome(empty)
  tabs.closeAll()
  assert.deepEqual(tabs.tabs, [{ ...empty, affix: true }])
  assert.equal(tabs.active, empty.path)
})
