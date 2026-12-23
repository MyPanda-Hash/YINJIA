const task = await useTaskSpace('pick-main-material-20261104-rd-edit-1223')
const page = task.page('p1')
const base='http://127.0.0.1:15173/'
const other=task.page("p2")
const pages=[page,other]
const test=async p=>{if(!await p.evaluate(()=>JSON.parse(localStorage.mes_user||'{}').factory==='YJ_TEST'&&location.origin==='http://127.0.0.1:15173'))throw Error('local test only')}
const inspect=async p=>{await test(p);console.log((await p.snapshot()).split('\n').filter(s=>/未保存|存为草稿|正在编辑|未找到|正在确认|暂时无法|保存成功/.test(s)).slice(-10));console.log(await p.evaluate(()=>[location.hash,document.querySelector('.approval-side')?.innerText.slice(0,188),[...document.querySelectorAll('.approval-layout textarea:not([disabled]):not([readonly]),.approval-layout input:not([disabled]):not([readonly])')].slice(0,5).map(e=>[e.className,e.placeholder,e.value.length])]))}
const tag='RD-EDIT-UI-1223-1311'
const controls=['css=.approval-layout tr input.el-input__inner:not([readonly]) >> nth=4','css=.approval-layout .as-fill-area textarea >> nth=1']
const values=async p=>await p.evaluate(()=>[...document.querySelectorAll('.approval-layout tr input,.approval-layout .as-fill-area textarea')].filter(el=>el.value.includes('RD-EDIT-UI')).map(el=>[el.closest('tr')?.innerText.slice(0,16)||el.closest('.as-fill-area')?.parentElement?.parentElement?.innerText.slice(0,15),el.value]))
const docs=[['RD_PROD_INFO','PI-2026-12-0010'],['RD_APPROVAL','LXA-2026-12-0002']]
const link=([code,no])=>base+'#/panelx/list/'+code+'?docNo='+no
const snap=async(p,file)=>{const {windowId}=await p.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await p.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-edit-20261223-1310/'+file+'.png'})}
const p=task.page('p3')
await test(p)
if(!(await values(p)).length)throw Error('wrong record')
await p.fill('css=.approval-layout tr input.el-input__inner:not([readonly]) >> nth=5','RD-EDIT-UI-offline')
console.log(await values(p))
await p.cdp('Network.enable',{})
try{
 await p.cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1})
 await p.waitForFunction(()=>document.querySelector('.rd-edit-hint')?.innerText.includes('暂停编辑'),undefined,{timeout:25000})
 console.log('offline protected')
 await page.waitForFunction(()=>document.querySelector('.approval-side')?.innerText.includes('保存为草稿'),undefined,{timeout:90000})
 await inspect(page)
 if(!(await values(page)).length)throw Error('wrong record')
 await page.click('css=.as-side-btn:text-is("保存为草稿")')
 await page.waitForFunction(()=>document.body.innerText.includes('保存成功'),undefined,{timeout:6000})
}finally{
 await p.cdp('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
}
await p.waitForFunction(()=>document.querySelector('.rd-edit-hint')?.innerText.includes('单据已更新'),undefined,{timeout:27000})
await inspect(p)
await snap(p,'offline-preserved')
