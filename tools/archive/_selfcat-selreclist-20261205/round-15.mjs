// round-15: 切测试库登录 → 检验数据记录明细表（自制）结构 + 单号跳转
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

async function login(factory) {
  await page.evaluate(() => {
    localStorage.removeItem('mes_token')
    localStorage.removeItem('mes_user')
    localStorage.removeItem('mes_factory')
  })
  await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => location.reload())
  await page.waitForTimeout(5000)
  await page.evaluate((fac) => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const sels = [...document.querySelectorAll('.el-select')]
    const wrap = sels[1] && (sels[1].querySelector('.el-select__wrapper') || sels[1])
    if (wrap) {
      wrap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      wrap.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  }, factory)
  await page.waitForTimeout(800)
  const pick = await page.evaluate((fac) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = items.find((o) => (o.textContent || '').trim() === fac)
    if (hit) {
      hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
    return !!hit
  }, factory)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) b.click()
  })
  await page.waitForTimeout(6500)
  return { pick, hash: await page.evaluate(() => location.hash) }
}

out({ login: await login('YINJIA-MES·测试库') })
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC_DETAIL', { timeout: 60000 })
await page.waitForTimeout(5200)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const st = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    heads: [...document.querySelectorAll('.el-table__header th')].map(txt).filter(Boolean),
    rows: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(txt)),
    side: [...document.querySelectorAll('.as-side-btn')].map(txt),
    links: [...document.querySelectorAll('.doc-no-link')].map(txt),
    count: (document.body.innerText.match(/共\s*\d+\s*条/) || [''])[0],
    hasQueryBar: !!document.querySelector('.fields.udl-fields'),
  }
})
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-15-detail.png', fullPage: false })

const clicked = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.doc-no-link')].find((x) => (x.textContent || '').trim().startsWith('ZZJY'))
  if (l) { l.click(); return true }
  return [...document.querySelectorAll('.doc-no-link')].map((x) => (x.textContent || '').trim())
})
await page.waitForTimeout(2500)
out({ clicked, afterRecordJump: await page.evaluate(() => location.hash) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-15-record-jump.png', fullPage: false })
task.finish({ keep: [] })
