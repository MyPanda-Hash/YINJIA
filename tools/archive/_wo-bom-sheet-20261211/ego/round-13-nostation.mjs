const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(3500)

// 直接用带行号的工单码(= 扫工单码直达那一行)
await page.fill('.mws-row input', '0@GD-2026-10-0229@1001')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(3000)
log('带行号码直选:', JSON.stringify(await page.evaluate(() => ({
  ident: ((document.querySelector('.mws-ident') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  cands: document.querySelectorAll('.mws-cand').length,
  title: ((document.querySelector('.mws-paper .wbs-t') || {}).innerText || '').trim(),
}))))

// 切混料 → 打印(此时没有任何站点订阅这两类 ⇒ 应给「可到电脑端出纸」)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-kind')].find((x) => (x.innerText || '').includes('混料物料表'))
  if (b) b.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const b = document.querySelector('.mws-print')
  if (b) b.click()
})
await page.waitForTimeout(2500)
const msg = await page.evaluate(() => ({
  err: ((document.querySelector('.mws-err') || {}).innerText || '').trim(),
  ok: ((document.querySelector('.mws-ok') || {}).innerText || '').trim(),
}))
log('无可用站点时:', JSON.stringify(msg))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-13-mobile-nostation.png' })

// 无效行号的码(应提示核对二维码)
await page.fill('.mws-row input', '0@GD-2026-10-0229@1099')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(2500)
log('作废行码:', JSON.stringify(await page.evaluate(() => ({
  err: ((document.querySelector('.mws-err') || {}).innerText || '').trim(),
}))))

task.finish({ keep: [] })
