// round-06: 登录(工厂=YINJIA-MES) → 待检验目录（自制）纸张目录（全部用 DOM 事件,ego page API 无 $$）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

async function login(factory) {
  await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
  await page.waitForTimeout(2500)
  await page.evaluate((fac) => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const sels = [...document.querySelectorAll('.el-select')]
    const wrap = sels[1] && (sels[1].querySelector('.el-select__wrapper') || sels[1])
    if (wrap) {
      wrap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      wrap.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  }, factory)
  await page.waitForTimeout(700)
  const opts = await page.evaluate((fac) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = items.find((o) => (o.textContent || '').trim() === fac)
    if (hit) {
      hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
    return { picked: !!hit, options: items.map((o) => (o.textContent || '').trim()) }
  }, factory)
  out({ factory: opts })
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) b.click()
  })
  await page.waitForTimeout(6500)
  return page.evaluate(() => ({ hash: location.hash }))
}

out({ login: await login('YINJIA-MES') })

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const st = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const sheet = document.querySelector('.approval-layout .catalog-sheet') || document.querySelector('.catalog-sheet')
  return {
    hash: location.hash,
    hasSheet: !!sheet,
    title: sheet ? txt(sheet.querySelector('.cs-title')) : '',
    heads: [...document.querySelectorAll('.catalog-sheet thead th')].map(txt),
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(txt)),
    locate: !!document.querySelector('.cs-locate'),
    note: sheet ? txt(sheet.querySelector('.cs-note')) : '',
    side: [...document.querySelectorAll('.as-side-btn')].map(txt),
    hasComplete: (document.body.innerText || '').includes('完成检验'),
    bodyHead: (document.body.innerText || '').slice(0, 260),
  }
})
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-06-catalog.png', fullPage: false })
task.finish({ keep: [] })
