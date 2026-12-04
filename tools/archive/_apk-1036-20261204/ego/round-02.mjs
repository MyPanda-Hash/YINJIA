/**
 * 2026-12-04 线上核对(只读,UI):混料记录纸面的「配料人/确认人」是不是姓名;
 * 以及「混料完成确认」页待确认行的「配料人」。
 */
const task = await taskSpace('mix-live-check-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await wait(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/mix-live-check-20261204/${name}` })
}

await page.goto(`${BASE}/#/panelx/list/WO_MIXING_LIST`, { timeout: 60000 })
await wait(8000)
const rec = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ')
  const kv = (label) => {
    const m = txt.match(new RegExp(label + '\\s*[:：]?\\s*([^\\s|]{1,12})'))
    return m ? m[1] : ''
  }
  return {
    hash: location.hash,
    people: {
      配料人: kv('配料人'),
      确认人: kv('确认人'),
      创建人: kv('创建人'),
    },
    docChip: (document.querySelector('.doc-chip, [class*="doc-chip"]')?.innerText || '').trim(),
    leftList: [...document.querySelectorAll('[class*="mrl-item"], [class*="rail"] li, [class*="doc-item"]')]
      .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 6),
    bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420),
  }
})
console.log('RECORD ' + JSON.stringify(rec, null, 2))
await shot('round-02-mix-record-sheet.png')

await page.goto(`${BASE}/#/panelx/list/MOBILE_MIX_CONFIRM`, { timeout: 60000 })
await wait(7000)
const conf = await page.evaluate(() => ({
  hash: location.hash,
  rows: [...document.querySelectorAll('[class*="mc-doc"], [class*="mm-doc"], .el-table__body tr')]
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 6),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 320),
}))
console.log('CONFIRM ' + JSON.stringify(conf, null, 2))
await shot('round-02-mix-confirm.png')
