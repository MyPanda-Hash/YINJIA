const task = await useTaskSpace('本机8090增量复核-20261216-1403')
const page = task.page('p1')
const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
await page.waitForFunction(()=>document.querySelector('.sa-defaults .el-input-number input')?.value==='20',undefined,{timeout:8000})
const readDefaults=async()=>page.evaluate(()=>{
 const group=document.querySelector('.sa-defaults')
 const inputs=group?.querySelectorAll('.el-input-number input') || []
 const bounds=group?.getBoundingClientRect()
 return {path:location.pathname+location.hash.split('?')[0],count:inputs.length, value:inputs[0]?.value, markup:inputs[0]?.outerHTML.slice(0,120),bounds:bounds?.toJSON(),chunk:document.querySelector('script[type=module][src*="assets/index-"]')?.getAttribute('src')}
})
console.log(await readDefaults())
const {bounds:b,value,count,chunk} = await readDefaults()
if (!b || count!==1 || value!=='20' || !chunk?.endsWith('index-3NszZtRX.js')) throw Error('Wrong build or defaults')
const clip={x:Math.ceil(b.x), y:Math.ceil(b.y),width:Math.floor(b.width),height:Math.floor(b.height),scale:1}
// 仅保留配置区，屏蔽下方供应商账号和业务数据。
const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip})
const fs=await import('node:fs/promises')
await fs.writeFile('D:/workspace/yinjia/_scratch/ego-local8090-20261216-1403/local8090-defaults.png',Buffer.from(data,'base64'),{flag:'wx'})
console.log((await page.snapshot()).split('\n').filter(x=>/最高超额比例|spinbutton/.test(x)).slice(0,3))
