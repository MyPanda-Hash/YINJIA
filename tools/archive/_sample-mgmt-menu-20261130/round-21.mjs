/* round-21:展开 样品检验 → 样品管理,量缩进并截图(测试账套,标题被覆盖成 内部检测目录) */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-mgmt-menu-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-mgmt-menu-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-mgmt-menu-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

const clickByText = async (text) => page.evaluate((t) => {
  const nav = document.querySelector('.leftnav')
  if (!nav) return false
  const cands = [...nav.querySelectorAll('*')].filter((e) => (e.textContent || '').trim() === t)
  // 取最内层、可点的那一层
  const el = cands[cands.length - 1]
  if (!el) return false
  el.click()
  return true
}, text)

// 展开样品检验
log('click 样品检验:', await clickByText('样品检验'))
await page.waitForTimeout(1200)
let t1 = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
log('nav:', t1)

// 展开样品管理
log('click 样品管理:', await clickByText('样品管理'))
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  const txt = (nav?.innerText || '').replace(/\s+/g, ' ')
  const nodes = [...nav.querySelectorAll('*')]
  const box = (t) => {
    const el = nodes.filter((e) => (e.textContent || '').trim() === t).pop()
    const r = el?.getBoundingClientRect()
    return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) } : null
  }
  return {
    navText: txt,
    hasMgmt: txt.includes('样品管理'),
    hasReg: txt.includes('送样登记表') || txt.includes('内部检测目录'),
    hasSummary: txt.includes('样品检验汇总表'),
    hasCommission: txt.includes('检验委托单'),
    boxes: { 样品检验: box('样品检验'), 样品管理: box('样品管理'), 送样登记表: box('送样登记表'), 内部检测目录: box('内部检测目录'), 样品检验汇总表: box('样品检验汇总表'), 检验委托单: box('检验委托单') },
  }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-21-nav-expanded.png' })
