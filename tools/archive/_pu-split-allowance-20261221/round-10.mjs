const task = await useTaskSpace('pu-split-offline-20261221')
const page = task.page('p1')
async function capture(name) {
 const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
 await task.cdp('Browser.setWindowBounds', {windowId, bounds: {windowState:'normal'}})
 const {fileURLToPath} = await import('node:url')
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const qty='.bsd tr.el-table__row .el-input-number input[max="550"]'
await page.fill(qty, '551')
await page.press(qty, 'Tab')
await page.waitForFunction(s => Number(document.querySelector(s)?.value)===550,qty,{timeout:3000})
const checked = await page.evaluate(s => ({val:document.querySelector(s).value, max:document.querySelector(s).max,
  caps:[...document.querySelectorAll('.bsd tr.el-table__row')].map(tr=>tr.querySelectorAll('td.bsd-key')[1]?.innerText), errors:window.demo.errors}),qty)
console.log(checked)
if(checked.errors.length || checked.caps.join()!=='550,950') throw Error('分批送料上限不符')
await capture('batch')
for(const locale of ['en','ja','zh-CN']) {
  await page.evaluate(l=>window.demo.lang(l),locale)
  console.log(locale,await page.evaluate(()=>[...document.querySelectorAll('.bsd-tip')].map(el=>el.innerText).join(' ').slice(0,260)))
}
await page.evaluate(()=>window.demo.merge())
await page.waitForFunction(()=>window.demo.errors.length||document.querySelector('.gl tr.el-table__row .el-input-number input'),undefined,{timeout:5000})
console.log(await page.evaluate(()=>({errors:window.demo.errors, caps:[...document.querySelectorAll('.gl tr.el-table__row')].map(r=>r.querySelector('.el-input-number input')?.max)})))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('spinbutton')||s.includes('确定合单')).slice(0,13))
console.log(await page.evaluate(()=>document.querySelector('.gl-ratio .el-input-number input')?.outerHTML))
