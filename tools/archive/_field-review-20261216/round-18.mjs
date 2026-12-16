const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
const normal = async () => {
  const win=await page.cdp('Browser.getWindowForTarget',{})
  if (win.windowId) await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
}
const shot=async name=>{await normal();await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-field-review-20261216-2130/'+name+'.png'})}
const hidePrivate=async()=>await page.evaluate(()=>{const s=document.createElement('style');s.id='privacy';s.textContent='.material-summary .el-table__body-wrapper,.portal-header,.topbar,.dashboard,.panelx-list,.app-header{visibility:hidden!important}';document.head.append(s)})
const unhide=async()=>await page.evaluate(()=>document.querySelector('#privacy')?.remove())
for (const [key,title] of [['incomingSummary','外部来料'],['selfSummary','自制']]) {
 await page.goto('http://127.0.0.1:5174/#/qc/'+key)
 await page.waitForFunction(t=>document.querySelector('.material-summary strong')?.innerText.includes(t)&&!document.querySelector('.material-summary .el-loading-mask'),title,{timeout:9000})
 const state=await page.evaluate(()=>({title:document.querySelector('.material-summary strong').innerText,totals:[...document.querySelectorAll('.material-summary .totals b')].map(n=>+n.textContent),err:document.querySelector('.material-summary .el-alert')?.innerText}))
 console.log(state)
 if(state.err||state.totals[1]!==state.totals[2]+state.totals[3]) throw Error('summary check')
 await hidePrivate()
 await shot(key)
 await unhide()
}
console.log(await page.evaluate(async()=>{
 const {useLocaleStore}=await import('/src/stores/locale.js')
 const store=useLocaleStore(),orig=store.locale,labels=[]
 try{ for(const lang of ['en','ja']){await store.set(lang); await new Promise(requestAnimationFrame); labels.push([lang,document.querySelector('.material-summary strong').innerText,document.querySelector('.material-summary .totals').innerText])}}
 finally{await store.set(orig)}
 return labels
}))
