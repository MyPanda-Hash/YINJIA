const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
const normal = async () => {
  const win=await page.cdp('Browser.getWindowForTarget',{})
  if (win.windowId) await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
}
const shot=async name=>{await normal();await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-field-review-20261216-2130/'+name+'.png'})}
await page.goto('http://127.0.0.1:5174/#/dashboard')
await page.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('我的桌面'))
console.log((await page.snapshot()).slice(0,180))
try{
 for (const [roles,route] of [[['RD_APPROVAL','PU_ORDER'],'/panelx/list/PU_ORDER'],[[],'/no-menu'],[['RD_APPROVAL','PU_ORDER'],'/panelx/list/PU_ORDER'],[['DASHBOARD'],'/dashboard']]){
  await page.evaluate(async visiblePanels=>{
   const {useUserStore}=await import('/src/stores/user.js')
   const user=useUserStore()
   if(user.factory?.code && user.factory?.code!=='YJ_TEST')throw Error('Test ledger required')
   user.$patch({isAdmin:false,visiblePanels})
  },roles)
  await page.waitForFunction(url=>location.hash==='#'+url&&document.querySelector('.tabsbar .tab.active')&&(url!=='/no-menu'||document.querySelector('.no-menu')),route,{timeout:6000})
  const state=await page.evaluate(async()=>{
   const {useTabsStore}=await import('/src/stores/tabs.js')
   const tabs=useTabsStore()
   return {url:location.hash,active:tabs.active,home:tabs.accountHome?.path,bar:[...document.querySelectorAll('.tabsbar .tab')].map(t=>t.innerText),notice:document.querySelector('.no-menu')?.innerText}
  })
  console.log(state)
  if (state.active!==route ||state.bar.length!==1)throw Error('页签与地址不同步')
  if(route==='/no-menu')await shot('no-menu')
 }
}finally{await page.reload()}
