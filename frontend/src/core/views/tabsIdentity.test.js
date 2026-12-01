/**
 * tabsIdentity.test.js —— 页签身份只能按「本实例的路径」找,不能按全局 route 找(2026-11-30)
 *
 * 用户报障:「打开单据多了以后,会出现名字乱跳的情况,一直在入库和暂收单之间跳动」
 * (截图里还有两条同名的「送料暂收单」)。
 *
 * 根因:`useRoute()` 返回**全局当前路由**,而 keep-alive 里同时活着好几个 PanelxList 实例:
 *   · `loadCrg()` 用 `tabs.tabs.find(x => x.path === route.path)` + 本实例的 panelName 改标题
 *     ⇒ 后台实例一次加载就把"当前打开的那张单"改成自己的名字(入库↔暂收单互相盖);
 *   · `tabs.close(route.path)` 同理会关掉/替换**别人的**页签。
 * 口径(与 PanelxForm 自 2026-11-11 起的 ownPath 一致):一律用本实例挂载时快照的路径。
 *
 * 本文件是**源码守卫**(这些是 keep-alive 时序问题,单测跑不出真实组件栈,只能钉住写法)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const list = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const form = readFileSync(new URL('./PanelxForm.vue', import.meta.url), 'utf8')

test('PanelxList:有自己承载路径的快照 + isFrontPage(不再借全局 route 认自己)', () => {
  assert.match(list, /const ownPath = ref\(String\(route\.path \|\| ''\)\)/, '要有 ownPath 挂载快照')
  assert.match(list, /function isFrontPage\(\) \{\s*return !ownPath\.value \|\| route\.path === ownPath\.value/,
    'isFrontPage 用 ownPath 比较')
})

test('标题同步只改**本实例**那条页签(loadCrg 里不再按 route.path 找页签)', () => {
  const i = list.indexOf('async function loadCrg()')
  assert.ok(i > 0, '找不到 loadCrg()')
  const seg = list.slice(i, i + 2600)
  assert.match(seg, /if \(isFrontPage\(\)\) \{\s*const curTab = tabs\.tabs\.find\(\(x\) => x\.path === ownPath\.value\)/,
    'loadCrg 必须「前台才改 + 按 ownPath 找」')
  assert.ok(!/x\.path === route\.path/.test(seg), 'loadCrg 里不许再出现 x.path === route.path')
})

test('任何地方都不许按全局 route 找页签/关页签', () => {
  for (const [name, src] of [['PanelxList.vue', list], ['PanelxForm.vue', form]]) {
    assert.ok(!/\.path === route\.path/.test(src), `${name} 里出现「按 route.path 找页签」`)
    assert.ok(!/close\(route\.path\)/.test(src), `${name} 里出现「用 route.path 关页签」`)
    assert.ok(!/restoreCurrentTab[\s\S]{0,200}route\.fullPath/.test(src), `${name} 的补页签不许用 route.fullPath`)
  }
})

test('关页签一律用 ownPath(源页签被目标面板替换的 10+ 处也一样)', () => {
  const closes = [...list.matchAll(/tabs\.close\(([^)]*)\)/g)].map((m) => m[1].trim())
  assert.ok(closes.length >= 5, `应该有多处关页签调用,实际 ${closes.length}`)
  for (const arg of closes) {
    assert.ok(arg === 'ownPath.value' || arg === 'path', `关页签用了非本实例路径:${arg}`)
  }
  const formCloses = [...form.matchAll(/tabsStore\.close\(([^)]*)\)/g)].map((m) => m[1].trim())
  for (const arg of formCloses) {
    assert.ok(arg === 'ownPath.value', `PanelxForm 关页签用了非本实例路径:${arg}`)
  }
})
