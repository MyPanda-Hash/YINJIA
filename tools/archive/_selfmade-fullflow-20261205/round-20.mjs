// round-20: 测试库 → 制程记录录入 → 新增一张（材料名=八水合氧氯化锆 / 主批次=261206）→ 保存
const task = await taskSpace('selfmade-fullflow-20261205')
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
  await page.waitForTimeout(2500)
  for (let i = 0; i < 24; i++) {
    const ready = await page.evaluate(() => [...document.querySelectorAll('input')].some((x) => (x.placeholder || '').includes('账号')))
    if (ready) break
    await page.waitForTimeout(500)
  }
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
  await page.evaluate((fac) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = items.find((o) => (o.textContent || '').trim() === fac)
    if (hit) {
      hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
  }, factory)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) b.click()
  })
  await page.waitForTimeout(6500)
  return page.evaluate(() => location.hash)
}

out({ login: await login('YINJIA-MES·测试库') })
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 新增一张
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '新增')
  if (b) b.click()
})
await page.waitForTimeout(1200)

// 填 材料名 / 主批次（左侧合并列的两个 el-input）
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const mat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('BK1-D'))
  const bat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('261025'))
  if (!mat || !bat) return { ok: false, inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder).slice(0, 12) }
  setVal(mat, '八水合氧氯化锆')
  setVal(bat, '261206')
  return { ok: true }
})
out({ filled })
await page.waitForTimeout(800)

// 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(4000)
const st = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    docNo: (document.querySelector('.sme-no input') || {}).value || '',
    toasts: [...document.querySelectorAll('.el-message')].map(t),
    sub: [...document.querySelectorAll('.sme-sub')].map(t),
    bodyTail: (document.body.innerText || '').slice(-400),
  }
})
out({ afterSave: st })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-20-saved.png', fullPage: false })
task.finish({ keep: [] })
