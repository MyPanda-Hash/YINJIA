import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventListeners, setMaxListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { compile, computed, createRenderer, h, nextTick, onUnmounted, reactive } from 'vue'
import { createPinia } from 'pinia'
import { useTabsStore } from '../stores/tabs.js'
import { usePanelEvents } from '../core/views/usePanelEvents.js'

const source = file => readFileSync(new URL(file, import.meta.url), 'utf8')

// 运行实际布局中的缓存模板，用最小渲染器检查生命周期，避免仅检查模板字面量。
function renderer() {
  const createElement = () => ({ children: [] })
  function remove(node) {
    if (!node.parent) return
    node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
  }
  return createRenderer({
    createElement, createText: createElement, createComment: createElement,
    insert(node, parent, anchor) {
      remove(node)
      const pos = anchor ? parent.children.indexOf(anchor) : parent.children.length
      parent.children.splice(pos, 0, node)
      node.parent = parent
    },
    remove, parentNode: n => n.parent, nextSibling: n => n.parent?.children[n.parent.children.indexOf(n) + 1],
    setText() {}, setElementText() {}, patchProp() {},
  })
}

test('打开超过 20 个同类页签仍保留草稿，后台关签和前台关签仅释放目标页', async t => {
  const layout = source('./PortalLayout.vue')
  const template = layout.match(/<keep-alive v-for=[\s\S]*?<\/keep-alive>/)[0]
  const render = compile(template)
  const tabs = useTabsStore(createPinia())
  const route = reactive({ path: '/dashboard' })
  const init = layout.match(/const cachedPaths = computed\([\s\S]*?\n\}\)/)[0]
  const paths = Function('tabs', 'route', 'computed', init + '; return cachedPaths')(tabs, route, computed)
  const drafts = new Map()
  const noop = () => {}
  let observers = 0
  globalThis.window = new EventTarget()
  setMaxListeners(23, window) // 每个仍打开的业务页都要保护浏览器刷新
  class BeforeUnloadEvent extends Event { returnValue = '' }
  globalThis.document = Object.assign(new EventTarget(), { body: { classList: { remove: noop } } })
  const Component = {
    setup() {
      const path = route.path
      const state = { value: '' }
      drafts.set(path, state)
      onUnmounted(() => drafts.delete(path))
      if (path !== '/dashboard') usePanelEvents({
        hasUnsavedChanges: () => !!state.value, closeFilterPanel: () => {}, closeToolbarMenus: () => {},
        onBeforePrintDoc: () => {}, onAfterPrintDoc: () => {}, onDocPrintKey: () => {}, measureDetailW: () => {},
        startMeasuring() { observers++ }, stopMeasuring() { observers-- },
      })
      return () => h('div')
    },
  }
  const app = renderer().createApp({
    render() { return render({ cachedPaths: paths.value, route, Component }, []) },
  })
  t.after(() => {
    app.unmount()
    delete globalThis.window
    delete globalThis.document
  })
  app.mount({ children: [] })
  const go = async path => {
    tabs.open({ path })
    route.path = path
    await nextTick()
  }
  await go('/a')
  drafts.get('/a').value = '未保存的备注'
  for (let i = 0; i < 22; i++) await go('/b' + i)
  assert.equal(observers, 1)
  assert.equal(getEventListeners(window, 'keydown').length, 1)
  assert.equal(getEventListeners(document, 'click').length, 2)
  assert.equal(getEventListeners(window, 'beforeunload').length, 23)
  assert.equal(window.dispatchEvent(new BeforeUnloadEvent('beforeunload', { cancelable: true })), false)
  await go('/a')
  assert.equal(drafts.get('/a').value, '未保存的备注')
  tabs.close('/b0')
  await nextTick()
  assert.ok(!drafts.has('/b0'))
  tabs.close('/a')
  await nextTick()
  assert.ok(drafts.has('/a'), '导航完成前保持当前页面')
  route.path = '/dashboard'
  tabs.closeAll()
  await nextTick()
  assert.deepEqual([...drafts.keys()], ['/dashboard'])
  assert.equal(observers, 0)
  for (const type of ['beforeunload', 'keydown', 'resize', 'beforeprint', 'afterprint']) {
    assert.equal(getEventListeners(window, type).length, 0, type)
  }
  assert.equal(getEventListeners(document, 'click').length, 0)
  await go('/a')
  assert.equal(drafts.get('/a').value, '')
})

test('批量关闭遇到取消或保存失败时停止，不绕过后续页签确认', async () => {
  const bar = source('./TabsBar.vue')
  assert.match(bar, /@click="closeAllGuarded"/)
  const batch = bar.match(/async function closeBatch\(keepPath\) [\s\S]*?\n\}/)[0]
  for (const keep of [undefined, '/c']) {
    const tabs = useTabsStore(createPinia())
    for (const path of ['/a', '/b', '/c']) tabs.open({ path })
    const ask = []
    const close = Function('tabs', 'confirmCloseIfDirty', batch + ';return closeBatch')(
      tabs, async path => { ask.push(path); return path !== '/b' })
    await close(keep)
    assert.deepEqual(ask, ['/a', '/b'])
    assert.deepEqual(tabs.tabs.map(t => t.path), ['/dashboard', '/a', '/b', '/c'])
  }
})
