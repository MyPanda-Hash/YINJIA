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
await page.click('.bsd-group-toggle')
await page.waitForSelector('.bsd-printed tr.bsd-available:nth-child(3)')
await shoot('available.png','.bsd-printed')
const s=await state()
console.log(s)
assert.deepEqual(s.errors,[])
assert.equal(s.badges,0)
assert.deepEqual(s.headers,[['行号','批次号'],['行号','批次号']])
assert.equal(s.rows[1].locked,true)
assert.equal(s.rows[2].locked,false)
assert.equal(s.rows[2].readonly,true)
assert.notEqual(s.rows[1].color,s.rows[2].color)
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('1476')||l.includes('3000')||l.includes('20261217-01')).slice(-12))
