export async function capture(task,page,name,extra=0){
  const w=await page.cdp('Browser.getWindowForTarget',{})
  if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
  const clip=await page.evaluate(extra=>{
    const r=document.querySelector('.apv-panel').getBoundingClientRect()
    const last=document.querySelector('.apv-table tbody tr:last-child')?.getBoundingClientRect()
    const bottom=Math.max(last.bottom+20,document.querySelector('.apv-tree-list').getBoundingClientRect().top+160,r.top+extra)
    return {x:r.x,y:r.y,width:r.width,height:Math.min(r.height,bottom-r.y)}
  },extra)
  const {zoom=1}=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport
  for(const k of Object.keys(clip))clip[k]=Math.round(clip[k]*zoom)
  await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.slice(1),clip})
}

export async function choose(page,value,project){
 const point=await page.evaluate(v=>{
  const e=[...document.querySelectorAll('.el-select-dropdown__item')].find(e=>e.offsetWidth&&e.innerText.trim()===v)
  const r=e.getBoundingClientRect()
  if(!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error('下拉候选被遮挡')
  return [r.x+r.width/2,r.y+r.height/2]
 },value)
 await page.mouse.click(...point,{label:'选中筛选条件 '+value})
 await page.waitForFunction(p=>document.querySelectorAll('.apv-table tbody tr').length===1 && document.querySelector('.apv-table tbody tr').innerText.includes(p),project,{timeout:3500})
 console.log(value,await page.evaluate(()=>document.querySelector('.apv-table tbody tr').innerText))
 await page.click('loc=role:button[name="重置"]')
 await page.waitForFunction(()=>document.querySelectorAll('.apv-table tbody tr').length===3)
}
