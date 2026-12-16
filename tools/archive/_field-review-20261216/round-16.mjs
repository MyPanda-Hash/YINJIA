const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
const normal = async () => {
  const win=await page.cdp('Browser.getWindowForTarget',{})
  if (win.windowId) await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
}
const shot=async name=>{await normal();await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-field-review-20261216-2130/'+name+'.png'})}
await page.click('text="广东省惠州市同安路6号华北工控科技园二期B栋8楼"')
await page.waitForFunction(()=>document.querySelector('.delivery-fields')?.innerText.includes('同安路'))
console.log(await page.evaluate(async()=>{
 const {deliveryNoteHtml}=await import('/src/business/print-formats.js')
 const header=document.querySelector('.delivery-fields')
 const doc={供应商:'测试供应商',送货日期:header.querySelector('input').value,送货地址:header.querySelector('.el-select__selected-item:not(.is-hidden):not(.el-select__input-wrapper)')?.innerText || header.innerText.split('送货地址').at(-1).trim()}
 const rows=[{来源订单号:'YJ-20261212-06',物料编码:'A-01',物料名称:'端盖',规格型号:'标准件',单位:'PCS',数量:100,赠品数量:5},{来源订单号:'YJ-20261213-08',物料编码:'A-02',物料名称:'密封垫',规格型号:'标准件',单位:'PCS',数量:120,备注:'分箱'}]
 const html=deliveryNoteHtml(doc,rows,{paper:'A4'})
 const frame=document.createElement('iframe')
 frame.id='proof'
 frame.style.cssText='position:fixed;inset:0;background:#fff;z-index:99999;width:100vw;height:100vh;border:0'
 document.body.append(frame)
 const d=frame.contentDocument
 d.body.style='width:190mm;margin:30px auto;color:black;font-family:Microsoft YaHei'
 d.body.innerHTML=html
 return {doc,headers:[...d.querySelectorAll('th')].map(e=>e.innerText),notes:d.querySelectorAll('.notes>div:not(.t)').length,overflow:d.body.scrollWidth-d.body.clientWidth,qr:d.images.length}
}))
await shot('delivery')
await page.evaluate(()=>document.getElementById('proof').remove())
