const task = await taskSpace('merge-deploy-apk-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)

await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 60000 })
await wait(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await wait(500)
} catch (e) { console.log('restore skip: ' + e.message) }

let state = await page.evaluate(() => ({
  needLogin: !!document.body.innerText.includes('进入系统'),
  hash: location.hash,
  who: (document.body.innerText.match(/YINJIA-MES[·\s]*\S*库?/) || [''])[0],
}))
console.log('INITIAL ' + JSON.stringify(state))

if (state.needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await wait(9000)
}

state = await page.evaluate(() => ({
  needLogin: !!document.body.innerText.includes('进入系统'),
  hash: location.hash,
  who: (document.body.innerText.match(/YINJIA-MES[·\s]*\S*库?/) || [''])[0],
}))
console.log('AFTER_LOGIN ' + JSON.stringify(state))

await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 60000 })
await wait(7000)
const mix = await page.evaluate(() => {
  const done = [...document.querySelectorAll('.mm-grp-head')].find((h) => (h.innerText || '').includes('已完成'))
  if (done) done.click()
  return {
    cardTitles: [...document.querySelectorAll('.mm-card .mm-sec')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
    hasEntryCard: document.body.innerText.includes('打开待称重'),
    groups: [...document.querySelectorAll('.mm-grp-title')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  }
})
await wait(2500)
const rows = await page.evaluate(() => ({
  doneRows: [...document.querySelectorAll('.mm-doc.is-done')].slice(0, 3).map((el) => ({
    no: (el.querySelector('.mm-doc-no')?.innerText || '').trim(),
    buttons: [...el.querySelectorAll('.mm-doc-l5 button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
  })),
}))
console.log('MIX ' + JSON.stringify({ ...mix, ...rows }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-deploy-apk-20261204/round-09-prod-mix.png' })
