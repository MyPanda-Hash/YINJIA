import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import {
  RAIL_STATUS_TABS, railTabsOf, railDefaultTab,
  ORDER_TAB_PANELS, INSPECTION_TAB_PANELS, PENDING_TAB_PANELS,
} from './railStatusTabs.js'

/**
 * railStatusTabs.test.js — 左栏状态页签的登记口径(2026-12-04)
 *
 * 钉住三件事:
 *   ① 检验单族仍是三键 未完成/已完成/全部(2026-11-10~13 的交付,不许被订单口径改掉);
 *   ② 订单族(采购订单/销售订单/供应商采购打印)只有**两段** 未完成/全部 ——
 *      用户口径:「采购订单和销售订单要做成已完成和已审核的过滤。因为他们是拉取的已审核的数据」,
 *      追问确认「已完成塞进全部」「草稿默认看不见,只在全部里」;
 *   ③ 默认页签 = 登记表首项 ⇒ 订单进页面默认停在「未完成」(草稿/已完成都不出现);
 *      并且前端这份名单与后端 QueryService 的 STATUS_TAB_PANELS / ORDER_TODO_PANELS **不许漂移**
 *      (漂移的后果:前端画了页签、后端不认 ⇒ 点了没反应;或后端认、前端不画 ⇒ 数据被静默筛掉)。
 */

test('检验单族:三键 未完成/已完成/全部,首项 = 未完成', () => {
  for (const code of INSPECTION_TAB_PANELS) {
    const tabs = railTabsOf(code)
    assert.deepEqual(tabs.map((t) => t.key), ['todo', 'done', 'all'], `${code} 页签顺序`)
    assert.deepEqual(tabs.map((t) => t.label), ['未完成', '已完成', '全部'], `${code} 页签文案`)
    assert.equal(railDefaultTab(code), 'todo')
  }
})

test('订单族:只有两段 未完成/全部(已完成塞进全部,没有 done 页签)', () => {
  for (const code of ORDER_TAB_PANELS) {
    const tabs = railTabsOf(code)
    assert.deepEqual(tabs.map((t) => t.key), ['todo', 'all'], `${code} 页签顺序`)
    assert.deepEqual(tabs.map((t) => t.label), ['未完成', '全部'])
    assert.ok(!tabs.some((t) => t.key === 'done'), `${code} 不许有「已完成」页签:已完成的单只在「全部」里`)
    assert.equal(railDefaultTab(code), 'todo', `${code} 默认停在未完成`)
  }
})

test('检验数据记录(QC_INSP_REC):两段 待处理/全部,首项 = 待处理(2026-12-16)', () => {
  for (const code of PENDING_TAB_PANELS) {
    const tabs = railTabsOf(code)
    const legacy = code === 'QC_SELF_INSP_REC'
    assert.deepEqual(tabs.map((t) => t.key), legacy ? ['todo', 'all', 'legacy'] : ['todo', 'all'], `${code} 页签顺序`)
    assert.deepEqual(tabs.map((t) => t.label), legacy ? ['待处理', '全部', '历史制程'] : ['待处理', '全部'], `${code} 页签文案`)
    assert.ok(!tabs.some((t) => t.key === 'done'), `${code} 不提供单独的已完成页签`)
    assert.equal(railDefaultTab(code), 'todo', `${code} 默认停在待处理`)
  }
})

test('未登记页签的面板:空数组 + 默认 all(左栏与改动前完全一致)', () => {
  for (const code of ['', null, undefined, 'PURCHASE_IN', 'QC_INSP', 'QC_BHC', 'RD_PLAN']) {
    assert.deepEqual(railTabsOf(code), [])
    assert.equal(railDefaultTab(code), 'all')
  }
})

test('登记表本身:三个订单面板共用同一份两段页签,三个检验单共用同一份三段页签', () => {
  const o = RAIL_STATUS_TABS.PU_ORDER
  assert.equal(RAIL_STATUS_TABS.SO_ORDER, o)
  assert.equal(RAIL_STATUS_TABS.SUPPLIER_PU_ORDER, o)
  const i = RAIL_STATUS_TABS.QC_PROC_INSP
  assert.equal(RAIL_STATUS_TABS.QC_ASM_INSP, i)
  assert.equal(RAIL_STATUS_TABS.QC_FIRST_INSP, i)
})

/**
 * 前后端名单对齐(守卫):后端 QueryService 里两组面板名单必须与这里逐字一致。
 * 读源文件断言是这类"跨语言同一份名单"唯一可行的守卫(没有共享代码可 import)。
 */
test('前端名单与后端 QueryService 的面板分档名单不许漂移', (t) => {
  // 仓库根 = frontend/ 的上一级;后端源码不在同一检出里(如只打了前端的包)时跳过,别把守卫变成假红
  const url = new URL('../../../backend/src/main/java/com/yinjia/mes/service/QueryService.java', import.meta.url)
  if (!existsSync(url)) return t.skip('后端源码不在当前检出中,跳过名单对齐守卫')
  const java = readFileSync(url, 'utf8')
  const grab = (name) => {
    const m = java.match(new RegExp(name + '\\s*=\\s*\\n?\\s*java\\.util\\.Set\\.of\\(([^)]*)\\)'))
    assert.ok(m, `QueryService 里找不到 ${name} 的定义(改名了?记得同步本测试)`)
    return [...m[1].matchAll(/"([A-Z_]+)"/g)].map((x) => x[1]).sort()
  }
  assert.deepEqual(grab('ORDER_TODO_PANELS'), [...ORDER_TAB_PANELS].sort(),
    '订单族名单漂移:前端 railStatusTabs.ORDER_TAB_PANELS 与后端 ORDER_TODO_PANELS 必须一致')
  assert.deepEqual(grab('STATUS_TAB_PANELS'), [...INSPECTION_TAB_PANELS, ...PENDING_TAB_PANELS].sort(),
    '状态页签名单漂移:前端 INSPECTION_TAB_PANELS + PENDING_TAB_PANELS 与后端 STATUS_TAB_PANELS 必须一致')
})
