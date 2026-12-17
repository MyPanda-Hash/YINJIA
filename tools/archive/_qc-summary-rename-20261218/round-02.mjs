const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
const inspect = () => page.evaluate(() => {
  const body = document.querySelector('.leftnav .fly-card .card-body')
  const all = [...body.querySelectorAll('.card-item span, .card-group-title')]
  const groups = [...body.querySelectorAll('.card-group')].map(n => n.innerText.split('\n'))
  const clipped = all.filter(n => n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1)
  return { width: innerWidth, overflow: body.scrollWidth-body.clientWidth, items: body.querySelectorAll('.card-item').length,
    clipped:clipped.map(n=>n.textContent), groups:groups.slice(0,3)}
})
const out = name => decodeURIComponent(new URL(name,import.meta.url).pathname.slice(1))
for(const width of [1365,900]){
  const size = {width,height:768,deviceScaleFactor:1,mobile:false}
  await page.cdp('Emulation.setDeviceMetricsOverride',size)
  const zoom = await page.evaluate(()=>devicePixelRatio)
  await page.cdp('Emulation.setDeviceMetricsOverride',{...size,width:Math.round(width*zoom),height:Math.round(size.height*zoom),deviceScaleFactor:1/zoom})
  await page.waitForFunction(w=>Math.abs(innerWidth-w)<=1,width)
  console.log((await page.snapshot()).split('\n').filter(s=>s.includes('品质管理')))
  await page.hover('xpath=//div[contains(@class,"nav-group")]/span[normalize-space(.)="品质管理"]')
  await page.waitForFunction(() => document.querySelector('.fly-card .card-body')?.innerText.includes('流程监控及数据汇总'))
  const data = await inspect()
  console.log(data)
  const wanted = ['流程监控及数据汇总','来料品质流程监控（外部来料）','检验数据汇总表（外部来料）','检验数据汇总表（自制）']
  if (data.overflow || data.clipped.length || JSON.stringify(data.groups[1])!==JSON.stringify(wanted)) throw Error('菜单与对照表不符')
  const clip = await page.evaluate(()=>{
    const r=document.querySelector('.fly-card').getBoundingClientRect()
    return {x:Math.floor(r.x)-14,y:Math.floor(r.y)-4,width:Math.ceil(r.width)+19,height:Math.ceil(r.height)+9}
  })
  const bounds=Object.fromEntries(Object.entries(clip).map(([k,v])=>[k,Math.round(v*zoom)]))
  console.log(await page.screenshot({path:out('menu-'+width+'.png'), clip:bounds}))
}
await page.cdp('Emulation.clearDeviceMetricsOverride')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('检验数据汇总表')))
