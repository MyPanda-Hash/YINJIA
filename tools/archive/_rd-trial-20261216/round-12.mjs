const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
const url='http://36.140.66.163:8090/#/panelx/list/RD_PROGRESS'
if((await page.url())!==url) await page.goto(url)
else await page.reload()
await page.waitForSelector('.progress-sheet .ps-title',{timeout:20000})
const snapshot = await page.snapshot()
if (!snapshot.includes('button "YINJIA-MES"')) throw Error('账套不匹配')
await page.waitForSelector('.progress-sheet tbody .ps-empty',{timeout:10000})
const result=await page.evaluate(()=>({
  count:document.querySelectorAll('.progress-sheet').length,
  empty:document.querySelector('.progress-sheet tbody .ps-empty')?.innerText.trim(),
  rows:document.querySelectorAll('.progress-sheet tbody .ps-code-cell').length,
  title:document.querySelector('.progress-sheet .ps-title')?.innerText,
  rule:!!document.querySelector('.progress-sheet .ps-principle-text')?.innerText.trim()
}))
console.log(result)
if(result.count!==1 || result.empty!=='暂无数据' || result.rows || !result.rule) throw Error('项目控制未清空')
const shot='after'
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.waitForFunction(()=>document.visibilityState==='visible')
console.log(await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-trial-20261216/'+shot+'.png'}))
