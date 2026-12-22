import assert from 'node:assert/strict'
const name='other-pick-20261222-154022'
const task=(await listTaskSpaces()).some(s=>s.name===name) ? await useTaskSpace(name) : await createTaskSpace(name)
const page=task.page('p1')
const snapshot=()=>page.snapshot({scope:'full_page'})
const settle=()=>page.evaluate(async()=>{
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))
})
const size=async (width=375,height=812)=>{
  await page.cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true})
  await settle()
}
const start=async (preview=false)=>{
  await page.cdp('Network.enable',{})
  await page.cdp('Network.setBlockedURLs',{urls:['*/api/*']})
  if(preview) await size(800,750)
  else await size()
  await page.goto('http://localhost:5173/other-pick-review.html'+(preview?'?preview':''))
  await page.waitForFunction(()=>window.ready||window.failures?.length,undefined,{timeout:12000})
  assert.deepEqual(await page.evaluate(()=>[window.ready,window.failures]),[true,[]])
  await settle()
  await snapshot()
}
const shot=async (name,width)=>{
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  await settle()
  const info=await page.evaluate(()=>({
    w:innerWidth,scroll:Math.max(document.body.scrollWidth,document.documentElement.scrollWidth),
    errors:window.failures,api:performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/')).length,
  }))
  console.log(name,info)
  assert.deepEqual(info,{w:width,scroll:width,errors:[],api:0})
  await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.slice(1)})
}
const click=async sel=>{
  await snapshot()
  await page.evaluate(s=>{
    const nodes=[...document.querySelectorAll(s)].filter(el=>el.offsetHeight)
    if(nodes.length!==1 || nodes[0].disabled) throw Error(s+' '+nodes.length+' '+nodes[0]?.outerHTML)
    nodes[0].click()
  },sel)
  await settle()
}
const fill=async (sel,value)=>{
  await snapshot()
  await page.fill(sel,value)
  await settle()
  assert.equal(await page.evaluate(s=>document.querySelector(s).value,sel),value)
}
const mode=async role=>{await page.evaluate(v=>window.viewRole(v),role);await settle();await click('.mp-modes button:last-child')}
const lang=async value=>{await page.evaluate(v=>window.setLang(v),value);await settle()}
const data=async()=>page.evaluate(()=>({
  ops:window.ops,errors:window.failures,
  digits:[...document.querySelectorAll('.op-item dd')].map(el=>el.textContent),
  body:document.body.innerText
}))
export {page,settle,fill,size,shot,start,assert,click,mode,lang,data}
