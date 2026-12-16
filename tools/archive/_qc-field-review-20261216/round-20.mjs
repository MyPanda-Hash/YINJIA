const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p4')
async function shot(name,sel,maxHeight=640,maxWidth=1960) {
 const {windowId}=await page.cdp('Browser.getWindowForTarget')
 await page.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 const box=await page.evaluate(sel=>{const e=[...document.querySelectorAll(sel)].find(n=>n.offsetWidth>0);if(!e)return null;const r=e.getBoundingClientRect();const x=Math.max(0,r.x),y=Math.max(0,r.y);return {x,y,width:Math.min(innerWidth,r.right)-x,height:Math.min(innerHeight,sel.endsWith(" .q-section")?r.top+420:r.bottom)-y,scale:1}},sel)
 if(!box||box.width<100||box.height<20) throw Error('No visible '+sel)
 const {zoom=1}=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport
 box.width=Math.min(box.width,maxWidth)
 box.height=Math.min(box.height,maxHeight)
 for(const k of ['x','y','width','height'])box[k]*=zoom
 const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:box})
 const fs=await import('node:fs/promises')
 await fs.writeFile('D:/workspace/yinjia/_scratch/ego-qc-field-20261216-2140/'+name+'.png', Buffer.from(data,'base64'))
}
const base='http://127.0.0.1:5174/#/'
const {default:assert}=await import('node:assert/strict')
for (const code of ['QC_SCY','QC_BHG']) {
  await page.goto(base+'panelx/list/'+code)
  await page.waitForFunction(code=>document.querySelectorAll('.as-panel-'+code+' .q-sign-date input').length===15,code)
  const facts=await page.evaluate(code=>[...document.querySelectorAll('.as-panel-'+code+' .q-section')].map(n=>({
    label:n.innerText.split('\n')[0],signatureEmpty:n.querySelector('.q-sign-input input')?.value==='',
    dates:[...n.querySelectorAll('.q-sign-date input')].map(e=>e.value),
  })),code)
  assert.deepEqual(facts.map(n=>n.label),['异常描述','原因分析','改善对策','效果跟踪','品质部意见'])
  assert.ok(facts.every(n=>n.dates.length===3&&n.dates.every(s=>!s)))
  if(code==='QC_BHG')assert.ok(facts.every(n=>n.signatureEmpty))
  console.log(code,'五段日期留空，签名控件',facts.length)
  if(code==='QC_SCY'){
    await shot('scy-pick-line','.as-panel-QC_SCY',470)
    await page.snapshot()
    await page.click('.as-panel-QC_SCY .as-ref-ctl[title="选生产工单"] >> nth=0')
    await page.waitForFunction(()=>document.querySelectorAll('.el-dialog .el-table__row').length>0)
    console.log('可选工单行',await page.evaluate(()=>document.querySelectorAll('.el-dialog .el-table__row').length))
    await page.snapshot()
    await page.click('loc=role:button[name="取消"]')
    await page.waitForSelector('.el-dialog',{state:'hidden'})
  }else await shot('bhg-sign-dates','.as-panel-QC_BHG .q-section',418)
}
await page.goto(base+'panelx/list/QC_INSP_REQ')
await page.waitForSelector('.rsp-page-tab')
for (const category of ['超滤','T筒']){
  await page.snapshot()
  await page.click('text="'+category+'"')
  await page.waitForFunction(category=>document.body.innerText.includes(category+'检验要求'),category)
  console.log('检验页签',await page.evaluate(()=>document.querySelector('.rsp-page-tab.active')?.innerText))
}
await shot('inspection-tabs','.rsp-pages')
for(const [path,category] of [['assemblySpec','组装'],['materialSpec','材料']]){
  const name='来料检验规范（'+category+'）'
  await page.goto(base+'qc/'+path)
  await page.waitForFunction(name=>document.querySelector('.sf-title')?.innerText===name&&document.querySelector('.sf-bar .el-button--primary'),name)
  await page.snapshot()
  await page.fill('.sf-bar input','规范')
  await page.click('loc=role:button[name="搜索"]')
  await page.waitForSelector('.sf-main .el-loading-mask',{state:'hidden'})
  assert.equal(await page.evaluate(()=>document.querySelector('.sf-bar input').value),'规范')
  if(path==='materialSpec')await shot('material-spec-results','.sf-page',208,720)
  await page.snapshot()
  await page.click('loc=role:button[name="上传"]')
  await page.waitForFunction(name=>[...document.querySelectorAll('.el-dialog .el-form-item:first-child .el-form-item__content')].some(n=>n.offsetWidth>0&&n.innerText===name&&!n.closest('[class*="enter-active"]')),name)
  console.log(name,'上传弹窗分类正确')
  if(path==='assemblySpec')await shot('assembly-spec-upload','.el-dialog')
  await page.snapshot()
  await page.click('loc=role:button[name="取消"]')
  await page.waitForFunction(()=>[...document.querySelectorAll('.el-dialog')].every(n=>n.offsetWidth===0))
}
console.log('PASS 未保存业务单据，未上传文件')
