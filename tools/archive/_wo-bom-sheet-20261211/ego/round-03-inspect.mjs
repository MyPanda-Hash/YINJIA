const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3000)

// 只看登录工厂切换器长什么样(选择器要认准,别误点)
const ui = await page.evaluate(() => {
  const pick = (el) => ({
    tag: el.tagName,
    cls: el.className && String(el.className).slice(0, 80),
    text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    ph: el.getAttribute && (el.getAttribute('placeholder') || ''),
  })
  return {
    selects: [...document.querySelectorAll('.el-select')].slice(0, 8).map(pick),
    inputs: [...document.querySelectorAll('input')].slice(0, 10).map(pick),
    topbarText: (document.querySelector('[class*="topbar"], [class*="TopBar"], header') || {}).innerText || '',
  }
})
log('顶部控件:', JSON.stringify(ui, null, 1).slice(0, 2500))

task.finish({ keep: [] })
