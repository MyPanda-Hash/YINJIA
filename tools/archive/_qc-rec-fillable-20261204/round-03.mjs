// round-03: 看生产服务器(36.140.66.163:8090)上同一张单的三个数量格能不能填
// 目的:区分"本地 5173 能填" vs "现场打包版不能填"
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const BASE = 'http://36.140.66.163:8090'
const task = await taskSpace('selinsp-fill-20261204')
const page = await task.newPage()
console.log('page label', page.label || '?')

async function login(factory) {
  await page.goto(BASE + '/', { timeout: 90000 })
  await page.waitForTimeout(2000)
  const r = await page.evaluate(async ({ BASE, factory }) => {
    const r = await fetch(BASE + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: 'admin', password: '123456', factory }),
    })
    const j = await r.json()
    if (j?.data?.token) {
      localStorage.setItem('mes_token', j.data.token)
      localStorage.setItem('mes_user', JSON.stringify(j.data.user))
      localStorage.setItem('mes_factory', JSON.stringify({ code: factory, name: factory }))
    }
    return { code: j.code, msg: j.msg || j.message }
  }, { BASE, factory })
  await page.goto(BASE + '/#/dashboard', { timeout: 90000 })
  await page.waitForTimeout(800)
  await page.reload()
  await page.waitForTimeout(6000)
  return r
}
console.log('login', JSON.stringify(await login('YJ')))

// 前端构建指纹:看 index-*.js 名字
const assets = await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter((s) => /assets\/index-/.test(s)))
console.log('ASSETS', JSON.stringify(assets))

await page.goto(BASE + '/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 90000 })
await page.waitForTimeout(9000)

const before = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const inst = sheet && sheet.__vueParentComponent
  const head = inst ? JSON.parse(JSON.stringify(inst.props.head)) : null
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-head-table tbody tr')].map((tr) =>
    [...tr.children].map((td) => ({ tag: td.tagName, text: (td.innerText || '').replace(/\s+/g, ' ').trim(), hasInput: !!td.querySelector('input') })))
  return { head: head ? { 送检数量: head['送检数量'], 合格数量: head['合格数量'], 不合格数量: head['不合格数量'], 文件编码: head['文件编码'], 检验依据: head['检验依据'], 单据状态: head['单据状态'] } : null, rows }
})
console.log('BEFORE', JSON.stringify(before, null, 1))

const typed = []
for (const [name, sel] of [
  ['送检数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4)'],
  ['合格数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)'],
  ['不合格数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(4)'],
]) {
  const r = { name }
  try {
    await page.click(sel, { timeout: 5000 })
    await page.waitForTimeout(250)
    r.active = await page.evaluate(() => ({ tag: document.activeElement?.tagName, cls: document.activeElement?.className }))
    await page.keyboard.type('7', { delay: 60 })
    await page.waitForTimeout(250)
    r.val = await page.evaluate((sel) => { const i = document.querySelector(sel + ' input'); return i ? i.value : null }, sel)
  } catch (e) { r.error = String(e.message || e).slice(0, 160) }
  typed.push(r)
}
console.log('TYPED', JSON.stringify(typed, null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-03-remote.png', fullPage: false })
console.log('SHOT ok')
