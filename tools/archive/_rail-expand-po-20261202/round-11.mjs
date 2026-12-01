/**
 * round-11.mjs — 量栏头按钮的命中框(2026-12-02)
 * 只看:⤢ / « 两个按钮的 boundingBox 是否完整落在栏头内、字号/点击面积够不够,
 * 以及用 elementFromPoint 验证"真的点得中"(不是被 title 或相邻元素盖住)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

async function gotoApp(hash) {
  await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3500)
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (atLogin) {
    await page.evaluate(() => {
      const setVal = (el, v) => {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
        s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
      }
      const ins = [...document.querySelectorAll('input')]
      const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
      const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
      if (acc) setVal(acc, 'admin')
      if (pwd) setVal(pwd, '123456')
    })
    await page.waitForTimeout(700)
    const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
    if (needFactory) {
      await page.click('.el-select')
      await page.waitForTimeout(700)
      await page.click('.el-select-dropdown__item')
      await page.waitForTimeout(400)
    }
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
      if (btn) btn.click()
    })
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
    await page.waitForTimeout(3500)
  }
}

await gotoApp('#/panelx/list/QC_RECV')
const geom = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const head = rail?.querySelector('.dsr-head')
  const hr = head?.getBoundingClientRect()
  const btns = [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => {
    const r = s.getBoundingClientRect()
    const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return {
      title: s.getAttribute('title'),
      text: (s.textContent || '').trim(),
      box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      hitIsSelf: mid === s || s.contains(mid),
      hitTag: mid ? mid.tagName + '.' + (mid.className || '') : null,
    }
  })
  return {
    head: hr ? { x: Math.round(hr.left), y: Math.round(hr.top), w: Math.round(hr.width), h: Math.round(hr.height) } : null,
    railW: Math.round(rail.getBoundingClientRect().width),
    titleText: (rail.querySelector('.dsr-title')?.textContent || '').trim(),
    titleClipped: (() => {
      const t = rail.querySelector('.dsr-title')
      return t ? t.scrollWidth > t.clientWidth + 1 : null
    })(),
    btns,
  }
})
console.log('=== 栏头几何 ===')
console.log(JSON.stringify(geom, null, 2))

// 真点一次(坐标点,验证命中)
const eb = geom.btns.find((b) => b.title === '展开')
if (eb) {
  await page.mouse.click(eb.box.x + eb.box.w / 2, eb.box.y + eb.box.h / 2, { label: '展开左栏大窗' })
  await page.waitForTimeout(900)
  const opened = await page.evaluate(() => !!document.querySelector('.doc-select-rail.expanded'))
  console.log('=== 坐标点击后是否展开 =', opened, '===')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
}
await page.screenshot({ path: `${OUT}/round-11-head.png` })
await task.finish({ keep: [] })
