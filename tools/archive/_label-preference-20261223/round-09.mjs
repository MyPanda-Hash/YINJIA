const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
const {writeFile} = await import('node:fs/promises')
const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
async function capture(name,selector='.label-paper'){
  await page.waitForFunction(s=>document.querySelector(s)?.getBoundingClientRect().height>0,selector)
  await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))})
  const info=await page.evaluate(s=>{
    const el=[...document.querySelectorAll(s)].find(x=>x.getBoundingClientRect().height>0)
    const {x,y,width,height}=el.getBoundingClientRect()
    return {selected:el.querySelector('input:checked')?.value,text:el.innerText,overflow:el.scrollWidth-el.clientWidth,clip:{x:x+scrollX,y:y+scrollY,width,height,scale:1}}
  },selector)
  console.log(name,info)
  const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:info.clip,captureBeyondViewport:true})
  await writeFile(new URL(name+'.png',import.meta.url),Buffer.from(data,'base64'))
  return info
}
await page.click('text="打印材料码"')
await page.waitForFunction(()=>document.querySelector('.mlq-dlg .label-paper input:checked'))
console.log((await page.snapshot()).split('\n').filter(x=>x.includes(' mm')||x.includes('页眉和页脚')))
const view=await capture('supplier-default','.mlq-dlg .label-paper')
if(view.selected!=='75x100')throw Error('default size')
