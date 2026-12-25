export async function probe(page,task){
  const {writeFile} = await import('node:fs/promises')
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  async function capture(name,selector='.label-paper'){
    await page.waitForFunction(s=>document.querySelector(s)?.getBoundingClientRect().height>0,selector)
    await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))})
    const info=await page.evaluate(s=>{
      const el=[...document.querySelectorAll(s)].find(x=>x.getBoundingClientRect().height>0)
      const {x,y,width,height}=el.getBoundingClientRect()
      return {selected:el.querySelector('input:checked')?.value,text:el.innerText,overflow:el.scrollWidth-el.clientWidth,clip:{x:Math.max(0,x-8),y:Math.max(0,y-6),width:Math.min(width+16,innerWidth-x),height:height+12,scale:1}}
    },selector)
    console.log(name,info)
    // 本机浏览器缩放 80%，clip 单位为设备独立像素。
    const ratio = (await page.cdp('Page.getLayoutMetrics')).cssVisualViewport.zoom || 1
    for(const k of ['x','y','width','height'])info.clip[k]*=ratio
    info.clip.scale=1
    const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:info.clip,captureBeyondViewport:false})
    await writeFile(new URL(name+'.png',import.meta.url),Buffer.from(data,'base64'))
    return info
  }
  async function check(name,expected,selector){
    const {selected,overflow,text}=await capture(name,selector)
    if(selected!==expected || overflow>1 || text.includes('{w}') || text.includes('{h}'))throw Error('paper or layout mismatch')
  }
  async function viewport(width,height=840){
    const {zoom}= (await page.cdp('Page.getLayoutMetrics')).cssVisualViewport
    await page.cdp('Emulation.setDeviceMetricsOverride',{width:Math.round(width*zoom),height:Math.round(height*zoom),deviceScaleFactor:1/zoom,mobile:false})
    console.log('width',await page.evaluate(()=>innerWidth))
  }
  return {check,viewport}
}
