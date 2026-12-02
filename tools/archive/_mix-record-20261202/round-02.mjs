// round-02: 切到测试账套(YJ_TEST,混料记录在那里有 5 张已保存单 + 1 组未保存草稿)再看单据式列表
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

// 清掉现有会话 ⇒ 落到登录页,再按 YJ_TEST 登录(正式库 HSDZ_MES 的 wo_mixing_list 是 0 行)
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.evaluate(() => localStorage.removeItem('mes_token'))
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(2500)

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
})
await page.waitForTimeout(300)
// 登录工厂下拉:展开 → 选「YJ_TEST」
await page.evaluate(() => {
  const sel = document.querySelector('.login-form .el-select')
  if (sel) sel.click()
})
await page.waitForTimeout(900)
const factoryPicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  const target = items.find((i) => (i.textContent || '').includes('YJ_TEST'))
  if (target) { target.click(); return (target.textContent || '').trim() }
  return 'NOT-FOUND:' + items.map((i) => (i.textContent || '').trim()).join('|')
})
console.log('factory: ' + factoryPicked)
await page.waitForTimeout(500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(4500)
console.log('after login hash: ' + await page.evaluate(() => location.hash))

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await page.waitForTimeout(4500)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const grid = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => ({
    span: td.getAttribute('rowspan') || '1',
    text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
  })))
  return {
    hash: location.hash,
    rowCount: rows.length,
    // 前 3 行 + 最后 2 行的完整格子(看合并跨度与物料明细)
    gridHead: grid.slice(0, 3),
    gridTail: grid.slice(-2),
    footer: (document.querySelector('.mr-footer') || {}).innerText,
    total: (document.querySelector('.mr-total') || {}).innerText,
    drafts: [...document.querySelectorAll('.mr-table .mr-draft-row')].length,
    tags: [...document.querySelectorAll('.mr-table .el-tag')].map((t) => (t.innerText || '').trim()),
  }
})
console.log(JSON.stringify(info, null, 2))

await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-02.png' })
await task.finish({ keep: [] })
