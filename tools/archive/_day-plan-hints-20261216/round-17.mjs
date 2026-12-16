// 在已登录本机测试账套的中文界面复跑。要求首屏包含历史欠产、手工指定、仅实报和仅计划样本。
// 使用 ego-browser nodejs 导入本文件，结束后再导入 round-18.mjs。
const name = 'day-plan-hints-20261216-1328'
const task = (await listTaskSpaces()).some(t => t.name === name) ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
const assert = (await import('node:assert/strict')).default
const base = 'http://localhost:5173/#/prod/plan/'
const {fileURLToPath} = await import('node:url')
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
async function checkDayCell(selector, name) {
  const target = await page.evaluate(s => {
    const cells = [...document.querySelectorAll(s)]
    const i = cells.findIndex(c => c.firstChild?.textContent?.trim())
    return { count: cells.length, i, html: cells[i]?.outerHTML, values: cells[i]?.firstChild?.textContent.split('/') }
  }, selector)
  console.log(target)
  if (target.i < 0) throw Error('Missing cell for '+selector)
  await page.hover(selector+' >> nth='+target.i, {label:'查看日期格的数量说明'})
  await page.waitForFunction(values => {
    const tip = document.querySelector('.day-plan-tip')
    return tip && getComputedStyle(tip.parentElement).opacity === '1' &&
      [...tip.querySelectorAll('strong')].map(e=>e.textContent).join('/') === values.join('/')
  }, target.values, {timeout:3500})
  const {text, clip} = await page.evaluate(() => {
    const tip = document.querySelector('.day-plan-tip')
    const r = tip.parentElement.getBoundingClientRect()
    const td = document.querySelector('td:hover .dp-plan')?.closest('td')?.getBoundingClientRect()
    if (!td) throw Error('The intended cell is not under pointer')
    const x = Math.max(0, Math.floor(Math.min(td.left,r.left)-50))
    const y = Math.max(0, Math.floor(Math.min(td.top,r.top)-18))
    const width = Math.min(innerWidth-x, Math.ceil(Math.max(td.right,r.right)-x+50))
    const height = Math.min(innerHeight-y, Math.ceil(Math.max(td.bottom,r.bottom)-y+18))
    return {text:tip.innerText, clip:{x,y,width,height}}
  })
  console.log(text)
  if (name) {
    // 浏览器的站点缩放会改变截屏所用的坐标。
    const {cssVisualViewport} = await page.cdp('Page.getLayoutMetrics', {})
    const zoom = cssVisualViewport.zoom || 1
    for (const k of Object.keys(clip)) clip[k] = Math.round(clip[k]*zoom)
    await page.screenshot({path: fileURLToPath(new URL(name+'.png',import.meta.url)),clip})
  }
  return text
}
async function switchLanguage(item, lang) {
  await page.click('.locale-switch')
  await page.waitForSelector('loc=role:menuitem[name="'+item+'"]')
  await page.click('loc=role:menuitem[name="'+item+'"]')
  await page.waitForFunction(l => document.documentElement.lang === l, lang)
  await page.waitForFunction(() => !document.querySelector('.locale-switch[aria-expanded="true"]'))
}
async function testEdit(selector) {
  const editTarget = selector+' .dp-plan:not(.actual):not(.short)'
  const i = await page.evaluate(s => [...document.querySelectorAll(s)].findIndex(c=>c.firstChild?.textContent.trim()),editTarget)
  const cell = editTarget+' >> nth='+i
  await page.hover(cell,{label:'查看单个计划量提示'})
  await page.waitForSelector('.day-plan-tip strong')
  const expected = await page.evaluate(()=>document.querySelector('.day-plan-tip strong').textContent)
  await page.click(cell)
  await page.waitForFunction(s => document.activeElement?.matches(s+' .dp-input input') && !document.querySelector('.day-plan-tip'), selector,{timeout:3500})
  const edited = await page.evaluate(()=>document.activeElement.value)
  console.log({expected,edited})
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.dp-input'))
  if(Number(edited)!==Number(expected)) throw Error('Unexpected prefill')
}

await page.cdp('Emulation.clearDeviceMetricsOverride', {})
await page.goto(base+'workOrderList',{timeout:30000})
await page.waitForSelector('.wol-table .dp-plan.short.locked')
assert.match(await page.snapshot(), /YINJIA-MES·测试库/)
assert.equal(await page.evaluate(()=>document.documentElement.lang), 'zh-CN')
const paired = '.wol-table .dp-plan.short.locked'
assert.match(await checkDayCell(paired,'history'), /左侧 · 原计划量[\s\S]*右侧 · 实际报工量[\s\S]*欠产[\s\S]*不能再修改/)
assert.match(await checkDayCell('.wol-table .dp-plan.manual.locked','manual-zh'), /人工指定/)
assert.match(await checkDayCell('.wol-table .dp-plan.short:not(.locked)','zero-zh'), /实际报工量\s+0\s/)
assert.match(await checkDayCell('.wol-table .dp-plan.locked:not(.short):not(.manual)','actual-zh'), /^实际报工量/)
assert.match(await checkDayCell('.wol-table .dp-plan:not(.actual):not(.short)','plan-zh'), /^计划量/)
await testEdit('.wol-table')
try {
  await switchLanguage('English (en)', 'en')
  assert.match(await checkDayCell(paired,'history-en'), /Left · Original plan[\s\S]*Right · Reported qty/)
  await switchLanguage('日本語 (ja)', 'ja')
  assert.match(await checkDayCell(paired,'history-ja'), /左側 · 当初計画数[\s\S]*右側 · 実績報告数/)
} finally {
  if (await page.evaluate(()=>document.documentElement.lang !== 'zh-CN')) await switchLanguage('简体中文','zh-CN')
}

await page.goto(base+'workOrderBoard',{timeout:30000})
await page.waitForSelector('.wb-line-name')
assert.match(await page.snapshot({scope:'full_page'}), /1号车间/)
// 本页左右冻结列合计约 880px。仅给当前测试页设定宽视口，确保日期格能接收鼠标。
await page.cdp('Emulation.setDeviceMetricsOverride',{width:2160,height:1100,deviceScaleFactor:1,mobile:false})
await page.waitForFunction(()=>innerWidth >= 2100)
console.log(await page.evaluate(()=>({width:innerWidth,cells:document.querySelectorAll('.wb-page .dp-plan').length})))

try {
  await page.click('.wb-line-name:text-is("1号车间")')
  await page.waitForSelector('.wb-page .dp-plan.locked')
  assert.match(await checkDayCell('.wb-page .dp-plan.locked','board-reported'), /实际报工量/)
  assert.match(await checkDayCell('.wb-page .dp-plan:not(.actual):not(.short)','board-planned'), /^计划量/)
  await testEdit('.wb-page')
} finally {
  await page.cdp('Emulation.clearDeviceMetricsOverride', {})
}
console.log('PASS')
