// round-01: 打开 检验数据记录（自制）ZZJY-2026-12-0002（正式库 YJ），
// 逐个检查抬头 10 格能不能点、有没有输入框、能不能打字（实测 fill + 键值读回）
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
import fs from 'node:fs'
fs.mkdirSync(OUT, { recursive: true })

const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

async function login(factory) {
  await page.goto('http://localhost:5173/', { timeout: 60000 })
  await page.waitForTimeout(1200)
  const r = await page.evaluate(async (factory) => {
    const r = await fetch('/api/auth/login', {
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
  }, factory)
  await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
  await page.waitForTimeout(600)
  await page.reload()
  await page.waitForTimeout(4500)
  return r
}

const lg = await login('YJ')
console.log('login', JSON.stringify(lg))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)

// 抬头格子清单
const cells = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  if (!sheet) return { ok: false, body: (document.body.innerText || '').slice(0, 600) }
  const rows = [...sheet.querySelectorAll('.qr-head-table tbody tr')]
  return {
    ok: true,
    rows: rows.map((tr) => [...tr.children].map((td, i) => {
      const input = td.querySelector('input')
      const r = td.getBoundingClientRect()
      return {
        i,
        tag: td.tagName,
        label: td.tagName === 'TH' ? (td.innerText || '').trim() : null,
        text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
        input: !!input,
        inputVal: input ? input.value : null,
        disabled: input ? input.disabled : null,
        readOnly: input ? input.readOnly : null,
        box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      }
    })),
    editableSide: !!document.querySelector('.approval-side .as-side-btn'),
    sideBtns: [...document.querySelectorAll('.approval-side .as-side-btn')].map((b) => (b.textContent || '').trim()),
    docStatus: (document.querySelector('.as-status, .doc-status') || {}).innerText || '',
  }
})
console.log(JSON.stringify(cells, null, 2))

// 试着往三个数量格打字（用真实键盘）
const targets = [
  ['送检数量', '.qr-head-table tbody tr:nth-child(3) td:nth-child(4)'],
  ['合格数量', '.qr-head-table tbody tr:nth-child(4) td:nth-child(2)'],
  ['不合格数量', '.qr-head-table tbody tr:nth-child(4) td:nth-child(4)'],
]
const typed = []
for (const [name, sel] of targets) {
  let res = { name, sel }
  try {
    await page.click(sel, { timeout: 4000 })
    await page.waitForTimeout(300)
    const active = await page.evaluate(() => {
      const a = document.activeElement
      return { tag: a?.tagName, cls: a?.className, val: a?.value ?? null }
    })
    res.active = active
    await page.keyboard.type('123', { delay: 40 })
    await page.waitForTimeout(300)
    res.after = await page.evaluate((sel) => {
      const td = document.querySelector(sel)
      const inp = td && td.querySelector('input')
      return { inputVal: inp ? inp.value : null, text: td ? (td.innerText || '').trim() : null }
    }, sel)
  } catch (e) {
    res.error = String(e.message || e).slice(0, 200)
  }
  typed.push(res)
}
console.log('TYPED', JSON.stringify(typed, null, 2))

// 截图
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip', String(e.message || e).slice(0, 120)) }
await page.screenshot({ path: OUT + '/round-01.png', fullPage: false })
console.log('SHOT', OUT + '/round-01.png')
