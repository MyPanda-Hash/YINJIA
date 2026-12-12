const task = await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
if (!await page.evaluate(()=>location.hostname==='localhost' && location.hash.endsWith('id=3013') && document.querySelector('.mp')?.innerText.includes('GD-2026-12-0017') && document.querySelector('.mp')?.innerText.includes('LL-2026-12-0010'))) throw Error('Unexpected test ledger')
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:940,deviceScaleFactor:1,mobile:true})
await page.waitForTimeout(450)
async function shot(file) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.waitForTimeout(500)
 await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-pick-20261212-2235/'+file+'.png'})
}
async function click(name,scope='.mp') {
  await page.evaluate(({scope,name})=>{const btn=[...document.querySelectorAll(scope+' button')].find(b=>b.textContent.trim()===name&&b.offsetWidth&&!b.disabled); if(!btn) throw Error('button missing '+name);btn.click()},{scope,name})
  await page.waitForTimeout(750)
}
if(await page.evaluate(()=>document.querySelector('.mp-qty input')?.value)!=='20')throw Error('unexpected qty')
await click('写入')
console.log(await page.evaluate(()=>[document.querySelector('.mp-err')?.textContent,[...document.querySelectorAll('.mp-line-qty')].map(r=>r.innerText),document.documentElement.scrollWidth]))
await shot('mobile-20')
await click('提交本次领料')
console.log(await page.evaluate(()=>document.querySelector('.el-message-box')?.innerText))
