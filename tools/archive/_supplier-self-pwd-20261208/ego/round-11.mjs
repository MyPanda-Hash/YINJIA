const task = await taskSpace('supplier-password-ui-20261208')
const page = task.page('p1')

// 本进程内注入探针(CDP 会话随进程结束,所以必须和登录/改密同一进程)
await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    window.__netErrs = [];
    window.__rej = [];
    window.addEventListener('unhandledrejection', function (e) {
      try {
        var r = e && e.reason || {};
        window.__rej.push({ msg: String(r.message || r), url: r.config && r.config.url, method: r.config && r.config.method, status: r.response && r.response.status, stack: String(r.stack || '').slice(0, 300) });
      } catch (x) {}
    });
    (function () {
      var origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        var self = this; self.__m = m; self.__u = u;
        self.addEventListener('loadend', function () {
          try { if (self.status >= 400) window.__netErrs.push({ t: 'xhr', m: self.__m, u: self.__u, s: self.status, at: Date.now() }); } catch (e) {}
        });
        return origOpen.apply(this, arguments);
      };
    })();
  `,
})

await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForTimeout(3500)
await page.fill('input[placeholder="请输入登录账号"]', 'supui0101')
await page.fill('input[placeholder="请输入登录密码"]', 'Sup@777888')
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
const before = await page.evaluate(() => ({ url: location.href, netErrs: (window.__netErrs || []).slice(), rej: (window.__rej || []).slice() }))
console.log('BEFORE: ' + JSON.stringify(before, null, 1))

// 改密 P3 → P4
await page.click('.psb-user')
await page.waitForTimeout(700)
await page.click('text=修改密码')
await page.waitForTimeout(900)
await page.fill('.el-dialog input[placeholder="请输入原密码"]', 'Sup@777888')
await page.fill('.el-dialog input[placeholder="至少 6 位"]', 'Sup@999000')
await page.fill('.el-dialog input[placeholder="再次输入新密码"]', 'Sup@999000')
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('修改密码'))
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定')
  btn?.click()
})
await page.waitForTimeout(6000)
console.log('AFTER: ' + JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  fatal: document.getElementById('boot-fatal')?.textContent || null,
  netErrs: (window.__netErrs || []).slice(),
  rej: (window.__rej || []).slice(),
})), null, 1))
