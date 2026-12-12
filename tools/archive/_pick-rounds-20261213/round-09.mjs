const task = await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
if (!await page.evaluate(()=>location.hostname==='localhost' && location.hash.endsWith('id=3013') && document.querySelector('.mp')?.innerText.includes('GD-2026-12-0017') && document.querySelector('.mp')?.innerText.includes('LL-2026-12-0010'))) throw Error('Unexpected test ledger')
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:940,deviceScaleFactor:1,mobile:true})
await page.waitForTimeout(450)
async function click(name,scope='.mp') {
  await page.evaluate(({scope,name})=>{const btn=[...document.querySelectorAll(scope+' button')].find(b=>b.textContent.trim()===name&&b.offsetWidth&&!b.disabled); if(!btn) throw Error('button missing '+name);btn.click()},{scope,name})
  await page.waitForTimeout(750)
}
async function shot(file) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.waitForTimeout(500)
 await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-pick-20261212-2235/'+file+'.png'})
}
await click('确定提交','.el-message-box')
await page.waitForTimeout(1000)
console.log(await page.evaluate(()=>[document.querySelector('.mp-state')?.textContent,document.querySelector('.mp-err')?.innerText,document.querySelector('.mp-rounds')?.innerText,[...document.querySelectorAll('.mp-line-qty')].map(r=>r.innerText)]))
await shot('mobile-full')
