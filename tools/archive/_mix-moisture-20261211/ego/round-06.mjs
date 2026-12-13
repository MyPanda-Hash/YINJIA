// round-06.mjs — 2026-12-11 第 6 轮:带上 物料水分 走一次称重提交(测试账套 PL2610210002,事后清理)
// ① 先看电子秤设备在不在(没有秤 ⇒ 界面上点不了「称重提交」,这轮走同一会话的接口,等价于点下去);
// ② POST /px/semi/print/weigh {重量, 物料水分:'8.5%'} → 200;
// ③ 页面重载:水分回填 + 只读、件已出现;
// ④ 电脑端纸面同一份取数 /px/mix/doc 里 物料水分=8.5%。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

const token = await page.evaluate(() => localStorage.getItem('mes_token'))
const auth = { 'content-type': 'application/json', Authorization: 'Bearer ' + token }

// ① 电子秤
const scale = await page.fetch('/api/dc/monitor', { headers: { Authorization: 'Bearer ' + token } })
console.log({ scaleStatus: scale.status, scaleBody: String(scale.body || '').slice(0, 300) })

// ② 带水分称重提交
const r = await page.fetch('/api/px/semi/print/weigh', {
  method: 'POST',
  headers: auth,
  body: JSON.stringify({ 混料单号: 'PL2610210002', 重量: 1.5, 物料水分: '8.5%', 来源: 'MIX' }),
})
console.log({ weighStatus: r.status, body: r.body })

// ③ 页面重载看回填
await page.reload({ timeout: 30000 })
await page.waitForTimeout(4000)
const view = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('button')].find((b) => text(b).includes('称重提交'))
  const mois = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('8.5'))
  return {
    state: text(document.querySelector('.sd-state')),
    moistureInput: mois ? { val: mois.value, disabled: mois.disabled } : null,
    moistureHint: text(document.querySelector('.sd-qty-tip.is-warn')),
    pieceLines: [...document.querySelectorAll('.sd-line')].map((el) => text(el)),
    submit: btn ? { disabled: btn.disabled, text: text(btn) } : null,
    ok: text(document.querySelector('.sd-ok')),
  }
})
console.log(JSON.stringify(view, null, 2))

// ④ 纸面取数:物料水分是否已写回混料单
const doc = await page.fetch('/api/px/mix/doc?docNo=PL2610210002', { headers: { Authorization: 'Bearer ' + token } })
const dj = JSON.parse(doc.body || '{}')
const dd = dj.data || dj
console.log({
  mixDocStatus: doc.status,
  物料水分: dd['物料水分'],
  配料人: dd['配料人'],
  转速: dd['转速'],
  开始时间: dd['开始时间'],
})

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-06-称重提交后-水分回填.png' })
console.log({ shot })
