// round-17: 正式库最终视觉（列宽/不竖排）+ 打印态 + 明细表来源单号跳转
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
  await page.waitForTimeout(3000)
  // 等登录表单真正渲染出来（reload 后 SPA 还要初始化一次）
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
  return page.evaluate(() => ({ hash: location.hash, factory: (document.querySelectorAll('.el-select')[1]?.innerText || '').trim() }))
}

out({ login: await login('YINJIA-MES') })
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const measure = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.catalog-sheet tbody td.c-no')]
  return {
    noCells: cells.map((td) => {
      const span = td.querySelector('.cs-no-text')
      return {
        tdW: Math.round(td.getBoundingClientRect().width),
        text: (span?.textContent || '').trim(),
        textW: span ? Math.round(span.getBoundingClientRect().width) : 0,
        lines: span ? Math.round(span.getBoundingClientRect().height / 18) : 0,
      }
    }),
    tableW: Math.round(document.querySelector('.catalog-sheet .cs-table').getBoundingClientRect().width),
    scrollW: document.querySelector('.cs-scroll')?.scrollWidth,
    clientW: document.querySelector('.cs-scroll')?.clientWidth,
  }
})
out({ measure })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-17-catalog.png', fullPage: false })

// 打印态（printApprovalSheet 会加 body.approval-printing）
await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(700)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-17-print.png', fullPage: false })
await page.evaluate(() => document.body.classList.remove('approval-printing'))

// 明细表:来源单号跳转
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC_DETAIL', { timeout: 60000 })
await page.waitForTimeout(4500)
const clicked = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.doc-no-link')].find((x) => (x.textContent || '').trim().startsWith('ZL-'))
  if (l) { l.click(); return true }
  return [...document.querySelectorAll('.doc-no-link')].map((x) => (x.textContent || '').trim())
})
await page.waitForTimeout(2800)
out({ clickedSrc: clicked, srcHash: await page.evaluate(() => location.hash) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-17-src.png', fullPage: false })
task.finish({ keep: [] })
