const task=await useTaskSpace('pick-main-material-20261104')
const page=await task.newPage()
const shot=async name=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.substring(1)})
}

await page.goto('http://36.140.66.163:8090/?release=33e4ced207')
await page.waitForFunction(()=>!!document.querySelector('#app')?.children.length,undefined,{timeout:18000})
const live=await page.evaluate(()=>({
 entry:[...document.scripts].map(s=>s.getAttribute('src')).find(s=>s?.includes('assets/index-')),
 login:document.querySelectorAll('input[type=password]').length,
 rendered:document.querySelector('#app')?.innerText?.length>0
}))
console.log(page.label,live)
if (!live.rendered || !live.entry?.endsWith('index-Bb4x1VtI.js')) throw Error('release')
if (live.login===1 && await page.evaluate(()=>[...document.querySelectorAll('input:not([readonly])')].every(n=>!n.value))) await shot('live')
