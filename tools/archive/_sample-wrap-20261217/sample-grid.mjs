import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'

export function sampleGrid(task, page) {
  const selector = '.as-panel-RD_SAMPLE_EXT .sg-head-row + tr'
  const background = '客户计划将样品装入现有设备，需要核对接口尺寸。请先试装，再记录不同压力下的出水量和密封情况。\n第二轮请沿用相同条件，分别标注测试时间和样品编号，并附上测试结果。'
  const requirement = '1. 进水压力 0.42 MPa，确认接头没有渗漏。\n2. 流量大于 10 L/min。\n3. 连续运行后检查压降。\n4. 完成后记录测试结果。'
  const read = () => page.evaluate(selector => {
    const row = document.querySelector(selector)
    const rect = row.getBoundingClientRect()
    const sign = row.closest('table').querySelector('.sg-sign-row').getBoundingClientRect()
    const fields = Array.from(row.querySelectorAll('textarea'))
    return {count: fields.length, height: row.offsetHeight, width: row.offsetWidth,
      zoom: getComputedStyle(row.closest('.approval-sheet')).zoom,
      gap: sign.top - rect.bottom, fields: fields.map(e => [e.value.length,e.clientHeight,e.scrollHeight,e.scrollWidth-e.clientWidth]),
      contained: fields.every(e => e.getBoundingClientRect().bottom <= rect.bottom)}
  }, selector)
  const fill = async (i, text) => {
    const target = selector + ' td:nth-child(' + i + ') textarea'
    await page.fill(target, text)
    await page.waitForFunction(({target,text}) => document.querySelector(target).value === text, {target,text})
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
  }
  async function capture(name) {
    const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
    await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
    // 截取表头至签名栏标签，排除单据编号、客户名和人员信息
    const clip = await page.evaluate(() => {
      const sheet = document.querySelector('.as-panel-RD_SAMPLE_EXT')
      const top = sheet.querySelector('.sg-head-row').getBoundingClientRect()
      const bottom = sheet.querySelector('.sg-sign-row').getBoundingClientRect()
      return {x:Math.floor(top.left)-1, y:Math.floor(top.top)-1, width:Math.ceil(top.width)+3, height:Math.ceil(bottom.bottom-top.top)+3, scale:1}
    })
    const { cssVisualViewport } = await page.cdp('Page.getLayoutMetrics', {})
    for (const key of ['x','y','width','height']) clip[key] *= cssVisualViewport.zoom || 1
    const {data} = await page.cdp('Page.captureScreenshot', {format:'png',clip,captureBeyondViewport:false})
    await writeFile(fileURLToPath(new URL(name+'.png',import.meta.url)),Buffer.from(data,'base64'))
  }
  return { read, fill, capture, background, requirement, selector }
}
