const task = await useTaskSpace('pu-split-offline-20261221')
const page = task.page('p1')
async function capture(name) {
 const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
 await task.cdp('Browser.setWindowBounds', {windowId, bounds: {windowState:'normal'}})
 const {fileURLToPath} = await import('node:url')
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const ratio = '.gl-ratio .el-input-number input'
await page.fill(ratio, '50')
await page.press(ratio, 'Tab')
const qty = '.gl tr.el-table__row .el-input-number input[max="550"]'
await page.waitForSelector(qty)
await page.fill(qty, '550')
await page.press(qty, 'Tab')
const report = await page.evaluate(s => ({
  value:document.querySelector(s).value,
  caps:[...document.querySelectorAll('.gl tr.el-table__row')].map(r=>r.querySelector('.el-input-number input')?.max),
  errors:window.demo.errors,
}),qty)
console.log(report)
if (report.errors.length || report.value!=='550' || report.caps.join()!=='550,650,300,150') throw Error('合单上限有误')
await capture('merge')
for(const locale of ['en','ja','zh-CN']) {
  await page.evaluate(l=>window.demo.lang(l),locale)
  console.log(locale,await page.evaluate(()=>document.querySelector('.gl-ratio .gl-tip').innerText))
}
// 仅调用页面内的模拟方法，确认合单传递了弹窗当前比例和实际数量。
await page.click('loc=role:button[name="确定合单生单"]')
await page.waitForFunction(()=>!!window.demo.submitted||window.demo.errors.length,undefined,{timeout:3000})
const result=await page.evaluate(()=>({ratio:window.demo.submitted?.overRatio,qty:window.demo.submitted?.docs[0].lines[0].qty,
  api:performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/')).length, errors:window.demo.errors}))
console.log(result)
if(result.errors.length || result.api || result.ratio!==0.5 || result.qty!==550) throw Error('合单参数有误')
