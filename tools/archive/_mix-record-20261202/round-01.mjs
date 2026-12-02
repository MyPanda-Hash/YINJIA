// round-01: 混料记录(单据式列表)首屏取证 —— 测试账套 YJ_TEST 有 5 张已保存单 + 1 组未保存草稿
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 30000 })
await page.waitForTimeout(3500)

// 会话过期时自动登录(工厂 = YJ_TEST 测试账套,混料记录在正式库是 0 行)
const needLogin = await page.evaluate(() => location.hash.includes('/login'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    // 登录工厂:默认选中第一项(YJ 正式库),必须改成 YJ_TEST
    const sel = document.querySelector('.login-form .el-select')
    if (sel) sel.click()
  })
  await page.waitForTimeout(800)
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const t = items.find((i) => (i.textContent || '').includes('YJ_TEST'))
    if (t) t.click()
  })
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 30000 })
  await page.waitForTimeout(3500)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const tbl = document.querySelector('.mr-table')
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const heads = [...document.querySelectorAll('.mr-table .el-table__header-wrapper th')].map((th) => (th.innerText || '').trim())
  // 逐行取每一格的 rowspan(合并单元格的唯一可靠证据)
  const grid = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => ({
    rowspan: td.getAttribute('rowspan') || '1',
    text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
  })))
  return {
    hash: location.hash,
    hasTable: !!tbl,
    headers: heads,
    rowCount: rows.length,
    grid,
    footer: (document.querySelector('.mr-footer') || {}).innerText,
    total: (document.querySelector('.mr-total') || {}).innerText,
    empty: (document.querySelector('.mr-table .el-table__empty-text') || {}).innerText || '',
  }
})
console.log(JSON.stringify(info, null, 2))

await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-01.png', fullPage: false })
await task.finish({ keep: [] })
