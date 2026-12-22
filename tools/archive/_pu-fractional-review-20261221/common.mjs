import assert from 'node:assert/strict'
const task = await useTaskSpace('pu-fractional-review-20261221')
const page = task.page('p1')
async function capture(name) {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
  const {fileURLToPath} = await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const line=(panel,cap)=>'.'+panel+' tr.el-table__row:has(.el-input-number input[max="'+cap+'"])'
async function pick(panel,cap) {
  const row=line(panel,cap)
  const qty=row+' .el-input-number input[max="'+cap+'"]'
  const checked=await page.evaluate(s=>document.querySelector(s+' .el-checkbox input').checked,row)
  if (!checked) await page.click(row+' .el-checkbox')
  await page.waitForFunction(s=>!document.querySelector(s)?.disabled,qty,{timeout:4000})
  return qty
}
async function report(panel) {
 const data=await page.evaluate(p=>({
   errors:demo.errors,api:performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/')).length,
   posts:demo.posts,total:document.querySelector(p==='.gl'?'.gl-foot':'.bsd-count')?.innerText,
   rows:[...document.querySelectorAll(p+' tr.el-table__row')].map(r=>({checked:r.querySelector('.el-checkbox input')?.checked,qty:r.querySelector('.el-input-number input')?.value,max:r.querySelector('.el-input-number input')?.max})),
 }),'.'+panel)
 console.log(JSON.stringify(data))
 assert.equal(data.api,0); assert.deepEqual(data.errors,[])
 return data
}
export {task,page,pick,line,report,assert,capture}
