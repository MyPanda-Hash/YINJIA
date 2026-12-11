const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(2500)

// 点顶部「登录工厂」文字,看下拉里有哪些工厂
const opened = await page.evaluate(() => {
  const cand = [...document.querySelectorAll('*')].filter((el) =>
    el.children.length === 0 && (el.textContent || '').includes('测试库') && (el.textContent || '').length < 40)
  if (!cand.length) return { ok: false }
  cand[0].click()
  return { ok: true, text: cand[0].textContent.trim(), cls: String(cand[0].className || '') }
})
log('点工厂:', JSON.stringify(opened))
await page.waitForTimeout(1200)

const items = await page.evaluate(() =>
  [...document.querySelectorAll('.el-dropdown-menu__item, .el-select-dropdown__item, .el-menu-item, li')]
    .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t && t.length < 40))
log('可见候选项:', JSON.stringify([...new Set(items)].slice(0, 25)))

task.finish({ keep: [] })
