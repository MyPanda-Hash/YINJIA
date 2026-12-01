// round-01:打开采购订单列表 → 生单▼ → 合单生单 → 读分页条状态(2026-12-02 修「不能界面翻页」)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(3500)

// 会话可能在登录页:自动登录(账号 admin / 123456,登录工厂默认 YJ 正式库)
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(3500)
}

// 点「生单 ▼」下拉,再点「合单生单」
const opened = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')]
  const gen = btns.find((b) => /生单/.test(b.textContent || ''))
  if (!gen) return { ok: false, why: 'no 生单 button', btns: btns.map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 40) }
  gen.click()
  return { ok: true, text: (gen.textContent || '').trim() }
})
await page.waitForTimeout(1200)
const clicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, li, span')]
  const t = items.find((el) => (el.textContent || '').trim() === '合单生单')
  if (!t) {
    const vis = [...document.querySelectorAll('.el-dropdown-menu__item')].map((el) => (el.textContent || '').trim())
    return { ok: false, vis }
  }
  t.click()
  return { ok: true }
})
await page.waitForTimeout(4000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false, titles: [...document.querySelectorAll('.el-dialog')].map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || '') }
  const pag = dlg.querySelector('.el-pagination')
  const nums = [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim())
  const sum = (dlg.querySelector('.mpd-sum') || {}).textContent || ''
  const btnNext = dlg.querySelector('.btn-next')
  const btnPrev = dlg.querySelector('.btn-prev')
  const jumper = dlg.querySelector('.el-pagination__jump')
  const bodyRows = [...dlg.querySelectorAll('.el-table__body tbody tr')].length
  const firstNo = (dlg.querySelector('.el-table__body tbody tr td:nth-child(3)') || {}).textContent || ''
  return {
    dialog: true,
    hasPagination: !!pag,
    pagerNums: nums,
    sum: sum.replace(/\s+/g, ' ').trim(),
    nextDisabled: btnNext ? btnNext.classList.contains('is-disabled') || btnNext.disabled : null,
    prevDisabled: btnPrev ? btnPrev.classList.contains('is-disabled') || btnPrev.disabled : null,
    hasJumper: !!jumper,
    bodyRows,
    firstDocNo: firstNo.trim(),
  }
})

console.log(JSON.stringify({ opened, clicked, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-01.png' })
