// round-13: 工厂切换弹窗结构（当前登录 YINJIA-MES 正式库）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3500)
const clicked = await page.evaluate(() => {
  // 顶栏的工厂名（不是左栏菜单）:找 header/.topbar 里的可点文本
  const cands = [...document.querySelectorAll('header *, .topbar *, .portal-top *')]
    .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === 'YINJIA-MES')
  if (cands.length) { cands[0].click(); return cands.length }
  return 0
})
await page.waitForTimeout(1200)
const st = await page.evaluate((clickedN) => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
  return {
    clicked: clickedN,
    dialogs: document.querySelectorAll('.el-dialog').length,
    title: d ? (d.querySelector('.el-dialog__title')?.innerText || '') : '',
    text: d ? d.innerText.replace(/\s+/g, ' ').slice(0, 400) : '',
    inputs: d ? [...d.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type })) : [],
    selects: d ? [...d.querySelectorAll('.el-select')].map((s) => (s.innerText || '').trim()) : [],
    buttons: d ? [...d.querySelectorAll('button')].map((b) => (b.innerText || '').trim()) : [],
  }
}, clicked)
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-13-switch.png', fullPage: false })
task.finish({ keep: [] })
