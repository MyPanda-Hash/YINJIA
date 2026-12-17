import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const task = await createTaskSpace('delivery-remark-20261217-1609')
const page = task.page('p1')
await page.goto('http://localhost:5173/')
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
await page.cdp('Emulation.setEmulatedMedia', {media:'print'})
for (const [paper, mm, h] of [['ROLL241',233,499], ['A4',190,1047], ['ROLL241P',132,881]]) {
  await page.cdp('Emulation.setDeviceMetricsOverride', {
    width:Math.round(mm*96/25.4), height:h, deviceScaleFactor:1.25, mobile:false
  })
  await page.evaluate(async paper => {
    const mod = await import('/src/business/print-formats.js')
    window.print = () => { document.querySelector('#yj-print-host').dataset.ready='1' }
    const render = paper === 'A4' ? mod.printPuDeliveryNoteMerged : mod.printPuOrderNoAmount
    await render({单据编号:'YJ-20261216-04',供应商:'示例供应商',送货日期:'2026-12-17',送货地址:'示例仓库收货区'}, [
      {物料编码:'YJ-TS-004',物料名称:'PP棉',规格型号:'44.1*28.7*215.5',单位:'支',数量:27000,备注:''},
      {来源订单号:paper === 'A4' ? 'YJ-20261216-05' : '',物料编码:'YJ-TS-033',物料名称:'PP棉',规格型号:'40±1*30+1*497.5±0.5',单位:'支',数量:25000,备注:'分箱包装，到货后请按批次分别签收'}
    ], {paper})
  }, paper)
  await page.waitForSelector('#yj-print-host[data-ready="1"] table')
  const sizes = await page.evaluate(() => {
    const t = document.querySelector('#yj-print-host table')
    const widths = [...t.rows[0].cells].map(c=> +(100*c.offsetWidth/t.offsetWidth).toFixed(1))
    return {widths, overflow:t.offsetWidth-innerWidth, rows:[t.rows[1].offsetHeight,t.rows[2].offsetHeight],
      clipped:[...t.querySelectorAll('td,th')].filter(c=>c.scrollWidth>c.clientWidth+1).length}
  })
  await page.screenshot({path:fileURLToPath(new URL(paper+'.png',import.meta.url))})
  const {data} = await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})
  const pages = Buffer.from(data,'base64').toString('latin1').match(/\/Type\s*\/Page\b/g)?.length
  console.log({paper, ...sizes, pages})
  assert.ok(sizes.widths[7] >= 16 && sizes.widths[7] > sizes.widths[2] && sizes.widths[7] > sizes.widths[3])
  assert.ok(sizes.overflow <= 1 && !sizes.clipped && sizes.rows[1]>sizes.rows[0])
  assert.equal(pages,1)
}
