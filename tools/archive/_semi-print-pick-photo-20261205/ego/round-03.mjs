// 2026-12-05 界面验证 round-03:在 8091 上**走登录表单**登录,再看四个新页面 + 电脑端记录面板
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const HOST = 'http://127.0.0.1:8091'
const DOC = 'PL2612059001'
const SM = 'ZLVERIFY2601'

const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

await page.goto(HOST + '/#/login', { timeout: 60000 })
await page.waitForSelector('input', { state: 'visible', timeout: 30000 })
await page.waitForTimeout(800)

// 账号 / 密码两个 el-input,按顺序填
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const inputs = [...document.querySelectorAll('input')].filter((i) => i.type !== 'hidden' && i.offsetParent !== null)
  if (inputs.length < 2) return { ok: false, count: inputs.length }
  setVal(inputs[0], 'admin')
  setVal(inputs[1], '123456')
  return { ok: true, count: inputs.length, placeholders: inputs.map((i) => i.placeholder) }
})
console.log('filled =', JSON.stringify(filled))

const btn = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (!b) return false
  b.click()
  return true
})
console.log('clicked login =', btn)
await page.waitForTimeout(6000)
const afterLogin = await page.evaluate(() => ({ hash: location.hash, hasToken: !!localStorage.getItem('mes_token') }))
console.log('afterLogin =', JSON.stringify(afterLogin))

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { console.log('window skip: ' + e.message) }
  const p = await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('shot =', p)
}

async function visit(hash, name, sel, pick) {
  await page.goto(HOST + '/#' + hash, { timeout: 60000 })
  await page.waitForTimeout(3200)
  if (sel) { try { await page.waitForSelector(sel, { state: 'visible', timeout: 10000 }) } catch { console.log('miss ' + sel) } }
  const info = await page.evaluate((arg) => {
    const q = (s) => document.querySelector(s)
    const out = { hash: location.hash, title: (q('.ms-title,.sd-title,.sp-title,.sm-title') || {}).textContent?.trim() || '' }
    if (arg === 'print-list') out.docs = [...document.querySelectorAll('.ms-doc')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
    if (arg === 'print-doc') {
      out.kv = [...document.querySelectorAll('.sd-kv')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
      out.lines = [...document.querySelectorAll('.sd-line')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
      out.autoPrintChecked = !!q('.sd-auto input:checked')
    }
    if (arg === 'pick') out.hint = (q('.sp-hint') || {}).textContent?.trim() || ''
    if (arg === 'selfmade') out.docs = [...document.querySelectorAll('.sm-doc')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
    if (arg === 'selfmade-doc') {
      out.progressText = (q('.sm-card .sm-kv:nth-of-type(5)') || {}).textContent?.trim() || ''
      out.task = (q('.sm-task-face') || {}).textContent?.trim() || ''
      out.rows = [...document.querySelectorAll('.sm-line')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
      out.taskBtns = [...document.querySelectorAll('.sm-task-btns button')].map((b) => (b.textContent || '').trim())
    }
    if (arg === 'pc') {
      out.cols = [...document.querySelectorAll('.el-table__header th')].map((n) => (n.textContent || '').trim()).filter(Boolean)
      out.rows = [...document.querySelectorAll('.el-table__body tr')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 3)
    }
    out.textHead = (document.body.innerText || '').replace(/\n{2,}/g, '\n').slice(0, 400)
    return out
  }, pick)
  console.log('visit ' + name + ' =', JSON.stringify(info))
  await shot(name)
}

await visit('/panelx/list/MOBILE_SEMI_PRINT', '21-semi-print-list', '.ms-card', 'print-list')
await visit('/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + DOC + '&from=mix', '22-semi-print-doc', '.sd-card', 'print-doc')
await visit('/panelx/list/MOBILE_SEMI_PICK', '23-semi-pick', '.sp-card', 'pick')
await visit('/panelx/list/MOBILE_SELFMADE_PHOTO', '24-selfmade-list', '.sm-card', 'selfmade')
await visit('/panelx/list/MOBILE_SELFMADE_PHOTO?no=' + SM, '25-selfmade-doc', '.sm-card', 'selfmade-doc')
await visit('/panelx/list/SEMI_PICK_LIST', '26-semi-pick-list-pc', '.el-table', 'pc')

await task.finish({ keep: [] })
