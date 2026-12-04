// 2026-12-07 自制料制程拍照「一堆空单」修复 —— 界面验证 round-01
//
// 目的:在电脑端把手机列表页(480px 宽)跑起来,看
//   ① 空壳单(只有单号+日期)已经被后端过滤掉,不再出现;
//   ② 行数为 0 但有料名的单仍然出现,并且卡片上多一句"没录子批次"的提示;
//   ③ 列表条数与接口 /px/selfmade/docs 的 条数 一致。
//
// 跑法(PS): ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/selfmade-photo-empty-20261207/round-01.mjs')"
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-empty-20261207'

const task = await taskSpace('selfmade-photo-empty-20261207')
const page = task.page('p1')

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 30000 })
await page.waitForTimeout(3000)

// 会话可能还在:没有登录框就直接进页面
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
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
  await page.waitForTimeout(5000)
}

// 窄屏模拟手机列表页
await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 430, height: 2400, deviceScaleFactor: 2, mobile: true,
})
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(4000)

// 直接问接口要同一份数据,和界面条数对账
const api = await page.evaluate(async () => {
  try {
    const r = await fetch('/api/px/selfmade/docs', { credentials: 'include' })
    const j = await r.json()
    return { ok: r.ok, 条数: j?.条数 ?? null, list: (j?.list || []).slice(0, 6) }
  } catch (e) { return { error: String(e) } }
})

const ui = await page.evaluate(() => ({
  hash: location.hash,
  cards: [...document.querySelectorAll('.sm-doc')].map((el) => ({
    no: el.querySelector('.sm-doc-no')?.textContent?.trim(),
    tip: el.querySelector('.sm-doc-tip')?.textContent?.trim() || '',
    blank: el.classList.contains('sm-doc-blank'),
  })),
  count: document.querySelector('.sm-sec-num')?.textContent?.trim(),
  empty: document.querySelector('.sm-empty')?.textContent?.trim() || '',
}))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const shot = await page.screenshot({ path: `${OUT}/round-01.png` })
console.log(JSON.stringify({ api, ui, shot }, null, 2))
