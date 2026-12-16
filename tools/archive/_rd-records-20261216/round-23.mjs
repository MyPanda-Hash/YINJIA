const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
const shot=async(name)=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-records-20261216-2135/'+name+'.png'})}
const input='.slv-add input[placeholder="列名（如：氟化钠）"]'
await page.fill(input,'40%')
await page.click('loc=role:button[name="加入"]')
await page.waitForFunction(()=>document.querySelector('.slv-pv')?.innerText.includes('40%')||document.querySelector('.el-message'),undefined,{timeout:3000}).catch(()=>{})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/40%|百分比|已存在|重复|加一列|加入|取消/.test(x)).slice(-14))
console.log(await page.evaluate(()=>({preview:[...document.querySelectorAll('.slv-pv th')].map(x=>x.textContent.trim()),values:[...document.querySelectorAll('input')].filter(n=>n.value==='40%').length})))
await shot('spike-water-40pct')
