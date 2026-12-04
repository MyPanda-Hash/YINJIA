/**
 * 2026-12-04 定稿验收:制程记录查询 = 两格(流程卡/配料表),手机拍的正面并进流程卡、反面并进配料表,
 * 表里**没有**「正面照片 / 反面照片」两列。线上 8090 · 测试库。
 */
const task = await taskSpace('selfmade-merge-2cols-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await wait(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/selfmade-merge-2cols-20261204/${name}` })
}

await page.goto(`${BASE}/#/rd/selfmadeQuery`, { timeout: 60000 })
await wait(7000)
const who = await page.evaluate(() => ({
  needLogin: [...document.querySelectorAll('input')].some((i) => (i.placeholder || '').includes('账号')),
  ledger: (document.body.innerText.match(/YINJIA-MES[·\s]*\S*库?/) || [''])[0],
  hash: location.hash,
}))
console.log('WHO ' + JSON.stringify(who))

if (who.needLogin) {
  console.log('NEED_LOGIN_ABORT')
} else {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const from = ins.find((i) => (i.placeholder || '') === '起')
    const to = ins.find((i) => (i.placeholder || '') === '止')
    if (from) setVal(from, '261204')
    if (to) setVal(to, '261204')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
    if (btn) btn.click()
  })
  await wait(4000)
  const table = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('th')].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim())
    const rows = [...document.querySelectorAll('.el-table__body tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim()))
    return { heads, rows: rows.slice(0, 6), rowCount: rows.length }
  })
  console.log('TABLE ' + JSON.stringify(table, null, 2))
  console.log('CHECK ' + JSON.stringify({
    hasExtraPhotoCols: table.heads.some((h) => h === '正面照片' || h === '反面照片'),
    flowCardCol: table.heads.indexOf('流程卡'),
    recipeCol: table.heads.indexOf('配料表'),
  }))
  await shot('round-13-two-cols.png')
}
