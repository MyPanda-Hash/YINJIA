const task = await useTaskSpace('wo-current-line-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w.windowId) await task.cdp('Browser.setWindowBounds', { windowId:w.windowId, bounds:{windowState:'normal'} })
const capture = async (name) => {
  const {fileURLToPath} = await import('node:url')
  const dir = fileURLToPath(new URL('.',import.meta.url))
  const data=await page.evaluate(()=>({
    line:document.querySelector('.wb-block-title')?.innerText, buttons:document.querySelector('.wb-head')?.innerText,
    filters:document.querySelectorAll('.wb-head .el-radio-button').length,
    stats:document.querySelector('.wb-ctx-stats')?.innerText,
    rows:[...document.querySelectorAll('.wb-main .el-table__body tr')].map(r=>r.cells[1].textContent.trim()),
    footer:document.querySelector('.wb-total')?.innerText,
    rowHTML:document.querySelector('.wb-main .el-table__body tr')?.outerHTML.slice(0,120)
  }))
  console.log(data)
  if(data.filters || /已完工|取消结案/.test(data.buttons)) throw Error('排产工具栏仍有旧筛选或历史操作')
  await page.screenshot({path:dir+name+'.png'})
  return data
}
await page.goto('http://127.0.0.1:8092/#/prod/plan/workOrderBoard')
await page.reload()
await page.waitForFunction(()=>!!document.querySelector('.wb-line, input[type=password]'))
const sn=await page.snapshot()
console.log(sn.split('\n').filter(l=>/2号车间|进入系统|排产明细/.test(l)).slice(0,4))
if(sn.includes('2号车间')){
  await page.click('text="2号车间"')
  await page.waitForFunction(()=>document.querySelector('.wb-main .el-table__body')?.innerText.includes('GD-2026-10-0228')&&document.querySelector('.wb-head')?.innerText.includes('日期'))
  const a=await capture('final-mold')
  if (a.rows.join(',')!=='GD-2026-10-0227,GD-2026-10-0228,GD-2026-10-0229' || !a.footer.includes('欠产 10700')) throw Error('成型核对异常')
  await page.click('text="切炭2(自动)"')
  await page.waitForFunction(()=>document.querySelector('.wb-main .el-table__body')?.innerText.includes('GD-2026-11-0008')&&document.querySelector('.wb-head')?.innerText.includes('日期'))
  const b=await capture('final-cut')
  if(b.rows.length!==1 || b.rows[0]!=='GD-2026-11-0008' || !b.stats.includes('未完工量 5000')) throw Error('切炭核对异常')
  console.log(await page.evaluate(()=>[...document.scripts].map(s=>s.src).filter(s=>s.includes('assets/index-'))))
}
