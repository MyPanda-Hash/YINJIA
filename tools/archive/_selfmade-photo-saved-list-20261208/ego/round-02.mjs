// 2026-12-08 自制料制程拍照 —— round-02:强制退出重登 admin(YJ_TEST),再看列表三段
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-saved-list-20261208'

const task = await taskSpace('selfmade-photo-saved-list-20261208')
const page = task.page('p1')

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

await page.goto('http://localhost:5173/', { timeout: 30000 })
await page.waitForTimeout(2000)
await restore()
// 清掉登录态 → 回登录页
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(2500)
await restore()

const loginInfo = await page.evaluate(async () => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (!acc || !pwd) return { atLogin: false, html: document.body.innerText.slice(0, 200) }
  setVal(acc, 'admin')
  setVal(pwd, '123456')
  return { atLogin: true, selects: [...document.querySelectorAll('.el-select')].map((e) => (e.textContent || '').trim()) }
})
console.log('login form: ' + JSON.stringify(loginInfo))

// 登录工厂:选「测试库」
await page.evaluate(() => {
  const sel = document.querySelector('.el-select')
  if (sel) sel.click()
})
await page.waitForTimeout(700)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.textContent || '').trim()))
console.log('factory options: ' + JSON.stringify(opts))
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')]
    .find((el) => (el.textContent || '').includes('测试'))
  if (opt) opt.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
await restore()
console.log('after login hash: ' + await page.evaluate(() => location.hash))

await page.goto('http://localhost:5173/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(4500)
await restore()

const read = await page.evaluate(() => ({
  hash: location.hash,
  total: (document.querySelector('.sm-sec-num')?.textContent || '').trim(),
  groups: [...document.querySelectorAll('.sm-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    num: (el.querySelector('.sm-group-num')?.textContent || '').trim(),
    sub: (el.querySelector('.sm-group-sub')?.textContent || '').replace(/\s+/g, ' ').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
    arrow: (el.querySelector('.sm-group-arrow')?.textContent || '').trim(),
  })),
  cards: [...document.querySelectorAll('.sm-doc')].map((el) => ({
    no: (el.querySelector('.sm-doc-no')?.textContent || '').trim(),
    state: (el.querySelector('.sm-doc-state')?.textContent || '').trim(),
    done: el.classList.contains('sm-doc-done'),
  })),
}))
console.log(JSON.stringify(read, null, 2))
await page.screenshot({ path: OUT + '/round-02-list.png', fullPage: true })

// 点开「已拍照完成」段(默认收起)
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.sm-group')]
    .find((el) => (el.querySelector('.sm-group-lab')?.textContent || '').includes('已拍照完成'))
  if (g) g.click()
})
await page.waitForTimeout(700)
const expanded = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.sm-doc')].map((el) => (el.querySelector('.sm-doc-no')?.textContent || '').trim()),
  groups: [...document.querySelectorAll('.sm-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
  })),
}))
console.log(JSON.stringify(expanded, null, 2))
await page.screenshot({ path: OUT + '/round-02-done-expanded.png', fullPage: true })

// 收起「待拍照」段
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.sm-group')]
    .find((el) => (el.querySelector('.sm-group-lab')?.textContent || '').includes('待拍照'))
  if (g) g.click()
})
await page.waitForTimeout(700)
const collapsed = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.sm-doc')].map((el) => (el.querySelector('.sm-doc-no')?.textContent || '').trim()),
  groups: [...document.querySelectorAll('.sm-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
  })),
}))
console.log(JSON.stringify(collapsed, null, 2))
await page.screenshot({ path: OUT + '/round-02-shoot-collapsed.png', fullPage: true })

// 单据页:两面称呼 流程卡 / 配料表
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_SELFMADE_PHOTO?no=_PROBE_20261208_HALF', { timeout: 30000 })
await page.waitForTimeout(4000)
await restore()
const doc = await page.evaluate(() => ({
  hash: location.hash,
  ask: (document.querySelector('.sm-task-face')?.textContent || '').replace(/\s+/g, ' ').trim(),
  faces: [...document.querySelectorAll('.sm-face-lab')].map((el) => (el.textContent || '').trim()),
  miniEmpty: [...document.querySelectorAll('.sm-mini-empty')].map((el) => (el.textContent || '').trim()),
  hint: (document.querySelector('.sm-hint')?.textContent || '').replace(/\s+/g, ' ').trim(),
  kvs: [...document.querySelectorAll('.sm-kv')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(doc, null, 2))
await page.screenshot({ path: OUT + '/round-02-doc.png', fullPage: true })

await task.finish({ keep: [] })
