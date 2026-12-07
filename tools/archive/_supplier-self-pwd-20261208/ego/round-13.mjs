const task = await taskSpace('supplier-password-ui-20261208')
const page = task.page('p1')

await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    window.__netErrs = []; window.__rej = [];
    window.addEventListener('unhandledrejection', function (e) {
      try { var r = e && e.reason || {}; window.__rej.push({ msg: String(r.message || r), url: r.config && r.config.url }); } catch (x) {}
    });
    (function () {
      var origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        var self = this; self.__m = m; self.__u = u;
        self.addEventListener('loadend', function () {
          try { if (self.status >= 400) window.__netErrs.push({ m: self.__m, u: self.__u, s: self.status }); } catch (e) {}
        });
        return origOpen.apply(this, arguments);
      };
    })();
  `,
})

async function login(pwd) {
  await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForTimeout(3000)
  await page.fill('input[placeholder="请输入登录账号"]', 'supui0101')
  await page.fill('input[placeholder="请输入登录密码"]', pwd)
  await page.evaluate(() => {
    const sel = [...document.querySelectorAll('.el-select')].find((s) => (s.textContent || '').includes('YINJIA-MES'))
    if (!(sel && (sel.textContent || '').includes('测试'))) (sel?.querySelector('.el-select__wrapper') || sel)?.click()
  })
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((i) => (i.textContent || '').includes('测试库'))
    it?.click()
  })
  await page.waitForTimeout(300)
  await page.click('text=进入系统')
  await page.waitForTimeout(6000)
  return page.evaluate(() => ({
    url: location.href,
    hasBar: !!document.querySelector('.portal-supplier-bar'),
    barText: (document.querySelector('.portal-supplier-bar')?.textContent || '').replace(/\s+/g, ' ').trim(),
    pwdBtn: (document.querySelector('.psb-pwd')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }))
}

// ① 用 P(123456) 登录:看顶栏是否常驻「修改密码」
console.log('LOGIN: ' + JSON.stringify(await login('Sup@123456'), null, 1))
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
const s1 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r13-bar-with-pwd.png' })

// ② 点顶栏「修改密码」→ 弹窗
await page.click('.psb-pwd')
await page.waitForTimeout(900)
const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('修改密码'))
  return { open: !!d, placeholders: d ? [...d.querySelectorAll('input')].map((i) => i.placeholder) : [] }
})
console.log('DIALOG: ' + JSON.stringify(dlg))
const s2 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r13-dialog.png' })

// ③ 改密 123456 → abcdef
await page.fill('.el-dialog input[placeholder="请输入原密码"]', 'Sup@123456')
await page.fill('.el-dialog input[placeholder="至少 6 位"]', 'Sup@abcdef')
await page.fill('.el-dialog input[placeholder="再次输入新密码"]', 'Sup@abcdef')
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('修改密码'))
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定')
  btn?.click()
})
await page.waitForTimeout(6000)
console.log('AFTER: ' + JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  fatal: document.getElementById('boot-fatal')?.textContent || null,
  netErrs: window.__netErrs || [],
  rej: window.__rej || [],
})), null, 1))
const s3 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r13-after.png' })

// ④ 旧密码必须失效、新密码必须能进
console.log('OLD LOGIN: ' + JSON.stringify(await login('Sup@123456'), null, 1))
console.log('NEW LOGIN: ' + JSON.stringify(await login('Sup@abcdef'), null, 1))
const s4 = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r13-new-pwd.png' })
console.log(JSON.stringify({ shots: [s1, s2, s3, s4] }))
