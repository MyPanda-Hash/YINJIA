const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
const { windowId } = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } })
const measure = () => page.evaluate(() => {
  const body = document.querySelector('.leftnav .fly-card .card-body')
  const bounds = body.getBoundingClientRect()
  const nodes = [...body.querySelectorAll('.card-item span, .card-group-title')]
  const groups = [...body.querySelectorAll('.card-group')].map(n => n.innerText.split('\n'))
  const clipped = nodes.filter(n => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)
  return { width: innerWidth, right: bounds.right, bottom: bounds.bottom, height: innerHeight,
    overflow: body.scrollWidth - body.clientWidth, checked: nodes.length, clipped: clipped.map(n=>n.textContent),
    columns: getComputedStyle(body).gridTemplateColumns, groups: groups.slice(0,3) }
})
const out = (name) => decodeURIComponent(new URL(name, import.meta.url).pathname.slice(1))
for(const width of [1365, 900]) {
  // 浏览器的站点缩放会影响 CSS 视口，按实测值校正。
  const size = {width, height: 768, deviceScaleFactor: 1, mobile: false}
  await page.cdp('Emulation.setDeviceMetricsOverride', size)
  const zoom = await page.evaluate(() => devicePixelRatio)
  await page.cdp('Emulation.setDeviceMetricsOverride', { ...size, width: Math.round(width * zoom), height: Math.round(size.height * zoom), deviceScaleFactor: 1 / zoom })
  await page.waitForFunction(w => Math.abs(window.innerWidth - w) <= 1, width)
  console.log((await page.snapshot()).split('\n').filter(s=>s.includes('品质管理')))
  await page.hover('xpath=//div[contains(@class,"nav-group")]/span[normalize-space(.)="品质管理"]')
  await page.waitForFunction(() => document.querySelector('.fly-card .card-body')?.innerText.includes('流程监控及数据汇总'))
  const state = await measure()
  console.log(state)
  if (state.clipped.length || state.overflow || state.right > width || state.bottom > state.height + 1) throw Error('菜单溢出')
  const clip = await page.evaluate(() => {
    const r = document.querySelector('.fly-card').getBoundingClientRect()
    return {x:Math.floor(r.x)-14, y:Math.floor(r.y)-4, width: Math.ceil(r.width)+19, height: Math.ceil(r.height)+9}
  })
  // 截图接口按缩放后的像素裁剪，保留菜单四周的阴影。
  const bounds = Object.fromEntries(Object.entries(clip).map(([k,v]) => [k,Math.round(v*zoom)]))
  console.log(await page.screenshot({path: out('qc-menu-' + width + '.png'), clip:bounds}))
  const stress = await page.evaluate(() => {
    const items = document.querySelectorAll('.fly-card .card-group:nth-child(2) .card-item')
    const label = items[0].querySelector('span')
    const before = label.textContent
    const h = label.getBoundingClientRect().height
    try {
      label.textContent = before.repeat(5)
      const after = label.getBoundingClientRect()
      return {rows: items.length, wrapped:after.height>h, overlap:after.bottom>items[1].getBoundingClientRect().top, clipped:label.scrollWidth>label.clientWidth}
    } finally {label.textContent = before}
  })
  console.log(stress)
  if(stress.rows !== 5 || !stress.wrapped || stress.overlap || stress.clipped) throw Error('长名称布局异常')
}
await page.cdp('Emulation.clearDeviceMetricsOverride')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('来料检验规范')))
