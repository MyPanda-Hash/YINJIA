const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(2500)

// 悬停工场下拉(不要点其它 drop-down)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.factory')].find((x) => (x.innerText || '').includes('YINJIA-MES'))
  if (el) el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
})
await page.waitForTimeout(1200)

// 只认"工厂"那一个 popper:里面有「YINJIA-MES」且没有语言/退出项
const picked = await page.evaluate(() => {
  const poppers = [...document.querySelectorAll('.el-dropdown__popper, .el-popper')]
  for (const p of poppers) {
    const items = [...p.querySelectorAll('.el-dropdown-menu__item')]
    const texts = items.map((el) => (el.innerText || '').trim())
    const isFactory = texts.includes('YINJIA-MES') && !texts.includes('退出') && !texts.includes('English (en)')
    if (!isFactory) continue
    const item = items.find((el) => (el.innerText || '').trim() === 'YINJIA-MES')
    if (item) { item.click(); return { ok: true, texts } }
  }
  return { ok: false, poppers: poppers.map((p) => [...p.querySelectorAll('.el-dropdown-menu__item')].map((el) => (el.innerText || '').trim())) }
})
log('选工厂:', JSON.stringify(picked).slice(0, 600))
await page.waitForTimeout(1500)

// 弹密码框 → 输入 → 「切换并重新登录」
const hasDialog = await page.evaluate(() => !!document.querySelector('.factory-switch-dialog'))
log('密码框出现:', hasDialog)
if (hasDialog) {
  await page.evaluate(() => {
    const input = document.querySelector('.factory-switch-dialog input[type="password"]')
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(input, '123456')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.factory-switch-dialog button')]
      .find((b) => (b.innerText || '').includes('切换并重新登录'))
    if (btn) btn.click()
  })
  log('已提交切换 ...')
  await page.waitForTimeout(9000)
}

const topbar = await page.evaluate(() => (document.querySelector('.factory-name') || {}).innerText || '')
log('切换后工厂 =', topbar)
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-06-after-switch.png' })

task.finish({ keep: [] })
