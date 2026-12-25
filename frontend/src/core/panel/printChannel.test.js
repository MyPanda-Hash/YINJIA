/**
 * printChannel.test.js — 页面内打印通道单测(2026-10-20)
 *
 * 钉死的三件事(都是现场事故的直接教训):
 *  ① HTML 走 window.print()，PDF 只打印离屏 iframe。mock 不提供 window.open。
 *  ② 打印层挂到 body 末尾、内容原样(含自带 <style>/@page),屏幕上不可见由 CSS 保证(这里只看挂载);
 *  ③ 打完(afterprint)整层摘掉 + document.title 还原;**连打两次不会叠两层**(上一次先被清掉)。
 * 运行:npm test(node --test);mock document/body,不起浏览器。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const state = { printed: 0, listeners: {}, title: 'MES 原页面' }
function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', style: {},
    children: [], parent: null,
    appendChild(child) { child.parent = this; this.children.push(child); return child },
    remove() {
      const p = this.parent
      if (!p) return
      const i = p.children.indexOf(this)
      if (i >= 0) p.children.splice(i, 1)
      this.parent = null
    },
  }
}
const head = makeEl('head')
const body = makeEl('body')
const byId = (id) => [...body.children, ...head.children].find((c) => c.id === id) || null
globalThis.document = {
  get title() { return state.title },
  set title(v) { state.title = v },
  head, body,
  createElement: makeEl,
  getElementById: byId,
}
globalThis.window = {
  // ⚠ 只有 print / 事件;没有 open(用了就是 TypeError ⇒ 单测失败)
  print() { state.printed++ },
  addEventListener(type, fn) { state.listeners[type] = fn },
  removeEventListener(type, fn) { if (state.listeners[type] === fn) delete state.listeners[type] },
}
globalThis.requestAnimationFrame = (cb) => { cb(); return 1 }

const { printInPage, isPrintHostMounted, PRINT_HOST_ID } = await import('./printChannel.js')

/** 模拟浏览器打完(关掉打印对话框)后触发 afterprint */
const fireAfterPrint = () => state.listeners.afterprint?.()

test('打印一次:挂层 → window.print() → afterprint 摘层并还原标题', () => {
  const tpl = '<style>@page{size:75mm 100mm;margin:0}</style><div class="card">卡面</div>'
  const ok = printInPage('产品标识卡', tpl)
  assert.equal(ok, true)
  assert.equal(state.printed, 1, '应调用一次 window.print()')
  assert.equal(isPrintHostMounted(), true, '打印层已挂到 body')
  assert.equal(byId(PRINT_HOST_ID).innerHTML, tpl, '卡面 HTML 原样注入(含自带 @page)')
  assert.equal(byId('yj-print-host-css') !== null, true, '打印期 CSS 已挂到 head')
  assert.equal(state.title, '产品标识卡', '打印期间标题=标签名(另存 PDF 的默认文件名)')

  fireAfterPrint()
  assert.equal(isPrintHostMounted(), false, 'afterprint 后打印层应被摘掉')
  assert.equal(byId('yj-print-host-css'), null, '打印期 CSS 也应摘掉')
  assert.equal(state.title, 'MES 原页面', '标题应还原')
})

test('连打两次:上一次的层先被清掉,页面上始终只有一层(不叠加)', () => {
  printInPage('第一次', '<div class="card">A</div>')
  // 浏览器没触发 afterprint(用户直接关掉弹窗/打印卡住)就再打一次
  delete state.listeners.afterprint
  printInPage('第二次', '<div class="card">B</div>')
  const hosts = body.children.filter((c) => c.id === PRINT_HOST_ID)
  assert.equal(hosts.length, 1, 'body 里不得叠加两个打印层')
  assert.ok(hosts[0].innerHTML.includes('B'), '后一次的内容生效')
  const css = head.children.filter((c) => c.id === 'yj-print-host-css')
  assert.equal(css.length, 1, 'CSS 也只有一份')
  assert.equal(state.printed, 3, '每次打印各调一次 window.print()')
  fireAfterPrint()
  assert.equal(isPrintHostMounted(), false)
})

test('空内容也能走通(不抛错);title 为空时不改标题', () => {
  const before = state.title
  assert.equal(printInPage('', '<div>只有一行</div>'), true)
  assert.equal(state.title, before, 'title 传空 = 不改页面标题')
  fireAfterPrint()
})

/**
 * 纸型/方向(2026-12-09):用户口径「要能适应打印机自动调节横着打还是竖着打」。
 * 浏览器读不到打印机纸型 ⇒ 由 `opts.paper` 显式声明;注入位置**必须在打印层内部**,
 * 挂 head 会被模板自带的 `@page{size:A4…}` 盖掉(同级规则后写者胜)。
 */
test('纸型:opts.paper 把 @page 注入打印层内部,不进 head', () => {
  const tpl = '<style>@page{size:A4 portrait;margin:10mm}</style><div>单</div>'
  printInPage('送货单', tpl, { paper: 'A4L' })
  const ps = byId(PRINT_HOST_ID).children.find((c) => c.id === 'yj-print-paper')
  assert.ok(ps, '打印层里要有纸型样式')
  assert.match(ps.textContent, /size:A4 landscape/, 'A4 横向')
  assert.equal(byId('yj-print-paper'), null, '纸型样式不能挂 head(否则被模板 @page 盖掉)')
  fireAfterPrint()
})

test('纸型:auto = size:auto(跟随打印机默认纸);基线样式对所有版式生效', () => {
  printInPage('送货单', '<div>单</div>', { paper: 'auto' })
  const ps = byId(PRINT_HOST_ID).children.find((c) => c.id === 'yj-print-paper')
  // 模板自己声明了 A4,不写 size:auto 盖不掉 ⇒ "自动"会退化成 A4
  assert.match(ps.textContent, /size:auto/, '自动 = 不跟打印机抢纸型')
  const css = byId('yj-print-host-css').textContent
  assert.match(css, /border-color:#000!important/, '表格线一律纯黑(浅灰在低分辨率机上会糊成灰)')
  assert.match(css, /print-color-adjust:exact/, '背景色强制打印(否则表头灰底全丢)')
  fireAfterPrint()
})

const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
function mockViewer(frame) {
  const viewer = new EventTarget()
  viewer.print = () => { viewer.calls++ }
  viewer.calls = 0
  frame.contentWindow = viewer
  return viewer
}

test('PDF 只打印本页阅读器一次，afterprint 后释放 URL，不修改父页标题或样式', (t) => {
  const revoke = t.mock.method(URL, 'revokeObjectURL')
  const before = state.printed
  let done = 0
  assert.equal(printInPage('PDF', '', { pdf, paper: 'A4L', onDone: () => done++ }), true)
  const frame = byId(PRINT_HOST_ID)
  assert.equal(frame.tagName, 'IFRAME')
  assert.match(frame.style.cssText, /left:-\d+px/)
  assert.match(frame.src, /^blob:/)
  assert.equal(head.children.length, 0)
  assert.equal(state.title, 'MES 原页面')
  const viewer = mockViewer(frame)
  const load = frame.onload
  assert.equal(viewer.calls, 0)
  load()
  load()
  assert.equal(viewer.calls, 1)
  assert.equal(state.printed, before)
  assert.equal(done, 0)
  viewer.dispatchEvent(new Event('afterprint'))
  fireAfterPrint()
  assert.equal(done, 1)
  assert.equal(isPrintHostMounted(), false)
  assert.deepEqual(revoke.mock.calls.map(c => c.arguments), [[frame.src]])
})

test('HTML → PDF → HTML 连打，过期的帧和加载回调不能启动打印或移除当前任务', (t) => {
  const before = state.printed
  const raf = t.mock.method(globalThis, 'requestAnimationFrame', () => 1)
  printInPage('原单据', '<div>A</div>')
  printInPage('PDF', '', { pdf })
  assert.equal(state.title, 'MES 原页面')
  assert.equal(head.children.length, 0)
  raf.mock.calls[0].arguments[0]()
  assert.equal(state.printed, before)
  const frame = byId(PRINT_HOST_ID)
  const viewer = mockViewer(frame)
  const { onload, onerror } = frame
  printInPage('新单据', '<div>B</div>')
  onload()
  onerror()
  assert.equal(viewer.calls, 0)
  assert.equal(byId(PRINT_HOST_ID).innerHTML, '<div>B</div>')
  raf.mock.calls[1].arguments[0]()
  assert.equal(state.printed, before + 1)
  fireAfterPrint()
  assert.equal(state.title, 'MES 原页面')
})

test('PDF 加载失败或超时均清理一次，迟到的 load 不再打印', (t) => {
  const timer = t.mock.method(globalThis, 'setTimeout', () => 1)
  const revoke = t.mock.method(URL, 'revokeObjectURL')
  const before = state.printed
  for (const fail of ['error', 'timeout']) {
    let done = 0
    printInPage('PDF', '', { pdf, onDone: () => done++ })
    const frame = byId(PRINT_HOST_ID)
    const viewer = mockViewer(frame)
    const load = frame.onload
    if (fail === 'error') frame.onerror()
    timer.mock.calls.at(-1).arguments[0]()
    load()
    assert.equal(done, 1)
    assert.equal(isPrintHostMounted(), false)
    assert.equal(viewer.calls, 0)
    assert.equal(state.printed, before)
  }
  assert.equal(revoke.mock.callCount(), 2)
})

test('阅读器禁用或 PDF 无效时直接拒绝，不挂载也不回退到 HTML', (t) => {
  const before = state.printed
  const create = t.mock.method(URL, 'createObjectURL')
  assert.equal(printInPage('无效', 'HTML', { pdf: new Blob(['text']) }), false)
  t.mock.getter(globalThis, 'navigator', () => ({ pdfViewerEnabled: false }))
  assert.equal(printInPage('禁用', '', { pdf }), false)
  assert.equal(create.mock.callCount(), 0)
  assert.equal(isPrintHostMounted(), false)
  assert.equal(state.printed, before)
})
