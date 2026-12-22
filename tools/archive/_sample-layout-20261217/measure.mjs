import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function measure(task, page, name) {
  const { windowId } = await page.cdp('Browser.getWindowForTarget')
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const values = ['L: 163.5±0.5mm', '炭棒尺寸：\n3×50×150', '20',
    '外壳：69×63.1×150\n内芯：49×44.5×150\n复合上下盖，检查密封圈。', '阻垢（10克）', '北美款（认证样品）',
    '寿命：5400 L，10 克阻垢料\n余氯去除率：纯水加标次氯酸钠，加标值 2±0.2 mg/L，余氯去除率 ≥80%\n耗氧量去除率：纯水加标单宁酸，加标值 2～3 mg/L，耗氧量去除率 ≥25%\n浊度去除率：纯水加标硅微粉，加标值 15±1 NTU，浊度去除率 ≥50%\n水垢测试：初始水效测试，出水加热后无肉眼可见的水垢。\n流速测试：在进水 0.24 MPa 静压下，流速 ≥3 L/min\n寿命：在 3000 L 内，上述性能都符合标准。\n材料性能：符合 NSF 372',
    '确认配方和实现工艺。']
  const selector = '.as-panel-RD_SAMPLE_EXT .sg-head-row + tr'
  await page.waitForFunction(s => document.querySelectorAll(s+' textarea').length===8,selector)
  // 只给空白控件注入示例文字，不触发 input、保存或提交。
  const state = await page.evaluate(async ({selector,values})=>{
    const row = document.querySelector(selector)
    const table = row.closest('table')
    const fields = [...row.querySelectorAll('textarea')]
    if (fields.some(e=>e.value)) throw Error('需要空白明细')
    fields.forEach((e,i)=>{e.value=values[i]})
    const header = table.querySelector('.sg-head-row')
    header.scrollIntoView({block:'center'})
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const head = header.getBoundingClientRect(), box = row.getBoundingClientRect()
    return {
      clip:{x:Math.floor(head.left)-1,y:Math.floor(head.top)-1,width:Math.ceil(head.width)+3,height:Math.ceil(box.bottom-head.top)+3,scale:1},
      height:row.offsetHeight, gap:row.nextElementSibling.getBoundingClientRect().top-box.bottom,
      widths:[...header.cells].map(t=>t.offsetWidth),
      fonts:[header.cells[0],fields[6]].map(e=>getComputedStyle(e).fontSize),
      info:[...table.querySelectorAll('.sg-info-row input')].map(e=>[e.value.length,e.clientWidth,e.scrollWidth]),
      layoutOK:fields.every((e,i)=>e.value===values[i] && e.scrollHeight<=e.clientHeight+1 && e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().bottom<=box.bottom)
    }
  },{selector,values})
  console.log(state)
  try {
    const {cssVisualViewport:v} = await page.cdp('Page.getLayoutMetrics')
    const clip=state.clip
    for(const k of ['x','y','width','height']) clip[k]*=v.zoom||1
    const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:false})
    await writeFile(new URL(name+'.png',import.meta.url),Buffer.from(data,'base64'))
    assert.ok(state.layoutOK && Math.abs(state.gap)<1)
  } finally {
    await page.evaluate(s=>document.querySelectorAll(s+' textarea').forEach(e=>{e.value=''}),selector)
  }
}
