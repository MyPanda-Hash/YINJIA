const name = 'pick-main-material-20261104-batch-availability-20261218'
const task = await useTaskSpace(name)
const page = task.page('p1')

const {default:assert}=await import('node:assert/strict')
const state=async()=>page.evaluate(()=>({
  rows:[...document.querySelectorAll('.bsd-printed tr.el-table__row')].map(r=>{
    const box=r.querySelector('input[type=checkbox]')
    const qty=r.querySelector('input.el-input__inner')
    const cell=r.querySelector('.bsd-key')
    return {cls:r.className,batch:cell?.innerText,checked:box?.checked,locked:box?.disabled,qty:qty?.value,readonly:qty?.disabled,color:getComputedStyle(cell).color,background:getComputedStyle(r.cells[2]).backgroundColor}
  }),
  headers:[...document.querySelectorAll('.bsd .el-table__header')].map(h=>h.innerText.trim().split(/\s+/).slice(0,2)),
  count:document.querySelector('.bsd-count')?.innerText,
  badges:[...document.querySelectorAll('.bsd .el-table__body .el-tag, .bsd-status')].length,
  errors:window.demo.errors
}))
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
// 系统缩放时 page.screenshot 会多截右下白边。按弹窗真实尺寸取图。
const shoot=async(filename,selector='.el-dialog')=>{
  const clip=await page.evaluate(async s=>{
    await document.fonts.ready
    await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)))
    const el=document.querySelector(s)
    await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))
    const {x,y,width,height}=el.getBoundingClientRect()
    return {x:x+scrollX,y:y+scrollY,width,height,scale:1}
  },selector)
  const zoom=(await page.cdp("Page.getLayoutMetrics")).cssVisualViewport.zoom || 1
  for (const k of ["x","y","width","height"]) clip[k]=Math.round(zoom*clip[k])
  const result=await page.cdp('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:true})
  const {writeFile}=await import('node:fs/promises')
  await writeFile(new URL(filename,import.meta.url),Buffer.from(result.data,'base64'))
}
await page.click('.bsd > .el-table tr.bsd-selected .el-checkbox')
await page.click('.bsd-printed tr:nth-child(3) .el-checkbox')
await page.waitForFunction(()=>document.querySelector('.bsd-count')?.innerText.includes('1476'))
await page.hover('.bsd-printed-title')
await shoot('selected.png','.bsd-printed')
const s=await state()
const row=s.rows[2]
console.log(row,s.count,s.errors)
assert.deepEqual(s.errors,[])
assert.equal(s.count,'已选 1 行 · 本次合计: 1476')
assert.equal(row.qty,'1476')
assert.equal(row.readonly,false)
assert.equal(row.checked,true)
assert.notEqual(row.background,s.rows[3].background)
assert.notEqual(row.background,s.rows[1].background)
assert.equal(s.badges,0)
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('批次明细')||l.includes('已选')))
