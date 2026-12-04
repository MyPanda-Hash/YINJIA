// round-81.mjs — 线上(正式库)登录后验收两个新手机页
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/index.html?cb=' + Date.now() + '#/login', { timeout: 60000 })
await page.waitForTimeout(4000)

const filled = await page.evaluate(async () => {
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const inputs = [...document.querySelectorAll('input')]
  const acc = inputs.find((i) => /账号|account|用户名/i.test(i.placeholder || ''))
  const pwd = inputs.find((i) => (i.type || '') === 'password' || /密码/.test(i.placeholder || ''))
  if (acc) { setVal.call(acc, 'admin'); acc.dispatchEvent(new Event('input', { bubbles: true })) }
  if (pwd) { setVal.call(pwd, '123456'); pwd.dispatchEvent(new Event('input', { bubbles: true })) }
  // 登录工厂:选正式库(YINJIA-MES,不带「测试库」)
  let factory = ''
  const sel = document.querySelector('.el-select')
  if (sel) {
    sel.click()
    await new Promise((r) => setTimeout(r, 500))
    const opts = [...document.querySelectorAll('.el-select-dropdown__item')]
    const want = opts.find((o) => /YINJIA-MES/.test(o.textContent) && !/测试库/.test(o.textContent))
    if (want) { want.click(); factory = want.textContent.trim() }
    await new Promise((r) => setTimeout(r, 300))
  }
  return { acc: !!acc, pwd: !!pwd, factory }
})
console.log('登录表单: ' + JSON.stringify(filled))

await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('button')].find((b) => txt(b).includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { hash: location.hash, factory: txt(document.querySelector('.login-factory') || document.body).slice(0, 80) }
})
console.log('登录后: ' + JSON.stringify(after))

// 两个新页
for (const [path, sel, name] of [
  ['#/panelx/list/MOBILE_MIX_CONFIRM', '.mc-title', '混料完成确认'],
  ['#/panelx/list/MOBILE_MIX_QUERY', '.mq-title', '混料记录扫码'],
]) {
  await page.goto('http://36.140.66.163:8090/index.html?cb=' + Date.now() + path, { timeout: 60000 })
  await page.waitForTimeout(4500)
  const out = await page.evaluate((s) => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      hash: location.hash,
      title: txt(document.querySelector(s) || ''),
      hint: txt(document.querySelector('.mc-sub, .mq-sub') || ''),
      rows: document.querySelectorAll('.mc-doc').length,
      body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
    }
  }, sel)
  console.log(name + ': ' + JSON.stringify(out, null, 2))
  await page.screenshot({ path: `C:/Users/Lenovo/ego/mix-paper-20261206/r81-live-${name}.png` })
}
