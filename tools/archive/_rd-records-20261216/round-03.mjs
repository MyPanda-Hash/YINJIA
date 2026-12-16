const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
const shot=async(name)=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-records-20261216-2135/'+name+'.png'})}
console.log((await page.snapshot({scope:'full_page'})).slice(0,700))
await page.click('text="字段编辑"')
await page.waitForSelector('.fe-list')
console.log((await page.snapshot()).split('dialog').pop().slice(0,1000))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.record-groups input')].map(x=>[x.placeholder,x.value])))
await shot('parent-headers')
