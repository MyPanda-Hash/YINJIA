const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
console.log(await page.evaluate(async()=>{
 const lib=performance.getEntriesByType('resource').map(e=>e.name).find(n=>/deps\/vue\.js/.test(n))
 if(!lib)return 'missing vue'
 const {createApp,h,ref}=await import(lib)
 const {default:Dialog}=await import('/src/core/views/QrLabelDialog.vue')
 const labels=[1,2,3].map(i=>({code:'M-00'+i,lot:'B-00'+i,name:'样例物料',qty:25,unit:'kg',doc:'PO-00'+i,warehouse:'原料仓',supplier:'示例材料厂'}))
 const active=ref(false)
 window.sample=createApp({render:()=>h(Dialog,{modelValue:active.value,labels})})
 window.sample.mount(document.body.appendChild(document.createElement('div')))
 active.value=true
 return 'mounted'
}))
console.log((await page.snapshot()).slice(-440))
