/**
 * 2026-12-04 线上核对:混料记录那三条口径(邻居会话 39c093e05 / 8-12-04 那批)是不是也在这个 jar 里生效。
 *   ① 混料记录只收已提交(标记='Y')的单 ⇒ 草稿组(D|)不再出现;
 *   ② 一切人名列印**姓名**(yj_user.real_name),不是账号;
 *   ③ 待确认列表的「配料人」同样是姓名。
 * 只读:只调 GET,不点任何写按钮。
 */
const task = await taskSpace('mix-live-check-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

await page.goto(`${BASE}/#/panelx/list/WO_MIXING_LIST`, { timeout: 60000 })
await wait(8000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await wait(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const pageState = await page.evaluate(() => ({
  hash: location.hash,
  needLogin: [...document.querySelectorAll('input')].some((i) => (i.placeholder || '').includes('账号')),
  ledger: (document.body.innerText.match(/YINJIA-MES[·\s]*\S*库?/) || [''])[0],
  title: (document.querySelector('h1,h2,.mr-title,.mrl-title')?.innerText || '').trim(),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
}))
console.log('PAGE ' + JSON.stringify(pageState, null, 2))

// 直接用页面里的登录态打接口(只读 GET)
const api = await page.evaluate(async () => {
  const token = localStorage.getItem('token') || localStorage.getItem('yj_token') || ''
  const h = token ? { Authorization: 'Bearer ' + token } : {}
  const get = async (u) => {
    const r = await fetch(u, { headers: h })
    const t = await r.text()
    try { return { status: r.status, body: JSON.parse(t) } } catch { return { status: r.status, body: t.slice(0, 200) } }
  }
  const records = await get('/api/px/mix/records?pageNo=1&pageSize=20')
  const unconfirmed = await get('/api/px/mix/unconfirmed')
  return { records, unconfirmed }
})

const pick = (b) => {
  const d = b?.data ?? b
  return Array.isArray(d?.list) ? d.list : (Array.isArray(d) ? d : [])
}
const recs = pick(api.records.body)
console.log('RECORDS status=' + api.records.status + ' n=' + recs.length)
console.log('RECORDS keys=' + JSON.stringify(recs[0] ? Object.keys(recs[0]) : []))
console.log('RECORDS sample=' + JSON.stringify(recs.slice(0, 3).map((r) => ({
  单据编号: r['单据编号'], 操作人: r['操作人'], 行数: r['行数'], 产品编码: r['产品编码'],
})), null, 2))
const uncon = pick(api.unconfirmed.body)
console.log('UNCONFIRMED status=' + api.unconfirmed.status + ' n=' + uncon.length)
console.log('UNCONFIRMED sample=' + JSON.stringify(uncon.slice(0, 3).map((r) => ({
  单据编号: r['单据编号'], 配料人: r['配料人'], 件数: r['件数'], 已打件数: r['已打件数'],
})), null, 2))
console.log('CHECK ' + JSON.stringify({
  draftRowsInRecords: recs.filter((r) => String(r['单据编号'] || '').startsWith('D|')).length,
  operatorLooksLikeAccount: recs.slice(0, 5).filter((r) => /^[a-z]{3,}$/i.test(String(r['操作人'] || ''))).map((r) => r['操作人']),
}))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-live-check-20261204/round-01-mix-records.png' })
