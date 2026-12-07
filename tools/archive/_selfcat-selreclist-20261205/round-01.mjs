// round-01: 待检验目录（自制）—— 登录 + 打开纸张目录 + 抓结构/截图
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(3500)

// 会话过期 → 登录页:填 admin/123456 并进入（工厂默认 YJ=正式库）
const needLogin = await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')]
  return ins.some((i) => (i.placeholder || '').includes('账号'))
})
out({ needLogin })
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
  await page.waitForTimeout(6000)
  await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
  await page.waitForTimeout(4000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const st = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const sheet = document.querySelector('.approval-layout .catalog-sheet') || document.querySelector('.catalog-sheet')
  const heads = [...document.querySelectorAll('.catalog-sheet thead th')].map(txt)
  const rows = [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map(txt))
  const side = [...document.querySelectorAll('.as-side-btn')].map(txt)
  return {
    hash: location.hash,
    hasSheet: !!sheet,
    title: sheet ? txt(sheet.querySelector('.cs-title')) : '',
    heads,
    rows,
    side,
    hasComplete: document.body.innerText.includes('完成检验'),
    hasSave: [...document.querySelectorAll('.as-side-btn')].some((b) => txt(b) === '保存'),
    note: sheet ? txt(sheet.querySelector('.cs-note')) : '',
    empty: !!document.querySelector('.cs-empty'),
  }
})
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-01.png', fullPage: false })
task.finish({ keep: [] })
