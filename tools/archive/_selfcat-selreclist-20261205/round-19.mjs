// round-19: 8090(jar 内 static) 复核:待检验目录 + 明细表
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)
for (let i = 0; i < 20; i++) {
  const ready = await page.evaluate(() => [...document.querySelectorAll('input')].some((x) => (x.placeholder || '').includes('账号')))
  if (ready) break
  await page.waitForTimeout(500)
}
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
})
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (b) b.click()
})
await page.waitForTimeout(6500)
out({ login: await page.evaluate(() => location.hash) })

await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const cat = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: document.querySelector('.cs-title') ? t(document.querySelector('.cs-title')) : '',
    heads: [...document.querySelectorAll('.catalog-sheet thead th')].map(t),
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(t)),
    side: [...document.querySelectorAll('.as-side-btn')].map(t),
  }
})
out({ catalog8090: cat })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-19-8090.png', fullPage: false })

await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_SELF_INSP_REC_DETAIL', { timeout: 60000 })
await page.waitForTimeout(4500)
const list = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    heads: [...document.querySelectorAll('.el-table__header th')].map(t).filter(Boolean).length,
    rows: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(t).slice(0, 6)),
    links: [...document.querySelectorAll('.doc-no-link')].map(t),
  }
})
out({ detail8090: list })
task.finish({ keep: [] })

